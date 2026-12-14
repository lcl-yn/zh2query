importScripts(
  'shared/parse-translate.js',
  'shared/sites.js',
  'shared/md5.js',
  'shared/baidu-sign.js',
  'shared/translate-providers.js'
);

const TRANSLATE_TIMEOUT_MS = 3000;
const TEST_TIMEOUT_MS = 8000;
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

const GOOGLE_TRANSLATE_PA_KEY = 'AIzaSyATBXajvzQLTDHEQbcpq0Ihe0vWDHmO520';

async function fetchJsonWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Google 免费翻译：Chrome 词典接口，失败则 translate-pa。
 * @param {string} text
 * @param {string} tl
 * @returns {Promise<string>}
 */
async function translateGoogleGtx(text, tl) {
  const target = normalizeTl(tl);
  const q = String(text);
  const errors = [];

  try {
    const url =
      'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=zh-CN&tl=' +
      encodeURIComponent(target) +
      '&q=' +
      encodeURIComponent(q);
    const data = await fetchJsonWithTimeout(url, {}, TRANSLATE_TIMEOUT_MS);
    return parseTranslateResponse(data);
  } catch (err) {
    errors.push(err && err.message ? err.message : String(err));
  }

  try {
    const data = await fetchJsonWithTimeout(
      'https://translate-pa.googleapis.com/v1/translateHtml',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json+protobuf',
          'X-Goog-API-Key': GOOGLE_TRANSLATE_PA_KEY,
        },
        body: JSON.stringify([[[q], 'zh-CN', target], 'te_lib']),
      },
      TRANSLATE_TIMEOUT_MS
    );
    return parseTranslateResponse(data);
  } catch (err) {
    errors.push(err && err.message ? err.message : String(err));
  }

  throw new Error(errors.filter(Boolean).join('; ') || 'google translate failed');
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

let bingSessionCache = {
  origin: '',
  IG: '',
  IID: '',
  key: '',
  token: '',
  expMs: 0,
};
let bingSessionInflight = null;

async function translateMicrosoftEdge(text, tl, timeoutMs) {
  const to = microsoftLangCode(normalizeTl(tl));
  const url =
    'https://edge.microsoft.com/translate/translatetext?from=zh-Hans&to=' +
    encodeURIComponent(to) +
    '&isEnterpriseClient=false';
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    timeoutMs || TRANSLATE_TIMEOUT_MS
  );
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([String(text)]),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parseMicrosoftTranslateResponse(data);
  } finally {
    clearTimeout(timer);
  }
}

function emptyBingSession() {
  return { origin: '', IG: '', IID: '', key: '', token: '', expMs: 0 };
}

async function getBingSession(timeoutMs) {
  const now = Date.now();
  if (bingSessionCache.token && bingSessionCache.expMs > now + 30000) {
    return bingSessionCache;
  }
  if (bingSessionInflight) return bingSessionInflight;
  bingSessionInflight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      timeoutMs || TRANSLATE_TIMEOUT_MS
    );
    try {
      const res = await fetch('https://www.bing.com/translator', {
        redirect: 'follow',
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      const sess = parseBingSessionHtml(html);
      const origin = new URL(res.url).origin;
      bingSessionCache = {
        origin,
        IG: sess.IG,
        IID: sess.IID,
        key: String(sess.key),
        token: sess.token,
        expMs: now + (sess.expirationInterval || 3600000),
      };
      return bingSessionCache;
    } finally {
      clearTimeout(timer);
      bingSessionInflight = null;
    }
  })();
  return bingSessionInflight;
}

async function translateBingWeb(text, tl, timeoutMs) {
  const limit = timeoutMs || TRANSLATE_TIMEOUT_MS;
  const runOnce = async () => {
    const sess = await getBingSession(limit);
    const to = microsoftLangCode(normalizeTl(tl));
    const url =
      sess.origin +
      '/ttranslatev3?isVertical=1&IG=' +
      encodeURIComponent(sess.IG) +
      '&IID=' +
      encodeURIComponent(sess.IID);
    const body = new URLSearchParams({
      fromLang: 'zh-Hans',
      to,
      text,
      token: sess.token,
      key: sess.key,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limit);
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const detail =
          data && data.statusCode != null ? ' Bing ' + data.statusCode : '';
        throw new Error('HTTP ' + res.status + detail);
      }
      return parseBingTranslateResponse(data);
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await runOnce();
  } catch (_err) {
    bingSessionCache = emptyBingSession();
    return await runOnce();
  }
}

async function invokeProvider(providerId, text, tl, creds) {
  const id = normalizeProvider(providerId);
  if (id === PROVIDER_BAIDU) {
    return translateBaidu(
      text,
      tl,
      creds.appId,
      creds.secret,
      TRANSLATE_TIMEOUT_MS
    );
  }
  if (id === PROVIDER_MICROSOFT_EDGE) {
    return translateMicrosoftEdge(text, tl);
  }
  if (id === PROVIDER_BING_WEB) {
    return translateBingWeb(text, tl);
  }
  return translateGoogleGtx(text, tl);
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
  const primary = normalizeProvider(sync.translateProvider);
  const appId = String(local.baiduAppId || '').trim();
  const secret = String(local.baiduSecret || '').trim();
  const creds = { appId, secret };
  const chain = buildAttemptChain(primary, {
    baiduCredentialsOk: hasBaiduCredentials(appId, secret),
  });

  let lastError = null;
  for (let i = 0; i < chain.length; i++) {
    const id = chain[i];
    try {
      const textOut = await invokeProvider(id, text, tl, creds);
      return {
        text: textOut,
        provider: id,
        fallback: i > 0,
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('translate failed');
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

  if (message.type === 'PING') {
    sendResponse({ ok: true });
    return;
  }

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
      const provider = normalizeProvider(message.provider);
      const local = await storageGet('local', {
        baiduAppId: '',
        baiduSecret: '',
      });
      const appId = String(local.baiduAppId || '').trim();
      const secret = String(local.baiduSecret || '').trim();
      try {
        if (provider === PROVIDER_BAIDU) {
          if (!hasBaiduCredentials(appId, secret)) {
            sendResponse({
              ok: false,
              error: '请先填写并保存百度 APP ID 和密钥',
            });
            return;
          }
          const text = await translateBaidu(
            '你好',
            'en',
            appId,
            secret,
            TEST_TIMEOUT_MS
          );
          sendResponse({ ok: true, text });
          return;
        }
        if (provider === PROVIDER_MICROSOFT_EDGE) {
          const text = await translateMicrosoftEdge(
            '你好',
            'en',
            TEST_TIMEOUT_MS
          );
          sendResponse({ ok: true, text });
          return;
        }
        if (provider === PROVIDER_BING_WEB) {
          const text = await translateBingWeb('你好', 'en', TEST_TIMEOUT_MS);
          sendResponse({ ok: true, text });
          return;
        }
        const text = await translateGoogleGtx('你好', 'en');
        sendResponse({ ok: true, text });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : 'test failed',
        });
      }
    })();
    return true;
  }
});
