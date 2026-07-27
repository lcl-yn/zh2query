const checkbox = document.getElementById('enabled');
const openOptions = document.getElementById('openOptions');

async function load() {
  const result = await chrome.storage.sync.get({ enabled: true });
  checkbox.checked = result.enabled !== false;
}

checkbox.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: checkbox.checked });
});

openOptions.addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

load();
