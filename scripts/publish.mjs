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
import { checkApk, checkCert, checkVersion, find, force, movePackage, publish, reschedule, Stop, when, withdraw } from './catalog.mjs';
import { blindName, encrypt, tell } from './private.mjs';

const { ACTION, APP, VERSION = '', FROM = '', NOTES = '', FORCED = '', GITHUB_REPOSITORY, GH_TOKEN, SOURCE_TOKEN, SIGNING_KEY, KEY_PASSWORD, KEY_ALIAS, ANDROID_HOME, GITHUB_STEP_SUMMARY } = process.env;
const FILE = 'catalog/catalog.json';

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
  if (!own && app.sign !== 'keep' && !SOURCE_TOKEN) throw new Stop('The secret SOURCE_TOKEN is missing: this repo needs it to read the private repos. See docs/publiceren.md.');
  const env = { GH_TOKEN: own ? GH_TOKEN : SOURCE_TOKEN || GH_TOKEN };
  try {
    if (app.asset) {
      const names = JSON.parse(run('gh', ['release', 'view', `v${version}`, '-R', app.repo, '--json', 'assets'], env)).assets.map((a) => a.name);
      const name = names.find((n) => new RegExp(app.asset).test(n));
      if (!name) throw new Stop(`Release v${version} of ${app.repo} has no APK.`);
      run('gh', ['release', 'download', `v${version}`, '-R', app.repo, '-p', name, '-D', dir], env);
    } else {
      const name = app.artifact.replace('{version}', version);
      const { artifacts } = JSON.parse(run('gh', ['api', `repos/${app.repo}/actions/artifacts?name=${name}`], env));
      const a = artifacts.find((x) => !x.expired && x.workflow_run.head_branch === 'main');
      if (!a) throw new Stop(`There is no build of ${app.name} ${version}. Run the Build workflow.`);
      run('gh', ['run', 'download', String(a.workflow_run.id), '-R', app.repo, '-n', name, '-D', dir], env);
    }
  } catch (e) {
    if (e instanceof Stop) throw e;
    throw new Stop(`Could not get ${app.name} ${version} from ${app.repo}. Does that version exist, and can SOURCE_TOKEN read this repo?\n${e.stderr ?? e.message}`);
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

/** Met de sleutel van onze apps (SIGNING_KEY). */
function sign(tool, apk, dir) {
  if (!SIGNING_KEY) throw new Stop('The secret SIGNING_KEY is missing: the app cannot be signed without it. See docs/publiceren.md.');
  const key = join(dir, 'key.jks'), out = join(dir, 'signed.apk'), alias = KEY_ALIAS || 'androiddebugkey', pass = KEY_PASSWORD || 'android';
  writeFileSync(key, Buffer.from(SIGNING_KEY, 'base64'), { mode: 0o600 });
  try {
    run(tool('apksigner'), ['sign', '--ks', key, '--ks-key-alias', alias, '--ks-pass', 'env:KS_PASS', '--key-pass', 'env:KS_PASS', '--out', out, apk], { KS_PASS: pass });
  } catch (e) { throw new Stop(`Signing failed. Is the secret with the key right?\n${e.stderr ?? e.message}`); }
  return out;
}

/* App Managers tot en met 1.3.0 aanvaarden alleen het adres van voor de verhuizing. Ze moeten eerst zichzelf bijwerken, dus de
 * App Manager zelf houdt dat adres. GitHub stuurt het door, zolang er geen nieuwe repo klaasvm/eyn-app-manager komt. */
const publicUrl = (tag, name) => `https://github.com/${tag.startsWith('manager-v') ? 'klaasvm/eyn-app-manager' : GITHUB_REPOSITORY}/releases/download/${tag}/${name}`;

/** Zet een versleutelde kopie van de APK online en meldt de sleutel. Geeft de naam van die release terug. */
async function lock(app, tag, apk, dir) {
  const { key, data } = encrypt(readFileSync(apk)), at = `p-${blindName()}`, name = `${blindName()}.bin`, file = join(dir, name);
  console.log(`::add-mask::${key}`);
  writeFileSync(file, data);
  gh('release', 'create', at, file, '--title', 'Private', '--notes', 'Encrypted file.', '--latest=false');
  try { await tell('register', { app: app.id, tag, url: publicUrl(at, name), key }); } catch (e) {
    unlock({ lock: at });
    throw new Stop(`Could not save the key, so nothing has changed. ${e.message}`);
  }
  return at;
}
/** Haalt de bestanden van een versie weg die niet meer in de catalogus staat. */
async function offline(r) {
  if (r.lock) { unlock(r); await tell('forget', { tag: r.tag }); } else gh('release', 'edit', r.tag, '--draft');
}
const unlock = (r) => gh('release', 'delete', r.lock, '--yes', '--cleanup-tag');

/** Alle versies van een app achter een code. De gewone releases worden concepten: die ziet alleen de eigenaar. */
async function makePrivate(app) {
  if (app.id === 'manager') throw new Stop('The App Manager itself cannot be private: that is where people enter the code.');
  if (app.private) throw new Stop(`${app.name} is already private.`);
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
  if (!app.private) throw new Stop(`${app.name} is already public.`);
  for (const r of app.releases) {
    gh('release', 'edit', r.tag, '--draft=false', '--latest=false');
    r.file.url = publicUrl(r.tag, r.file.name);
  }
  for (const r of app.releases) { unlock(r); delete r.lock; await tell('forget', { tag: r.tag }); }
  delete app.private;
}

/** Twee lege bestandjes per app in de release "counts". De App Manager haalt er één op als een app erbij komt of weggaat; GitHub telt mee. */
function ensureCounts(apps) {
  let all;
  try { all = JSON.parse(gh('api', `repos/${GITHUB_REPOSITORY}/releases/tags/counts`)).assets.map((a) => a.name); } catch {
    gh('release', 'create', 'counts', '--title', 'Counting files', '--notes', 'Empty files. The App Manager gets one when an app is installed or removed, so the number of downloads says on how many phones an app is. Do not remove this release.', '--latest=false');
    all = [];
  }
  const dir = mkdtempSync(join(tmpdir(), 'counts-'));
  for (const name of apps.flatMap((a) => [`${a.id}-on.txt`, `${a.id}-off.txt`])) if (!all.includes(name)) {
    writeFileSync(join(dir, name), 'eyn\n');
    gh('release', 'upload', 'counts', join(dir, name));
  }
}

async function online(app, version) {
  const dir = mkdtempSync(join(tmpdir(), 'apk-')), work = mkdtempSync(join(tmpdir(), 'sign-')), tool = tools();
  let apk = fetchApk(app, version, dir);
  const info = inspect(tool, apk);
  checkApk(app, version, info);
  if (info.package !== app.package && when(FROM) > Date.now() + 60_000) throw new Stop(`${app.name} ${version} has a new app address. That version cannot be planned: the earlier versions go away at once.`);
  if (app.sign !== 'keep') apk = sign(tool, apk, work);
  const cert = certOf(tool, apk);
  if (app.sign === 'keep' && cert.debug) throw new Stop('This APK has a temporary test key. Sign it in its own repo first.');
  checkCert(app, cert.sha);

  const name = `${app.name.replaceAll(' ', '-')}-${version}.apk`, tag = `${app.id}-v${version}`, file = join(work, name);
  renameSync(apk, file);
  const data = readFileSync(file), from = when(FROM);
  // Een eerder ingetrokken versie staat er nog als concept: die maakt plaats.
  const old = JSON.parse(gh('api', `repos/${GITHUB_REPOSITORY}/releases?per_page=100`)).find((r) => r.tag_name === tag);
  if (old && !old.draft) throw new Stop(`Release ${tag} already exists.`);
  if (old) gh('api', '-X', 'DELETE', `repos/${GITHUB_REPOSITORY}/releases/${old.id}`);
  const notes = join(work, 'notes.md');
  writeFileSync(notes, NOTES.trim() || `${app.name} ${version}`);
  gh('release', 'create', tag, file, '--title', `${app.name} ${version}`, '--notes-file', notes, `--latest=${app.id === 'manager'}`, ...(app.private ? ['--draft'] : []));
  const at = app.private ? await lock(app, tag, file, work) : '';

  app.cert = cert.sha;
  const before = movePackage(app, info.package);
  publish(app, {
    version, code: info.code, tag, from, published: Date.now(), notes: NOTES.trim(), minSdk: info.minSdk, ...(FORCED === 'true' && { forced: true }), ...(at && { lock: at }),
    file: { name, url: at ? '' : publicUrl(tag, name), size: statSync(file).size, sha256: createHash('sha256').update(data).digest('hex') },
  });
  for (const r of before) await offline(r);
  return from > Date.now() ? `${app.name} ${version} goes online at ${new Date(from).toISOString()}.` : `${app.name} ${version} is online.`;
}

try {
  if (!existsSync(FILE)) throw new Stop(`${FILE} is missing.`);
  const catalog = JSON.parse(readFileSync(FILE, 'utf8')), app = find(catalog, APP);
  let done;
  if (ACTION === 'hide' || ACTION === 'show') {
    app.hidden = ACTION === 'hide';
    done = `${app.name} is ${app.hidden ? 'hidden' : 'visible'}.`;
  } else if (ACTION === 'private' || ACTION === 'unprivate') {
    await (ACTION === 'private' ? makePrivate : makePublic)(app);
    done = `${app.name} is now ${app.private ? 'private: only with a download code' : 'public'}.`;
  } else {
    const version = checkVersion(VERSION);
    // Twee keer op dezelfde knop drukken is geen fout: het resultaat staat er al.
    if (ACTION === 'publish' && app.releases.some((r) => r.version === version)) done = `${app.name} ${version} was already online. Nothing has changed.`;
    else if (ACTION === 'publish') {
      done = await online(app, version);
      // Tellen is bijzaak: lukt dit niet, dan gaat de versie toch online.
      try { ensureCounts(catalog.apps); } catch (e) { console.log(`::warning::Counting files: ${e.message}`); }
    }
    else if (ACTION === 'reschedule') { reschedule(app, version, when(FROM)); done = `${app.name} ${version} has been rescheduled.`; }
    else if (ACTION === 'withdraw') {
      const r = withdraw(app, version);
      await offline(r);
      done = `${app.name} ${version} has been withdrawn.`;
    }
    else if (ACTION === 'force' || ACTION === 'unforce') { force(app, version, ACTION === 'force'); done = `${app.name} ${version} is ${ACTION === 'force' ? 'now required' : 'no longer required'}.`; }
    else throw new Stop(`Unknown action: ${ACTION}`);
  }
  writeFileSync(FILE, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(done);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${done}\n`);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.log(`::error::${e.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}`);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `**Failed.** ${e.message}\n`);
  process.exit(1);
}
