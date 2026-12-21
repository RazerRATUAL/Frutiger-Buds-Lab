import {
  byteToInt8,
  bytesToHex,
  encodeFrame,
  hexToBytes,
  int8ToByte,
  readRq,
  type HuaweiFrame,
  type TlvParam,
} from './frame.js';
import { HuaweiStreamParser } from './streamParser.js';
import type { Transport } from './transport.js';
import {
  createInitialState,
  type AncCancelLevel,
  type AncMode,
  type AwarenessLevel,
  type CustomEqPreset,
  type DualConnectAction,
  type DualConnectDevice,
  type FreeBudsState,
  type SoundQualityPriority,
  type SpatialAudioEffect,
  type SpatialAudioMode,
} from './types.js';

export interface StateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface PendingRequest {
  cmd: string;
  featureId?: number;
  resolve: (frame: HuaweiFrame) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const HW_HASH_KEY = 'fbneo_last_known_hw_hash';
const BACKOFF_DELAYS_MS = [2000, 4000, 8000, 16000, 30000];

const ANC_MODE_TO_BYTE: Record<AncMode, number> = {
  off: 0,
  cancellation: 1,
  awareness: 2,
};
const BYTE_TO_ANC_MODE: Record<number, AncMode> = {
  0: 'off',
  1: 'cancellation',
  2: 'awareness',
};

const CANCEL_LEVEL_TO_BYTE: Record<AncCancelLevel, number> = {
  general: 0,
  cozy: 1,
  ultra: 2,
  dynamic: 3,
};
const BYTE_TO_CANCEL_LEVEL: Record<number, AncCancelLevel> = {
  0: 'general',
  1: 'cozy',
  2: 'ultra',
  3: 'dynamic',
};

const AWARENESS_LEVEL_TO_BYTE: Record<AwarenessLevel, number> = {
  voice_boost: 1,
  normal: 2,
};
const BYTE_TO_AWARENESS_LEVEL: Record<number, AwarenessLevel> = {
  1: 'voice_boost',
  2: 'normal',
};

const SPATIAL_MODE_TO_BYTE: Record<SpatialAudioMode, number> = {
  off: 0,
  head_tracking: 1,
  fixed: 2,
};
const BYTE_TO_SPATIAL_MODE: Record<number, SpatialAudioMode> = {
  0: 'off',
  1: 'head_tracking',
  2: 'fixed',
};

const SPATIAL_EFFECT_TO_BYTE: Record<SpatialAudioEffect, number> = {
  default: 0,
  theater: 1,
  cinema: 2,
  concert_hall: 3,
};
const BYTE_TO_SPATIAL_EFFECT: Record<number, SpatialAudioEffect> = {
  0: 'default',
  1: 'theater',
  2: 'cinema',
  3: 'concert_hall',
};

const DUAL_ACTION_TO_TAG: Record<DualConnectAction, number> = {
  connect: 1,
  disconnect: 2,
  unpair: 3,
  enable_auto: 4,
  disable_auto: 5,
};

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

export class FreeBudsClient {
  private state: FreeBudsState = createInitialState();
  private listeners = new Set<(state: FreeBudsState) => void>();
  private transport: Transport | null = null;
  private parser = new HuaweiStreamParser();
  private unsubData: (() => void) | null = null;
  private unsubDisc: (() => void) | null = null;
  private pending: PendingRequest[] = [];
  private txChain: Promise<void> = Promise.resolve();
  private packetCounter = 0;
  private storage: StateStorage | null;
  private backoffTimer: ReturnType<typeof setTimeout> | null = null;
  private manualDisconnect = false;
  private dcExpectedCount = 0;
  private dcPendingDevices = new Map<number, DualConnectDevice>();
  private dcRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(storage?: StateStorage | null) {
    this.storage = storage ?? null;
  }

  getState(): FreeBudsState {
    return this.state;
  }

