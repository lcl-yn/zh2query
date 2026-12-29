/**
 * 浏览器原生 Side Panel：展示当前网页聊天区域的中文对照副本。
 * 原页面 DOM 完全不变，仅通过内容脚本采集区域快照与样式表，
 * 在侧边面板内原地替换文本节点与属性文案，保持样式与版式。
 */
(function () {
  if (window.__zh2qSidePanelLoaded) return;
  window.__zh2qSidePanelLoaded = true;

  const FRAME_ID = 'zh2q-sp-frame';
  const STATUS_ID = 'zh2q-sp-status';
  const LOADING_ID = 'zh2q-sp-loading';
  const FOLLOW_INTERVAL_MS = 5000;

  const translationCache = new Map(); // 原文 -> 中文
  const records = new Map();
  let showingOriginal = false;
  let autoFollow = true;
  let generation = 0;
  let activeTabId = null;
  let lastSignature = '';
  let followTimer = null;
  let loading = false;
  let pendingReload = false;
  let frameDoc = null;

  function setLoading(visible) {
    const el = document.getElementById(LOADING_ID);
    if (el) el.hidden = !visible;
  }

  function setStatus(text, isError) {
    const el = document.getElementById(STATUS_ID);
    if (!el) return;
    el.textContent = text || '';
    el.title = text || '';
    if (el.classList) el.classList.toggle('is-error', !!isError);
  }

  function requestTranslate(text) {
    return sendRuntimeMessage({
      type: 'TRANSLATE',
      text,
      tl: 'zh-CN',
      sl: 'auto',
      skipStatus: true,
    })
      .then((res) =>
        res && res.ok && typeof res.text === 'string' ? res.text.trim() : null
      )
      .catch(() => null);
  }

  function applyRecord(rec, value) {
    try {
      if (rec.kind === 'text') rec.node.nodeValue = value;
      else if (rec.node.setAttribute) rec.node.setAttribute(rec.attr, value);
    } catch {
      /* detached node */
    }
  }

  function saveRecord(item, translated) {
    const rec = {
      kind: item.kind,
      node: item.node,
      attr: item.attr,
      original: item.original,
      translated,
    };
    records.set(item.kind === 'text' ? item.node : item.node + '|' + item.attr, rec);
    translationCache.set(item.text, translated);
    applyRecord(rec, showingOriginal ? rec.original : rec.translated);
  }

  async function mapLimit(list, limit, worker) {
    const results = new Array(list.length);
    let cursor = 0;
    const runners = [];
    const count = Math.min(limit, list.length);
    for (let i = 0; i < count; i++) {
      runners.push(
        (async () => {
          while (cursor < list.length) {
            const idx = cursor++;
            results[idx] = await worker(list[idx], idx);
          }
        })()
      );
    }
    await Promise.all(runners);
    return results;
  }

  async function translateItems(items, gen) {
    const batches = makeBatches(items, 1200, 20);
    let ok = 0;
    for (let i = 0; i < batches.length; i++) {
      if (gen !== generation) return 0;
      const batch = batches[i];
      setStatus('正在翻译中文对照… ' + (i + 1) + '/' + batches.length);
      const translated = await requestTranslate(batch.joined);
      const lines = translated ? splitBatchResult(translated, batch.items.length) : null;
      if (lines) {
        for (let j = 0; j < batch.items.length; j++) {
          const item = batch.items[j];
          const line = lines[j] || '';
          if (line) {
            saveRecord(item, line);
            ok++;
          }
        }
      } else {
        const flags = await mapLimit(batch.items, 3, async (item) => {
          const out = await requestTranslate(item.text);
          if (!out) return false;
          const single = out.replace(/\n+/g, ' ').trim();
          if (!single) return false;
          saveRecord(item, single);
          return true;
        });
        ok += flags.filter(Boolean).length;
      }
    }
    return ok;
  }

  function toggleOriginal(show) {
    showingOriginal = show;
    for (const rec of records.values()) {
      applyRecord(rec, show ? rec.original : rec.translated);
    }
    const btn = document.getElementById('zh2q-sp-toggle');
    if (btn) btn.textContent = show ? '显示译文' : '查看原文';
    setStatus(
      show
        ? '当前显示原文副本（样式不变）'
        : '当前显示中文译文 · 共 ' + records.size + ' 段'
    );
  }

  function signatureOf(snapshot) {
    const html = String((snapshot && snapshot.regionHtml) || '');
    const css = String((snapshot && snapshot.styleHtml) || '');
    return html.length + ':' + css.length + ':' + html.slice(0, 140) + ':' + html.slice(-140);
  }

  function bindFrameInteractions(doc) {
    if (!doc || typeof doc.addEventListener !== 'function') return;
    try {
      doc.addEventListener(
        'click',
        (e) => {
          const target = e.target;
          const anchor =
            target && typeof target.closest === 'function' ? target.closest('a[href]') : null;
          if (!anchor) return;
          e.preventDefault();
          e.stopPropagation();
          const href = anchor.href || anchor.getAttribute('href') || '';
          if (/^https?:\/\//i.test(href) && chrome.tabs && typeof chrome.tabs.create === 'function') {
            chrome.tabs.create({ url: href });
          }
        },
        true
      );
    } catch {
      /* ignore */
    }
    bindFrameWheel(doc);
  }

  /** 从 el 向上查找在 deltaY 方向上还能滚动的滚动容器。 */
  function scrollChainHasRoom(el, doc, view, deltaY) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      let overflowY = '';
      try {
        overflowY = view.getComputedStyle(cur).overflowY;
      } catch {
        overflowY = '';
      }
      if (overflowY === 'auto' || overflowY === 'scroll') {
        const max = cur.scrollHeight - cur.clientHeight;
        if (max > 1 && (deltaY < 0 ? cur.scrollTop > 0 : cur.scrollTop < max - 1)) return true;
      }
      if (cur === doc.documentElement) break;
      cur = cur.parentNode;
    }
    return false;
  }

  /**
   * 原网页的内部滚动容器（如 ChatGPT 的消息列表）复制过来后往往已没有滚动空间，
   * 却仍会拦截滚轮事件，导致侧边面板整体滚不动。这里在滚轮无法滚动任何容器时，
   * 直接滚动面板页面本身。
   */
  function bindFrameWheel(doc) {
    const view = doc && doc.defaultView;
    if (!view || typeof view.scrollBy !== 'function') return;
    try {
      doc.addEventListener(
        'wheel',
        (e) => {
          if (!e || typeof e.deltaY !== 'number' || !e.deltaY) return;
          const target = e.target && e.target.nodeType === 1 ? e.target : doc.body;
          if (scrollChainHasRoom(target, doc, view, e.deltaY)) return; // 浏览器默认滚动即可
          const scroller = doc.scrollingElement || doc.documentElement;
          if (!scroller) return;
          const max = scroller.scrollHeight - scroller.clientHeight;
          const room =
            max > 1 && (e.deltaY < 0 ? scroller.scrollTop > 0 : scroller.scrollTop < max - 1);
          if (!room) return;
          if (typeof e.preventDefault === 'function') e.preventDefault();
          view.scrollBy(0, e.deltaY);
        },
        { passive: false }
      );
    } catch {
      /* ignore */
    }
  }

  async function getActiveTabId() {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs && tabs[0];
      return tab && tab.id != null ? tab.id : null;
    } catch {
      return activeTabId;
    }
  }

  async function load(tabId, force) {
    if (loading) {
      // 正在加载时又收到刷新请求（如手动选区完成）：记下来，当前这轮结束后立即再加载一次
      pendingReload = { tabId, force };
      return;
    }
    loading = true;
    const gen = ++generation;
    try {
      const targetId = tabId != null ? tabId : await getActiveTabId();
      if (targetId == null) {
        setStatus('未找到当前网页标签页', true);
        return;
      }
      const res = await sendRuntimeMessage({
        type: 'SIDE_PANEL_SNAPSHOT',
        tabId: targetId,
      });
      if (gen !== generation) return;
      if (!res || !res.ok || !res.snapshot) {
        setStatus((res && res.error) || '采集当前页面失败', true);
        return;
      }
      activeTabId = res.tabId != null ? res.tabId : targetId;
      const sig = signatureOf(res.snapshot);
      if (!force && sig === lastSignature && records.size) return;
      lastSignature = sig;

      const frame = document.getElementById(FRAME_ID);
      if (!frame || typeof mountSidePanelSnapshot !== 'function') {
        setStatus('侧边面板渲染模块未加载', true);
        return;
      }
      setLoading(true);
      const prevScroll =
        frameDoc && frameDoc.defaultView && typeof frameDoc.defaultView.scrollY === 'number'
          ? frameDoc.defaultView.scrollY
          : 0;
      const doc = await mountSidePanelSnapshot(frame, res.snapshot, res.fetchedStyles);
      if (gen !== generation) return;
      if (!doc || !doc.body) {
        setStatus('侧边面板渲染失败', true);
        return;
      }
      frameDoc = doc;
      bindFrameInteractions(doc);
      if (prevScroll && doc.defaultView && typeof doc.defaultView.scrollTo === 'function') {
        try {
          doc.defaultView.scrollTo(0, prevScroll);
        } catch {
          /* ignore */
        }
      }
      records.clear();
      const items = collectMirrorItems(doc.body, doc);
      const cached = [];
      const pending = [];
      for (const item of items) {
        const hit = translationCache.get(item.text);
        if (hit) cached.push({ item, hit });
        else pending.push(item);
      }
      for (const { item, hit } of cached) saveRecord(item, hit);

      if (showingOriginal) toggleOriginal(true);
      else setStatus('正在翻译中文对照… 已缓存 ' + cached.length + ' 段');

      if (pending.length) await translateItems(pending, gen);
      if (gen !== generation) return;
      setStatus(
        '中文对照 · ' +
          detectLanguageLabel(items.map((x) => x.original)) +
          ' · 已翻译 ' +
          records.size +
          ' 段' +
          (showingOriginal ? '（当前显示原文）' : '')
      );
    } catch (err) {
      setStatus(err && err.message ? err.message : '加载失败', true);
    } finally {
      loading = false;
      setLoading(false);
      if (pendingReload) {
        const next = pendingReload;
        pendingReload = null;
        load(next.tabId, next.force);
      }
    }
  }

  function bindUi() {
    const toggleBtn = document.getElementById('zh2q-sp-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => toggleOriginal(!showingOriginal));
    }
    const refreshBtn = document.getElementById('zh2q-sp-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => load(activeTabId, true));
    }
    const pickBtn = document.getElementById('zh2q-sp-pick');
    if (pickBtn) {
      pickBtn.addEventListener('click', () => {
        sendRuntimeMessage({ type: 'SIDE_PANEL_PICK', tabId: activeTabId })
          .then((res) => {
            if (res && res.ok) setStatus('请在网页上单击要显示的内容区域（Esc 取消）');
            else setStatus((res && res.error) || '框选失败', true);
          })
          .catch(() => setStatus('框选失败', true));
      });
    }
    const followEl = document.getElementById('zh2q-sp-follow');
    if (followEl) {
      followEl.addEventListener('change', (e) => {
        autoFollow = e.target.checked;
        setStatus(autoFollow ? '实时跟随已开启' : '实时跟随已暂停');
      });
    }
    const optionsBtn = document.getElementById('zh2q-sp-options');
    if (optionsBtn) {
      optionsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
    }
  }

  try {
    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === 'SIDE_PANEL_REGION_PICKED') {
        setStatus('已更新对照区域，正在同步…');
        load(activeTabId, true);
      }
    });
    chrome.tabs.onActivated.addListener((info) => {
      if (info && info.tabId != null) load(info.tabId, true);
    });
  } catch {
    /* ignore */
  }

  bindUi();
  load(null, true).then(() => {
    followTimer = setInterval(() => {
      if (autoFollow) load(activeTabId, false);
    }, FOLLOW_INTERVAL_MS);
  });
})();
