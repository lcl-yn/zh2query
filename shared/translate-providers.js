const PROVIDER_GOOGLE_GTX = 'google_gtx';
const PROVIDER_BAIDU = 'baidu';

const BAIDU_LANG = {
  en: 'en',
  ja: 'jp',
  ko: 'kor',
  fr: 'fra',
  de: 'de',
  es: 'spa',
};

function normalizeProvider(v) {
  return v === PROVIDER_BAIDU ? PROVIDER_BAIDU : PROVIDER_GOOGLE_GTX;
}

function baiduLangCode(tl) {
  const code = String(tl || '').toLowerCase();
  return BAIDU_LANG[code] || 'en';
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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PROVIDER_GOOGLE_GTX,
    PROVIDER_BAIDU,
    normalizeProvider,
    baiduLangCode,
    hasBaiduCredentials,
    canUseBaiduProvider,
    parseBaiduTranslateResponse,
  };
}
