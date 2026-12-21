import { decodeFrame, encodeFrame, hexToBytes, int8ToByte } from './frame.js';
import type { Transport } from './transport.js';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * In-memory FreeBuds Neo simulator communicating over real 0x5A binary frames.
 * Used for Vitest integration tests and zero-hardware UI Demo Mode.
 */
export class MockFreeBudsTransport implements Transport {
  readonly name = 'Mock FreeBuds Neo (Demo)';
  private connected = false;
  private dataListeners = new Set<(chunk: Uint8Array) => void>();
  private discListeners = new Set<(reason?: string) => void>();

  // Simulated NVRAM state
  public ancByte = 0x00; // 0=off, 1=anc, 2=awareness
  public ancLevelByte = 0x03; // 3=dynamic
  public wearDetection = 1;
  public activeEqId = 9; // Voices
  public customPresets: Array<{ id: number; name: string; bands: Uint8Array }> = [];
  public spatialMode = 0;
  public spatialEffect = 3; // Concert Hall
  public convAwareness = 0;
  public singleBudAnc = 1;
  public sqPriority = 0;
  public lowLatency = 0;
  public dualConnect = 1;
  public devices = [
    {
      index: 0,
      mac: '5c4eef4782ac',
      name: 'cachyos-lenovo-ideapad',
      connState: 1,
      preferred: 0,
      autoConnect: 1,
    },
    {
      index: 1,
      mac: '54900f836efc',
      name: 'Alex Petringel S26',
      connState: 1,
      preferred: 1,
      autoConnect: 1,
    },
  ];
  public doubleTap: [number, number, number] = [1, 1, 0];
  public tripleTap: [number, number] = [7, 2];
  public longTap: [number, number, number] = [10, 10, 0];
  public ancCycle: [number, number] = [2, 2];
  public swipe = 0;

  get isConnected(): boolean {
    return this.connected;
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (!this.connected) return;
    this.connected = false;
  }

