import '@fontsource-variable/figtree';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { store } from './lib/store.svelte';

await store.start();
mount(App, { target: document.getElementById('app')! });
