const checkbox = document.getElementById('enabled');
const showLastEl = document.getElementById('showLastTranslate');
const lastStatusEl = document.getElementById('lastStatus');
const openOptions = document.getElementById('openOptions');
const globalInputEl = document.getElementById('globalInputTranslate');
const globalTlEl = document.getElementById('globalInputTl');
const timeoutReturnEl = document.getElementById('timeoutReturn');
const pageTranslateBtn = document.getElementById('pageTranslateBtn');

function fillGlobalTlOptions() {
  const langs =
    typeof TARGET_LANGS !== 'undefined'
      ? TARGET_LANGS
      : [
          { code: 'en', label: '中译英' },
          { code: 'ja', label: '中译日' },
          { code: 'ko', label: '中译韩' },
          { code: 'fr', label: '中译法' },
          { code: 'de', label: '中译德' },
          { code: 'es', label: '中译西' },
        ];
  globalTlEl.innerHTML = '';
  langs.forEach((lang) => {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    globalTlEl.appendChild(opt);
  });
}

function syncGlobalTlEnabled() {
  globalTlEl.disabled = !globalInputEl.checked;
}

function providerLabel(provider, fallback) {
  if (provider === 'baidu') return '百度翻译';
  if (provider === 'microsoft_edge') {
    return fallback ? '微软（降级）' : '微软免费接口';
  }
  if (provider === 'bing_web') {
    return fallback ? '必应（降级）' : '必应免费接口';
  }
  if (provider === 'google_gtx') {
    return fallback ? 'Google（降级）' : 'Google 免费接口';
  }
  return '';
}

function formatTime(at) {
  if (!at) return '';
  try {
    return new Date(at).toLocaleString();
  } catch {
    return '';
  }
}

function renderLastStatus(entry, show) {
  if (!show) {
    lastStatusEl.style.display = 'none';
    return;
  }
  lastStatusEl.style.display = '';
  lastStatusEl.className = 'status muted';

  if (!entry || !entry.at) {
    lastStatusEl.textContent = '最近尚无翻译记录';
    return;
  }

  const outcome = entry.outcome || 'ok';
  let title = '最近翻译';
  if (outcome === 'fallback') {
    title = '最近翻译（已降级）';
    lastStatusEl.className = 'status warn';
  } else if (outcome === 'failed') {
    title = '最近翻译失败';
    lastStatusEl.className = 'status error';
  } else if (outcome === 'bypassed') {
    title = '最近已绕过翻译';
    lastStatusEl.className = 'status muted';
  } else {
    lastStatusEl.className = 'status';
  }

  const engine = providerLabel(entry.provider, entry.fallback);
  const lines = [
    '<div class="label">' + title + '</div>',
    entry.q ? '原文：' + escapeHtml(entry.q) : '',
    entry.text && outcome !== 'bypassed' && outcome !== 'failed'
      ? '译文：' + escapeHtml(entry.text)
      : '',
    engine ? '引擎：' + escapeHtml(engine) : '',
    formatTime(entry.at) ? '时间：' + escapeHtml(formatTime(entry.at)) : '',
  ].filter(Boolean);

  lastStatusEl.innerHTML = lines.join('<br/>');
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function load() {
  fillGlobalTlOptions();
  const [syncResult, localResult] = await Promise.all([
    chrome.storage.sync.get({
      enabled: true,
      showLastTranslate: true,
      globalInputTranslate: false,
      globalInputTl: 'en',
      timeoutReturn: false,
    }),
    chrome.storage.local.get({ lastTranslate: null }),
  ]);
  checkbox.checked = syncResult.enabled !== false;
  showLastEl.checked = syncResult.showLastTranslate !== false;
  globalInputEl.checked = syncResult.globalInputTranslate === true;
  const tl =
    typeof normalizeTl === 'function'
      ? normalizeTl(syncResult.globalInputTl)
      : syncResult.globalInputTl || 'en';
  globalTlEl.value = tl;
  timeoutReturnEl.checked = syncResult.timeoutReturn === true;
  syncGlobalTlEnabled();
  renderLastStatus(localResult.lastTranslate, showLastEl.checked);
}

checkbox.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: checkbox.checked });
});

showLastEl.addEventListener('change', async () => {
  await chrome.storage.sync.set({ showLastTranslate: showLastEl.checked });
  const localResult = await chrome.storage.local.get({ lastTranslate: null });
  renderLastStatus(localResult.lastTranslate, showLastEl.checked);
});

globalInputEl.addEventListener('change', async () => {
  syncGlobalTlEnabled();
  await chrome.storage.sync.set({
    globalInputTranslate: globalInputEl.checked,
  });
});

globalTlEl.addEventListener('change', async () => {
  const tl =
    typeof normalizeTl === 'function'
      ? normalizeTl(globalTlEl.value)
      : globalTlEl.value;
  await chrome.storage.sync.set({ globalInputTl: tl });
});

timeoutReturnEl.addEventListener('change', async () => {
  await chrome.storage.sync.set({ timeoutReturn: timeoutReturnEl.checked });
});

openOptions.addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

pageTranslateBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab || tab.id == null) return;
  if (!chrome.sidePanel || !chrome.sidePanel.open) {
    alert('当前浏览器不支持原生 Side Panel（需要 Chrome / Edge 114 及以上版本）');
    return;
  }
  pageTranslateBtn.disabled = true;
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
    window.close();
  } catch (err) {
    alert('打开中文对照侧边面板失败：' + describeRuntimeError(err));
  } finally {
    pageTranslateBtn.disabled = false;
  }
});

load();
