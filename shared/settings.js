const SETTINGS_KEY = 'enabled';
const SITES_KEY = 'sites';
const TRANSLATE_PROVIDER_KEY = 'translateProvider';
const BAIDU_APP_ID_KEY = 'baiduAppId';
const BAIDU_SECRET_KEY = 'baiduSecret';

// DEFAULT_SITES comes from shared/sites.js when loaded via importScripts / tests
async function getEnabled() {
  const result = await chrome.storage.sync.get({ [SETTINGS_KEY]: true });
  return result[SETTINGS_KEY] !== false;
}

async function setEnabled(value) {
  await chrome.storage.sync.set({ [SETTINGS_KEY]: Boolean(value) });
}

async function getSites(defaultSites) {
  const fallback = Array.isArray(defaultSites) ? defaultSites : [];
  const result = await chrome.storage.sync.get({ [SITES_KEY]: fallback });
  return Array.isArray(result[SITES_KEY]) ? result[SITES_KEY] : fallback;
}

async function setSites(sites) {
  await chrome.storage.sync.set({ [SITES_KEY]: Array.isArray(sites) ? sites : [] });
}

const VALID_TRANSLATE_PROVIDERS = [
  'google_gtx',
  'microsoft_edge',
  'bing_web',
  'baidu',
];

function normalizeTranslateProvider(v) {
  return VALID_TRANSLATE_PROVIDERS.indexOf(v) >= 0 ? v : 'google_gtx';
}

async function getTranslateProvider() {
  const result = await chrome.storage.sync.get({
    [TRANSLATE_PROVIDER_KEY]: 'google_gtx',
  });
  return normalizeTranslateProvider(result[TRANSLATE_PROVIDER_KEY]);
}

async function setTranslateProvider(provider) {
  const v = normalizeTranslateProvider(provider);
  await chrome.storage.sync.set({ [TRANSLATE_PROVIDER_KEY]: v });
}

async function getBaiduCredentials() {
  const result = await chrome.storage.local.get({
    [BAIDU_APP_ID_KEY]: '',
    [BAIDU_SECRET_KEY]: '',
  });
  return {
    appId: String(result[BAIDU_APP_ID_KEY] || ''),
    secret: String(result[BAIDU_SECRET_KEY] || ''),
  };
}

async function setBaiduCredentials(appId, secret) {
  await chrome.storage.local.set({
    [BAIDU_APP_ID_KEY]: String(appId || '').trim(),
    [BAIDU_SECRET_KEY]: String(secret || '').trim(),
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SETTINGS_KEY,
    SITES_KEY,
    TRANSLATE_PROVIDER_KEY,
    BAIDU_APP_ID_KEY,
    BAIDU_SECRET_KEY,
    getEnabled,
    setEnabled,
    getSites,
    setSites,
    getTranslateProvider,
    setTranslateProvider,
    normalizeTranslateProvider,
    getBaiduCredentials,
    setBaiduCredentials,
  };
}
