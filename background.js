importScripts(
  'shared/parse-translate.js',
  'shared/sites.js',
  'shared/md5.js',
  'shared/baidu-sign.js',
  'shared/translate-providers.js'
);

const TRANSLATE_TIMEOUT_MS = 3000;
const TEST_TIMEOUT_MS = 5000;
const LAST_TRANSLATE_KEY = 'lastTranslate';

function storageGet(area, defaults) {
  return new Promise((resolve) => {
    chrome.storage[area].get(defaults, resolve);
  });
}

function storageSet(area, values) {
  return new Promise((resolve) => {
    chrome.storage[area].set(values, resolve);
  });
}

function clip(text, max) {
  const s = String(text || '');
  if (s.length <= max) return s;
  return s.slice(0, max) + '…';
}

async function saveLastTranslate(entry) {
  await storageSet('local', {
    [LAST_TRANSLATE_KEY]: {
      at: Date.now(),
      q: clip(entry.q, 80),
      text: clip(entry.text, 80),
      provider: entry.provider || '',
      fallback: !!entry.fallback,
      outcome: entry.outcome || 'ok',
    },
  });
}

async function translateGoogleGtx(text, tl) {
  const target = normalizeTl(tl);
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=' +
    encodeURIComponent(target) +
    '&dt=t&q=' +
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

async function translateBaidu(text, tl, appId, secret, timeoutMs) {
  const salt = String(Date.now());
  const sign = buildBaiduSign(appId, text, salt, secret);
  const params = new URLSearchParams({
    q: text,
    from: 'zh',
    to: baiduLangCode(normalizeTl(tl)),
    appid: appId,
    salt,
    sign,
  });
  const url =
    'https://fanyi-api.baidu.com/api/trans/vip/translate?' + params.toString();
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    timeoutMs || TRANSLATE_TIMEOUT_MS
  );
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parseBaiduTranslateResponse(data);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @returns {Promise<{ text: string, provider: string, fallback: boolean }>}
 */
async function translateRouter(text, tl) {
  const sync = await storageGet('sync', { translateProvider: 'google_gtx' });
  const local = await storageGet('local', {
    baiduAppId: '',
    baiduSecret: '',
  });
  const provider = normalizeProvider(sync.translateProvider);
  const appId = String(local.baiduAppId || '').trim();
  const secret = String(local.baiduSecret || '').trim();

  if (canUseBaiduProvider(provider, appId, secret)) {
    try {
      const textOut = await translateBaidu(
        text,
        tl,
        appId,
        secret,
        TRANSLATE_TIMEOUT_MS
      );
      return {
        text: textOut,
        provider: PROVIDER_BAIDU,
        fallback: false,
      };
    } catch (_err) {
      /* silent fallback to Google; never log secrets */
      const textOut = await translateGoogleGtx(text, tl);
      return {
        text: textOut,
        provider: PROVIDER_GOOGLE_GTX,
        fallback: true,
      };
    }
  }

  const textOut = await translateGoogleGtx(text, tl);
  return {
    text: textOut,
    provider: PROVIDER_GOOGLE_GTX,
    fallback: false,
  };
}

function ensureSitesMigrated() {
  chrome.storage.sync.get({ sites: null, enabled: true }, (result) => {
    const patch = {};
    if (typeof result.enabled !== 'boolean') {
      patch.enabled = true;
    }
    const { sites, migrated } = migrateSites(result.sites);
    if (!Array.isArray(result.sites) || migrated) {
      patch.sites = sites;
    }
    if (Object.keys(patch).length) {
      chrome.storage.sync.set(patch);
    }
  });
}

chrome.runtime.onInstalled.addListener(ensureSitesMigrated);
ensureSitesMigrated();

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === 'TRANSLATE') {
    const q = String(message.text || '');
    translateRouter(q, message.tl)
      .then(async (result) => {
        await saveLastTranslate({
          q,
          text: result.text,
          provider: result.provider,
          fallback: result.fallback,
          outcome: result.fallback ? 'fallback' : 'ok',
        });
        sendResponse({
          ok: true,
          text: result.text,
          provider: result.provider,
          fallback: result.fallback,
        });
      })
      .catch(async (err) => {
        const error =
          err && err.message ? err.message : 'translate failed';
        await saveLastTranslate({
          q,
          text: '',
          provider: '',
          fallback: false,
          outcome: 'failed',
        });
        sendResponse({
          ok: false,
          error,
        });
      });
    return true;
  }

  if (message.type === 'RECORD_TRANSLATE_STATUS') {
    saveLastTranslate({
      q: message.q || '',
      text: message.text || '',
      provider: message.provider || '',
      fallback: !!message.fallback,
      outcome: message.outcome || 'ok',
    })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'TEST_TRANSLATE_PROVIDER') {
    (async () => {
      const local = await storageGet('local', {
        baiduAppId: '',
        baiduSecret: '',
      });
      const appId = String(local.baiduAppId || '').trim();
      const secret = String(local.baiduSecret || '').trim();
      if (!hasBaiduCredentials(appId, secret)) {
        sendResponse({
          ok: false,
          error: '请先填写并保存百度 APP ID 和密钥',
        });
        return;
      }
      try {
        const text = await translateBaidu(
          '测试',
          'en',
          appId,
          secret,
          TEST_TIMEOUT_MS
        );
        sendResponse({ ok: true, text });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : 'baidu test failed',
        });
      }
    })();
    return true;
  }
});
