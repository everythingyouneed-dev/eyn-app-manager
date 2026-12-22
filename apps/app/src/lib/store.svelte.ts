import { host, type Have, type Info } from './host';
import { LANG, t, type Lang } from './texts';

export interface Release {
  version: string; code: number; tag: string; from: number; published: number; notes: string; minSdk: number; forced?: boolean;
  file: { name: string; url: string; size: number; sha256: string };
}
interface Entry {
  id: string; package: string; name: string; icon: string; web: string | null; hidden: boolean; cert: string;
  text: Record<Lang, { short: string; long: string }>; releases: Release[];
}
/** Wat er met een app kan. 'conflict': andere sleutel, dus eerst verwijderen. 'old': deze Android is te oud. */
export type State = 'install' | 'update' | 'ok' | 'conflict' | 'old';
export interface Job { step: 'waiting' | 'downloading' | 'installing'; p: number }
export interface App extends Omit<Entry, 'text' | 'icon'> { icon: string; short: string; long: string; latest: Release; have?: Have; state: State; forced: boolean }
interface Prefs { theme: 'system' | 'light' | 'dark'; sort: 'name' | 'date'; stars: string[] }

const REPO = 'klaasvm/eyn-app-manager';
const RAW: string = import.meta.env.VITE_CATALOG ?? `https://raw.githubusercontent.com/${REPO}/main/catalog/`;
const SELF = 'dev.everythingyouneed.manager';

function read<T>(key: string, fallback: T): T { try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return fallback; } }

class Store {
  private entries = $state.raw<Entry[]>([]);
  private icons = $state.raw<Record<string, string>>({});
  private have = $state.raw<Record<string, Have>>({});
  private now = $state(Date.now());
  info = $state<Info>({ version: '', sdk: 0, token: '', notices: false });
  jobs = $state<Record<string, Job>>({});
  prefs = $state<Prefs>(read<Prefs>('prefs', { theme: 'system', sort: 'name', stars: [] }));
  busy = $state(false);
  error = $state<'' | 'offline' | 'closed'>('');
  toast = $state('');
  /** De app waarvan de details open staan. */
  detail = $state('');

  apps = $derived.by<App[]>(() => this.entries.flatMap((e) => {
    const releases = e.releases.filter((r) => r.from <= this.now).sort((a, b) => b.code - a.code);
    const latest = releases.find((r) => r.minSdk <= this.info.sdk) ?? releases[0];
    if (e.hidden || !latest) return [];
    const have = this.have[e.package];
    const state: State = have && have.code >= latest.code ? 'ok' : latest.minSdk > this.info.sdk ? 'old' : !have ? 'install' : have.cert && e.cert && have.cert !== e.cert ? 'conflict' : 'update';
    // Ook als er na de verplichte versie nog een gewone kwam.
    const forced = state === 'update' && releases.some((r) => r.forced && r.code > have!.code && r.minSdk <= this.info.sdk);
    return [{ ...e, ...e.text[LANG], releases, latest, have, state, forced, icon: this.icons[e.icon] ?? '' }];
  }).sort((a, b) => Number(this.starred(b.id)) - Number(this.starred(a.id)) || Number(a.package === SELF) - Number(b.package === SELF)
    || (this.prefs.sort === 'date' ? b.latest.from - a.latest.from : a.name.localeCompare(b.name))));
  /** De App Manager zelf moet eerst bijgewerkt worden. */
  blocked = $derived(this.apps.find((a) => this.isSelf(a) && a.forced));
  updates = $derived(this.apps.filter((a) => a.state === 'update'));

  isSelf(a: App): boolean { return a.package === SELF; }
  starred(id: string): boolean { return this.prefs.stars.includes(id); }
  star(id: string): void { this.set({ stars: this.starred(id) ? this.prefs.stars.filter((x) => x !== id) : [...this.prefs.stars, id] }); }
  set(p: Partial<Prefs>): void {
    Object.assign(this.prefs, p);
    localStorage.setItem('prefs', JSON.stringify(this.prefs));
    document.documentElement.dataset.theme = this.prefs.theme;
  }
  private timer = 0;
  say(text: string): void { this.toast = text; clearTimeout(this.timer); this.timer = window.setTimeout(() => { this.toast = ''; }, 4500); }

