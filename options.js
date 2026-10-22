const enabledEl = document.getElementById('enabled');
const siteInput = document.getElementById('siteInput');
const addTlEl = document.getElementById('addTl');
const addBtn = document.getElementById('addBtn');
const siteList = document.getElementById('siteList');
const msgEl = document.getElementById('msg');
const googleCard = document.getElementById('googleCard');
const microsoftCard = document.getElementById('microsoftCard');
const bingCard = document.getElementById('bingCard');
const baiduCard = document.getElementById('baiduCard');
const setGoogleDefaultBtn = document.getElementById('setGoogleDefaultBtn');
const setMicrosoftDefaultBtn = document.getElementById('setMicrosoftDefaultBtn');
const setBingDefaultBtn = document.getElementById('setBingDefaultBtn');
const setBaiduDefaultBtn = document.getElementById('setBaiduDefaultBtn');
const testGoogleBtn = document.getElementById('testGoogleBtn');
const testMicrosoftBtn = document.getElementById('testMicrosoftBtn');
const testBingBtn = document.getElementById('testBingBtn');
const testBaiduBtn = document.getElementById('testBaiduBtn');
const baiduAppIdEl = document.getElementById('baiduAppId');
const baiduSecretEl = document.getElementById('baiduSecret');
const saveBaiduBtn = document.getElementById('saveBaiduBtn');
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
  microsoftCard.classList.toggle(
    'is-active',
    currentProvider === PROVIDER_MICROSOFT_EDGE
  );
  bingCard.classList.toggle('is-active', currentProvider === PROVIDER_BING_WEB);
  baiduCard.classList.toggle('is-active', currentProvider === PROVIDER_BAIDU);
}

async function setDefaultProvider(providerId, successLabel) {
  const id = normalizeProvider(providerId);
  if (id === PROVIDER_BAIDU) {
    const appId = String(baiduAppIdEl.value || '').trim();
    const secret = String(baiduSecretEl.value || '').trim();
    if (!hasBaiduCredentials(appId, secret)) {
      showProviderMsg('请先填写百度 APP ID 和密钥', true);
      return;
    }
    await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  }
  await chrome.storage.sync.set({ translateProvider: id });
  updateProviderActiveUi(id);
  showProviderMsg('已设为默认：' + successLabel, false);
}

function testProvider(providerId) {
  showProviderMsg('测试中…', false);
  const run = () => {
    sendRuntimeMessage({
      type: 'TEST_TRANSLATE_PROVIDER',
      provider: providerId,
    })
      .then((res) => {
        if (res && res.ok) {
          showProviderMsg('OK：' + res.text, false);
        } else {
          showProviderMsg((res && res.error) || '测试失败', true);
        }
      })
      .catch((err) => {
        showProviderMsg(describeRuntimeError(err), true);
      });
  };
  if (providerId === PROVIDER_BAIDU) {
    const appId = String(baiduAppIdEl.value || '').trim();
    const secret = String(baiduSecretEl.value || '').trim();
    if (!hasBaiduCredentials(appId, secret)) {
      showProviderMsg('请先填写百度 APP ID 和密钥', true);
      return;
    }
    chrome.storage.local
      .set({ baiduAppId: appId, baiduSecret: secret })
      .then(run);
    return;
  }
  run();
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
    enableLabel.className = 'site-enable';
    enableLabel.title = '关闭后本站保留在名单中，但不自动翻译';
    const enableCb = document.createElement('input');
    enableCb.type = 'checkbox';
    enableCb.checked = site.enabled !== false;
    enableCb.setAttribute('aria-label', site.host + ' 本站翻译');
    enableCb.addEventListener('change', async () => {
      site.enabled = enableCb.checked;
      await chrome.storage.sync.set({ sites });
    });
    const enableText = document.createElement('span');
    enableText.textContent = '本站翻译';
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

setGoogleDefaultBtn.addEventListener('click', () => {
  setDefaultProvider(PROVIDER_GOOGLE_GTX, 'Google 免费接口');
});
setMicrosoftDefaultBtn.addEventListener('click', () => {
  setDefaultProvider(PROVIDER_MICROSOFT_EDGE, '微软免费接口');
});
setBingDefaultBtn.addEventListener('click', () => {
  setDefaultProvider(PROVIDER_BING_WEB, '必应免费接口');
});
setBaiduDefaultBtn.addEventListener('click', () => {
  setDefaultProvider(PROVIDER_BAIDU, '百度翻译');
});

testGoogleBtn.addEventListener('click', () => {
  testProvider(PROVIDER_GOOGLE_GTX);
});
testMicrosoftBtn.addEventListener('click', () => {
  testProvider(PROVIDER_MICROSOFT_EDGE);
});
testBingBtn.addEventListener('click', () => {
  testProvider(PROVIDER_BING_WEB);
});
testBaiduBtn.addEventListener('click', () => {
  testProvider(PROVIDER_BAIDU);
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
sendRuntimeMessage({ type: 'PING' }).catch((err) => {
  showProviderMsg(describeRuntimeError(err), true);
});
