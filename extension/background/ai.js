// Client for OpenAI-compatible chat completion APIs (OpenAI, DeepSeek, OpenRouter,
// Ollama, LM Studio, vLLM, …): POST {baseUrl}/chat/completions with streaming (SSE).
// Only portable request fields are sent. Fields some models reject are dropped or
// renamed on a 400 that names them, and servers that ignore `stream` are handled too.

export const TIMEOUT_MS = 45000; // until the response headers arrive

export const SYSTEM_PROMPT =
  'You are a friendly, expert Chinese teacher helping a learner who is reading Chinese text. ' +
  'Answer in {language}. Be concise and use Markdown: short headings, bullet lists, **bold** for key ' +
  'words, and a table only when it really helps. Write pinyin with tone marks after Chinese words and sentences.';

export class AiError extends Error {
  constructor(message, { code = 'error', status } = {}) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
  }
}

// [system, user] messages for a prompt template and the hovered word's variables. The
// reader's own `question` (the "Ask" link) follows the filled template as written.
// In a thread, `turns` are the answers so far ([{ question, text }], the first one's
// question unused) and `followUp` is the next question, both sent as written.
export function buildMessages(template, vars, question = '', turns = [], followUp = '') {
  const fill = globalThis.ZhSettings.fillTemplate;
  const prompt = [fill(template, vars), question].filter((s) => s.trim()).join('\n\n');
  const messages = [
    { role: 'system', content: fill(SYSTEM_PROMPT, vars) },
    { role: 'user', content: prompt },
  ];
  turns.forEach((t, i) => {
    if (i) messages.push({ role: 'user', content: t.question });
    messages.push({ role: 'assistant', content: t.text });
  });
  if (followUp) messages.push({ role: 'user', content: followUp });
  return messages;
}

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

async function request(url, init, { fetchImpl, timeoutMs, signal }) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if (signal?.aborted) throw new AiError('Cancelled.', { code: 'aborted' });
    if (ctrl.signal.aborted) {
      throw new AiError(`${hostOf(url)} didn't respond within ${Math.round(timeoutMs / 1000)} s. Try again.`, { code: 'timeout' });
    }
    throw new AiError(
      `Couldn't reach ${hostOf(url)} (${err?.message ?? 'network error'}). Check the base URL and your connection. ` +
      'Local servers must accept requests from extensions (for Ollama, set OLLAMA_ORIGINS=*).',
      { code: 'network' });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function readDetail(res) {
  let detail = '';
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      detail = json.error?.message ?? json.message ?? json.error ?? json.detail ?? text;
    } catch {
      detail = text;
    }
  } catch {
    // body unreadable
  }
  return String(typeof detail === 'string' ? detail : JSON.stringify(detail)).trim().slice(0, 300);
}

// AiError for a non-2xx status and the provider's error detail.
export function httpError(status, detail) {
  let message;
  let code = 'http';
  if (status === 401 || status === 403) {
    message = `The provider rejected the API key (HTTP ${status}). Check it in the extension settings.`;
    code = 'auth';
  } else if (status === 402) {
    message = 'Your account with the provider has no remaining credit (HTTP 402).';
    code = 'quota';
  } else if (status === 404) {
    message = 'Model or endpoint not found (HTTP 404). Check the model name and base URL in the extension settings.';
    code = 'model';
  } else if (status === 429) {
    message = 'Rate limit or quota exceeded (HTTP 429). Try again shortly.';
    code = 'quota';
  } else if (status >= 500) {
    message = `The provider had a server error (HTTP ${status}). Try again later.`;
    code = 'server';
  } else {
    message = `The request failed (HTTP ${status}).`;
  }
  return new AiError(detail ? `${message} ${detail}` : message, { code, status });
}

// Adjusts the request body after a 400 that names an unsupported field. Returns false
// when there's nothing left to try.
function adapt(body, detail) {
  const d = detail.toLowerCase();
  if (d.includes('max_tokens') && 'max_tokens' in body) {
    // Newer OpenAI models only accept max_completion_tokens.
    body.max_completion_tokens = body.max_tokens;
    delete body.max_tokens;
    return true;
  }
  if (d.includes('temperature') && 'temperature' in body) {
    delete body.temperature; // reasoning models only allow the default
    return true;
  }
  if (d.includes('stream') && body.stream) {
    body.stream = false;
    return true;
  }
  return false;
}

