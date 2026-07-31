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
      },
      (result) => {
        enabled = result.enabled !== false;
        applySites(result.sites);
        globalInputTranslate = result.globalInputTranslate === true;
        globalInputTl =
          typeof normalizeTl === 'function'
            ? normalizeTl(result.globalInputTl)
            : result.globalInputTl || 'en';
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
    });
  } catch {
    enabled = true;
    applySites(sites);
  }

  function hasChinese(text) {
    return typeof text === 'string' && CHINESE_RE.test(text);
  }

  function isEditableField(el) {
    if (!el || el.disabled || el.readOnly) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag !== 'INPUT') return false;
    const type = (el.type || 'text').toLowerCase();
    return (
      type === 'text' ||
      type === 'search' ||
      type === '' ||
      type === 'url' ||
      !el.type
    );
  }

  function findSearchInput(eventTarget) {
    if (isEditableField(eventTarget) && hasChinese((eventTarget.value || '').trim())) {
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
    ];

    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && isEditableField(el)) return el;
    }
    return null;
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

  function isGoogleHost() {
    const h = location.hostname.toLowerCase();
    return h === 'google.com' || h.endsWith('.google.com') || /(^|\.)google\.[a-z.]+$/.test(h);
  }

  function continueFocusedSubmit(input, text) {
    if (!input || !document.contains(input)) return;
    setInputValue(input, text);
    const form = input.closest('form');
    if (form) {
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
      } else {
        form.submit();
      }
    }
  }

  function continueSearch(input, text) {
    if (input && document.contains(input)) {
      setInputValue(input, text);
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
      setInputValue(input, text);
    }
  }

  function requestTranslate(text, tl) {
    const useTl = tl || targetTl;
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { type: 'TRANSLATE', text, tl: useTl },
          (response) => {
            if (chrome.runtime.lastError) {
              resolve(null);
              return;
            }
            if (response && response.ok && typeof response.text === 'string') {
              resolve(response.text);
            } else {
              resolve(null);
            }
          }
        );
      } catch {
        resolve(null);
      }
    });
  }

  function pickQuery(event) {
    const target = event && event.target;
    const input = findSearchInput(target);
    if (!input) return null;
    const text = (input.value || '').trim();
    if (!text) return null;
    return { input, text };
  }

  function pickFocusedInput(event) {
    const t =
      (event && event.target && isEditableField(event.target) && event.target) ||
      (document.activeElement && isEditableField(document.activeElement)
        ? document.activeElement
        : null);
    if (!t) return null;
    const text = (t.value || '').trim();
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
        const next =
          translated && translated.trim() && translated.trim() !== original
            ? translated.trim()
            : original;
        continueFocusedSubmit(input, next);
      } catch {
        continueFocusedSubmit(input, original);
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
        const next =
          translated && translated.trim() && translated.trim() !== original
            ? translated.trim()
            : original;
        continueSearch(input, next);
      } catch {
        continueSearch(input, original);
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
    if (event.key !== 'Enter' || event.isComposing || event.repeat) return;

    const mode = resolveMode();
    if (mode === 'none') return;

    if (mode === 'site') {
      const t = event.target;
      if (!isEditableField(t) && !findSearchInput(t)) return;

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
