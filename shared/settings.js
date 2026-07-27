const SETTINGS_KEY = 'enabled';

async function getEnabled() {
  const result = await chrome.storage.sync.get({ [SETTINGS_KEY]: true });
  return result[SETTINGS_KEY] !== false;
}

async function setEnabled(value) {
  await chrome.storage.sync.set({ [SETTINGS_KEY]: Boolean(value) });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SETTINGS_KEY, getEnabled, setEnabled };
}
