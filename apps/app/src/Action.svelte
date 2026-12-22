<script lang="ts">
  import { host } from './lib/host';
  import { store, type App } from './lib/store.svelte';
  import { t } from './lib/texts';
  /** De grote knop: installeren, bijwerken of openen. Tijdens het downloaden vult hij zich. */
  let { app }: { app: App } = $props();
  const job = $derived(store.jobs[app.package]);
</script>

{#if job}
  <button class="go busy" disabled>
    <i class={{ wait: job.step !== 'downloading' }} style:transform="scaleX({job.step === 'downloading' ? job.p : 1})"></i>
    <span>{job.step === 'downloading' ? t('downloading', { p: Math.round(job.p * 100) }) : t(job.step)}</span>
  </button>
{:else if app.state === 'ok'}
  {#if !store.isSelf(app)}<button onclick={() => host.open({ package: app.package })}>{t('open')}</button>{/if}
{:else if app.state === 'conflict'}
  <button onclick={() => (store.detail = app.id)}>{t('replace')}</button>
{:else if app.state !== 'old' && app.locked}
  <button onclick={() => store.get(app)}>{t('code_enter')}</button>
{:else if app.state !== 'old'}
  <button class="go" onclick={() => store.get(app)}>{t(app.state)}</button>
{/if}

<style>
  .busy { position: relative; overflow: hidden; min-width: 124px; background: var(--tint); color: var(--ink); }
  i { position: absolute; inset: 0; background: color-mix(in srgb, var(--accent) 45%, var(--tint)); transform-origin: left; transition: transform .2s linear; }
  i.wait { background: linear-gradient(100deg, var(--tint) 30%, color-mix(in srgb, var(--accent) 45%, var(--tint)) 50%, var(--tint) 70%) 0 / 220% 100%; animation: shine 1.2s linear infinite; }
  span { position: relative; font-variant-numeric: tabular-nums; }
  @keyframes shine { from { background-position: 160% 0; } to { background-position: -60% 0; } }
</style>
