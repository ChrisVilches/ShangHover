// Soniox text-to-speech over REST (model tts-rt-v2), as used by the zh web app.
// POST https://tts-rt.soniox.com/tts with a Bearer key returns the audio bytes. Errors
// come back as JSON { error_code, error_message, error_type }. Both Soniox endpoints
// send `Access-Control-Allow-Origin: *`, so no host permissions are needed.

export const TTS_URL = 'https://tts-rt.soniox.com/tts';
export const MODELS_URL = 'https://api.soniox.com/v1/tts-models';
export const MODEL = 'tts-rt-v2';
export const TIMEOUT_MS = 20000;

export class TtsError extends Error {
  constructor(message, { code = 'error', status } = {}) {
    super(message);
    this.name = 'TtsError';
    this.code = code;
    this.status = status;
  }
}

// Builds the text sent to Soniox.
// - Without closing punctuation the model doesn't know the utterance is over, and a lone
//   character tends to run on into invented syllables, so a "。" is appended.
// - Soniox has no emotion parameter; delivery is steered with an inline English audio
//   tag such as [calm], which is not spoken.
export function prepareText(text, style) {
  const t = text.trim();
  const sentence = /\p{P}$/u.test(t) ? t : `${t}。`;
  return style ? `[${style}] ${sentence}` : sentence;
}

export const clampSpeed = (speed) => Math.min(1.3, Math.max(0.7, Number(speed) || 1));

async function fetchSoniox(url, init, fetchImpl, timeoutMs) {
  try {
    return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new TtsError(`Soniox didn't respond within ${Math.round(timeoutMs / 1000)} s. Try again.`, { code: 'timeout' });
    }
    throw new TtsError(`Couldn't reach Soniox (${err?.message ?? 'network error'}). Check your internet connection.`, { code: 'network' });
  }
}

// Turns a non-2xx response into a TtsError with a readable message.
export async function httpError(res) {
  let detail = '';
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      detail = json.error_message ?? json.message ?? json.error ?? text;
    } catch {
      detail = text;
    }
  } catch {
    // body unreadable
  }
  detail = String(detail).trim().slice(0, 300);
  const s = res.status;
  let message;
  let code = 'http';
  if (s === 401 || s === 403) {
    message = `Soniox rejected the API key (HTTP ${s}). Check it in the extension settings.`;
    code = 'auth';
  } else if (s === 402) {
    message = `Your Soniox account has no remaining credit (HTTP 402).`;
    code = 'quota';
  } else if (s === 429) {
    message = `Soniox rate limit or quota exceeded (HTTP 429). Try again shortly.`;
    code = 'quota';
  } else if (s >= 500) {
    message = `Soniox server error (HTTP ${s}). Try again later.`;
    code = 'server';
  } else {
    message = `Soniox request failed (HTTP ${s}).`;
  }
  return new TtsError(detail ? `${message} ${detail}` : message, { code, status: s });
}

// Returns MP3 bytes for Mandarin `text`, which should be simplified: given traditional
// characters, Soniox sometimes takes the text for Japanese and speaks it as such.
export async function synthesize(text, { apiKey, voice, speed, style, fetchImpl = fetch, timeoutMs = TIMEOUT_MS }) {
  if (!apiKey) {
    throw new TtsError('Text-to-speech is off: add a Soniox API key in the extension settings.', { code: 'no-key' });
  }
  const res = await fetchSoniox(TTS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      language: 'zh',
      voice,
      audio_format: 'mp3',
      speed: clampSpeed(speed),
      text: prepareText(text, style),
    }),
  }, fetchImpl, timeoutMs);
  if (!res.ok) throw await httpError(res);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) throw new TtsError('Soniox returned empty audio.', { code: 'empty' });
  return bytes;
}

// Voices available for MODEL: [{ id, description, gender }]. Also a free way to check a key.
export async function listVoices(apiKey, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  if (!apiKey) throw new TtsError('No Soniox API key set.', { code: 'no-key' });
  const res = await fetchSoniox(MODELS_URL, { headers: { Authorization: `Bearer ${apiKey}` } }, fetchImpl, timeoutMs);
  if (!res.ok) throw await httpError(res);
  const json = await res.json();
  const model = json.models?.find((m) => m.id === MODEL);
  if (!model) throw new TtsError(`Soniox doesn't list the ${MODEL} model for this key.`, { code: 'model' });
  return (model.voices ?? []).map((v) => ({ id: v.id, description: v.description ?? '', gender: v.gender ?? '' }));
}
