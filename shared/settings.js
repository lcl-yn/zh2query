const SETTINGS_KEY = 'enabled';
const SITES_KEY = 'sites';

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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SETTINGS_KEY,
    SITES_KEY,
    getEnabled,
    setEnabled,
    getSites,
    setSites,
  };
}
