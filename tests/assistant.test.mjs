import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// DATA_DIR temporaneo PRIMA di importare le rotte (db.js crea la cartella all'import).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-assistant-test-'));
process.env.ASSISTANT_TIMEOUT_MS = '1000';
const { runAssistant, isModelError, PROVIDERS } = await import('../server/src/assistant/assistantRoutes.js');

const msgs = [{ role: 'user', content: 'ciao' }];
const okJson = text => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: text } }] }) });
const errJson = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
const bodyOf = opts => JSON.parse(opts.body);

let calls;
beforeEach(() => { calls = []; });

function stubFetch(handler) {
  globalThis.fetch = async (url, opts) => { calls.push({ url, model: bodyOf(opts).model }); return handler(url, opts, calls.length); };
}

test('successo: risposta del provider restituita', async () => {
  stubFetch(() => okJson('Ciao!'));
  const r = await runAssistant(['groq'], { groq: { apiKey: 'k' } }, 'sys', msgs);
  assert.equal(r.data.content[0].text, 'Ciao!');
  assert.equal(calls.length, 1);
});

test('default OpenRouter è openrouter/free (router gratuito stabile)', () => {
  assert.equal(PROVIDERS.openrouter.model, 'openrouter/free');
});

test('404 modello salvato: riprova col default dello stesso provider', async () => {
  stubFetch((url, opts, n) => n === 1 ? errJson(404, 'No endpoints found for model') : okJson('ok col default'));
  const r = await runAssistant(['openrouter'], { openrouter: { apiKey: 'k', model: 'vecchio/modello:free' } }, 'sys', msgs);
  assert.equal(r.data.content[0].text, 'ok col default');
  assert.deepEqual(calls.map(c => c.model), ['vecchio/modello:free', 'openrouter/free']);
});

test('400 modello inesistente riconosciuto, 400 generico no', () => {
  assert.equal(isModelError({ status: 400, msg: 'model not found' }), true);
  assert.equal(isModelError({ status: 404, msg: '' }), true);
  assert.equal(isModelError({ status: 400, msg: 'bad request' }), false);
  assert.equal(isModelError({ status: 401, msg: 'model' }), false);
});

test('401 chiave invalida: messaggio chiave, niente retry modello', async () => {
  stubFetch(() => errJson(401, 'Invalid API key'));
  const r = await runAssistant(['gemini'], { gemini: { apiKey: 'sbagliata' } }, 'sys', msgs);
  assert.match(r.error, /chiave.*non è valida/i);
  assert.equal(calls.length, 1);
});

test('429 sul primo provider: passa al successivo', async () => {
  stubFetch((url, opts, n) => n === 1 ? errJson(429, 'rate limited') : okJson('dal secondo'));
  const r = await runAssistant(['gemini', 'groq'], { gemini: { apiKey: 'a' }, groq: { apiKey: 'b' } }, 'sys', msgs);
  assert.equal(r.data.content[0].text, 'dal secondo');
  assert.equal(calls.length, 2);
});

test('429 ovunque: messaggio limite gratuito', async () => {
  stubFetch(() => errJson(429, 'quota'));
  const r = await runAssistant(['groq'], { groq: { apiKey: 'k' } }, 'sys', msgs);
  assert.match(r.error, /limite gratuito/i);
});

test('timeout provider: messaggio timeout distinto', async () => {
  process.env.ASSISTANT_TIMEOUT_MS = '1000';
  globalThis.fetch = (url, opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const r = await runAssistant(['groq'], { groq: { apiKey: 'k' } }, 'sys', msgs);
  assert.match(r.error, /timeout/i);
});

test('rete giù: messaggio non raggiungibile con dettaglio', async () => {
  globalThis.fetch = async () => { throw new Error('fetch failed'); };
  const r = await runAssistant(['groq'], { groq: { apiKey: 'k' } }, 'sys', msgs);
  assert.match(r.error, /Non riesco a raggiungere/i);
});

test('modello default 404: messaggio modello non disponibile', async () => {
  stubFetch(() => errJson(404, 'No endpoints found'));
  const r = await runAssistant(['openrouter'], { openrouter: { apiKey: 'k' } }, 'sys', msgs);
  assert.match(r.error, /modello.*non è più disponibile/i);
  assert.equal(calls.length, 1);
});
