const checkbox = document.getElementById('enabled');

async function load() {
  const result = await chrome.storage.sync.get({ enabled: true });
  checkbox.checked = result.enabled !== false;
}

checkbox.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: checkbox.checked });
});

load();
