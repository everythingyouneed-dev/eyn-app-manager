/* Wat er met de catalogus kan gebeuren. Zonder netwerk of bestanden, zodat het te testen is (catalog.test.mjs). */

const VERSION = /^\d+\.\d+\.\d+$/;

export class Stop extends Error {}
const stop = (m) => { throw new Stop(m); };

export function find(catalog, id) {
  return catalog.apps.find((a) => a.id === id) ?? stop(`Unknown app: ${id}`);
}
const release = (app, version) => app.releases.find((r) => r.version === version) ?? stop(`${app.name} ${version} is not online.`);

export function checkVersion(v) { return VERSION.test(v) ? v : stop(`Not a valid version: ${v}`); }

/** Leeg = nu. Anders een tijdstip in de toekomst (of net voorbij), als milliseconden. */
export function when(text, now = Date.now()) {
  if (!text) return now;
  const at = Date.parse(text);
  if (Number.isNaN(at)) stop(`Not a valid time: ${text}`);
  if (at > now + 366 * 86_400_000) stop('A version can be planned at most a year ahead.');
  return Math.max(at, now);
}

/** Controleert wat er in de APK zit, voor hij online mag. */
export function checkApk(app, version, apk) {
  if (apk.package !== app.package && apk.package !== app.nextPackage) stop(`This is ${apk.package}, not ${app.nextPackage ?? app.package}.`);
  if (apk.version !== version) stop(`The APK says version ${apk.version}, not ${version}.`);
  if (app.releases.some((r) => r.version === version)) stop(`${app.name} ${version} is already online.`);
  const highest = Math.max(0, ...app.releases.map((r) => r.code));
  if (apk.code <= highest) stop(`versionCode ${apk.code} has to be higher than ${highest}, or Android will not install the update.`);
}

/** Android weigert een update met een andere sleutel. Dus: altijd dezelfde als de vorige keer. */
export function checkCert(app, cert) {
  if (app.cert && app.cert !== cert) stop(`${app.name} is signed with another key (${cert.slice(0, 8)}) than the earlier versions (${app.cert.slice(0, 8)}). People who have the app could not update.`);
}

/** De eerste versie met een nieuw app-adres (nextPackage in de catalogus). Android ziet dat als een andere app, dus de
 * versies met het oude adres gaan weg. Geeft die terug. */
export function movePackage(app, name) {
  if (name === app.package) return [];
  const old = app.releases;
  app.package = name;
  delete app.nextPackage;
  app.releases = [];
  return old;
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
