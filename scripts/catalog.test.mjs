import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { checkApk, checkCert, checkVersion, find, force, publish, reschedule, Stop, when, withdraw } from './catalog.mjs';
import { decrypt, encrypt } from './private.mjs';

const real = JSON.parse(readFileSync(new URL('../catalog/catalog.json', import.meta.url), 'utf8'));
const app = () => ({ id: 'x', name: 'X', package: 'a.b', cert: '', releases: [{ version: '1.0.0', code: 10000, from: 1 }] });
const apk = (o = {}) => ({ package: 'a.b', version: '1.1.0', code: 10100, ...o });

test('de catalogus klopt', () => {
  assert.equal(real.format, 1);
  assert.equal(new Set(real.apps.map((a) => a.package)).size, real.apps.length);
  for (const a of real.apps) {
    assert.ok(existsSync(new URL(`../catalog/${a.icon}`, import.meta.url)), a.icon);
    assert.ok(a.asset ? new RegExp(a.asset) : a.artifact, a.id);
    assert.ok(['eyn', 'flows', 'keep'].includes(a.sign));
    for (const l of ['nl', 'en', 'es', 'fr', 'pt']) assert.ok(a.text[l].short && a.text[l].long, `${a.id} ${l}`);
    // Een privé-app heeft nergens een gewoon adres staan, een andere app overal.
    for (const r of a.releases) assert.ok(a.private ? r.lock && !r.file.url : !r.lock && r.file.url.startsWith('https://'), `${a.id} ${r.version}`);
    assert.deepEqual(a.releases.map((r) => r.code), a.releases.map((r) => r.code).sort((x, y) => y - x));
  }
});
test('alleen een juiste APK mag online', () => {
  checkApk(app(), '1.1.0', apk());
  for (const bad of [{ package: 'c.d' }, { version: '1.0.9' }, { code: 10000 }]) assert.throws(() => checkApk(app(), '1.1.0', apk(bad)), Stop);
  assert.throws(() => checkApk(app(), '1.0.0', apk({ version: '1.0.0' })), /al online/);
});
test('de sleutel blijft dezelfde', () => {
  checkCert(app(), 'aa'); checkCert({ ...app(), cert: 'aa' }, 'aa');
  assert.throws(() => checkCert({ ...app(), cert: 'aa' }, 'bb'), Stop);
});
test('online zetten, verschuiven en intrekken', () => {
  const a = app();
  publish(a, { version: '1.1.0', code: 10100, from: 5 });
  assert.equal(a.releases[0].version, '1.1.0');
  reschedule(a, '1.1.0', 9); assert.equal(a.releases[0].from, 9);
  force(a, '1.1.0', true); assert.equal(a.releases[0].forced, true);
  force(a, '1.1.0', false); assert.ok(!('forced' in a.releases[0]));
  assert.throws(() => force(a, '9.9.9', true), Stop);
  withdraw(a, '1.1.0'); assert.equal(a.releases.length, 1);
  assert.throws(() => withdraw(a, '1.1.0'), Stop);
  assert.throws(() => find({ apps: [] }, 'x'), Stop);
});
test('versleutelen', () => {
  const apk = Buffer.from('PK een apk '.repeat(9999)), a = encrypt(apk), b = encrypt(apk);
  assert.notEqual(a.key, b.key); assert.ok(!a.data.includes('een apk')); assert.equal(a.data.length, apk.length + 16);
  assert.ok(decrypt(a.data, a.key).equals(apk)); assert.ok(!decrypt(a.data, b.key).equals(apk));
});
test('tijdstip en versie', () => {
  assert.equal(when('', 100), 100);
  assert.equal(when('2026-01-02T00:00:00Z', Date.parse('2026-01-01T00:00:00Z')), Date.parse('2026-01-02T00:00:00Z'));
  assert.equal(when('2020-01-01T00:00:00Z', 1e12 * 2), 2e12);
  assert.throws(() => when('morgen'), Stop); assert.throws(() => when('2099-01-01'), Stop);
  assert.equal(checkVersion('1.2.3'), '1.2.3'); assert.throws(() => checkVersion('1.2;rm'), Stop);
});
