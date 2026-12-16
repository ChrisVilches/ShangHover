// Chrome offscreen document: plays audio sent by the service worker.
import { playBytes } from '../background/audio-element.js';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== 'offscreen') return undefined; // not for us (e.g. content script lookups)
  if (message.type !== 'play') return undefined;
  const bytes = Uint8Array.from(atob(message.audio), (c) => c.charCodeAt(0));
  playBytes(bytes, message.mime).then(
    (result) => sendResponse({ ok: true, ...result }),
    (err) => sendResponse({ ok: false, error: err.message }),
  );
  return true;
});
