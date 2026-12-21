import { crc16Xmodem } from './crc16.js';
import { decodeFrame, HUAWEI_MAGIC, type HuaweiFrame } from './frame.js';

/**
 * Reassembles arbitrarily fragmented or coalesced RFCOMM byte chunks
 * into validated Huawei 0x5A frames.
 */
export class HuaweiStreamParser {
  private buffer: Uint8Array = new Uint8Array(0);

  push(chunk: Uint8Array): HuaweiFrame[] {
    if (chunk.length === 0) return [];

    const combined = new Uint8Array(this.buffer.length + chunk.length);
    combined.set(this.buffer, 0);
    combined.set(chunk, this.buffer.length);
    this.buffer = combined;

    const frames: HuaweiFrame[] = [];

    while (this.buffer.length > 0) {
      const magicIdx = this.buffer.indexOf(HUAWEI_MAGIC);
      if (magicIdx === -1) {
        this.buffer = new Uint8Array(0);
        break;
      }
      if (magicIdx > 0) {
        this.buffer = this.buffer.slice(magicIdx);
      }

      if (this.buffer.length < 6) {
        break; // Wait for header
      }

      if (this.buffer[3] !== 0x00) {
        this.buffer = this.buffer.slice(1);
        continue;
      }

      const payloadLen = (this.buffer[1] << 8) | this.buffer[2];
      if (payloadLen < 3 || payloadLen > 1024) {
        this.buffer = this.buffer.slice(1);
        continue;
      }

      const totalLen = 3 + payloadLen + 2;
      if (this.buffer.length < totalLen) {
        break; // Wait for remaining bytes
      }

      const candidate = this.buffer.subarray(0, totalLen);
      const expectedCrc = (candidate[totalLen - 2] << 8) | candidate[totalLen - 1];
      const actualCrc = crc16Xmodem(candidate.subarray(0, totalLen - 2));

      if (expectedCrc !== actualCrc) {
        this.buffer = this.buffer.slice(1);
        continue;
      }

      frames.push(decodeFrame(candidate));
      this.buffer = this.buffer.slice(totalLen);
    }

    return frames;
  }

  reset(): void {
    this.buffer = new Uint8Array(0);
  }
}
