// server.js - Starts the real server on a free port with the whatsapp-web.js stub

import { spawn } from 'child_process';
import { once } from 'events';
import { mkdtemp, rm } from 'fs/promises';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const AUTH_TOKEN = 'test-token';
const registerStub = new URL('./register-stub.js', import.meta.url).href;
const serverPath = fileURLToPath(new URL('../../src/server.js', import.meta.url));

async function getFreePort() {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

export async function startServer() {
  const port = await getFreePort();
  const url = `http://localhost:${port}`;
  const authDir = await mkdtemp(join(tmpdir(), 'whatsapp-web-api-'));
  const child = spawn(process.execPath, ['--import', registerStub, serverPath], {
    env: { ...process.env, PORT: String(port), AUTH_TOKEN, AUTH_DIR: authDir },
  });

  let output = '';
  let marks = 0;
  await new Promise((resolve, reject) => {
    const collect = (chunk) => {
      output += chunk;
      if (output.includes('running on')) {
        resolve();
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.once('exit', () => reject(new Error(`Server did not start:\n${output}`)));
  });

  return {
    url,
    authDir,
    token: AUTH_TOKEN,
    output: () => output,

    async request(method, path, body) {
      const response = await fetch(`${url}${path}`, {
        method,
        headers: { Authorization: `Bearer ${AUTH_TOKEN}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    },

    async waitForStatus(sessionId, status) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const { body } = await this.request('GET', `/sessions/${sessionId}`);
        if (body.status === status) {
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Session ${sessionId} never became ${status}`);
    },

    // The server's output can arrive after the response it belongs to
    async waitForOutput(pattern) {
      for (let attempt = 0; attempt < 100; attempt++) {
        const match = output.match(pattern);
        if (match) {
          return match;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`The server never logged ${pattern}`);
    },

    // Everything logged so far, for checking that something was not logged
    async allOutput() {
      marks++;
      child.kill('SIGUSR2');
      await this.waitForOutput(new RegExp(`mark ${marks}\\n[^]*mark ${marks}\\n`));
      return output;
    },

    async stop() {
      child.kill('SIGKILL');
      await once(child, 'exit');
      await rm(authDir, { recursive: true, force: true });
    },
  };
}
