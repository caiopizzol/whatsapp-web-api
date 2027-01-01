// Example client for WhatsApp Web API

const API_URL = process.env.API_URL || 'http://localhost:3000';
const API_TOKEN = process.env.API_TOKEN || 'your-secret-token-here';

class WhatsAppClient {
  constructor(apiUrl, apiToken) {
    this.apiUrl = apiUrl;
    this.apiToken = apiToken;
  }

  async request(method, path, body = null) {
    const options = {
      method,
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json',
      },
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${this.apiUrl}${path}`, options);

    if (response.status === 204) {
      return { success: true };
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  }

  // Session methods
  async createSession(sessionId = null) {
    return this.request('POST', '/sessions', sessionId ? { sessionId } : {});
  }

  async getSession(sessionId) {
    return this.request('GET', `/sessions/${sessionId}`);
  }

  async getQR(sessionId) {
    return this.request('GET', `/sessions/${sessionId}/qr`);
  }

  async replaceSession(sessionId, preserveState = false) {
    return this.request('PUT', `/sessions/${sessionId}`, { preserveState });
  }

  async deleteSession(sessionId) {
    return this.request('DELETE', `/sessions/${sessionId}`);
  }

  // Send message (text or media) - unified method
  async sendMessage(sessionId, toOrParams, text) {
    // Handle both old API (3 params) and new API (2 params with object)
    if (typeof toOrParams === 'string') {
      // Old API: sendMessage(sessionId, to, text)
      return this.request('POST', `/sessions/${sessionId}/messages`, { to: toOrParams, text });
    } else {
      // New unified API: sendMessage(sessionId, { to, text, media, options })
      return this.request('POST', `/sessions/${sessionId}/messages`, toOrParams);
    }
  }

  // Health
  async health() {
    return this.request('GET', '/health');
  }
}

// Usage example
async function main() {
  const client = new WhatsAppClient(API_URL, API_TOKEN);

  try {
    // 1. Create session with fixed ID (matches whatsapp-login example)
    const sessionId = 'your-session-id-here';
    console.log('Creating session...');
    await client.createSession(sessionId);
    console.log(`Using session: ${sessionId}`);

    // 2. Show each QR code until one is scanned
    console.log('Waiting for a QR code...');
    let shownQR = null;
    let session = await client.getQR(sessionId);

    while (session.status !== 'ready') {
      if (session.status === 'qr' && session.qr !== shownQR) {
        shownQR = session.qr;
        console.log('Scan this QR code:');
        console.log(session.qr);
        console.log(`Expires in ${session.expires_in} seconds`);

        // Display QR in terminal (install qrcode-terminal: npm install qrcode-terminal)
        try {
          // eslint-disable-next-line no-await-in-loop
          const qrcode = await import('qrcode-terminal');
          qrcode.default.generate(session.qr, { small: true });
        } catch {
          console.log('QR Code available - use a QR scanner to display it');
        }
      }

      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 5000));
      // eslint-disable-next-line no-await-in-loop
      session = await client.getQR(sessionId);
    }
    console.log('Authenticated!', session.info);

    // 3. Send message
    console.log('Sending message...');
    const result = await client.sendMessage(
      sessionId,
      '5511999887766',
      'Hello from WhatsApp HTTP!'
    );
    console.log('Message sent:', result);
  } catch (error) {
    console.error('Error:', error.message);
  }
}

// Export for ES modules
export { WhatsAppClient };

// Run if called directly (for Node.js)
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
