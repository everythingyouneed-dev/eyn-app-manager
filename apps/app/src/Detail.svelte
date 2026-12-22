<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';
  import { host } from './lib/host';
  import { store, type App } from './lib/store.svelte';
  import { date, t } from './lib/texts';
  import Action from './Action.svelte';
  import Icon from './Icon.svelte';
  import Versions from './Versions.svelte';
  let { app, close }: { app: App; close: () => void } = $props();
</script>

<div class="full" transition:fly={{ y: innerHeight / 3, duration: 320, easing: cubicOut }}>
  <div class="stack">
    <button class="icon" aria-label={t('back')} onclick={close}><Icon name="back" /></button>
    <div class="top"><img src={app.icon} alt="" width="92" height="92" /><div><h1>{app.name}</h1><Versions {app} /></div></div>
    {#if app.state === 'conflict'}
      <p class="warn">{t('conflict')}</p>
      <div class="row"><button class="bad" onclick={() => host.uninstall({ package: app.package })}>{t('uninstall')}</button></div>
    {:else}
      <div class="row">
        <Action {app} />
        {#if app.have && !store.isSelf(app)}<button class="bad" onclick={() => host.uninstall({ package: app.package })}>{t('uninstall')}</button>{/if}
      </div>
    {/if}
    <p>{app.long}</p>
    {#if app.web}<div><button onclick={() => host.link({ url: app.web! })}>{t('website')}</button></div>{/if}
    <section class="card">
      <h2>{t('versions')}</h2>
      {#each app.releases as r (r.version)}
        <div class="release">
          <h3>{r.version} <span class="soft">{date(r.from)} · {t('size', { mb: (r.file.size / 1e6).toFixed(1) })}</span></h3>
          {#if r.notes}<p>{r.notes}</p>{/if}
        </div>
      {/each}
    </section>
  </div>
</div>

<style>
  .top { display: flex; gap: 18px; align-items: center; }
  img { border-radius: 22px; animation: pop .5s cubic-bezier(.2, 1.5, .4, 1) both; }
  .row { flex-wrap: wrap; }
  .release p { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 3px; }
  h3 span { font-weight: 400; margin-left: 4px; }
</style>
