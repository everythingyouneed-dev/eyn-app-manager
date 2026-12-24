import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface Have { version: string; code: number; cert: string }
export interface Info { version: string; sdk: number; notices: boolean; grants: Grant[] }
/** Toegang tot een privé-app, gekregen in ruil voor een downloadcode. */
export interface Grant { app: string; grant: string }
export interface Result { package: string; ok: boolean; aborted: boolean; message: string }

interface Manager {
  info(): Promise<Info>;
  installed(o: { packages: string[] }): Promise<{ apps: Record<string, Have> }>;
  download(o: { package: string; url: string; sha256: string; key?: string }): Promise<void>;
  install(o: { package: string }): Promise<{ state: 'installing' | 'permission' }>;
  open(o: { package: string }): Promise<void>;
  uninstall(o: { package: string }): Promise<void>;
  link(o: { url: string }): Promise<void>;
  /** Opent Play Protect. */
  protect(): Promise<void>;
  notices(o: { on: boolean }): Promise<void>;
  setGrants(o: { grants: Grant[] }): Promise<void>;
  addListener(event: 'progress', fn: (e: { package: string; p: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'installed', fn: (e: Result) => void): Promise<PluginListenerHandle>;
  addListener(event: 'open', fn: (e: { id: string }) => void): Promise<PluginListenerHandle>;
}
export const isAndroid = Capacitor.isNativePlatform();

/** In een gewone browser: een gsm met een paar apps, om de schermen te bekijken (?have=pakket:versie:code). */
class Fake implements Manager {
  private have: Record<string, Have> = Object.fromEntries(new URLSearchParams(location.search).getAll('have').map((h) => { const [p, version, code, cert = ''] = h.split(':'); return [p, { version, code: Number(code), cert }]; }));
  /** Voor de test: wanneer begon en eindigde elke installatie? */
  log: string[] = (globalThis as { __installs?: string[] }).__installs ??= [];
  private fns: Record<string, ((e: never) => void)[]> = {};
  private emit(event: string, e: unknown) { for (const f of this.fns[event] ?? []) f(e as never); }
  async info() { return { version: '1.0.0', sdk: 35, notices: false, grants: JSON.parse(sessionStorage.getItem('grants') ?? '[]') as Grant[] }; }
  async installed(o: { packages: string[] }) { return { apps: Object.fromEntries(o.packages.flatMap((p) => (this.have[p] ? [[p, this.have[p]]] : []))) }; }
  async download(o: { package: string }) { for (let p = 0; p <= 1.001; p += 0.05) { this.emit('progress', { package: o.package, p }); await new Promise((r) => setTimeout(r, 80)); } }
  async install(o: { package: string }) {
    this.log.push(`start ${o.package}`);
    setTimeout(() => { this.log.push(`end ${o.package}`); this.have[o.package] = { version: '9.9.9', code: 1e9, cert: '' }; this.emit('installed', { package: o.package, ok: true, aborted: false, message: '' }); }, 900);
    return { state: 'installing' as const };
  }
  async open() {} async link() {} async protect() {} async notices() {}
  async setGrants(o: { grants: Grant[] }) { sessionStorage.setItem('grants', JSON.stringify(o.grants)); }
  async uninstall(o: { package: string }) { delete this.have[o.package]; document.dispatchEvent(new Event('visibilitychange')); }
  async addListener(event: string, fn: (e: never) => void) { (this.fns[event] ??= []).push(fn); return { remove: async () => {} }; }
}
export const host: Manager = isAndroid ? registerPlugin<Manager>('Manager') : new Fake();
