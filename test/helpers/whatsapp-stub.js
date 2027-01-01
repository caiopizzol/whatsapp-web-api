// whatsapp-stub.js - Stands in for whatsapp-web.js so tests need no browser or WhatsApp account.
// The session ID picks the behavior: IDs starting with "ready" authenticate, all others show a QR.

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
    this.timer = setTimeout(() => this.start(), 50);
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
