const enabledEl = document.getElementById('enabled');
const siteInput = document.getElementById('siteInput');
const addTlEl = document.getElementById('addTl');
const addBtn = document.getElementById('addBtn');
const siteList = document.getElementById('siteList');
const msgEl = document.getElementById('msg');
const googleCard = document.getElementById('googleCard');
const baiduCard = document.getElementById('baiduCard');
const setGoogleDefaultBtn = document.getElementById('setGoogleDefaultBtn');
const setBaiduDefaultBtn = document.getElementById('setBaiduDefaultBtn');
const baiduAppIdEl = document.getElementById('baiduAppId');
const baiduSecretEl = document.getElementById('baiduSecret');
const saveBaiduBtn = document.getElementById('saveBaiduBtn');
const testBaiduBtn = document.getElementById('testBaiduBtn');
const providerMsg = document.getElementById('providerMsg');

let currentProvider = PROVIDER_GOOGLE_GTX;
let sites = [];

function showMsg(text) {
  msgEl.textContent = text || '';
}

function showProviderMsg(text, isError) {
  providerMsg.textContent = text || '';
  providerMsg.style.color = isError ? '#d93025' : '#188038';
}

function updateProviderActiveUi(provider) {
  currentProvider = normalizeProvider(provider);
  googleCard.classList.toggle('is-active', currentProvider === PROVIDER_GOOGLE_GTX);
  baiduCard.classList.toggle('is-active', currentProvider === PROVIDER_BAIDU);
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

    const enableLabel = document.createElement('label');
    enableLabel.title = '启用本站翻译';
    enableLabel.style.cssText =
      'display:flex;align-items:center;gap:4px;font-size:12px;color:#5f6368;cursor:pointer;flex-shrink:0;';
    const enableCb = document.createElement('input');
    enableCb.type = 'checkbox';
    enableCb.checked = site.enabled !== false;
    enableCb.setAttribute('aria-label', site.host + ' 启用翻译');
    enableCb.addEventListener('change', async () => {
      site.enabled = enableCb.checked;
      await chrome.storage.sync.set({ sites });
    });
    const enableText = document.createElement('span');
    enableText.textContent = '启用';
    enableLabel.appendChild(enableCb);
    enableLabel.appendChild(enableText);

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

    li.appendChild(enableLabel);
    li.appendChild(hostSpan);
    li.appendChild(tlSelect);
    li.appendChild(btn);
    siteList.appendChild(li);
  });
}

async function load() {
  fillTlSelect(addTlEl, 'en');
  const [syncResult, localResult] = await Promise.all([
    chrome.storage.sync.get({
      enabled: true,
      sites: null,
      translateProvider: 'google_gtx',
    }),
    chrome.storage.local.get({ baiduAppId: '', baiduSecret: '' }),
  ]);
  enabledEl.checked = syncResult.enabled !== false;
  const { sites: normalized, migrated } = migrateSites(syncResult.sites);
  sites = normalized;
  if (!Array.isArray(syncResult.sites) || migrated) {
    await chrome.storage.sync.set({ sites });
  }
  updateProviderActiveUi(syncResult.translateProvider);
  baiduAppIdEl.value = localResult.baiduAppId || '';
  baiduSecretEl.value = localResult.baiduSecret || '';
  renderList();
}

enabledEl.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: enabledEl.checked });
});

setGoogleDefaultBtn.addEventListener('click', async () => {
  await chrome.storage.sync.set({ translateProvider: PROVIDER_GOOGLE_GTX });
  updateProviderActiveUi(PROVIDER_GOOGLE_GTX);
  showProviderMsg('已设为默认：Google 免费接口', false);
});

setBaiduDefaultBtn.addEventListener('click', async () => {
  const appId = String(baiduAppIdEl.value || '').trim();
  const secret = String(baiduSecretEl.value || '').trim();
  if (!hasBaiduCredentials(appId, secret)) {
    showProviderMsg('请先填写百度 APP ID 和密钥', true);
    return;
  }
  await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  await chrome.storage.sync.set({ translateProvider: PROVIDER_BAIDU });
  updateProviderActiveUi(PROVIDER_BAIDU);
  showProviderMsg('已设为默认：百度翻译', false);
});

saveBaiduBtn.addEventListener('click', async () => {
  const appId = String(baiduAppIdEl.value || '').trim();
  const secret = String(baiduSecretEl.value || '').trim();
  if (!hasBaiduCredentials(appId, secret)) {
    showProviderMsg('APP ID 和密钥均不能为空', true);
    return;
  }
  await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  showProviderMsg('已保存百度凭证（仅本机）', false);
});

testBaiduBtn.addEventListener('click', async () => {
  showProviderMsg('测试中…', false);
  const appId = String(baiduAppIdEl.value || '').trim();
  const secret = String(baiduSecretEl.value || '').trim();
  if (!hasBaiduCredentials(appId, secret)) {
    showProviderMsg('请先填写百度 APP ID 和密钥', true);
    return;
  }
  await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  chrome.runtime.sendMessage(
    { type: 'TEST_TRANSLATE_PROVIDER', provider: 'baidu' },
    (res) => {
      if (chrome.runtime.lastError) {
        showProviderMsg(chrome.runtime.lastError.message, true);
        return;
      }
      if (res && res.ok) {
        showProviderMsg('OK：' + res.text, false);
      } else {
        showProviderMsg((res && res.error) || '测试失败', true);
      }
    }
  );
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
  sites.push({ host, tl, enabled: true });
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
