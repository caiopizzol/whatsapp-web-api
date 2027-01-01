// whatsapp-stub.js - Stands in for whatsapp-web.js so tests need no browser or WhatsApp account.
// The session ID picks the behavior: "ready*" authenticates, "slow-qr" shows its QR after 11 seconds,
// "no-browser" fails to launch, and any other ID shows a QR at once.

import { EventEmitter } from 'events';
import { mkdirSync } from 'fs';
import { join } from 'path';

class LocalAuth {
  constructor({ clientId, dataPath }) {
    this.clientId = clientId;
    this.userDataDir = join(dataPath, `session-${clientId}`);
  }
}

class Client extends EventEmitter {
  constructor({ authStrategy }) {
    super();
    this.auth = authStrategy;
  }

  async initialize() {
    mkdirSync(this.auth.userDataDir, { recursive: true });
    if (this.auth.clientId === 'no-browser') {
      throw new Error('Failed to launch the browser process');
    }
    this.timer = setTimeout(() => this.start(), this.auth.clientId === 'slow-qr' ? 11000 : 50);
  }

  start() {
    if (this.auth.clientId.startsWith('ready')) {
      this.info = { pushname: 'Stub' };
      this.emit('authenticated');
      this.emit('ready');
    } else {
      this.emit('qr', 'stub-qr-1');
    }
  }

  async sendMessage(chatId, content) {
    console.log(`[stub] message ${JSON.stringify({ chatId, content })}`);
    return { id: { _serialized: 'stub-message' } };
  }

  async destroy() {
    clearTimeout(this.timer);
  }
}

class MessageMedia {}

export default { Client, LocalAuth, MessageMedia };
