<script lang="ts">
  import { App as Native } from '@capacitor/app';
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import { host, isAndroid } from './lib/host';
  import { store } from './lib/store.svelte';
  import { t } from './lib/texts';
  import Action from './Action.svelte';
  import Code from './Code.svelte';
  import Detail from './Detail.svelte';
  import Icon from './Icon.svelte';
  import Settings from './Settings.svelte';
  import Versions from './Versions.svelte';

  let query = $state('');
  let filter = $state<'all' | 'updates' | 'installed'>('all');
  let settings = $state(false);
  // De App Manager zelf staat er alleen tussen als er een update voor is.
  const shown = $derived(store.apps.filter((a) => (!store.isSelf(a) || a.state !== 'ok') && (filter === 'all' || (filter === 'updates' ? a.state === 'update' || a.state === 'conflict' : a.have))
    && `${a.name} ${a.short}`.toLowerCase().includes(query.trim().toLowerCase())));
  const detail = $derived(store.apps.find((a) => a.id === store.detail));

  if (isAndroid) void Native.addListener('backButton', () => {
    if (store.blocked) void Native.minimizeApp();
    else if (store.asking) store.asking = false;
    else if (store.detail) store.detail = '';
    else if (settings) settings = false;
    else void Native.minimizeApp();
  });
</script>

<div class="app">
  <header>
    <div class="row">
      <h1 class="grow">EYN App Manager</h1>
      <button class={['icon', { spin: store.busy }]} aria-label={t('refresh')} onclick={() => store.refresh()}><Icon name="refresh" /></button>
      <button class="icon" aria-label={t('settings')} onclick={() => (settings = true)}><Icon name="settings" /></button>
    </div>
    <input type="search" bind:value={query} placeholder={t('search')} aria-label={t('search')} />
    <div class="chips">
      {#each ['all', 'updates', 'installed'] as const as f}
        <button class={{ go: filter === f }} aria-pressed={filter === f} onclick={() => (filter = f)}>{t(f === 'installed' ? 'installed_tab' : f)}{f === 'updates' && store.updates.length ? ` ${store.updates.length}` : ''}</button>
      {/each}
    </div>
  </header>
  <main>
    {#if store.error}<div class="warn row"><p class="grow">{t(store.error)}</p><button onclick={() => store.refresh()}>{t('retry')}</button></div>{/if}
    {#if store.updates.length > 1}<button class="go" onclick={() => store.updates.forEach((a) => store.get(a))}>{t('update_all', { n: store.updates.length })}</button>{/if}
    {#each shown as app, i (app.id)}
      <article class="card" animate:flip={{ duration: 380 }} style:animation-delay="{i * 60}ms">
        <button class="head" onclick={() => (store.detail = app.id)}>
          <img src={app.icon} alt="" width="58" height="58" />
          <span class="grow"><h2>{app.name}</h2><Versions {app} /></span>
        </button>
        <p>{app.short}</p>
        <div class="row">
          <Action {app} /><span class="grow"></span>
          {#if app.have && !store.isSelf(app)}<button class="icon bad" aria-label="{t('uninstall')}: {app.name}" onclick={() => host.uninstall({ package: app.package })}><Icon name="trash" /></button>{/if}
          <button class={['icon', { star: store.starred(app.id) }]} aria-pressed={store.starred(app.id)} aria-label="{t(store.starred(app.id) ? 'unstar' : 'star')}: {app.name}" onclick={() => store.star(app.id)}><Icon name="star" fill={store.starred(app.id)} /></button>
        </div>
      </article>
    {:else}
      {#if store.busy && !store.apps.length}{#each { length: 3 } as _}<div class="card ghost"></div>{/each}
      {:else if !store.error}<p class="soft empty">{t(query || filter === 'all' ? 'none' : `none_${filter}`)}</p>{/if}
    {/each}
  </main>
</div>
{#if settings}<Settings close={() => (settings = false)} />{/if}
{#if detail}<Detail app={detail} close={() => (store.detail = '')} />{/if}
{#if store.asking}<Code />{/if}
{#if store.blocked}
  <div class="full" role="alertdialog" aria-modal="true" aria-labelledby="must">
    <div class="stack must"><img src={store.blocked.icon} alt="" width="92" height="92" /><h1 id="must">{t('forced')}</h1><p>{t('forced_self', { v: store.blocked.latest.version })}</p><Action app={store.blocked} /></div>
  </div>
{/if}
{#if store.toast}<div class="toast" role="status" transition:fly={{ y: 40, duration: 260 }}>{store.toast}</div>{/if}

<style>
  .app { height: 100%; display: flex; flex-direction: column; }
  header { display: grid; gap: 10px; padding: calc(10px + env(safe-area-inset-top)) 14px 12px; max-width: 628px; width: 100%; margin: 0 auto; }
  header .row { gap: 0; }
  .chips { display: flex; gap: 8px; }
  .chips button { min-height: 44px; padding-inline: 15px; font-size: 15px; }
  main { flex: 1; overflow-y: auto; display: grid; gap: 12px; align-content: start; padding: 2px 14px calc(24px + env(safe-area-inset-bottom)); max-width: 628px; width: 100%; margin: 0 auto; }
  article { animation: rise .45s cubic-bezier(.2, .9, .3, 1) both; }
  .head { display: flex; gap: 14px; align-items: center; padding: 0; border-radius: 14px; background: none; text-align: left; font-weight: 400; }
  .head:active { transform: scale(.985); }
  article .row { gap: 4px; }
  img { border-radius: 14px; flex: none; }
  .star { color: var(--lime); }
  .star :global(svg) { animation: pop .4s cubic-bezier(.2, 1.8, .4, 1) both; }
  .spin :global(svg) { animation: spin .8s linear infinite; }
  .ghost { height: 168px; animation: ghost 1s ease-in-out infinite alternate; }
  @keyframes ghost { to { opacity: .45; } }
  .empty { text-align: center; padding: 44px 0; }
  .must { justify-items: start; padding-top: 18vh; }
  .toast { position: fixed; left: 14px; right: 14px; bottom: calc(18px + env(safe-area-inset-bottom)); z-index: 9; max-width: 560px; margin: 0 auto; padding: 13px 18px; border-radius: 16px; background: var(--ink); color: var(--bg); font-weight: 600; overflow-wrap: anywhere; }
</style>
