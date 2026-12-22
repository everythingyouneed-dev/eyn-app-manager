<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { store } from './lib/store.svelte';
  import { t } from './lib/texts';
  /** Een downloadcode invullen. Bewust nergens aangekondigd: enkel onderaan de instellingen. */
  let code = $state('');
  let error = $state('');
  let busy = $state(false);
  const close = () => (store.asking = false);
  async function send(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = await store.unlock(code);
    busy = false;
  }
</script>

<button class="shade" aria-label={t('back')} onclick={close} transition:fade={{ duration: 160 }}></button>
<form class="card" onsubmit={send} transition:fly={{ y: 60, duration: 260 }}>
  <label for="code"><h2>{t('code_title')}</h2></label>
  <!-- svelte-ignore a11y_autofocus -->
  <input id="code" bind:value={code} autofocus autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="40" required oninput={() => (error = '')} />
  {#if error}<p class="bad" role="alert">{error}</p>{/if}
  <div class="row"><button type="button" onclick={close}>{t('back')}</button><button class="go" disabled={busy || !code.trim()}>{t('code_go')}</button></div>
</form>

<style>
  .shade { position: fixed; inset: 0; z-index: 7; border-radius: 0; background: #0007; }
  form { position: fixed; z-index: 8; left: 14px; right: 14px; top: 22vh; max-width: 420px; margin: 0 auto; }
  input { width: 100%; font-size: 20px; letter-spacing: .08em; text-transform: uppercase; }
  .row { justify-content: flex-end; }
  .bad { color: var(--bad); }
</style>