// Reads an SSE chat completion stream. Calls onDelta(text) for answer text and
// onReasoning() while a reasoning model is thinking (its reasoning isn't shown).
async function readStream(res, { onDelta, onReasoning }) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let finishReason = null;
  let usage = null;
  const handleLine = (line) => {
    if (!line.startsWith('data:')) return false;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return true;
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return false;
    }
    if (json.error) throw new AiError(`The provider reported an error: ${json.error.message ?? JSON.stringify(json.error)}`, { code: 'server' });
    const choice = json.choices?.[0];
    const delta = choice?.delta?.content;
    if (delta) {
      text += delta;
      onDelta(delta);
    } else if (choice?.delta?.reasoning_content || choice?.delta?.reasoning) {
      onReasoning();
    }
    if (choice?.finish_reason) finishReason = choice.finish_reason;
    if (json.usage) usage = json.usage;
    return false;
  };
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? '' : lines.pop();
    for (const line of lines) {
      if (handleLine(line)) {
        reader.cancel().catch(() => {});
        return { text, finishReason, usage };
      }
    }
    if (done) return { text, finishReason, usage };
  }
}

// Streams a chat completion. Resolves to { text, truncated, usage }.
export async function streamChat({
  baseUrl, apiKey, model, messages, temperature, maxTokens, signal,
  onDelta = () => {}, onReasoning = () => {}, fetchImpl = fetch, timeoutMs = TIMEOUT_MS, retryDelayMs = 1500,
}) {
  if (!baseUrl) throw new AiError('No base URL set for the AI provider. Add one in the extension settings.', { code: 'config' });
  if (!model) throw new AiError('No model set for the AI provider. Add one in the extension settings.', { code: 'config' });
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const body = { model, messages, temperature, max_tokens: maxTokens, stream: true };
  let retried429 = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await request(`${baseUrl}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body) }, { fetchImpl, timeoutMs, signal });
    if (!res.ok) {
      const detail = await readDetail(res);
      if (res.status === 400 && adapt(body, detail)) continue;
      if (res.status === 429 && !retried429) {
        retried429 = true;
        await new Promise((r) => setTimeout(r, retryDelayMs));
        continue;
      }
      throw httpError(res.status, detail);
    }
    let result;
    try {
      if ((res.headers.get('content-type') ?? '').includes('text/event-stream') && res.body) {
        result = await readStream(res, { onDelta, onReasoning });
      } else {
        // Server ignored `stream` (or we turned it off): a plain JSON completion.
        const json = await res.json();
        const choice = json.choices?.[0];
        result = { text: choice?.message?.content ?? '', finishReason: choice?.finish_reason ?? null, usage: json.usage ?? null };
        if (result.text) onDelta(result.text);
      }
    } catch (err) {
      if (signal?.aborted) throw new AiError('Cancelled.', { code: 'aborted' });
      if (err instanceof AiError) throw err;
      throw new AiError(`The answer stream broke off (${err?.message ?? 'unknown error'}). Try again.`, { code: 'network' });
    }
    if (!result.text.trim()) throw new AiError('The model returned an empty answer.', { code: 'empty' });
    return { text: result.text, truncated: result.finishReason === 'length', usage: result.usage };
  }
  throw new AiError('The provider kept rejecting the request.', { code: 'http' });
}

// Model ids the key can use (GET {baseUrl}/models). Also a cheap way to check a key.
export async function listModels(baseUrl, apiKey, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  if (!baseUrl) throw new AiError('No base URL set.', { code: 'config' });
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
  const res = await request(`${baseUrl}/models`, { headers }, { fetchImpl, timeoutMs });
  if (!res.ok) throw httpError(res.status, await readDetail(res));
  const json = await res.json();
  return (json.data ?? json.models ?? []).map((m) => m.id ?? m.name).filter(Boolean).sort();
}