  onData(cb: (chunk: Uint8Array) => void): () => void {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  onDisconnect(cb: (reason?: string) => void): () => void {
    this.discListeners.add(cb);
    return () => this.discListeners.delete(cb);
  }

  private emitBytes(bytes: Uint8Array): void {
    for (const cb of this.dataListeners) cb(bytes);
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.connected) throw new Error('Mock transport not connected');
    const frame = decodeFrame(data);
    const p = frame.params;

    switch (frame.cmd) {
      case '0107':
        this.emitBytes(
          encodeFrame('0107', [
            [3, textEncoder.encode('HL1SAKM2_Ver.A')],
            [7, textEncoder.encode('HarmonyOS 7.0.0.298(F003H003C90)')],
            [9, textEncoder.encode('86VBB26807104473')],
            [15, textEncoder.encode('BTFT0029')],
            [24, textEncoder.encode('L-BB4277267NA19505,R-BB4278267EA16976')],
            [32, hexToBytes('E4DC430A7838')],
          ]),
        );
        break;

      case '0108':
        this.emitBytes(
          encodeFrame('0108', [
            [1, 100],
            [2, new Uint8Array([100, 100, 60])],
            [3, new Uint8Array([0, 0, 0])],
          ]),
        );
        break;

      case '2B2A':
        this.emitBytes(encodeFrame('2B2A', [[1, new Uint8Array([this.ancLevelByte, this.ancByte])]]));
        break;

      case '2B04': {
        const val = p.get(1);
        if (val && val.length >= 2) {
          this.ancByte = val[0];
          if (val[1] !== 0xff) this.ancLevelByte = val[1];
        }
        this.emitBytes(encodeFrame('2B04', []));
        break;
      }

      case '2B25':
        this.emitBytes(encodeFrame('2B25', [[1, 1], [2, 1]]));
        break;

      case '2B11':
        this.emitBytes(encodeFrame('2B11', [[1, this.wearDetection]]));
        break;

      case '2B10':
        this.wearDetection = p.get(1)?.[0] ?? 1;
        this.emitBytes(encodeFrame('2B10', []));
        break;

      case '2B4A': {
        const customBuf = new Uint8Array(this.customPresets.length * 36);
        this.customPresets.forEach((cp, idx) => {
          const off = idx * 36;
          customBuf[off] = cp.id;
          customBuf[off + 1] = cp.bands.length;
          customBuf.set(cp.bands.subarray(0, 10), off + 2);
          const lbl = textEncoder.encode(cp.name).subarray(0, 24);
          customBuf.set(lbl, off + 2 + cp.bands.length);
        });
        this.emitBytes(
          encodeFrame('2B4A', [
            [1, 1],
            [2, this.activeEqId],
            [3, new Uint8Array([5, 2, 3, 9, 25])],
            [8, customBuf],
          ]),
        );
        break;
      }

      case '2B49': {
        const id = p.get(1)?.[0] ?? 5;
        const bands = p.get(3);
        const label = p.get(4);
        const action = p.get(5)?.[0];
        if (action === 2) {
          this.customPresets = this.customPresets.filter((c) => c.id !== id);
          this.activeEqId = 5;
        } else if (bands && label) {
          const name = textDecoder.decode(label);
          const existing = this.customPresets.find((c) => c.id === id);
          if (existing) {
            existing.name = name;
            existing.bands = bands.slice();
          } else {
            this.customPresets.push({ id, name, bands: bands.slice() });
          }
          this.activeEqId = id;
        } else {
          this.activeEqId = id;
        }
        this.emitBytes(encodeFrame('2B49', []));
        break;
      }

      case '2BB4': {
        const fid = p.get(1)?.[0];
        if (fid === 24) {
          const m = p.get(2);
          const e = p.get(3);
          if (m?.length === 1) this.spatialMode = m[0];
          if (e?.length === 1) this.spatialEffect = e[0];
          this.emitBytes(
            encodeFrame('2BB4', [
              [1, 24],
              [2, this.spatialMode],
              [3, this.spatialEffect],
            ]),
          );
        } else if (fid === 27) {
          const v = p.get(2);
          if (v?.length === 1) this.convAwareness = v[0];
          this.emitBytes(encodeFrame('2BB4', [[1, 27], [2, this.convAwareness]]));
        } else if (fid === 5) {
          const v = p.get(2);
          if (v?.length === 1) this.singleBudAnc = v[0];
          this.emitBytes(encodeFrame('2BB4', [[1, 5], [2, this.singleBudAnc]]));
        }
        break;
      }

      case '2BA3':
        this.emitBytes(encodeFrame('2BA3', [[1, 1], [2, this.sqPriority]]));
        break;

      case '2BA2':
        this.sqPriority = p.get(1)?.[0] ?? 0;
        this.emitBytes(encodeFrame('2BA2', []));
        break;

      case '2B6C': {
        const w = p.get(1);
        if (w?.length === 1) this.lowLatency = w[0];
        this.emitBytes(encodeFrame('2B6C', [[2, this.lowLatency]]));
        break;
      }

      case '2B2F':
        this.emitBytes(encodeFrame('2B2F', [[1, this.dualConnect]]));
        break;

      case '2B2E':
        this.dualConnect = p.get(1)?.[0] ?? 1;
        this.emitBytes(encodeFrame('2B2E', []));
        break;

      case '2B31':
        for (const dev of this.devices) {
          this.emitBytes(
            encodeFrame('2B31', [
              [2, this.devices.length],
              [3, dev.index],
              [4, hexToBytes(dev.mac)],
              [5, dev.connState],
              [7, dev.preferred],
              [8, dev.autoConnect],
              [9, textEncoder.encode(dev.name)],
            ]),
          );
        }
        break;

      case '2B32': {
        const mac = p.get(1);
        if (mac) {
          const macHex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
          this.devices.forEach((d) => {
            d.preferred = d.mac === macHex ? 1 : 0;
          });
        }
        break;
      }

      case '0120':
        this.emitBytes(
          encodeFrame('0120', [
            [1, int8ToByte(this.doubleTap[0])],
            [2, int8ToByte(this.doubleTap[1])],
            [4, int8ToByte(this.doubleTap[2])],
          ]),
        );
        break;

      case '011F':
        if (p.has(1)) this.doubleTap[0] = p.get(1)![0];
        if (p.has(2)) this.doubleTap[1] = p.get(2)![0];
        if (p.has(4)) this.doubleTap[2] = p.get(4)![0];
        this.emitBytes(encodeFrame('011F', []));
        break;

      case '0126':
        this.emitBytes(
          encodeFrame('0126', [
            [1, int8ToByte(this.tripleTap[0])],
            [2, int8ToByte(this.tripleTap[1])],
          ]),
        );
        break;

      case '0125':
        if (p.has(1)) this.tripleTap[0] = p.get(1)![0];
        if (p.has(2)) this.tripleTap[1] = p.get(2)![0];
        this.emitBytes(encodeFrame('0125', []));
        break;

      case '2B17':
        this.emitBytes(
          encodeFrame('2B17', [
            [1, int8ToByte(this.longTap[0])],
            [2, int8ToByte(this.longTap[1])],
            [4, int8ToByte(this.longTap[2])],
          ]),
        );
        break;

      case '2B16':
        if (p.has(1)) this.longTap[0] = p.get(1)![0];
        if (p.has(2)) this.longTap[1] = p.get(2)![0];
        if (p.has(4)) this.longTap[2] = p.get(4)![0];
        this.emitBytes(encodeFrame('2B16', []));
        break;

      case '2B19':
        this.emitBytes(
          encodeFrame('2B19', [
            [1, this.ancCycle[0]],
            [2, this.ancCycle[1]],
          ]),
        );
        break;

      case '2B18':
        if (p.has(1)) this.ancCycle[0] = p.get(1)![0];
        if (p.has(2)) this.ancCycle[1] = p.get(2)![0];
        this.emitBytes(encodeFrame('2B18', []));
        break;

      case '2B1F':
        this.emitBytes(encodeFrame('2B1F', [[1, int8ToByte(this.swipe)]]));
        break;

      case '2B1E':
        if (p.has(1)) this.swipe = p.get(1)![0];
        this.emitBytes(encodeFrame('2B1E', []));
        break;

      case '0C02':
        this.emitBytes(encodeFrame('0C02', [[3, textEncoder.encode('zh-CN,en-GB')]]));
        break;

      case '0C01':
        this.emitBytes(encodeFrame('0C01', []));
        break;
    }
  }
}
