// Ensure Node-like globals expected by Privy / Solana / EVM SDKs exist in browser builds
const g = globalThis as Record<string, unknown>;

if (typeof g.global === 'undefined') {
  g.global = globalThis;
}

if (typeof g.process === 'undefined') {
  g.process = { env: { NODE_ENV: import.meta.env.MODE || 'production' }, version: '', versions: {} };
} else {
  const proc = g.process as Record<string, unknown>;
  if (!proc.env) proc.env = {};
}

if (typeof g.Buffer === 'undefined') {
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();

  class BrowserBuffer extends Uint8Array {
    static isBuffer(obj: unknown): obj is Uint8Array {
      return obj instanceof BrowserBuffer || obj instanceof Uint8Array;
    }

    static alloc(size: number, fill = 0): BrowserBuffer {
      const buf = new BrowserBuffer(Math.max(0, size | 0));
      if (fill !== 0) buf.fill(fill);
      return buf;
    }

    static allocUnsafe(size: number): BrowserBuffer {
      return new BrowserBuffer(Math.max(0, size | 0));
    }

    static byteLength(input: string | ArrayBufferView | ArrayBuffer, encoding = 'utf8'): number {
      if (typeof input !== 'string') return input.byteLength;
      return BrowserBuffer.from(input, encoding).byteLength;
    }

    static concat(list: Uint8Array[], totalLength?: number): BrowserBuffer {
      const len =
        typeof totalLength === 'number'
          ? totalLength
          : list.reduce((sum, item) => sum + item.byteLength, 0);
      const out = new BrowserBuffer(len);
      let offset = 0;
      for (const item of list) {
        if (offset >= len) break;
        const slice = item.subarray(0, len - offset);
        out.set(slice, offset);
        offset += slice.byteLength;
      }
      return out;
    }

    static from(
      value: string | ArrayBuffer | ArrayBufferView | ArrayLike<number>,
      encodingOrOffset?: string | number,
      length?: number,
    ): BrowserBuffer {
      if (typeof value === 'string') {
        const enc = typeof encodingOrOffset === 'string' ? encodingOrOffset.toLowerCase() : 'utf8';
        if (enc === 'hex') {
          const clean = value.replace(/^0x/, '');
          const bytes = new BrowserBuffer(Math.floor(clean.length / 2));
          for (let i = 0; i < bytes.length; i++) {
            bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
          }
          return bytes;
        }
        if (enc === 'base64') {
          const bin = atob(value);
          const bytes = new BrowserBuffer(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return bytes;
        }
        const encoded = textEncoder.encode(value);
        return new BrowserBuffer(encoded);
      }
      if (value instanceof ArrayBuffer) {
        const start = typeof encodingOrOffset === 'number' ? encodingOrOffset : 0;
        const view = typeof length === 'number' ? new Uint8Array(value, start, length) : new Uint8Array(value, start);
        return new BrowserBuffer(view);
      }
      if (ArrayBuffer.isView(value)) {
        return new BrowserBuffer(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
      }
      return new BrowserBuffer(Array.from(value));
    }

    override toString(encoding = 'utf8', start = 0, end = this.length): string {
      const slice = this.subarray(start, end);
      const enc = encoding.toLowerCase();
      if (enc === 'hex') {
        let hex = '';
        for (let i = 0; i < slice.length; i++) {
          hex += slice[i].toString(16).padStart(2, '0');
        }
        return hex;
      }
      if (enc === 'base64') {
        let bin = '';
        for (let i = 0; i < slice.length; i++) {
          bin += String.fromCharCode(slice[i]);
        }
        return btoa(bin);
      }
      return textDecoder.decode(slice);
    }
  }

  g.Buffer = BrowserBuffer;
}
