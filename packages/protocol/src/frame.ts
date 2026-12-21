import { crc16Xmodem } from './crc16.js';

export const HUAWEI_MAGIC = 0x5a;

export interface HuaweiFrame {
  cmd: string;
  params: Map<number, Uint8Array>;
  raw: Uint8Array;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2 !== 0) {
    throw new Error(`Invalid hex length: "${hex}"`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array, sep = ''): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(sep);
}

export function int8ToByte(val: number): number {
  const clamped = Math.max(-128, Math.min(127, Math.round(val)));
  return clamped < 0 ? 256 + clamped : clamped;
}

export function byteToInt8(byte: number): number {
  const b = byte & 0xff;
  return b > 127 ? b - 256 : b;
}

export type TlvParam = [number, Uint8Array | number];

/**
 * Encodes a Huawei 0x5A RFCOMM frame:
 * [0x5A][payloadLen: 2B BE][0x00][cmd: 2B][TLVs...][CRC16-XMODEM: 2B BE]
 */
export function encodeFrame(cmdHex: string, params: TlvParam[] = []): Uint8Array {
  const cmdBytes = hexToBytes(cmdHex);
  if (cmdBytes.length !== 2) {
    throw new Error(`Command ID must be 2 bytes, got "${cmdHex}"`);
  }

  let tlvLen = 0;
  const encodedParams: Array<[number, Uint8Array]> = params.map(([tag, val]) => {
    const bytes = typeof val === 'number' ? new Uint8Array([int8ToByte(val)]) : val;
    if (bytes.length > 255) {
      throw new Error(`TLV tag ${tag} exceeds 255 bytes`);
    }
    tlvLen += 2 + bytes.length;
    return [tag & 0xff, bytes];
  });

  const payloadLen = 3 + tlvLen; // reserved (1B) + cmd (2B) + TLVs
  const frameWithoutCrc = new Uint8Array(3 + payloadLen);
  frameWithoutCrc[0] = HUAWEI_MAGIC;
  frameWithoutCrc[1] = (payloadLen >> 8) & 0xff;
  frameWithoutCrc[2] = payloadLen & 0xff;
  frameWithoutCrc[3] = 0x00;
  frameWithoutCrc[4] = cmdBytes[0];
  frameWithoutCrc[5] = cmdBytes[1];

  let offset = 6;
  for (const [tag, bytes] of encodedParams) {
    frameWithoutCrc[offset++] = tag;
    frameWithoutCrc[offset++] = bytes.length;
    frameWithoutCrc.set(bytes, offset);
    offset += bytes.length;
  }

  const crc = crc16Xmodem(frameWithoutCrc);
  const full = new Uint8Array(frameWithoutCrc.length + 2);
  full.set(frameWithoutCrc, 0);
  full[full.length - 2] = (crc >> 8) & 0xff;
  full[full.length - 1] = crc & 0xff;
  return full;
}

/**
 * Builds a standard Huawei read request with empty TLV values for each requested tag.
 */
export function readRq(cmdHex: string, tags: number[] = []): Uint8Array {
  return encodeFrame(
    cmdHex,
    tags.map((t) => [t, new Uint8Array(0)]),
  );
}

/**
 * Decodes and validates a complete 0x5A frame including CRC-16/XMODEM.
 */
export function decodeFrame(frame: Uint8Array): HuaweiFrame {
  if (frame.length < 8) {
    throw new Error(`Frame too short (${frame.length} bytes)`);
  }
  if (frame[0] !== HUAWEI_MAGIC || frame[3] !== 0x00) {
    throw new Error('Invalid Huawei 0x5A header');
  }
  const payloadLen = (frame[1] << 8) | frame[2];
  const expectedTotal = 3 + payloadLen + 2;
  if (payloadLen < 3 || frame.length !== expectedTotal) {
    throw new Error(`Frame length mismatch: expected ${expectedTotal}, got ${frame.length}`);
  }

  const expectedCrc = (frame[frame.length - 2] << 8) | frame[frame.length - 1];
  const actualCrc = crc16Xmodem(frame.subarray(0, frame.length - 2));
  if (expectedCrc !== actualCrc) {
    throw new Error(
      `CRC16 mismatch: expected 0x${expectedCrc.toString(16).padStart(4, '0')}, got 0x${actualCrc
        .toString(16)
        .padStart(4, '0')}`,
    );
  }

  const cmd = bytesToHex(frame.subarray(4, 6)).toUpperCase();
  const params = new Map<number, Uint8Array>();
  let pos = 6;
  const tlvEnd = 3 + payloadLen;
  while (pos + 2 <= tlvEnd) {
    const tag = frame[pos];
    const len = frame[pos + 1];
    pos += 2;
    if (pos + len > tlvEnd) {
      params.set(tag, frame.slice(pos, tlvEnd));
      break;
    }
    params.set(tag, frame.slice(pos, pos + len));
    pos += len;
  }

  return { cmd, params, raw: frame.slice() };
}
