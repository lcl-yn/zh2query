const enabledEl = document.getElementById('enabled');
const siteInput = document.getElementById('siteInput');
const addBtn = document.getElementById('addBtn');
const siteList = document.getElementById('siteList');
const msgEl = document.getElementById('msg');

let sites = [];

function showMsg(text) {
  msgEl.textContent = text || '';
}

function renderList() {
  siteList.innerHTML = '';
  sites.forEach((site) => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = site;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'danger';
    btn.textContent = '删除';
    btn.addEventListener('click', async () => {
      sites = sites.filter((s) => s !== site);
      await chrome.storage.sync.set({ sites });
      renderList();
    });
    li.appendChild(span);
    li.appendChild(btn);
    siteList.appendChild(li);
  });
}

async function load() {
  const result = await chrome.storage.sync.get({
    enabled: true,
    sites: DEFAULT_SITES.slice(),
  });
  enabledEl.checked = result.enabled !== false;
  sites = Array.isArray(result.sites) ? result.sites.slice() : DEFAULT_SITES.slice();
  if (!Array.isArray(result.sites)) {
    await chrome.storage.sync.set({ sites });
  }
  renderList();
}

enabledEl.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: enabledEl.checked });
});

async function addSite() {
  showMsg('');
  const normalized = normalizeSite(siteInput.value);
  if (!normalized) {
    showMsg('请输入有效域名，例如 wikipedia.org');
    return;
  }
  if (sites.includes(normalized)) {
    showMsg('该域名已在名单中');
    return;
  }
  sites.push(normalized);
  sites.sort();
  await chrome.storage.sync.set({ sites });
  siteInput.value = '';
  renderList();
}

addBtn.addEventListener('click', addSite);
siteInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addSite();
  }
});

load();
