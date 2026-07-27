(function () {
  const CHINESE_RE = /[\u4e00-\u9fff]/;
  let translating = false;
  let enabled = true;

  try {
    chrome.storage.sync.get({ enabled: true }, (result) => {
      enabled = result.enabled !== false;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync' && changes.enabled) {
        enabled = changes.enabled.newValue !== false;
      }
    });
  } catch {
    enabled = true;
  }

  function hasChinese(text) {
    return typeof text === 'string' && CHINESE_RE.test(text);
  }

  function findSearchInput() {
    return (
      document.querySelector('textarea[name="q"]') ||
      document.querySelector('input[name="q"]') ||
      document.querySelector('form[role="search"] textarea') ||
      document.querySelector('form[role="search"] input[type="text"]') ||
      document.querySelector('textarea[aria-label][role="combobox"]') ||
      document.querySelector('input[aria-label][role="combobox"]')
    );
  }

  function setInputValue(input, value) {
    const proto =
      input.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function navigateWithQuery(text) {
    const url = new URL(location.href);
    url.pathname = '/search';
    url.searchParams.set('q', text);
    location.assign(url.toString());
  }

  function requestTranslate(text) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'TRANSLATE', text }, (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          if (response && response.ok && typeof response.text === 'string') {
            resolve(response.text);
          } else {
            resolve(null);
          }
        });
      } catch {
        resolve(null);
      }
    });
  }

  function pickQueryFromEvent(event) {
    const input = findSearchInput();
    if (input && (input.value || '').trim()) {
      return { input, text: (input.value || '').trim() };
    }
    return null;
  }

  /**
   * 必须同步 preventDefault：任何 await 之后再拦，Google 已经带着中文跳走了。
   */
  function handleSearchIntent(event) {
    if (translating || !enabled) return;

    const picked = pickQueryFromEvent(event);
    if (!picked) return;

    const { input, text: original } = picked;
    if (!hasChinese(original)) return;

    if (event) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
    }

    translating = true;
    (async () => {
      try {
        const translated = await requestTranslate(original);
        const next =
          translated && translated.trim() && translated.trim() !== original
            ? translated.trim()
            : original;

        if (input && document.contains(input)) {
          setInputValue(input, next);
        }
        navigateWithQuery(next);
      } catch {
        navigateWithQuery(original);
      } finally {
        setTimeout(() => {
          translating = false;
        }, 1500);
      }
    })();
  }

  function onKeyDown(event) {
    if (event.key !== 'Enter' || event.isComposing || event.repeat) return;
    const input = findSearchInput();
    if (!input) return;
    const t = event.target;
    if (t !== input && !input.contains(t) && !(t && t.closest && t.closest('[role="combobox"]'))) {
      // 仍允许：焦点在搜索框相关控件上
      if (!(t && (t.name === 'q' || (t.getAttribute && t.getAttribute('name') === 'q')))) {
        return;
      }
    }
    handleSearchIntent(event);
  }

  function onSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const input = findSearchInput();
    if (!input || !form.contains(input)) return;
    handleSearchIntent(event);
  }

  function onClick(event) {
    const btn = event.target.closest(
      'input[name="btnK"], button[aria-label="Google Search"], input[aria-label="Google Search"], button[type="submit"], center input[type="submit"]'
    );
    if (!btn) return;
    if (!findSearchInput()) return;
    handleSearchIntent(event);
  }

  /** 已带着中文 q 进入结果页时（拦截失败或地址栏直达）再改写一次 */
  function rewriteLandingQuery() {
    if (translating || !enabled) return;
    if (!location.pathname.startsWith('/search')) return;

    const q = (new URLSearchParams(location.search).get('q') || '').trim();
    if (!q || !hasChinese(q)) return;

    const flagKey = 'zh2en_rewritten:' + q;
    try {
      if (sessionStorage.getItem(flagKey)) return;
      sessionStorage.setItem(flagKey, '1');
    } catch {
      /* ignore */
    }

    translating = true;
    (async () => {
      try {
        const translated = await requestTranslate(q);
        const next =
          translated && translated.trim() && translated.trim() !== q
            ? translated.trim()
            : null;
        if (next) {
          navigateWithQuery(next);
        }
      } finally {
        setTimeout(() => {
          translating = false;
        }, 1500);
      }
    })();
  }

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('click', onClick, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', rewriteLandingQuery);
  } else {
    rewriteLandingQuery();
  }
})();
