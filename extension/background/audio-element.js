// Plays audio bytes with an <audio> element. Used by the Firefox background page (which
// has a DOM) and by the Chrome offscreen document. Starting a new clip stops the old one.

let current = null;

// Resolves when playback ends (or is interrupted by a newer clip); rejects on errors.
export function playBytes(bytes, mime = 'audio/mpeg') {
  current?.stop();
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const audio = new Audio(url);
  return new Promise((resolve, reject) => {
    const finish = (fn, value) => {
      audio.onended = audio.onerror = null;
      URL.revokeObjectURL(url);
      if (current?.audio === audio) current = null;
      fn(value);
    };
    current = {
      audio,
      stop() {
        audio.pause();
        finish(resolve, { interrupted: true });
      },
    };
    audio.onended = () => finish(resolve, { interrupted: false });
    audio.onerror = () => finish(reject, new Error(`the audio could not be decoded (${audio.error?.message || `code ${audio.error?.code}`})`));
    audio.play().catch((err) => finish(reject, err));
  });
}
