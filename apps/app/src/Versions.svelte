<script lang="ts">
  import { store, type App } from './lib/store.svelte';
  import { date, t } from './lib/texts';
  import Icon from './Icon.svelte';
  let { app }: { app: App } = $props();
</script>

<p class="soft">
  {#if app.have}{t('have')}: <b>{app.have.version}</b>{:else}{t('not_installed')}{/if} · {t('latest')}: <b class={{ new: app.state === 'update' }}>{app.latest.version}</b><br />
  {date(app.latest.from)}
  {#if app.state === 'ok'}<span class="ok"><Icon name="check" /> {t('up_to_date')}</span>{/if}
</p>
{#if app.forced}<p class="must">{t('forced')}</p>{/if}
{#if app.state === 'old'}<p class="soft">{t('too_old', { v: { 26: '8', 28: '9', 29: '10', 30: '11', 31: '12', 33: '13', 34: '14', 35: '15', 36: '16' }[app.latest.minSdk] ?? `API ${app.latest.minSdk}` })}</p>{/if}

<style>
  b { color: var(--ink); font-weight: 650; }
  b.new { color: var(--accent); }
  .must { color: var(--bad); font-weight: 650; }
  .ok { display: inline-flex; align-items: center; gap: 3px; margin-left: 6px; color: var(--accent); font-weight: 650; animation: pop .4s cubic-bezier(.2, 1.7, .4, 1) both; }
  .ok :global(svg) { width: 17px; height: 17px; stroke-width: 3; }
</style>
