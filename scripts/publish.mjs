/* Draait in .github/workflows/publish.yml. Wijzigt catalog/catalog.json en de releases van deze repo.
 *
 *   publish     haalt de APK uit de (privé) repo van de app, controleert en ondertekent hem, en zet hem online
 *   reschedule  andere datum voor een versie
 *   withdraw    een versie weghalen (de release op GitHub wordt een concept)
 *   force, unforce  een versie verplicht maken of niet meer
 *   private, unprivate  een app alleen met een downloadcode geven (zie private.mjs), of weer aan iedereen
 *   hide, show  een hele app verbergen of tonen
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkApk, checkCert, checkVersion, find, force, publish, reschedule, Stop, when, withdraw } from './catalog.mjs';
import { blindName, encrypt, tell } from './private.mjs';

const { ACTION, APP, VERSION = '', FROM = '', NOTES = '', FORCED = '', GITHUB_REPOSITORY, GH_TOKEN, SOURCE_TOKEN, SIGNING_KEY, PHONE_FLOWS_KEY, KEY_PASSWORD, KEY_ALIAS, ANDROID_HOME, GITHUB_STEP_SUMMARY } = process.env;
const FILE = 'catalog/catalog.json';
/** Phone Flows 1.0.x is ondertekend met een oudere sleutel. Met een andere kunnen gebruikers niet bijwerken. */
const FLOWS_CERT = /^695557bf[0-9a-f]{48}6366c770$/;

