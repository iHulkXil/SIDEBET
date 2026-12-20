/**
 * Thin entry: polyfills + CSS only, then dynamic-import the heavy app shell.
 * Keeps the first JS chunk small so Safari / Telegram on slow networks can paint.
 */
import './lib/polyfills';
import './index.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('SIDEBET root element missing');
}

const msg = document.getElementById('boot-msg');

function showBootError(err: unknown) {
  console.error('SIDEBET boot failed', err);
  if (msg) {
    const text = err instanceof Error ? err.message : String(err);
    msg.textContent = 'Boot failed: ' + text;
    (msg as HTMLElement).style.color = '#fca5a5';
  }
}

// Safety tip if bootstrap chunk is slow on mobile data
window.setTimeout(() => {
  if (msg && msg.textContent && msg.textContent.indexOf('Loading') !== -1) {
    msg.textContent = 'Still loading app code… stay on this screen (mobile data can take 30–60s).';
  }
}, 12000);

import('./bootstrap')
  .then((mod) => {
    mod.mountApp(rootEl);
  })
  .catch(showBootError);
