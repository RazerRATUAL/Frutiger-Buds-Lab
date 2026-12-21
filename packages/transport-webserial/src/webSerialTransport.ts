import type { Transport } from '@freebuds/protocol';

const HUAWEI_SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

interface SerialPortLike {
  readonly connected?: boolean;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  addEventListener?(type: string, listener: EventListener): void;
  removeEventListener?(type: string, listener: EventListener): void;
}

interface NavigatorSerial {
  requestPort(options?: { allowedBluetoothServiceClassIds?: string[] }): Promise<SerialPortLike>;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export class WebSerialTransport implements Transport {
  readonly name = 'Web Serial (Bluetooth SPP)';
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private connected = false;
  private dataListeners = new Set<(chunk: Uint8Array) => void>();
  private discListeners = new Set<(reason?: string) => void>();
  private readAbort = false;

  get isConnected(): boolean {
    return this.connected;
  }

  async connect(): Promise<void> {
    if (!isWebSerialSupported()) {
      throw new Error('Web Serial API requires desktop Chromium (Chrome / Edge 117+).');
    }

    const serial = (navigator as unknown as { serial: NavigatorSerial }).serial;
    const port = await serial.requestPort({
      allowedBluetoothServiceClassIds: [HUAWEI_SPP_UUID],
    });

    if ('connected' in port && port.connected === false) {
      throw new Error('Earbuds are paired but currently disconnected or out of range.');
    }

    await port.open({ baudRate: 115200 });
    this.port = port;
    this.connected = true;
    this.readAbort = false;

    if (port.writable) {
      this.writer = port.writable.getWriter();
    }

    port.addEventListener?.('disconnect', this.onPortDisconnect);
    void this.readLoop();
  }

  private onPortDisconnect = (): void => {
    this.handleDrop('Bluetooth serial port disconnected');
  };

  private handleDrop(reason?: string): void {
    if (!this.connected) return;
    this.connected = false;
    this.readAbort = true;
    for (const cb of this.discListeners) cb(reason);
  }

  private async readLoop(): Promise<void> {
    if (!this.port?.readable) return;
    this.reader = this.port.readable.getReader();
    try {
      while (!this.readAbort) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value && value.length > 0) {
          for (const cb of this.dataListeners) cb(value);
        }
      }
    } catch (err) {
      if (!this.readAbort) {
        this.handleDrop(err instanceof Error ? err.message : 'Read error');
      }
    } finally {
      try {
        this.reader.releaseLock();
      } catch {
        // ignore
      }
      this.reader = null;
    }
  }

  async disconnect(): Promise<void> {
    this.readAbort = true;
    this.connected = false;
    this.port?.removeEventListener?.('disconnect', this.onPortDisconnect);

    try {
      await this.reader?.cancel();
    } catch {
      // ignore
    }
    try {
      this.writer?.releaseLock();
    } catch {
      // ignore
    }
    this.writer = null;

    try {
      await this.port?.close();
    } catch {
      // ignore
    }
    this.port = null;
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.connected || !this.writer) {
      throw new Error('Web Serial port is not open');
    }
    await this.writer.write(data);
  }

  onData(cb: (chunk: Uint8Array) => void): () => void {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  onDisconnect(cb: (reason?: string) => void): () => void {
    this.discListeners.add(cb);
    return () => this.discListeners.delete(cb);
  }
}
