/**
 * Entry point: polyfills + base styles run first, then mount the app directly.
 * Using a static import here avoids dynamic import() failures ("Importing a
 * module script failed.") on Safari / iOS Telegram WebView and eliminates the
 * circular chunk edge between the entry chunk and bootstrap chunk.
 */
import './lib/polyfills';
import './index.css';
import { installBallF2PFetchIntercept } from './lib/ball-f2p-fetch';
import { mountApp } from './bootstrap';

installBallF2PFetchIntercept();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('SIDEBET root element missing');
}

function showBootError(err: unknown) {
  console.error('SIDEBET boot failed', err);
  const text = err instanceof Error ? err.message : String(err);
  const win = window as unknown as {
    __SIDEBET_SHOW_BOOT_ERROR__?: (message: string) => void;
  };
  if (typeof win.__SIDEBET_SHOW_BOOT_ERROR__ === 'function') {
    win.__SIDEBET_SHOW_BOOT_ERROR__(text);
    return;
  }
  const msg = document.getElementById('boot-msg');
  if (msg) {
    msg.textContent = 'Boot failed: ' + text;
    msg.style.color = '#fca5a5';
  }
}

try {
  mountApp(rootEl);
} catch (err) {
  showBootError(err);
}
