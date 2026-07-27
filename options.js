const enabledEl = document.getElementById('enabled');
const siteInput = document.getElementById('siteInput');
const addTlEl = document.getElementById('addTl');
const addBtn = document.getElementById('addBtn');
const siteList = document.getElementById('siteList');
const msgEl = document.getElementById('msg');

let sites = [];

function showMsg(text) {
  msgEl.textContent = text || '';
}

function fillTlSelect(selectEl, selected) {
  selectEl.innerHTML = '';
  TARGET_LANGS.forEach((lang) => {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    if (lang.code === selected) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

function renderList() {
  siteList.innerHTML = '';
  sites.forEach((site) => {
    const li = document.createElement('li');

    const hostSpan = document.createElement('span');
    hostSpan.className = 'host';
    hostSpan.textContent = site.host;

    const tlSelect = document.createElement('select');
    fillTlSelect(tlSelect, site.tl);
    tlSelect.setAttribute('aria-label', site.host + ' 翻译类型');
    tlSelect.addEventListener('change', async () => {
      site.tl = normalizeTl(tlSelect.value);
      await chrome.storage.sync.set({ sites });
    });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'danger';
    btn.textContent = '删除';
    btn.addEventListener('click', async () => {
      sites = sites.filter((s) => s.host !== site.host);
      await chrome.storage.sync.set({ sites });
      renderList();
    });

    li.appendChild(hostSpan);
    li.appendChild(tlSelect);
    li.appendChild(btn);
    siteList.appendChild(li);
  });
}

async function load() {
  fillTlSelect(addTlEl, 'en');
  const result = await chrome.storage.sync.get({
    enabled: true,
    sites: null,
  });
  enabledEl.checked = result.enabled !== false;
  const { sites: normalized, migrated } = migrateSites(result.sites);
  sites = normalized;
  if (!Array.isArray(result.sites) || migrated) {
    await chrome.storage.sync.set({ sites });
  }
  renderList();
}

enabledEl.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: enabledEl.checked });
});

async function addSite() {
  showMsg('');
  const host = normalizeSite(siteInput.value);
  if (!host) {
    showMsg('请输入有效域名，例如 wikipedia.org');
    return;
  }
  if (sites.some((s) => s.host === host)) {
    showMsg('该域名已在名单中');
    return;
  }
  const tl = normalizeTl(addTlEl.value);
  sites.push({ host, tl });
  sites.sort((a, b) => a.host.localeCompare(b.host));
  await chrome.storage.sync.set({ sites });
  siteInput.value = '';
  addTlEl.value = 'en';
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
