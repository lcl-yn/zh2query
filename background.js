importScripts('shared/parse-translate.js');

const TRANSLATE_TIMEOUT_MS = 3000;

async function translateZhToEn(text) {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=en&dt=t&q=' +
    encodeURIComponent(text);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parseTranslateResponse(data);
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'TRANSLATE') return;

  translateZhToEn(String(message.text || ''))
    .then((translated) => sendResponse({ ok: true, text: translated }))
    .catch((err) =>
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : 'translate failed',
      })
    );

  return true;
});
