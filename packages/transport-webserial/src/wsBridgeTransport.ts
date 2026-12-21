import type { Transport } from '@freebuds/protocol';

export class WsBridgeTransport implements Transport {
  readonly name = 'Local RFCOMM Bridge';
  private url: string;
  private ws: WebSocket | null = null;
  private connected = false;
  private dataListeners = new Set<(chunk: Uint8Array) => void>();
  private discListeners = new Set<(reason?: string) => void>();

  constructor(url = 'ws://127.0.0.1:17420') {
    this.url = url;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      ws.binaryType = 'arraybuffer';

      let settled = false;

      ws.onopen = () => {
        settled = true;
        this.ws = ws;
        this.connected = true;
        resolve();
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(
            new Error(
              `Could not reach RFCOMM bridge at ${this.url}. Start it with: npm run bridge`,
            ),
          );
        }
      };

      ws.onclose = (ev) => {
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        if (!settled) {
          settled = true;
          reject(new Error(ev.reason || 'RFCOMM bridge closed connection'));
        } else if (wasConnected) {
          for (const cb of this.discListeners) cb(ev.reason || 'Bridge disconnected');
        }
      };

      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          const bytes = new Uint8Array(ev.data);
          for (const cb of this.dataListeners) cb(bytes);
        }
      };
    });
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Bridge WebSocket is not connected');
    }
    this.ws.send(data);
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
