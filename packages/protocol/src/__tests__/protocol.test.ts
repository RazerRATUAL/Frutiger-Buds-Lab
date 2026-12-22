import { describe, expect, it } from 'vitest';
import {
  FreeBudsClient,
  HuaweiStreamParser,
  MockFreeBudsTransport,
  crc16Xmodem,
  decodeFrame,
  encodeFrame,
  hexToBytes,
  type StateStorage,
} from '../index.js';

describe('CRC-16/XMODEM & 0x5A Frame Codec (Golden Hardware Captures)', () => {
  it('validates real FreeBuds Neo packet 0x0106', () => {
    const raw = hexToBytes('5a00030001063ebd');
    const decoded = decodeFrame(raw);
    expect(decoded.cmd).toBe('0106');
    expect(decoded.params.size).toBe(0);
    expect(encodeFrame('0106')).toEqual(raw);
  });

  it('validates real FreeBuds Neo packet 0x2BAC (14 TLV capabilities)', () => {
    const raw = hexToBytes(
      '5a002d002bac0101010201010301000401000501000601000701000801000901000a01000b01000c01000d01000e0100468a',
    );
    const decoded = decodeFrame(raw);
    expect(decoded.cmd).toBe('2BAC');
    expect(decoded.params.size).toBe(14);
    expect(decoded.params.get(1)).toEqual(new Uint8Array([1]));
    expect(crc16Xmodem(raw.subarray(0, raw.length - 2))).toBe(0x468a);
  });

  it('reassembles 1-byte-at-a-time fragmented and coalesced RFCOMM streams with garbage & bad CRC recovery', () => {
    const parser = new HuaweiStreamParser();
    const p1 = encodeFrame('0108', [[1, 95]]);
    const p2 = encodeFrame('2B2A', [[1, new Uint8Array([2, 1])]]);
    const badFrame = new Uint8Array([0x5a, 0x00, 0x03, 0x00, 0x01, 0x06, 0x00, 0x00]); // wrong CRC
    const stream = new Uint8Array([0xff, 0x12, ...badFrame, ...p1, 0x99, ...p2]);

    const emitted = [];
    for (let i = 0; i < stream.length; i++) {
      emitted.push(...parser.push(stream.subarray(i, i + 1)));
    }

    expect(emitted.map((f) => f.cmd)).toEqual(['0108', '2B2A']);
    expect(emitted[0].params.get(1)).toEqual(new Uint8Array([95]));
    expect(emitted[1].params.get(1)).toEqual(new Uint8Array([2, 1]));
  });
});

describe('FreeBudsClient End-to-End (MockFreeBudsTransport)', () => {
  it('hydrates all 13 feature groups and handles ANC, 10-band EQ, Spatial Audio, and Dual-Connect writes', async () => {
    const mem = new Map<string, string>();
    const storage: StateStorage = {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => mem.set(k, v),
    };

    const transport = new MockFreeBudsTransport();
    const client = new FreeBudsClient(storage);
    await client.connect(transport);

    let state = client.getState();
    expect(state.connection.status).toBe('connected');
    expect(state.deviceInfo.firmwareVersion).toBe('HarmonyOS 7.0.0.298(F003H003C90)');
    expect(state.battery.left).toBe(100);
    expect(state.battery.case).toBe(60);
    expect(state.equalizer.activePresetId).toBe(9);
    expect(state.spatialAudio.effect).toBe('concert_hall');
    expect(state.dualConnect.devices).toHaveLength(2);

    // Toggle ANC -> Cancellation + Ultra
    await client.setAncMode('cancellation');
    await client.setAncCancelLevel('ultra');
    state = client.getState();
    expect(state.anc.mode).toBe('cancellation');
    expect(state.anc.cancelLevel).toBe('ultra');

    // Save 10-band custom EQ (-3.5 dB, +4.0 dB, ...)
    const bands = [-3.5, 4.0, 0, 1.5, -1.0, 0, 2.0, 0, -2.5, 3.0];
    await client.saveCustomEq(100, 'Rocket League', bands);
    state = client.getState();
    expect(state.equalizer.activePresetId).toBe(100);
    expect(state.equalizer.customPresets[0].name).toBe('Rocket League');
    expect(state.equalizer.customPresets[0].bandsDb[0]).toBe(-3.5);
    expect(state.equalizer.customPresets[0].bandsDb[1]).toBe(4.0);

    // Spatial Audio & Conversation Awareness
    await client.setSpatialAudioMode('head_tracking');
    await client.setConversationAwareness(true);
    expect(client.getState().spatialAudio.mode).toBe('head_tracking');
    expect(client.getState().features.conversationAwareness).toBe(true);

    // Dual-Connect preferred device switch
    await client.setPreferredDevice('5c4eef4782ac');
    const cachy = client.getState().dualConnect.devices.find((d) => d.mac === '5c4eef4782ac');
    expect(cachy?.preferred).toBe(true);

    // Simulate external phone mutation while disconnected -> Hardware-Wins check
    await client.disconnect();
    transport.ancByte = 2; // Phone changed ANC to Awareness
    await client.connect(transport);
    expect(client.getState().anc.mode).toBe('awareness');
    expect(client.getState().connection.syncNote).toContain('Synced external changes');
  });

  it('resolves 0x2BB4 Spatial Audio writes when firmware replies with ACK TLV 0x7F (no tag 1)', async () => {
    const baseTransport = new MockFreeBudsTransport();
    const listeners = new Set<(chunk: Uint8Array) => void>();
    const unsub = baseTransport.onData((c) => {
      for (const cb of listeners) cb(c);
    });
    const exactAckTransport = {
      name: 'ACK-only 2BB4 Mock',
      get isConnected() {
        return baseTransport.isConnected;
      },
      connect: () => baseTransport.connect(),
      disconnect: () => baseTransport.disconnect(),
      onData(cb: (chunk: Uint8Array) => void) {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      onDisconnect: (cb: (reason?: string) => void) => baseTransport.onDisconnect(cb),
      async write(data: Uint8Array) {
        const frame = decodeFrame(data);
        const is2bb4Write =
          frame.cmd === '2BB4' &&
          ((frame.params.get(2)?.length ?? 0) > 0 || (frame.params.get(3)?.length ?? 0) > 0);
        if (is2bb4Write) {
          const ack = encodeFrame('2BB4', [[0x7f, hexToBytes('000186a0')]]);
          for (const cb of listeners) cb(ack);
          return;
        }
        return baseTransport.write(data);
      },
    };

    const client = new FreeBudsClient();
    await client.connect(exactAckTransport);
    await client.setSpatialAudioMode('fixed');
    await client.setSpatialAudioEffect('cinema');
    expect(client.getState().spatialAudio.mode).toBe('fixed');
    expect(client.getState().spatialAudio.effect).toBe('cinema');
    unsub();
  });
});
