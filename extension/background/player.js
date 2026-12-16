// Plays audio from the background. Firefox's background page has a DOM and plays audio
// directly. Chrome's service worker has none, so it uses an offscreen document.
// Playing in an extension context (rather than in the page) also keeps page Content
// Security Policies from blocking the audio.
import { TtsError } from './tts.js';

const OFFSCREEN_PATH = 'offscreen/offscreen.html';
let creating = null;

async function ensureOffscreen() {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  const existing = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [url] });
  if (existing.length) return;
  // Only one offscreen document may exist; share a single in-flight creation.
  creating ??= chrome.offscreen
    .createDocument({ url: OFFSCREEN_PATH, reasons: ['AUDIO_PLAYBACK'], justification: 'Play pronunciation audio' })
    .finally(() => {
      creating = null;
    });
  await creating;
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function play(bytes, mime = 'audio/mpeg') {
  try {
    if (typeof Audio === 'function') {
      const { playBytes } = await import('./audio-element.js');
      await playBytes(bytes, mime);
      return;
    }
    await ensureOffscreen();
    // Runtime messages are JSON-serialised in Chrome, so the audio travels as base64.
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'play', audio: toBase64(bytes), mime });
    if (!res?.ok) throw new Error(res?.error ?? 'no response from the audio player');
  } catch (err) {
    throw new TtsError(`Couldn't play the audio: ${err.message}`, { code: 'playback' });
  }
}
