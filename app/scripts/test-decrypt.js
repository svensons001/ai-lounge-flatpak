#!/usr/bin/env node
// Unit-Test: OSCrypt-Roundtrips für v10/v11 (AES-128-CBC) und v12 (AES-256-GCM).
// Läuft mit plain Node (keine Electron-Abhängigkeit beim Require).
const crypto = require('node:crypto');
const assert = require('node:assert');
const { deriveKey, derivePortalKey, decryptValue } = require('../src/chrome-cookies');

const IV = Buffer.alloc(16, 0x20);
function sealCbc(value, key, domainHash = false) {
  const c = crypto.createCipheriv('aes-128-cbc', key, IV);
  let plain = Buffer.from(value, 'utf8');
  if (domainHash) plain = Buffer.concat([crypto.randomBytes(32), plain]);
  return Buffer.concat([Buffer.from('v11'), c.update(plain), c.final()]).toString('hex');
}
function sealGcm(value, key) {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, nonce);
  const ct = Buffer.concat([c.update(Buffer.from(value, 'utf8')), c.final()]);
  return Buffer.concat([Buffer.from('v12'), nonce, ct, c.getAuthTag()]).toString('hex');
}

const pw = 'dGVzdC1wYXNzd29yZA=='; // Base64-Text wie im Keyring
const cbcKey = deriveKey(pw);
const portalSecret = crypto.randomBytes(64);
const gcmKey = derivePortalKey(portalSecret);
const keys = { chrome: { cbc: cbcKey, gcm: gcmKey }, chromium: {} };

const cases = [
  ['user_session_value_abc123', false],
  ['x', false],
  ['a'.repeat(200), false],
  ['value-with-domain-hash', true],
];
for (const [value, dh] of cases) {
  const enc = sealCbc(value, cbcKey, dh);
  assert.strictEqual(decryptValue(enc, keys, 'chrome'), value, 'v11 CBC roundtrip' + (dh ? ' +domainhash' : ''));
}
// v12 GCM
for (const value of ['gh_session_xyz', 'kurz', 'b'.repeat(300)]) {
  assert.strictEqual(decryptValue(sealGcm(value, gcmKey), keys, 'chrome'), value, 'v12 GCM roundtrip');
}
// v10 peanuts-Fallback (ohne Keyring-Key)
{
  const key = deriveKey('peanuts');
  const c = crypto.createCipheriv('aes-128-cbc', key, IV);
  const enc = Buffer.concat([Buffer.from('v10'), c.update(Buffer.from('legacy')), c.final()]).toString('hex');
  assert.strictEqual(decryptValue(enc, { chrome: {} }, 'chrome'), 'legacy', 'v10 peanuts');
}
// Legacy unverschlüsselt
assert.strictEqual(decryptValue(Buffer.from('plain').toString('hex'), keys, 'chrome'), 'plain', 'legacy plaintext');
// Falscher Key muss fehlschlagen (v11)
{
  const wrong = { chrome: { cbc: deriveKey('falsch') } };
  assert.throws(() => decryptValue(sealCbc('geheim', cbcKey), wrong, 'chrome'), 'v11 falscher Key wirft');
}
// v12 mit falschem Key muss fehlschlagen (Auth-Tag)
{
  const wrong = { chrome: { gcm: derivePortalKey(crypto.randomBytes(64)) } };
  assert.throws(() => decryptValue(sealGcm('geheim', gcmKey), wrong, 'chrome'), 'v12 falscher Key wirft');
}
console.log('DECRYPT-TESTS OK (v11 CBC, v11+Domainhash, v12 GCM, v10 peanuts, legacy, Negativtests)');