const run = (cmd, args, env = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64e6, env: { ...process.env, ...env } });
const gh = (...args) => run('gh', args);
const tools = () => {
  const dir = join(ANDROID_HOME, 'build-tools');
  const last = readdirSync(dir).filter((d) => /^\d+\.\d+\.\d+$/.test(d)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
  return (name) => join(dir, last, name);
};

/** De APK van deze versie, uit een release van de app of (voor de App Manager zelf) uit de laatste build. */
function fetchApk(app, version, dir) {
  const own = app.repo === GITHUB_REPOSITORY;
  if (!own && app.sign !== 'keep' && !SOURCE_TOKEN) throw new Stop('Het geheim SOURCE_TOKEN ontbreekt: daarmee mag deze repo de privé-repo\'s lezen. Zie docs/publiceren.md.');
  const env = { GH_TOKEN: own ? GH_TOKEN : SOURCE_TOKEN || GH_TOKEN };
  try {
    if (app.asset) {
      const names = JSON.parse(run('gh', ['release', 'view', `v${version}`, '-R', app.repo, '--json', 'assets'], env)).assets.map((a) => a.name);
      const name = names.find((n) => new RegExp(app.asset).test(n));
      if (!name) throw new Stop(`In release v${version} van ${app.repo} zit geen APK.`);
      run('gh', ['release', 'download', `v${version}`, '-R', app.repo, '-p', name, '-D', dir], env);
    } else {
      const name = app.artifact.replace('{version}', version);
      const { artifacts } = JSON.parse(run('gh', ['api', `repos/${app.repo}/actions/artifacts?name=${name}`], env));
      const a = artifacts.find((x) => !x.expired && x.workflow_run.head_branch === 'main');
      if (!a) throw new Stop(`Er is geen build van ${app.name} ${version}. Start de workflow Build.`);
      run('gh', ['run', 'download', String(a.workflow_run.id), '-R', app.repo, '-n', name, '-D', dir], env);
    }
  } catch (e) {
    if (e instanceof Stop) throw e;
    throw new Stop(`${app.name} ${version} ophalen uit ${app.repo} lukte niet. Bestaat die versie, en mag SOURCE_TOKEN deze repo lezen?\n${e.stderr ?? e.message}`);
  }
  return join(dir, readdirSync(dir).find((f) => f.endsWith('.apk')));
}

function inspect(tool, apk) {
  const text = run(tool('aapt2'), ['dump', 'badging', apk]);
  const [, name, code, version] = /^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m.exec(text);
  return { package: name, code: Number(code), version, minSdk: Number(/^(?:min)?[sS]dkVersion:'(\d+)'/m.exec(text)?.[1] ?? 0) };
}
function certOf(tool, apk) {
  const text = run(tool('apksigner'), ['verify', '--print-certs', apk]);
  return { sha: /certificate SHA-256 digest: ([0-9a-f]{64})/.exec(text)[1], debug: /CN=Android Debug/.test(text) };
}

/** 'eyn': de sleutel van onze apps (SIGNING_KEY). 'flows': de oudere van Phone Flows (PHONE_FLOWS_KEY). */
function sign(tool, apk, dir, which) {
  const flows = which === 'flows', secret = flows ? PHONE_FLOWS_KEY : SIGNING_KEY;
  if (!secret) throw new Stop(`Het geheim ${flows ? 'PHONE_FLOWS_KEY' : 'SIGNING_KEY'} ontbreekt: zonder die sleutel kan de app niet ondertekend worden. Zie docs/publiceren.md.`);
  const key = join(dir, 'key.jks'), out = join(dir, 'signed.apk'), alias = (!flows && KEY_ALIAS) || 'androiddebugkey', pass = (!flows && KEY_PASSWORD) || 'android';
  writeFileSync(key, Buffer.from(secret, 'base64'), { mode: 0o600 });
  try {
    run(tool('apksigner'), ['sign', '--ks', key, '--ks-key-alias', alias, '--ks-pass', 'env:KS_PASS', '--key-pass', 'env:KS_PASS', '--out', out, apk], { KS_PASS: pass });
  } catch (e) { throw new Stop(`Ondertekenen lukte niet. Klopt het geheim met de sleutel?\n${e.stderr ?? e.message}`); }
  return out;
}

const publicUrl = (tag, name) => `https://github.com/${GITHUB_REPOSITORY}/releases/download/${tag}/${name}`;

/** Zet een versleutelde kopie van de APK online en meldt de sleutel. Geeft de naam van die release terug. */
async function lock(app, tag, apk, dir) {
  const { key, data } = encrypt(readFileSync(apk)), at = `p-${blindName()}`, name = `${blindName()}.bin`, file = join(dir, name);
  console.log(`::add-mask::${key}`);
  writeFileSync(file, data);
  gh('release', 'create', at, file, '--title', 'Privé', '--notes', 'Versleuteld bestand.', '--latest=false');
  try { await tell('register', { app: app.id, tag, url: publicUrl(at, name), key }); } catch (e) {
    unlock({ lock: at });
    throw new Stop(`De sleutel bewaren lukte niet, dus er is niets veranderd. ${e.message}`);
  }
  return at;
}
const unlock = (r) => gh('release', 'delete', r.lock, '--yes', '--cleanup-tag');

/** Alle versies van een app achter een code. De gewone releases worden concepten: die ziet alleen de eigenaar. */
async function makePrivate(app) {
  if (app.id === 'manager') throw new Stop('De App Manager zelf kan niet privé zijn: daarin vul je de code in.');
  if (app.private) throw new Stop(`${app.name} is al privé.`);
  const dir = mkdtempSync(join(tmpdir(), 'lock-')), locks = [];
  try {
    for (const r of app.releases) {
      gh('release', 'download', r.tag, '-p', r.file.name, '-D', join(dir, r.tag));
      locks.push([r, await lock(app, r.tag, join(dir, r.tag, r.file.name), dir)]);
    }
  } catch (e) {
    for (const [, at] of locks) unlock({ lock: at });
    throw e;
  }
  // Pas als elke versleutelde kopie er staat, gaan de gewone bestanden weg.
  for (const [r, at] of locks) { gh('release', 'edit', r.tag, '--draft'); r.lock = at; r.file.url = ''; }
  app.private = true;
}
async function makePublic(app) {
  if (!app.private) throw new Stop(`${app.name} is al voor iedereen.`);
  for (const r of app.releases) {
    gh('release', 'edit', r.tag, '--draft=false', '--latest=false');
    r.file.url = publicUrl(r.tag, r.file.name);
  }
  for (const r of app.releases) { unlock(r); delete r.lock; await tell('forget', { tag: r.tag }); }
  delete app.private;
}

async function online(app, version) {
  const dir = mkdtempSync(join(tmpdir(), 'apk-')), work = mkdtempSync(join(tmpdir(), 'sign-')), tool = tools();
  let apk = fetchApk(app, version, dir);
  const info = inspect(tool, apk);
  checkApk(app, version, info);
  if (app.sign !== 'keep') apk = sign(tool, apk, work, app.sign);
  const cert = certOf(tool, apk);
  if (app.sign === 'flows' && !FLOWS_CERT.test(cert.sha)) throw new Stop(`Dit is niet de sleutel waarmee Phone Flows 1.0 ondertekend is (${cert.sha.slice(0, 8)} in plaats van 695557bf). Zet ~/eyn-release.jks in PHONE_FLOWS_KEY.`);
  if (app.sign === 'keep' && cert.debug) throw new Stop('Deze APK heeft een tijdelijke testsleutel. Onderteken hem eerst in zijn eigen repo.');
  checkCert(app, cert.sha);

  const name = `${app.name.replaceAll(' ', '-')}-${version}.apk`, tag = `${app.id}-v${version}`, file = join(work, name);
  renameSync(apk, file);
  const data = readFileSync(file), from = when(FROM);
  // Een eerder ingetrokken versie staat er nog als concept: die maakt plaats.
  const old = JSON.parse(gh('api', `repos/${GITHUB_REPOSITORY}/releases?per_page=100`)).find((r) => r.tag_name === tag);
  if (old && !old.draft) throw new Stop(`Release ${tag} bestaat al.`);
  if (old) gh('api', '-X', 'DELETE', `repos/${GITHUB_REPOSITORY}/releases/${old.id}`);
  const notes = join(work, 'notes.md');
  writeFileSync(notes, NOTES.trim() || `${app.name} ${version}`);
  gh('release', 'create', tag, file, '--title', `${app.name} ${version}`, '--notes-file', notes, `--latest=${app.id === 'manager'}`, ...(app.private ? ['--draft'] : []));
  const at = app.private ? await lock(app, tag, file, work) : '';

  app.cert = cert.sha;
  publish(app, {
    version, code: info.code, tag, from, published: Date.now(), notes: NOTES.trim(), minSdk: info.minSdk, ...(FORCED === 'true' && { forced: true }), ...(at && { lock: at }),
    file: { name, url: at ? '' : publicUrl(tag, name), size: statSync(file).size, sha256: createHash('sha256').update(data).digest('hex') },
  });
  return from > Date.now() ? `${app.name} ${version} komt online op ${new Date(from).toISOString()}.` : `${app.name} ${version} staat online.`;
}

try {
  if (!existsSync(FILE)) throw new Stop(`${FILE} ontbreekt.`);
  const catalog = JSON.parse(readFileSync(FILE, 'utf8')), app = find(catalog, APP);
  let done;
  if (ACTION === 'hide' || ACTION === 'show') {
    app.hidden = ACTION === 'hide';
    done = `${app.name} is ${app.hidden ? 'verborgen' : 'zichtbaar'}.`;
  } else if (ACTION === 'private' || ACTION === 'unprivate') {
    await (ACTION === 'private' ? makePrivate : makePublic)(app);
    done = `${app.name} is nu ${app.private ? 'privé: alleen met een downloadcode' : 'voor iedereen'}.`;
  } else {
    const version = checkVersion(VERSION);
    if (ACTION === 'publish') done = await online(app, version);
    else if (ACTION === 'reschedule') { reschedule(app, version, when(FROM)); done = `${app.name} ${version} is verschoven.`; }
    else if (ACTION === 'withdraw') {
      const r = withdraw(app, version);
      if (r.lock) { unlock(r); await tell('forget', { tag: r.tag }); } else gh('release', 'edit', r.tag, '--draft');
      done = `${app.name} ${version} is ingetrokken.`;
    }
    else if (ACTION === 'force' || ACTION === 'unforce') { force(app, version, ACTION === 'force'); done = `${app.name} ${version} is ${ACTION === 'force' ? 'nu verplicht' : 'niet meer verplicht'}.`; }
    else throw new Stop(`Onbekende actie: ${ACTION}`);
  }
  writeFileSync(FILE, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(done);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${done}\n`);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.log(`::error::${e.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `**Niet gelukt.** ${e.message}\n`);
  process.exit(1);
}
