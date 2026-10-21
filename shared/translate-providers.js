const PROVIDER_GOOGLE_GTX = 'google_gtx';
const PROVIDER_MICROSOFT_EDGE = 'microsoft_edge';
const PROVIDER_BING_WEB = 'bing_web';
const PROVIDER_BAIDU = 'baidu';

const TRANSLATE_PROVIDERS = [
  {
    id: PROVIDER_GOOGLE_GTX,
    label: 'Google 免费接口',
    free: true,
    fallbackOrder: 3,
    needsCredentials: false,
  },
  {
    id: PROVIDER_MICROSOFT_EDGE,
    label: '微软免费接口',
    free: true,
    fallbackOrder: 1,
    needsCredentials: false,
  },
  {
    id: PROVIDER_BING_WEB,
    label: '必应免费接口',
    free: true,
    fallbackOrder: 2,
    needsCredentials: false,
  },
  {
    id: PROVIDER_BAIDU,
    label: '百度翻译',
    free: false,
    needsCredentials: true,
  },
];

const PROVIDER_IDS = new Set(TRANSLATE_PROVIDERS.map((p) => p.id));

const BAIDU_LANG = {
  en: 'en',
  ja: 'jp',
  ko: 'kor',
  fr: 'fra',
  de: 'de',
  es: 'spa',
};

const MICROSOFT_LANG = {
  en: 'en',
  ja: 'ja',
  ko: 'ko',
  fr: 'fr',
  de: 'de',
  es: 'es',
};

function normalizeProvider(v) {
  const id = String(v || '');
  return PROVIDER_IDS.has(id) ? id : PROVIDER_GOOGLE_GTX;
}

function listFreeProviders() {
  return TRANSLATE_PROVIDERS.filter((p) => p.free)
    .slice()
    .sort((a, b) => a.fallbackOrder - b.fallbackOrder);
}

/**
 * @param {string} primaryId
 * @param {{ baiduCredentialsOk?: boolean }} opts
 * @returns {string[]}
 */
function buildAttemptChain(primaryId, opts) {
  const primary = normalizeProvider(primaryId);
  const freeIds = listFreeProviders().map((p) => p.id);
  const baiduOk = !!(opts && opts.baiduCredentialsOk);

  if (primary === PROVIDER_BAIDU) {
    if (baiduOk) return [PROVIDER_BAIDU].concat(freeIds);
    return freeIds.slice();
  }

  const rest = freeIds.filter((id) => id !== primary);
  return [primary].concat(rest);
}

function baiduLangCode(tl) {
  const code = String(tl || '').toLowerCase();
  return BAIDU_LANG[code] || 'en';
}

function microsoftLangCode(tl) {
  const code = String(tl || '').toLowerCase();
  return MICROSOFT_LANG[code] || 'en';
}

function hasBaiduCredentials(appId, secret) {
  return String(appId || '').trim() !== '' && String(secret || '').trim() !== '';
}

function canUseBaiduProvider(provider, appId, secret) {
  return (
    normalizeProvider(provider) === PROVIDER_BAIDU &&
    hasBaiduCredentials(appId, secret)
  );
}

function parseBaiduTranslateResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected baidu response');
  }
  if (data.error_code != null && String(data.error_code) !== '0') {
    const msg = data.error_msg ? String(data.error_msg) : '';
    throw new Error(String(data.error_code) + (msg ? ' ' + msg : ''));
  }
  const list = data.trans_result;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('Empty baidu response');
  }
  const parts = list
    .map((row) => (row && typeof row.dst === 'string' ? row.dst : ''))
    .filter(Boolean);
  if (!parts.length) throw new Error('Empty baidu response');
  return parts.join('');
}

function parseMicrosoftTranslateResponse(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Empty microsoft response');
  }
  const text = data[0] && data[0].translations && data[0].translations[0]
    ? data[0].translations[0].text
    : null;
  if (typeof text !== 'string' || !text) {
    throw new Error('Empty microsoft response');
  }
  return text;
}

function parseBingSessionHtml(html) {
  const s = String(html || '');
  const igMatch = s.match(/\bIG\s*[=:]\s*"([A-F0-9]{32})"/i);
  const helperMatch = s.match(
    /params_AbusePreventionHelper\s*=\s*\[(\d+)\s*,\s*"([^"]+)"\s*,\s*(\d+)/
  );
  if (!igMatch || !helperMatch) {
    throw new Error('Bing session parse failed');
  }
  const iidMatch = s.match(/\bdata-iid="([^"]+)"/i);
  return {
    IG: igMatch[1],
    key: helperMatch[1],
    token: helperMatch[2],
    expirationInterval: Number(helperMatch[3]) || 3600000,
    IID: iidMatch ? iidMatch[1] : 'translator.5023',
  };
}

function parseBingTranslateResponse(data) {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (data.ShowCaptcha != null) {
      throw new Error('Bing captcha');
    }
    if (data.statusCode != null) {
      throw new Error('Bing ' + data.statusCode);
    }
  }
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Empty bing response');
  }
  const text =
    data[0] && data[0].translations && data[0].translations[0]
      ? data[0].translations[0].text
      : null;
  if (typeof text !== 'string' || !text) {
    throw new Error('Empty bing response');
  }
  return text;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PROVIDER_GOOGLE_GTX,
    PROVIDER_MICROSOFT_EDGE,
    PROVIDER_BING_WEB,
    PROVIDER_BAIDU,
    TRANSLATE_PROVIDERS,
    normalizeProvider,
    listFreeProviders,
    buildAttemptChain,
    baiduLangCode,
    microsoftLangCode,
    hasBaiduCredentials,
    canUseBaiduProvider,
    parseBaiduTranslateResponse,
    parseMicrosoftTranslateResponse,
    parseBingSessionHtml,
    parseBingTranslateResponse,
  };
}