  subscribe(cb: (state: FreeBudsState) => void): () => void {
    this.listeners.add(cb);
    cb(this.state);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit(): void {
    for (const cb of this.listeners) {
      cb(this.state);
    }
  }

  private patch(updater: (draft: FreeBudsState) => void): void {
    const next: FreeBudsState = {
      ...this.state,
      connection: { ...this.state.connection },
      deviceInfo: { ...this.state.deviceInfo },
      battery: { ...this.state.battery },
      inEar: { ...this.state.inEar },
      anc: { ...this.state.anc },
      equalizer: {
        ...this.state.equalizer,
        availableBuiltInIds: [...this.state.equalizer.availableBuiltInIds],
        customPresets: this.state.equalizer.customPresets.map((p) => ({
          ...p,
          bandsDb: [...p.bandsDb],
        })),
      },
      spatialAudio: { ...this.state.spatialAudio },
      features: { ...this.state.features },
      dualConnect: {
        ...this.state.dualConnect,
        devices: this.state.dualConnect.devices.map((d) => ({ ...d })),
      },
      gestures: { ...this.state.gestures },
      voiceLanguage: {
        ...this.state.voiceLanguage,
        available: [...this.state.voiceLanguage.available],
      },
      debugLog: this.state.debugLog,
    };
    updater(next);
    this.state = next;
    this.emit();
  }

  private appendLog(dir: 'TX' | 'RX', frame: HuaweiFrame): void {
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const entry = {
      id: ++this.packetCounter,
      ts,
      dir,
      cmd: frame.cmd,
      rawHex: bytesToHex(frame.raw, ' '),
      tlvs: Array.from(frame.params.entries()).map(([tag, val]) => ({
        tag,
        hex: bytesToHex(val, ' '),
      })),
    };
    const nextLog = [entry, ...this.state.debugLog].slice(0, 200);
    this.patch((d) => {
      d.debugLog = nextLog;
    });
  }

  async connect(transport: Transport): Promise<void> {
    this.clearBackoff();
    this.manualDisconnect = false;
    await this.cleanupTransport();

    this.transport = transport;
    this.parser.reset();

    this.patch((d) => {
      d.connection.status = 'connecting';
      d.connection.transportName = transport.name;
      d.connection.error = null;
      d.connection.backoffAttempt = 0;
    });

    try {
      await transport.connect();
      this.unsubData = transport.onData((chunk) => this.handleIncomingChunk(chunk));
      this.unsubDisc = transport.onDisconnect((reason) => this.handleUnexpectedDisconnect(reason));

      this.patch((d) => {
        d.connection.status = 'hydrating';
      });

      await this.hydrateAll();

      this.patch((d) => {
        d.connection.status = 'connected';
        d.connection.error = null;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.cleanupTransport();
      this.patch((d) => {
        d.connection.status = 'disconnected';
        d.connection.error = msg;
      });
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    this.manualDisconnect = true;
    this.clearBackoff();
    await this.cleanupTransport();
    this.patch((d) => {
      d.connection.status = 'disconnected';
      d.connection.transportName = null;
      d.connection.error = null;
      d.connection.backoffAttempt = 0;
    });
  }

  private clearBackoff(): void {
    if (this.backoffTimer) {
      clearTimeout(this.backoffTimer);
      this.backoffTimer = null;
    }
    if (this.dcRefreshTimer) {
      clearTimeout(this.dcRefreshTimer);
      this.dcRefreshTimer = null;
    }
  }

  private async cleanupTransport(): Promise<void> {
    for (const p of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('Transport disconnected'));
    }
    this.pending = [];
    this.unsubData?.();
    this.unsubDisc?.();
    this.unsubData = null;
    this.unsubDisc = null;
    if (this.transport) {
      try {
        await this.transport.disconnect();
      } catch {
        // ignore close errors
      }
      this.transport = null;
    }
  }

  private handleUnexpectedDisconnect(reason?: string): void {
    if (this.manualDisconnect) return;
    const activeTransport = this.transport;
    void this.cleanupTransport();

    const attempt = this.state.connection.backoffAttempt;
    if (!activeTransport || attempt >= BACKOFF_DELAYS_MS.length) {
      this.patch((d) => {
        d.connection.status = 'disconnected';
        d.connection.error = reason ?? 'Control channel closed (in use by phone?)';
      });
      return;
    }

    const delay = BACKOFF_DELAYS_MS[attempt];
    this.patch((d) => {
      d.connection.status = 'busy_backoff';
      d.connection.backoffAttempt = attempt + 1;
      d.connection.error = `Control channel busy or dropped. Retrying in ${Math.round(delay / 1000)}s...`;
    });

    this.backoffTimer = setTimeout(() => {
      if (!this.manualDisconnect) {
        void this.connect(activeTransport).catch(() => {
          // handleUnexpectedDisconnect or connect error updates state
        });
      }
    }, delay);
  }

  private handleIncomingChunk(chunk: Uint8Array): void {
    const frames = this.parser.push(chunk);
    for (const frame of frames) {
      this.appendLog('RX', frame);
      this.routeFrame(frame);
    }
  }

  private routeFrame(frame: HuaweiFrame): void {
    this.applyFrameToState(frame);

    const idx = this.pending.findIndex((req) => {
      if (req.cmd !== frame.cmd) return false;
      if (req.featureId !== undefined) {
        const f = frame.params.get(1);
        return f !== undefined && f.length === 1 && f[0] === req.featureId;
      }
      return true;
    });

    if (idx !== -1) {
      const [req] = this.pending.splice(idx, 1);
      clearTimeout(req.timer);
      req.resolve(frame);
    }
  }

  private sendFrame(
    bytes: Uint8Array,
    expectCmd?: string,
    featureId?: number,
    timeoutMs = 1500,
  ): Promise<HuaweiFrame | null> {
    const run = async (): Promise<HuaweiFrame | null> => {
      if (!this.transport || !this.transport.isConnected) {
        throw new Error('Not connected to FreeBuds Neo');
      }

      // Log TX frame
      const txCmd = bytesToHex(bytes.subarray(4, 6)).toUpperCase();
      this.appendLog('TX', { cmd: txCmd, params: new Map(), raw: bytes });

      if (!expectCmd) {
        await this.transport.write(bytes);
        return null;
      }

      const responsePromise = new Promise<HuaweiFrame>((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = this.pending.findIndex((p) => p.timer === timer);
          if (idx !== -1) this.pending.splice(idx, 1);
          reject(new Error(`Timeout waiting for 0x${expectCmd}`));
        }, timeoutMs);

        this.pending.push({
          cmd: expectCmd.toUpperCase(),
          featureId,
          resolve,
          reject,
          timer,
        });
      });

      await this.transport.write(bytes);
      return responsePromise;
    };

    const next = this.txChain.then(run, run);
    this.txChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async sendRaw(cmdHex: string, params: TlvParam[] = []): Promise<void> {
    const pkt = encodeFrame(cmdHex, params);
    await this.sendFrame(pkt);
  }

  async hydrateAll(): Promise<void> {
    const queries: Array<() => Promise<unknown>> = [
      () => this.sendFrame(encodeFrame('0107'), '0107'),
      () => this.sendFrame(readRq('0108', [1, 2, 3]), '0108'),
      () => this.sendFrame(readRq('2B2A', [1, 2]), '2B2A'),
      () => this.sendFrame(readRq('2B25', [1, 2]), '2B25'),
      () => this.sendFrame(readRq('2B11', [1]), '2B11'),
      () => this.sendFrame(readRq('2B4A', [1, 2, 3, 4, 5, 6, 7, 8]), '2B4A'),
      () => this.sendFrame(encodeFrame('2BB4', [[1, 24], [2, new Uint8Array(0)], [3, new Uint8Array(0)]]), '2BB4', 24),
      () => this.sendFrame(encodeFrame('2BB4', [[1, 27], [2, new Uint8Array(0)]]), '2BB4', 27),
      () => this.sendFrame(encodeFrame('2BB4', [[1, 5], [2, new Uint8Array(0)]]), '2BB4', 5),
      () => this.sendFrame(readRq('2BA3', [1]), '2BA3'),
      () => this.sendFrame(readRq('2B6C', [2]), '2B6C'),
      () => this.sendFrame(readRq('2B2F', [1]), '2B2F'),
      () => this.enumerateDualConnect(),
      () => this.sendFrame(readRq('0120', [1, 2, 4]), '0120'),
      () => this.sendFrame(readRq('0126', [1, 2, 4]), '0126'),
      () => this.sendFrame(readRq('2B17', [1, 2, 4]), '2B17'),
      () => this.sendFrame(readRq('2B19', [1, 2]), '2B19'),
      () => this.sendFrame(readRq('2B1F', [1, 2]), '2B1F'),
      () => this.sendFrame(readRq('0C02', [1, 2]), '0C02'),
    ];

    for (const q of queries) {
      try {
        await q();
      } catch {
        // Individual unsupported/timeout queries should not abort hydration
      }
    }

    this.checkHardwareMutationSync();
  }

  private computeHwHash(): string {
    const snap = {
      anc: this.state.anc,
      eq: {
        active: this.state.equalizer.activePresetId,
        custom: this.state.equalizer.customPresets,
      },
      spatial: this.state.spatialAudio,
      features: this.state.features,
      gestures: this.state.gestures,
      dual: this.state.dualConnect.enabled,
      lang: this.state.voiceLanguage.current,
    };
    return JSON.stringify(snap);
  }

  private checkHardwareMutationSync(): void {
    const currentHash = this.computeHwHash();
    if (!this.storage) return;
    const prevHash = this.storage.getItem(HW_HASH_KEY);
    if (prevHash && prevHash !== currentHash) {
      this.patch((d) => {
        d.connection.syncNote = 'Synced external changes made from your phone / earbuds NVRAM.';
      });
    } else {
      this.patch((d) => {
        d.connection.syncNote = null;
      });
    }
    this.storage.setItem(HW_HASH_KEY, currentHash);
  }

  private persistCurrentHwHash(): void {
    if (!this.storage) return;
    this.storage.setItem(HW_HASH_KEY, this.computeHwHash());
  }

  private async enumerateDualConnect(): Promise<void> {
    this.dcPendingDevices.clear();
    this.dcExpectedCount = 0;
    await this.sendFrame(encodeFrame('2B31', [[1, new Uint8Array(0)]]), '2B31', undefined, 1200);
    // Allow brief window for remaining device row frames to arrive
    await new Promise((r) => setTimeout(r, 150));
  }

  private applyFrameToState(frame: HuaweiFrame): void {
    const p = frame.params;
    switch (frame.cmd) {
      case '0107': {
        this.patch((d) => {
          const hw = p.get(3);
          const fw = p.get(7);
          const caseSn = p.get(9);
          const model = p.get(15) ?? p.get(10);
          const budSn = p.get(24);
          const mac = p.get(32);
          if (hw?.length) d.deviceInfo.hardwareVersion = textDecoder.decode(hw);
          if (fw?.length) d.deviceInfo.firmwareVersion = textDecoder.decode(fw);
          if (caseSn?.length) d.deviceInfo.caseSerial = textDecoder.decode(caseSn);
          if (model?.length) d.deviceInfo.modelId = textDecoder.decode(model);
          if (budSn?.length) d.deviceInfo.earbudSerials = textDecoder.decode(budSn);
          if (mac?.length) d.deviceInfo.primaryMac = bytesToHex(mac, ':').toUpperCase();
        });
        break;
      }

      case '0108':
      case '0127': {
        this.patch((d) => {
          const g = p.get(1);
          const units = p.get(2);
          const chg = p.get(3);
          if (g?.length === 1) d.battery.global = g[0];
          if (units && units.length >= 3) {
            d.battery.left = units[0] === 255 ? null : units[0];
            d.battery.right = units[1] === 255 ? null : units[1];
            d.battery.case = units[2] === 255 ? null : units[2];
          }
          if (chg && chg.length >= 3) {
            d.battery.leftCharging = chg[0] === 1;
            d.battery.rightCharging = chg[1] === 1;
            d.battery.caseCharging = chg[2] === 1;
          }
        });
        break;
      }

      case '2B2A': {
        const val = p.get(1);
        if (val && val.length >= 2) {
          this.patch((d) => {
            const levelByte = val[0];
            const modeByte = val[1];
            const mode = BYTE_TO_ANC_MODE[modeByte] ?? 'off';
            d.anc.mode = mode;
            if (mode === 'cancellation' && BYTE_TO_CANCEL_LEVEL[levelByte]) {
              d.anc.cancelLevel = BYTE_TO_CANCEL_LEVEL[levelByte];
            } else if (mode === 'awareness' && BYTE_TO_AWARENESS_LEVEL[levelByte]) {
              d.anc.awarenessLevel = BYTE_TO_AWARENESS_LEVEL[levelByte];
            }
          });
        }
        break;
      }

      case '2B25': {
        const l = p.get(1);
        const r = p.get(2);
        this.patch((d) => {
          if (l?.length === 1) d.inEar.left = l[0] === 1;
          if (r?.length === 1) d.inEar.right = r[0] === 1;
        });
        break;
      }

      case '2B03': {
        const state = p.get(8) ?? p.get(9);
        if (state?.length === 1) {
          const inEar = state[0] === 1;
          this.patch((d) => {
            d.inEar.left = inEar;
            d.inEar.right = inEar;
          });
        }
        break;
      }

      case '2B11': {
        const v = p.get(1);
        if (v?.length === 1) {
          this.patch((d) => {
            d.features.wearDetection = v[0] === 1;
          });
        }
        break;
      }

      case '2B4A': {
        this.patch((d) => {
          const active = p.get(2);
          const avail = p.get(3);
          const customRaw = p.get(8);
          if (active?.length === 1) {
            d.equalizer.activePresetId = active[0];
          }
          if (avail && avail.length > 0) {
            d.equalizer.availableBuiltInIds = Array.from(avail);
          }
          if (customRaw) {
            const parsed: CustomEqPreset[] = [];
            for (let off = 0; off + 36 <= customRaw.length; off += 36) {
              const slot = customRaw.subarray(off, off + 36);
              const id = slot[0];
              const count = slot[1];
              const bandsDb: number[] = [];
              for (let b = 0; b < count && 2 + b < 36; b++) {
                bandsDb.push(byteToInt8(slot[2 + b]) / 10);
              }
              const labelSlice = slot.subarray(2 + count);
              const zeroIdx = labelSlice.indexOf(0);
              const name = textDecoder.decode(
                zeroIdx === -1 ? labelSlice : labelSlice.subarray(0, zeroIdx),
              );
              parsed.push({ id, name: name || `Custom ${id}`, bandsDb });
            }
            d.equalizer.customPresets = parsed;
          }
        });
        break;
      }

      case '2BB4': {
        const fid = p.get(1)?.[0];
        if (fid === 24) {
          this.patch((d) => {
            const m = p.get(2)?.[0];
            const e = p.get(3)?.[0];
            if (m !== undefined && BYTE_TO_SPATIAL_MODE[m]) {
              d.spatialAudio.mode = BYTE_TO_SPATIAL_MODE[m];
            }
            if (e !== undefined && BYTE_TO_SPATIAL_EFFECT[e]) {
              d.spatialAudio.effect = BYTE_TO_SPATIAL_EFFECT[e];
            }
          });
        } else if (fid === 27) {
          const val = p.get(2)?.[0];
          if (val !== undefined) {
            this.patch((d) => {
              d.features.conversationAwareness = val === 1;
            });
          }
        } else if (fid === 5) {
          const val = p.get(2)?.[0];
          if (val !== undefined) {
            this.patch((d) => {
              d.features.singleBudAnc = val === 1;
            });
          }
        }
        break;
      }

      case '2BA3': {
        const val = p.get(2)?.[0];
        if (val !== undefined) {
          this.patch((d) => {
            d.features.soundQualityPriority =
              val === 1 ? 'sound_quality_ldac' : 'connection_priority';
          });
        }
        break;
      }

      case '2B6C': {
        const val = p.get(2)?.[0];
        if (val !== undefined) {
          this.patch((d) => {
            d.features.lowLatency = val === 1;
          });
        }
        break;
      }

      case '2B2F': {
        const val = p.get(1)?.[0];
        if (val !== undefined) {
          this.patch((d) => {
            d.dualConnect.enabled = val === 1;
          });
        }
        break;
      }

      case '2B31': {
        const macBytes = p.get(4);
        if (!macBytes || macBytes.length < 6) break;
        const total = p.get(2)?.[0] ?? 0;
        const index = p.get(3)?.[0] ?? 0;
        const connState = p.get(5)?.[0] ?? 0;
        const preferred = (p.get(7)?.[0] ?? 0) === 1;
        const autoConnect = (p.get(8)?.[0] ?? 0) === 1;
        const nameBytes = p.get(9);
        const name = nameBytes ? textDecoder.decode(nameBytes) : bytesToHex(macBytes, ':');

        this.dcExpectedCount = total;
        this.dcPendingDevices.set(index, {
          index,
          mac: bytesToHex(macBytes).toLowerCase(),
          name,
          connected: connState > 0,
          playing: connState === 9,
          preferred,
          autoConnect,
        });

        const sorted = Array.from(this.dcPendingDevices.values()).sort(
          (a, b) => a.index - b.index,
        );
        this.patch((d) => {
          d.dualConnect.devices = sorted;
        });
        break;
      }

      case '2B36': {
        if (this.dcRefreshTimer) clearTimeout(this.dcRefreshTimer);
        this.dcRefreshTimer = setTimeout(() => {
          void this.enumerateDualConnect().catch(() => undefined);
        }, 300);
        break;
      }

      case '0120': {
        this.patch((d) => {
          const l = p.get(1);
          const r = p.get(2);
          const c = p.get(4);
          if (l?.length === 1) d.gestures.doubleTapLeft = byteToInt8(l[0]);
          if (r?.length === 1) d.gestures.doubleTapRight = byteToInt8(r[0]);
          if (c?.length === 1) d.gestures.doubleTapInCall = byteToInt8(c[0]);
        });
        break;
      }

      case '0126': {
        this.patch((d) => {
          const l = p.get(1);
          const r = p.get(2);
          if (l?.length === 1) d.gestures.tripleTapLeft = byteToInt8(l[0]);
          if (r?.length === 1) d.gestures.tripleTapRight = byteToInt8(r[0]);
        });
        break;
      }

      case '2B17': {
        this.patch((d) => {
          const l = p.get(1);
          const r = p.get(2);
          const c = p.get(4);
          if (l?.length === 1) d.gestures.longTapLeft = byteToInt8(l[0]);
          if (r?.length === 1) d.gestures.longTapRight = byteToInt8(r[0]);
          if (c?.length === 1) d.gestures.longTapInCall = byteToInt8(c[0]);
        });
        break;
      }

      case '2B19': {
        this.patch((d) => {
          const l = p.get(1);
          const r = p.get(2);
          if (l?.length === 1) d.gestures.ancCycleLeft = byteToInt8(l[0]);
          if (r?.length === 1) d.gestures.ancCycleRight = byteToInt8(r[0]);
        });
        break;
      }

      case '2B1F': {
        const s = p.get(1);
        if (s?.length === 1) {
          this.patch((d) => {
            d.gestures.swipe = byteToInt8(s[0]);
          });
        }
        break;
      }

      case '0C02': {
        const langs = p.get(3);
        if (langs?.length) {
          const available = textDecoder
            .decode(langs)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          this.patch((d) => {
            d.voiceLanguage.available = available;
            if (!available.includes(d.voiceLanguage.current) && available.length > 0) {
              d.voiceLanguage.current = available[0];
            }
          });
        }
        break;
      }
    }
  }

  // ==================== Setters ====================

  async setAncMode(mode: AncMode): Promise<void> {
    const modeByte = ANC_MODE_TO_BYTE[mode];
    const subByte = mode === 'off' ? 0x00 : 0xff;
    await this.sendFrame(encodeFrame('2B04', [[1, new Uint8Array([modeByte, subByte])]]), '2B04');
    await this.sendFrame(readRq('2B2A', [1, 2]), '2B2A');
    this.persistCurrentHwHash();
  }

  async setAncCancelLevel(level: AncCancelLevel): Promise<void> {
    const levelByte = CANCEL_LEVEL_TO_BYTE[level];
    await this.sendFrame(encodeFrame('2B04', [[1, new Uint8Array([0x01, levelByte])]]), '2B04');
    await this.sendFrame(readRq('2B2A', [1, 2]), '2B2A');
    this.persistCurrentHwHash();
  }

  async setAwarenessLevel(level: AwarenessLevel): Promise<void> {
    const levelByte = AWARENESS_LEVEL_TO_BYTE[level];
    await this.sendFrame(encodeFrame('2B04', [[1, new Uint8Array([0x02, levelByte])]]), '2B04');
    await this.sendFrame(readRq('2B2A', [1, 2]), '2B2A');
    this.persistCurrentHwHash();
  }

  async setWearDetection(enabled: boolean): Promise<void> {
    await this.sendFrame(encodeFrame('2B10', [[1, enabled ? 1 : 0]]), '2B10');
    this.patch((d) => {
      d.features.wearDetection = enabled;
    });
    this.persistCurrentHwHash();
  }

  async setEqualizerPreset(presetId: number): Promise<void> {
    await this.sendFrame(encodeFrame('2B49', [[1, presetId & 0xff]]), '2B49');
    await this.sendFrame(readRq('2B4A', [1, 2, 3, 4, 5, 6, 7, 8]), '2B4A');
    this.persistCurrentHwHash();
  }

  private buildCustomEqPayload(
    id: number,
    name: string,
    bandsDb: number[],
    action: 1 | 2,
  ): TlvParam[] {
    const bandBytes = new Uint8Array(10);
    for (let i = 0; i < 10; i++) {
      const db = bandsDb[i] ?? 0;
      bandBytes[i] = int8ToByte(Math.round(db * 10));
    }
    let label = name.trim() || `Custom ${id}`;
    let labelBytes = textEncoder.encode(label);
    while (labelBytes.length > 24) {
      label = label.slice(0, -1);
      labelBytes = textEncoder.encode(label);
    }
    return [
      [1, id & 0xff],
      [2, bandBytes.length],
      [3, bandBytes],
      [4, labelBytes],
      [5, action],
    ];
  }

  async saveCustomEq(id: number, name: string, bandsDb: number[]): Promise<void> {
    await this.sendFrame(
      encodeFrame('2B49', this.buildCustomEqPayload(id, name, bandsDb, 1)),
      '2B49',
    );
    await this.sendFrame(readRq('2B4A', [1, 2, 3, 4, 5, 6, 7, 8]), '2B4A');
    this.persistCurrentHwHash();
  }

  async deleteCustomEq(id: number, name: string, bandsDb: number[]): Promise<void> {
    await this.sendFrame(
      encodeFrame('2B49', this.buildCustomEqPayload(id, name, bandsDb, 2)),
      '2B49',
    );
    await this.sendFrame(readRq('2B4A', [1, 2, 3, 4, 5, 6, 7, 8]), '2B4A');
    this.persistCurrentHwHash();
  }

  async setSpatialAudioMode(mode: SpatialAudioMode): Promise<void> {
    const code = SPATIAL_MODE_TO_BYTE[mode];
    await this.sendFrame(
      encodeFrame('2BB4', [
        [1, 24],
        [2, code],
      ]),
      '2BB4',
      24,
    );
    this.patch((d) => {
      d.spatialAudio.mode = mode;
    });
    this.persistCurrentHwHash();
  }

  async setSpatialAudioEffect(effect: SpatialAudioEffect): Promise<void> {
    const code = SPATIAL_EFFECT_TO_BYTE[effect];
    await this.sendFrame(
      encodeFrame('2BB4', [
        [1, 24],
        [3, code],
      ]),
      '2BB4',
      24,
    );
    this.patch((d) => {
      d.spatialAudio.effect = effect;
    });
    this.persistCurrentHwHash();
  }

  async setConversationAwareness(enabled: boolean): Promise<void> {
    await this.sendFrame(
      encodeFrame('2BB4', [
        [1, 27],
        [2, enabled ? 1 : 0],
      ]),
      '2BB4',
      27,
    );
    this.patch((d) => {
      d.features.conversationAwareness = enabled;
    });
    this.persistCurrentHwHash();
  }

  async setSingleBudAnc(enabled: boolean): Promise<void> {
    await this.sendFrame(
      encodeFrame('2BB4', [
        [1, 5],
        [2, enabled ? 1 : 0],
      ]),
      '2BB4',
      5,
    );
    this.patch((d) => {
      d.features.singleBudAnc = enabled;
    });
    this.persistCurrentHwHash();
  }

  async setSoundQualityPriority(pref: SoundQualityPriority): Promise<void> {
    await this.sendFrame(
      encodeFrame('2BA2', [[1, pref === 'sound_quality_ldac' ? 1 : 0]]),
      '2BA2',
    );
    await this.sendFrame(readRq('2BA3', [1]), '2BA3');
    this.persistCurrentHwHash();
  }

  async setLowLatency(enabled: boolean): Promise<void> {
    await this.sendFrame(encodeFrame('2B6C', [[1, enabled ? 1 : 0]]), '2B6C');
    await this.sendFrame(readRq('2B6C', [2]), '2B6C');
    this.persistCurrentHwHash();
  }

  async setDualConnectEnabled(enabled: boolean): Promise<void> {
    await this.sendFrame(encodeFrame('2B2E', [[1, enabled ? 1 : 0]]), '2B2E');
    await this.sendFrame(readRq('2B2F', [1]), '2B2F');
    this.persistCurrentHwHash();
  }

  async setPreferredDevice(mac: string): Promise<void> {
    await this.sendFrame(encodeFrame('2B32', [[1, hexToBytes(mac)]]));
    await this.enumerateDualConnect();
  }

  async execDualConnectAction(action: DualConnectAction, mac: string): Promise<void> {
    const tag = DUAL_ACTION_TO_TAG[action];
    await this.sendFrame(encodeFrame('2B33', [[tag, hexToBytes(mac)]]));
    await this.enumerateDualConnect();
  }

  async setDoubleTap(side: 'left' | 'right' | 'in_call', actionCode: number): Promise<void> {
    const tag = side === 'left' ? 1 : side === 'right' ? 2 : 4;
    await this.sendFrame(encodeFrame('011F', [[tag, actionCode]]), '011F');
    this.patch((d) => {
      if (side === 'left') d.gestures.doubleTapLeft = actionCode;
      else if (side === 'right') d.gestures.doubleTapRight = actionCode;
      else d.gestures.doubleTapInCall = actionCode;
    });
    this.persistCurrentHwHash();
  }

  async setTripleTap(side: 'left' | 'right', actionCode: number): Promise<void> {
    const tag = side === 'left' ? 1 : 2;
    await this.sendFrame(encodeFrame('0125', [[tag, actionCode]]), '0125');
    this.patch((d) => {
      if (side === 'left') d.gestures.tripleTapLeft = actionCode;
      else d.gestures.tripleTapRight = actionCode;
    });
    this.persistCurrentHwHash();
  }

  async setLongTap(side: 'left' | 'right' | 'in_call', actionCode: number): Promise<void> {
    const tag = side === 'left' ? 1 : side === 'right' ? 2 : 4;
    await this.sendFrame(encodeFrame('2B16', [[tag, actionCode]]), '2B16');
    this.patch((d) => {
      if (side === 'left') d.gestures.longTapLeft = actionCode;
      else if (side === 'right') d.gestures.longTapRight = actionCode;
      else d.gestures.longTapInCall = actionCode;
    });
    this.persistCurrentHwHash();
  }

  async setAncCycle(side: 'left' | 'right', cycleCode: number): Promise<void> {
    const tag = side === 'left' ? 1 : 2;
    await this.sendFrame(encodeFrame('2B18', [[tag, cycleCode]]), '2B18');
    this.patch((d) => {
      if (side === 'left') d.gestures.ancCycleLeft = cycleCode;
      else d.gestures.ancCycleRight = cycleCode;
    });
    this.persistCurrentHwHash();
  }

  async setSwipeGesture(actionCode: number): Promise<void> {
    await this.sendFrame(
      encodeFrame('2B1E', [
        [1, actionCode],
        [2, actionCode],
      ]),
      '2B1E',
    );
    this.patch((d) => {
      d.gestures.swipe = actionCode;
    });
    this.persistCurrentHwHash();
  }

  async setVoiceLanguage(locale: string): Promise<void> {
    await this.sendFrame(
      encodeFrame('0C01', [
        [1, textEncoder.encode(locale)],
        [2, 1],
      ]),
      '0C01',
    );
    this.patch((d) => {
      d.voiceLanguage.current = locale;
    });
    this.persistCurrentHwHash();
  }
}
