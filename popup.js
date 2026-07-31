const checkbox = document.getElementById('enabled');
const showLastEl = document.getElementById('showLastTranslate');
const lastStatusEl = document.getElementById('lastStatus');
const openOptions = document.getElementById('openOptions');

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
  const [syncResult, localResult] = await Promise.all([
    chrome.storage.sync.get({ enabled: true, showLastTranslate: true }),
    chrome.storage.local.get({ lastTranslate: null }),
  ]);
  checkbox.checked = syncResult.enabled !== false;
  showLastEl.checked = syncResult.showLastTranslate !== false;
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

openOptions.addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

load();
