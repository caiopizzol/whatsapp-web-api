// api.test.js - Tests the real server over HTTP with whatsapp-web.js stubbed

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer } from './helpers/server.js';

const PHONE = '5511999887766';
let server;

before(async () => {
  server = await startServer();
});

after(() => server.stop());

test('checking a code that was never sent returns 410', async () => {
  const { status, body } = await server.request('POST', '/sessions/none/verify/check', {
    phone: PHONE,
    code: '123456',
  });

  assert.equal(status, 410);
  assert.equal(body.code, 'CODE_EXPIRED');
});

test('only the code that was sent is verified', async () => {
  const path = '/sessions/ready-verify/verify';
  await server.request('POST', '/sessions', { sessionId: 'ready-verify' });
  await server.waitForStatus('ready-verify', 'ready');

  const sent = await server.request('POST', `${path}/send`, { phone: PHONE });
  assert.equal(sent.status, 201);
  const [, code] = await server.waitForOutput(/verification code is: (\d{6})/);

  const wrong = await server.request('POST', `${path}/check`, { phone: PHONE, code: 'wrong' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.code, 'INVALID_CODE');

  const right = await server.request('POST', `${path}/check`, { phone: PHONE, code });
  assert.equal(right.status, 200);
  assert.equal(right.body.verified, true);
});

test('a missing session returns 404', async () => {
  const { status } = await server.request('GET', '/sessions/missing');
  assert.equal(status, 404);
});

test('a session that is not ready returns 503 for messages', async () => {
  await server.request('POST', '/sessions', { sessionId: 'not-ready' });

  const { status } = await server.request('POST', '/sessions/not-ready/messages', {
    to: PHONE,
    text: 'Hello',
  });
  assert.equal(status, 503);
});

test('creating a session returns 201 and deleting it returns an empty 204', async () => {
  const created = await server.request('POST', '/sessions', { sessionId: 'deleted' });
  assert.equal(created.status, 201);

  const deleted = await server.request('DELETE', '/sessions/deleted');
  assert.deepEqual(deleted, { status: 204, body: null });
});

test('a rejected session ID is not kept', async () => {
  const first = await server.request('POST', '/sessions', { sessionId: 'not.allowed' });
  const second = await server.request('POST', '/sessions', { sessionId: 'not.allowed' });

  assert.deepEqual(first, { status: 400, body: { error: 'Invalid clientId' } });
  assert.deepEqual(second, first);

  const { status } = await server.request('GET', '/sessions/not.allowed');
  assert.equal(status, 404);
});

test('deleting a session closes a browser that is still launching', async () => {
  await server.request('POST', '/sessions', { sessionId: 'slow-browser-deleted' });

  const { status } = await server.request('DELETE', '/sessions/slow-browser-deleted');
  assert.equal(status, 204);
  await server.waitForOutput(/opened slow-browser-deleted 1\n[^]*closed slow-browser-deleted 1\n/);
});

test('replacing a session closes a launching browser before it opens another', async () => {
  await server.request('POST', '/sessions', { sessionId: 'slow-browser-replaced' });

  const { status } = await server.request('PUT', '/sessions/slow-browser-replaced', {});
  assert.equal(status, 200);
  await server.waitForStatus('slow-browser-replaced', 'qr');

  const events = (await server.allOutput()).match(/(opened|closed) slow-browser-replaced \d/g);
  assert.deepEqual(events, [
    'opened slow-browser-replaced 1',
    'closed slow-browser-replaced 1',
    'opened slow-browser-replaced 2',
  ]);
});

test('a session whose browser failed to launch can be deleted', async () => {
  await server.request('POST', '/sessions', { sessionId: 'no-browser' });

  const { status } = await server.request('DELETE', '/sessions/no-browser');
  assert.equal(status, 204);
  assert.doesNotMatch(await server.allOutput(), /Error destroying session no-browser/);
});

test('a QR code can be requested again until it expires', async () => {
  await server.request('POST', '/sessions', { sessionId: 'qr' });

  const first = await server.request('GET', '/sessions/qr/qr');
  const second = await server.request('GET', '/sessions/qr/qr');

  assert.equal(first.status, 200);
  assert.equal(first.body.qr, 'stub-qr-1');
  assert.equal(second.status, 200);
  assert.equal(second.body.qr, first.body.qr);
  assert.equal(second.body.expires_at, first.body.expires_at);
});

test('requests after a QR expires share one new QR', async () => {
  await server.request('POST', '/sessions', { sessionId: 'expired-qr' });
  await server.waitForStatus('expired-qr', 'disconnected');

  const responses = await Promise.all([
    server.request('GET', '/sessions/expired-qr/qr'),
    server.request('GET', '/sessions/expired-qr/qr'),
  ]);

  assert.deepEqual(
    responses.map(({ status, body }) => [status, body.qr]),
    [
      [200, 'stub-qr-2'],
      [200, 'stub-qr-2'],
    ]
  );
});

test('deleting a session while it restarts does not open another browser', async () => {
  await server.request('POST', '/sessions', { sessionId: 'expired-qr-deleted' });
  await server.waitForStatus('expired-qr-deleted', 'disconnected');

  const [qr, deleted] = await Promise.all([
    server.request('GET', '/sessions/expired-qr-deleted/qr'),
    server.request('DELETE', '/sessions/expired-qr-deleted'),
  ]);

  assert.equal(deleted.status, 204);
  assert.equal(qr.body.qr, undefined);
  assert.doesNotMatch(await server.allOutput(), /opened expired-qr-deleted 2/);
});

test('a slow first QR returns 202 and is available on a later request', async () => {
  await server.request('POST', '/sessions', { sessionId: 'slow-qr' });

  const early = await server.request('GET', '/sessions/slow-qr/qr');
  assert.equal(early.status, 202);
  assert.equal(early.body.status, 'initializing');

  const later = await server.request('GET', '/sessions/slow-qr/qr');
  assert.equal(later.status, 200);
  assert.equal(later.body.qr, 'stub-qr-1');
});

test('a browser that fails to launch is reported', async () => {
  await server.request('POST', '/sessions', { sessionId: 'no-browser' });

  const qr = await server.request('GET', '/sessions/no-browser/qr');
  assert.deepEqual(qr, { status: 500, body: { error: 'Failed to launch the browser process' } });

  const session = await server.request('GET', '/sessions/no-browser');
  assert.equal(session.body.status, 'error');
  assert.equal(session.body.error, 'Failed to launch the browser process');
});

test('a QR code for a missing session returns 404', async () => {
  const { status } = await server.request('GET', '/sessions/missing/qr');
  assert.equal(status, 404);
});
