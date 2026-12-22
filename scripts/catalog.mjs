/* Wat er met de catalogus kan gebeuren. Zonder netwerk of bestanden, zodat het te testen is (catalog.test.mjs). */

const VERSION = /^\d+\.\d+\.\d+$/;

export class Stop extends Error {}
const stop = (m) => { throw new Stop(m); };

export function find(catalog, id) {
  return catalog.apps.find((a) => a.id === id) ?? stop(`Onbekende app: ${id}`);
}
const release = (app, version) => app.releases.find((r) => r.version === version) ?? stop(`${app.name} ${version} staat niet online.`);

export function checkVersion(v) { return VERSION.test(v) ? v : stop(`Geen geldige versie: ${v}`); }

/** Leeg = nu. Anders een tijdstip in de toekomst (of net voorbij), als milliseconden. */
export function when(text, now = Date.now()) {
  if (!text) return now;
  const at = Date.parse(text);
  if (Number.isNaN(at)) stop(`Geen geldig tijdstip: ${text}`);
  if (at > now + 366 * 86_400_000) stop('Een versie kan hooguit een jaar vooruit klaargezet worden.');
  return Math.max(at, now);
}

/** Controleert wat er in de APK zit, voor hij online mag. */
export function checkApk(app, version, apk) {
  if (apk.package !== app.package) stop(`Dit is ${apk.package}, geen ${app.package}.`);
  if (apk.version !== version) stop(`In de APK staat versie ${apk.version}, niet ${version}.`);
  if (app.releases.some((r) => r.version === version)) stop(`${app.name} ${version} staat al online.`);
  const highest = Math.max(0, ...app.releases.map((r) => r.code));
  if (apk.code <= highest) stop(`versionCode ${apk.code} moet hoger zijn dan ${highest}, anders installeert Android de update niet.`);
}

/** Android weigert een update met een andere sleutel. Dus: altijd dezelfde als de vorige keer. */
export function checkCert(app, cert) {
  if (app.cert && app.cert !== cert) stop(`${app.name} is ondertekend met een andere sleutel (${cert.slice(0, 8)}) dan de vorige versies (${app.cert.slice(0, 8)}). Wie de app al heeft, kan dan niet bijwerken.`);
}

export function publish(app, r) {
  app.releases.unshift(r);
  app.releases.sort((a, b) => b.code - a.code);
}
export function withdraw(app, version) {
  const r = release(app, version);
  app.releases = app.releases.filter((x) => x !== r);
  return r;
}
export function reschedule(app, version, from) { release(app, version).from = from; }
export function setNotes(app, version, notes) { release(app, version).notes = notes; }
/** Verplicht: wie een oudere versie heeft, moet eerst bijwerken. De apps lezen dit zelf uit de catalogus. */
export function force(app, version, on) {
  const r = release(app, version);
  if (on) r.forced = true; else delete r.forced;
}
