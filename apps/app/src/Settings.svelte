<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';
  import { host } from './lib/host';
  import { store } from './lib/store.svelte';
  import { pass } from './lib/pass';
  import { t } from './lib/texts';
  import Icon from './Icon.svelte';
  let { close }: { close: () => void } = $props();
</script>

<div class="full" transition:fly={{ x: innerWidth / 3, duration: 280, easing: cubicOut }}>
  <div class="stack">
    <div class="row"><button class="icon" aria-label={t('back')} onclick={close}><Icon name="back" /></button><h1>{t('settings')}</h1></div>
    <section class="card">
      <div class="row">
        <div class="grow"><h2>EYN Pass</h2><p class="soft">{store.pass.connected ? t('pass_on', { name: store.pass.name || 'EYN Pass' }) : t('pass_help')}</p></div>
        {#if store.pass.img}<img src={store.pass.img} alt="" width="52" height="52" />{/if}
      </div>
      <button onclick={() => (store.pass.installed && !store.pass.connected ? store.connectPass() : pass.open())}>{t(store.pass.connected ? 'pass_open' : store.pass.installed ? 'pass_connect' : 'pass_get')}</button>
    </section>
    <section class="card">
      <h2 id="theme">{t('theme')}</h2>
      <div class="pick" role="group" aria-labelledby="theme">
        {#each ['system', 'light', 'dark'] as const as v}<button class={{ go: store.prefs.theme === v }} aria-pressed={store.prefs.theme === v} onclick={() => store.set({ theme: v })}>{t(`theme_${v}`)}</button>{/each}
      </div>
      <h2 id="sort">{t('sort')}</h2>
      <div class="pick" role="group" aria-labelledby="sort">
        {#each ['name', 'date'] as const as v}<button class={{ go: store.prefs.sort === v }} aria-pressed={store.prefs.sort === v} onclick={() => store.set({ sort: v })}>{t(`sort_${v}`)}</button>{/each}
      </div>
    </section>
    <section class="card">
      <div class="row">
        <label class="grow" for="notices"><h2>{t('notices')}</h2><p class="soft">{t('notices_help')}</p></label>
        <input id="notices" type="checkbox" checked={store.info.notices} onchange={(e) => store.setNotices(e.currentTarget.checked)} />
      </div>
    </section>
    <section class="card">
      <h2>{t('scan')}</h2><p class="soft">{t('scan_help')}</p>
      <button onclick={() => host.protect()}>{t('scan_open')}</button>
    </section>
    <section class="card">
      <h2>{t('about')}</h2>
      <p>{t('about_text')}</p>
      <p class="soft">EYN App Manager {store.info.version}<br />{t('licences')}: Svelte, Vite, Capacitor (MIT) · AndroidX (Apache-2.0) · Figtree (SIL OFL 1.1)</p>
    </section>
    <button class="quiet" onclick={() => (store.asking = true)}>{t('code_have')}</button>
  </div>
</div>

<style>
  .quiet { justify-self: center; background: none; color: var(--soft); font-size: 13px; font-weight: 400; opacity: .75; }
  img { flex: none; border-radius: 34%; }
  .pick { display: flex; gap: 8px; } .pick button { flex: 1; padding-inline: 8px; }
</style>