  async start(): Promise<void> {
    document.documentElement.lang = LANG;
    document.documentElement.dataset.theme = this.prefs.theme;
    this.info = await host.info();
    // Eerst wat we de vorige keer zagen, dan pas het internet.
    const old = read<{ entries: Entry[]; icons: Record<string, string> }>('catalog', { entries: [], icons: {} });
    this.entries = old.entries;
    this.icons = old.icons;
    await host.addListener('progress', (e) => { const j = this.jobs[e.package]; if (j) j.p = e.p; });
    await host.addListener('installed', (e) => {
      delete this.jobs[e.package];
      const name = this.entries.find((a) => a.package === e.package)?.name ?? '';
      if (e.ok) this.say(t('done', { name })); else if (!e.aborted) this.say(t('failed', { e: e.message }));
      void this.look();
    });
    await host.addListener('open', (e) => { this.detail = e.id; void this.refresh(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { this.now = Date.now(); void this.look(); } });
    await this.look();
    void this.refresh();
  }

  /** Wat staat er nu op de gsm? */
  async look(): Promise<void> { this.have = (await host.installed({ packages: this.entries.map((e) => e.package) })).apps; }

  /** Een bestand uit catalog/. Met testtoegang loopt dat via de API van GitHub, want dan is de repo privé. */
  private async file(path: string): Promise<string> {
    const token = this.info.token;
    const r = await fetch(token ? `https://api.github.com/repos/${REPO}/contents/catalog/${path}` : RAW + path, {
      cache: 'no-cache', signal: AbortSignal.timeout(15_000),
      ...(token && { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw' } }),
    });
    if (!r.ok) throw new Error(String(r.status));
    return r.text();
  }
  async refresh(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const entries = (JSON.parse(await this.file('catalog.json')) as { apps: Entry[] }).apps;
      const icons = Object.fromEntries(await Promise.all(entries.map(async (e) => [e.icon, `data:image/svg+xml,${encodeURIComponent(await this.file(e.icon))}`])));
      this.icons = icons;
      this.entries = entries;
      this.now = Date.now();
      this.error = '';
      localStorage.setItem('catalog', JSON.stringify({ entries, icons }));
      await this.look();
    } catch (e) {
      this.error = /^40[134]$/.test((e as Error).message) ? 'closed' : 'offline';
    } finally { this.busy = false; }
  }

  /** Eén tegelijk downloaden; Android vraagt bij een nieuwe app zelf om bevestiging. */
  private queue: Promise<void> = Promise.resolve();
  get(a: App): void {
    if (this.jobs[a.package]) return;
    this.jobs[a.package] = { step: 'waiting', p: 0 };
    this.queue = this.queue.then(() => this.fetch(a));
  }
  private async fetch(a: App): Promise<void> {
    const job = this.jobs[a.package];
    if (!job) return;
    try {
      job.step = 'downloading';
      await host.download({ package: a.package, sha256: a.latest.file.sha256, ...(this.info.token ? { url: await this.asset(a.latest), token: this.info.token } : { url: a.latest.file.url }) });
      job.step = 'installing';
      if ((await host.install({ package: a.package })).state === 'permission') { delete this.jobs[a.package]; this.say(t('allow')); }
    } catch (e) {
      delete this.jobs[a.package];
      this.say(t('failed', { e: (e as Error).message }));
    }
  }
  private async asset(r: Release): Promise<string> {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${r.tag}`, { headers: { Authorization: `Bearer ${this.info.token}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { assets } = (await res.json()) as { assets: { name: string; url: string }[] };
    return assets.find((x) => x.name === r.file.name)?.url ?? '';
  }

  async setToken(token: string): Promise<void> { await host.setToken({ token }); this.info.token = token; await this.refresh(); }
  async setNotices(on: boolean): Promise<void> { await host.notices({ on }); this.info.notices = on; }
}
export const store = new Store();
