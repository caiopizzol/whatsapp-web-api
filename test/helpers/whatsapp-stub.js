// whatsapp-stub.js - Stands in for whatsapp-web.js so tests need no browser or WhatsApp account.
// The session ID picks the behavior: "ready*" authenticates, "slow-qr" shows its QR after 11 seconds,
// "expired-qr*" disconnects its first client as an unscanned QR does, "no-browser" fails to launch,
// and any other valid ID shows a QR at once. An invalid ID is rejected, as the library does.

import { EventEmitter } from 'events';
import { mkdirSync } from 'fs';
import { join } from 'path';

const clientCounts = new Map();

class LocalAuth {
  constructor({ clientId, dataPath }) {
    if (!/^[-_\w]+$/.test(clientId)) {
      throw new Error('Invalid clientId');
    }
    this.clientId = clientId;
    this.userDataDir = join(dataPath, `session-${clientId}`);
  }
}

class Client extends EventEmitter {
  constructor({ authStrategy }) {
    super();
    this.auth = authStrategy;
    this.number = (clientCounts.get(authStrategy.clientId) || 0) + 1;
    clientCounts.set(authStrategy.clientId, this.number);
  }

  async initialize() {
    mkdirSync(this.auth.userDataDir, { recursive: true });
    if (this.auth.clientId === 'no-browser') {
      throw new Error('Failed to launch the browser process');
    }
    // "slow-browser*" takes 500 ms to launch. Until then there is no browser to close, as in the library.
    if (this.auth.clientId.startsWith('slow-browser')) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const browser = `${this.auth.clientId} ${this.number}`;
    console.log(`[stub] opened ${browser}`);
    this.pupBrowser = { close: () => console.log(`[stub] closed ${browser}`) };
    this.timer = setTimeout(() => this.start(), this.auth.clientId === 'slow-qr' ? 11000 : 50);
  }

  start() {
    if (this.auth.clientId.startsWith('ready')) {
      this.info = { pushname: 'Stub' };
      this.emit('authenticated');
      this.emit('ready');
    } else {
      this.emit('qr', `stub-qr-${this.number}`);
      if (this.auth.clientId.startsWith('expired-qr') && this.number === 1) {
        this.emit('disconnected', 'Max qrcode retries reached');
      }
    }
  }

  async sendMessage(chatId, content) {
    console.log(`[stub] message ${JSON.stringify({ chatId, content })}`);
    return { id: { _serialized: 'stub-message' } };
  }

  async destroy() {
    clearTimeout(this.timer);
    await new Promise((resolve) => setTimeout(resolve, 100)); // Closing a browser takes time
    this.pupBrowser.close();
  }
}

class MessageMedia {}

export default { Client, LocalAuth, MessageMedia };
