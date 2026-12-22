import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore SW registration failures in restricted contexts
    });
  });
}

mount(App, {
  target: document.getElementById('app')!,
});
