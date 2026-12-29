(function () {
  const CHINESE_RE = /[\u4e00-\u9fff]/;
  let translating = false;
  let enabled = true;
  let sites =
    typeof DEFAULT_SITES !== 'undefined'
      ? DEFAULT_SITES.map((s) => ({
          host: s.host,
          tl: s.tl,
          enabled: s.enabled !== false,
        }))
      : [];
  let siteAllowed = false;
  let targetTl = 'en';
  let globalInputTranslate = false;
  let globalInputTl = 'en';
  let timeoutReturn = false;

  function applySites(raw) {
    if (typeof migrateSites === 'function') {
      sites = migrateSites(raw).sites;
    } else if (Array.isArray(raw)) {
      sites = raw;
    }
    if (typeof isSiteTranslateEnabled === 'function') {
      siteAllowed = isSiteTranslateEnabled(location.hostname, sites);
    } else {
      siteAllowed =
        typeof hostMatchesAny === 'function' &&
        hostMatchesAny(location.hostname, sites);
    }
    targetTl =
      typeof getTargetLang === 'function'
        ? getTargetLang(location.hostname, sites)
        : 'en';
  }

  applySites(sites);

  function resolveMode() {
    if (enabled && siteAllowed) return 'site';
    if (globalInputTranslate) return 'global';
    return 'none';
  }

  try {
    chrome.storage.sync.get(
      {
        enabled: true,
        sites: null,
        globalInputTranslate: false,
        globalInputTl: 'en',
        timeoutReturn: false,
      },
      (result) => {
        enabled = result.enabled !== false;
        applySites(result.sites);
        globalInputTranslate = result.globalInputTranslate === true;
        globalInputTl =
          typeof normalizeTl === 'function'
            ? normalizeTl(result.globalInputTl)
            : result.globalInputTl || 'en';
        timeoutReturn = result.timeoutReturn === true;
      }
    );
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      if (changes.enabled) {
        enabled = changes.enabled.newValue !== false;
      }
      if (changes.sites) {
        applySites(changes.sites.newValue);
      }
      if (changes.globalInputTranslate) {
        globalInputTranslate = changes.globalInputTranslate.newValue === true;
      }
      if (changes.globalInputTl) {
        globalInputTl =
          typeof normalizeTl === 'function'
            ? normalizeTl(changes.globalInputTl.newValue)
            : changes.globalInputTl.newValue || 'en';
      }
      if (changes.timeoutReturn) {
        timeoutReturn = changes.timeoutReturn.newValue === true;
      }
    });
  } catch {
    enabled = true;
    applySites(sites);
  }

  function hasChinese(text) {
    return typeof text === 'string' && CHINESE_RE.test(text);
  }

  function checkEditable(el) {
    return typeof isEditableField === 'function' ? isEditableField(el) : false;
  }

  function checkContentEditable(el) {
    return typeof isContentEditable === 'function'
      ? isContentEditable(el)
      : false;
  }

  function readEditableText(el) {
    return typeof getEditableText === 'function'
      ? getEditableText(el)
      : String((el && el.value) || '');
  }

  function applyEditableValue(el, value) {
    if (typeof writeEditableValue === 'function') {
      return writeEditableValue(el, value);
    }
    const proto =
      el.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function dispatchEnter(el) {
    return typeof dispatchEnterKey === 'function'
      ? dispatchEnterKey(el)
      : false;
  }

  function findSearchInput(eventTarget) {
    if (checkEditable(eventTarget) && hasChinese(readEditableText(eventTarget).trim())) {
      return eventTarget;
    }

    const selectors = [
      'textarea[name="q"]',
      'input[name="q"]',
      'input[type="search"]',
      'form[role="search"] textarea',
      'form[role="search"] input[type="search"]',
      'form[role="search"] input[type="text"]',
      '#searchInput',
      '#search',
      'input[name="search"]',
      'input[name="search_query"]',
      'textarea[aria-label][role="combobox"]',
      'input[aria-label][role="combobox"]',
      '[contenteditable="true"]',
      '[contenteditable="plaintext-only"]',
    ];

    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && checkEditable(el)) return el;
    }
    return null;
  }

  function isGoogleHost() {
    const h = location.hostname.toLowerCase();
    return h === 'google.com' || h.endsWith('.google.com') || /(^|\.)google\.[a-z.]+$/.test(h);
  }

  function submitEditable(input) {
    // 等受控编辑器（ProseMirror / Lexical / React）同步完内部状态再触发提交
    setTimeout(() => {
      if (document.contains(input)) dispatchEnter(input);
    }, 30);
  }

  function continueFocusedSubmit(input, text) {
    if (!input || !document.contains(input)) return;
    applyEditableValue(input, text);
    if (checkContentEditable(input)) {
      submitEditable(input);
      return;
    }
    const form = input.closest('form');
    if (form) {
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
      } else {
        form.submit();
      }
      return;
    }
    dispatchEnter(input);
  }

  function continueSearch(input, text) {
    if (input && document.contains(input)) {
      applyEditableValue(input, text);
      if (checkContentEditable(input)) {
        submitEditable(input);
        return;
      }
      const form = input.closest('form');
      if (form) {
        translating = true;
        if (typeof form.requestSubmit === 'function') {
          form.requestSubmit();
        } else {
          form.submit();
        }
        setTimeout(() => {
          translating = false;
        }, 1500);
        return;
      }
    }

    const url = new URL(location.href);
    if (isGoogleHost()) {
      url.pathname = '/search';
      url.searchParams.set('q', text);
      location.assign(url.toString());
      return;
    }
    if (url.searchParams.has('q')) {
      url.searchParams.set('q', text);
      location.assign(url.toString());
      return;
    }
    if (url.searchParams.has('search')) {
      url.searchParams.set('search', text);
      location.assign(url.toString());
      return;
    }
    if (input && document.contains(input)) {
      dispatchEnter(input);
    }
  }

  function requestTranslate(text, tl) {
    const useTl = tl || targetTl;
    return sendRuntimeMessage({ type: 'TRANSLATE', text, tl: useTl })
      .then((response) => {
        if (response && response.ok && typeof response.text === 'string') {
          return response.text;
        }
        return null;
      })
      .catch(() => null);
  }

  function hasUsableTranslation(text) {
    return typeof text === 'string' && !!text.trim();
  }

  function pickQuery(event) {
    const target = event && event.target;
    const input = findSearchInput(target);
    if (!input) return null;
    const text = readEditableText(input).trim();
    if (!text) return null;
    return { input, text };
  }

  function pickFocusedInput(event) {
    const t =
      (event && event.target && checkEditable(event.target) && event.target) ||
      (document.activeElement && checkEditable(document.activeElement)
        ? document.activeElement
        : null);
    if (!t) return null;
    const text = readEditableText(t).trim();
    if (!text || !hasChinese(text)) return null;
    return { input: t, text };
  }

  function handleGlobalInputIntent(event) {
    if (translating || !globalInputTranslate) return;
    const picked = pickFocusedInput(event);
    if (!picked) return;

    if (event) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
    }

    const { input, text: original } = picked;
    translating = true;
    (async () => {
      try {
        const translated = await requestTranslate(original, globalInputTl);
        if (!hasUsableTranslation(translated) && timeoutReturn) return;
        const next =
          translated && translated.trim() && translated.trim() !== original
            ? translated.trim()
            : original;
        continueFocusedSubmit(input, next);
      } catch {
        if (!timeoutReturn) continueFocusedSubmit(input, original);
      } finally {
        setTimeout(() => {
          translating = false;
        }, 1500);
      }
    })();
  }

  function handleSearchIntent(event) {
    if (translating || !enabled || !siteAllowed) return;

    const picked = pickQuery(event);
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
        if (!hasUsableTranslation(translated) && timeoutReturn) return;
        const next =
          translated && translated.trim() && translated.trim() !== original
            ? translated.trim()
            : original;
        continueSearch(input, next);
      } catch {
        if (!timeoutReturn) continueSearch(input, original);
      } finally {
        setTimeout(() => {
          translating = false;
        }, 1500);
      }
    })();
  }

  function recordStatus(payload) {
    try {
      chrome.runtime.sendMessage(
        Object.assign({ type: 'RECORD_TRANSLATE_STATUS' }, payload),
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      /* ignore */
    }
  }

  function onKeyDown(event) {
    if (
      event.key !== 'Enter' ||
      event.isComposing ||
      event.repeat ||
      event.shiftKey
    ) {
      return;
    }

    const mode = resolveMode();
    if (mode === 'none') return;

    if (mode === 'site') {
      const t = event.target;
      if (!checkEditable(t) && !findSearchInput(t)) return;

      if (event.altKey) {
        const picked = pickQuery(event);
        if (picked && hasChinese(picked.text)) {
          recordStatus({
            q: picked.text,
            text: picked.text,
            provider: '',
            fallback: false,
            outcome: 'bypassed',
          });
        }
        return;
      }

      handleSearchIntent(event);
      return;
    }

    // mode === 'global'
    const picked = pickFocusedInput(event);
    if (!picked) return;

    if (event.altKey) {
      recordStatus({
        q: picked.text,
        text: picked.text,
        provider: '',
        fallback: false,
        outcome: 'bypassed',
      });
      return;
    }

    handleGlobalInputIntent(event);
  }

  function onSubmit(event) {
    if (!siteAllowed || !enabled) return;
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    handleSearchIntent(event);
  }

  function onClick(event) {
    if (!siteAllowed || !enabled) return;
    const btn = event.target.closest(
      [
        'input[name="btnK"]',
        'button[aria-label="Google Search"]',
        'input[aria-label="Google Search"]',
        'button[type="submit"]',
        'input[type="submit"]',
        'button.searchButton',
        '#searchButton',
        'button.cdx-search-input__end-button',
        'button[data-testid="send-button"]',
      ].join(', ')
    );
    if (!btn) return;
    handleSearchIntent(event);
  }

  function rewriteLandingQuery() {
    if (translating || !enabled || !siteAllowed) return;
    if (!isGoogleHost()) return;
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
          const url = new URL(location.href);
          url.searchParams.set('q', next);
          location.assign(url.toString());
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
