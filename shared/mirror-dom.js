/**
 * 镜像网页 DOM / 样式采集与还原工具。
 * 目标：把当前页面的 DOM 结构与 CSS 原样复制到镜像页，仅替换文本，从而保留样式。
 */

const MIRROR_URL_ATTRS = [
  'href',
  'src',
  'poster',
  'data',
  'action',
  'formaction',
  'background',
  'xlink:href',
];

const MIRROR_STRIP_SELECTOR = [
  'script',
  'noscript',
  'base',
  'meta[http-equiv="refresh" i]',
  'meta[http-equiv="content-security-policy" i]',
].join(', ');

/** 把相对 URL 解析为绝对 URL（保留 data/blob/锚点等）；base 缺省时返回原文。 */
function absolutizeUrl(raw, base) {
  if (typeof raw !== 'string') return raw;
  const value = raw.trim();
  if (!value || !base) return raw;
  if (/^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(value)) return raw;
  try {
    return new URL(value, base).href;
  } catch {
    return raw;
  }
}

/** 处理 srcset 中每个候选 URL。 */
function absolutizeSrcset(srcset, base) {
  if (typeof srcset !== 'string') return srcset;
  return srcset
    .split(',')
    .map((part) => {
      const m = part.trim().match(/^(\S+)(?:\s+(.*))?$/);
      if (!m) return part;
      return absolutizeUrl(m[1], base) + (m[2] ? ' ' + m[2] : '');
    })
    .join(', ');
}

/** 重写 CSS 中的相对 url(...) 与 @import 路径，使其基于原样式表地址。 */
function rewriteCssUrls(css, baseUrl) {
  const s = String(css || '');
  if (!s || !baseUrl) return s;
  return s
    .replace(
      /url\(\s*(?:(['"])([^'"]+)\1|([^'")\s]+))\s*\)/gi,
      (match, quote, quoted, bare) => {
        const raw = quoted || bare;
        if (!raw || /^(data:|blob:|javascript:|#)/i.test(raw.trim())) {
          return match;
        }
        const abs = absolutizeUrl(raw, baseUrl);
        return abs === raw ? match : 'url(' + (quote || '') + abs + (quote || '') + ')';
      }
    )
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (match, quote, path) => {
      if (!path || /^(data:|blob:|https?:|\/\/)/i.test(path.trim())) return match;
      const abs = absolutizeUrl(path, baseUrl);
      return abs === path ? match : '@import ' + quote + abs + quote;
    });
}

function sanitizeElement(el, baseUrl) {
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on')) {
      el.removeAttribute(attr.name);
      continue;
    }
    if (/^\s*javascript:/i.test(attr.value)) {
      el.removeAttribute(attr.name);
      continue;
    }
    if (name === 'srcset') {
      el.setAttribute(attr.name, absolutizeSrcset(attr.value, baseUrl));
    } else if (MIRROR_URL_ATTRS.indexOf(name) >= 0) {
      el.setAttribute(attr.name, absolutizeUrl(attr.value, baseUrl));
    } else if (name === 'style' && /url\(/i.test(attr.value)) {
      el.setAttribute('style', rewriteCssUrls(attr.value, baseUrl));
    }
  }
  if (el.tagName === 'STYLE') {
    el.textContent = rewriteCssUrls(el.textContent, baseUrl);
  }
}

/**
 * 移除输入框（composer）区域：副本里的输入框无法使用，而且用户每敲一个字都会改变
 * 聊天区 HTML，导致侧边面板实时跟随时不停地重建。优先整体移除所在的 <form>
 * （输入框 + 附件/语音/发送按钮），否则只移除输入框本身。
 */
function removeComposers(clone) {
  if (!clone || typeof clone.querySelectorAll !== 'function') return;
  const textOf = (el) => {
    let n = 0;
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        n += (node.nodeValue || '').trim().length;
        return;
      }
      const kids = node.childNodes || [];
      if (kids.length) {
        for (const child of kids) walk(child);
      } else if (typeof node.textContent === 'string') {
        n += node.textContent.trim().length;
      }
    };
    walk(el);
    return n;
  };
  const tagOf = (el) => String((el && el.tagName) || '').toLowerCase();
  /** 从 field 向上到 clone 为止查找指定标签的祖先 */
  const ancestorTag = (el, tags) => {
    let cur = el && el.parentNode;
    while (cur && cur.nodeType === 1 && cur !== clone) {
      if (tags.has(tagOf(cur))) return cur;
      cur = cur.parentNode;
    }
    return null;
  };

  const fields = [];
  for (const selector of ['[contenteditable]', 'textarea']) {
    try {
      const found = clone.querySelectorAll(selector);
      if (found) {
        for (const el of Array.from(found)) {
          if (selector === '[contenteditable]' && el.getAttribute('contenteditable') === 'false') {
            continue;
          }
          fields.push(el);
        }
      }
    } catch {
      /* ignore unsupported selector */
    }
  }
  /**
   * 把可编辑元素转成静态正文：去掉「可编辑 / 文本框 / 禁止翻译」标记，内容与样式类保留。
   * （ChatGPT 的「写作块」正文就是 contenteditable + role=textbox + translate=no 的编辑器）
   */
  const keepAsContent = (field) => {
    for (const name of ['contenteditable', 'aria-multiline']) {
      if (typeof field.removeAttribute === 'function') field.removeAttribute(name);
    }
    if (String(field.getAttribute('role') || '').toLowerCase() === 'textbox') {
      field.removeAttribute('role');
    }
    if (String(field.getAttribute('translate') || '').toLowerCase() === 'no') {
      field.removeAttribute('translate');
    }
  };
  const nonSpaceLength = (el) =>
    String((el && el.textContent) || '').replace(/\s+/g, '').length || textOf(el);

  for (const field of fields) {
    if (!field.parentNode) continue; // 已随外层表单一起移除，或区域本身就是输入框
    const isTextarea = tagOf(field) === 'textarea';
    const readonlyTextarea =
      isTextarea &&
      (field.getAttribute('readonly') != null || field.getAttribute('aria-readonly') === 'true');
    // 代码块 / 引用块里出现的可编辑元素是对话正文，不是输入框
    if (
      ancestorTag(field, new Set(['pre', 'code', 'blockquote'])) ||
      tagOf(field) === 'code' ||
      tagOf(field) === 'pre'
    ) {
      keepAsContent(field);
      continue;
    }
    const form = ancestorTag(field, new Set(['form']));
    // 不在表单里、却已有成段文字的可编辑区域是对话正文（如 ChatGPT「写作块」里的自定义指令），
    // 不是等待输入的输入框：保留内容。输入框在等待输入时没有（或只有几个）文字。
    if (!form && !isTextarea && nonSpaceLength(field) >= 16) {
      keepAsContent(field);
      continue;
    }
    // 只读文本域（如代码块正文），或不在表单里却已有成段文字的文本域：都不是聊天输入框，
    // 换成不可编辑的 <div> 保留原文字，样式类不变
    if (isTextarea && (readonlyTextarea || (!form && nonSpaceLength(field) >= 16))) {
      const text = String(field.textContent || '');
      const replacement = clone.ownerDocument
        ? clone.ownerDocument.createElement('div')
        : null;
      if (replacement) {
        for (const name of ['class', 'dir', 'style', 'aria-label']) {
          const v = field.getAttribute(name);
          if (v != null) replacement.setAttribute(name, v);
        }
        replacement.textContent = text;
        field.parentNode.replaceChild(replacement, field);
      }
      continue;
    }
    // 只有当所在 <form> 很小（基本只包含输入框和发送等按钮）时才整体移除；
    // 若表单里还包着大量对话内容，则只移除输入框本身
    let target = field;
    if (
      form &&
      textOf(form) <= textOf(field) * 1.5 + 80 &&
      !(typeof form.querySelector === 'function' && form.querySelector('pre'))
    ) {
      target = form;
    }
    if (typeof target.remove === 'function') target.remove();
  }
}

function attrPairs(el) {
  if (!el) return [];
  return Array.from(el.attributes || []).map((a) => [a.name, a.value]);
}

/** 展开开放的 Shadow DOM，避免在镜像页丢失组件内容。 */
function expandShadowRoots(original, cloned, baseUrl, extraStyles, doc) {
  if (original.shadowRoot) {
    const shadow = original.shadowRoot.cloneNode(true);
    const wrapper = doc.createElement('div');
    wrapper.setAttribute('data-mirror-shadow', 'true');
    wrapper.setAttribute('style', 'display:contents');
    shadow.querySelectorAll('style').forEach((styleEl) => {
      extraStyles.push(rewriteCssUrls(styleEl.textContent, baseUrl));
      styleEl.remove();
    });
    shadow.querySelectorAll('*').forEach((el) => sanitizeElement(el, baseUrl));
    while (shadow.firstChild) wrapper.appendChild(shadow.firstChild);
    cloned.appendChild(wrapper);
  }
  const oChildren = original.children || [];
  const cChildren = cloned.children || [];
  for (let i = 0; i < oChildren.length && i < cChildren.length; i++) {
    expandShadowRoots(oChildren[i], cChildren[i], baseUrl, extraStyles, doc);
  }
}

/**
 * 采集当前页面 DOM 与样式表引用。
 * @param {Document} doc
 * @param {string} pageUrl
 * @returns {{url:string,title:string,htmlAttrs:Array,bodyAttrs:Array,headHtml:string,bodyHtml:string,stylesheetUrls:string[],extraStyles:string[],capturedAt:number}}
 */
function collectMirrorSnapshot(doc, pageUrl) {
  const d = doc || document;
  const url = pageUrl || (d.location && d.location.href) || '';
  const originalRoot = d.documentElement;
  const clone = originalRoot.cloneNode(true);
  const extraStyles = [];

  expandShadowRoots(originalRoot, clone, url, extraStyles, d);

  clone.querySelectorAll(MIRROR_STRIP_SELECTOR).forEach((el) => el.remove());
  clone.querySelectorAll('*').forEach((el) => sanitizeElement(el, url));

  const stylesheetUrls = Array.from(
    d.querySelectorAll('link[rel~="stylesheet"]')
  )
    .map((link) => absolutizeUrl(link.getAttribute('href'), url))
    .filter((href) => href && !/^(javascript:|data:)/i.test(href));

  const head = clone.querySelector('head');
  const body = clone.querySelector('body');
  return {
    url,
    title: String(d.title || ''),
    htmlAttrs: attrPairs(originalRoot),
    bodyAttrs: attrPairs(d.body),
    headHtml: head ? head.innerHTML : '',
    bodyHtml: body ? body.innerHTML : '',
    stylesheetUrls,
    extraStyles,
    capturedAt: Date.now(),
  };
}

/**
 * 将快照渲染到镜像页，保留 html/body 属性与样式表顺序。
 * @param {object} snapshot
 * @param {Array<{url:string,css:string}>} fetchedStyles
 * @param {Document} doc
 */
function renderMirrorSnapshot(snapshot, fetchedStyles, doc) {
  const d = doc || document;
  const parsed = new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body>' +
      String(snapshot.bodyHtml || '') +
      '</body></html>',
    'text/html'
  );
  parsed.querySelectorAll(MIRROR_STRIP_SELECTOR).forEach((el) => el.remove());
  parsed.querySelectorAll('*').forEach((el) => sanitizeElement(el, snapshot.url || ''));

  // 同步 html / body 属性（class、data-theme、style 等常承载主题与布局）
  Array.from(d.documentElement.attributes).forEach((a) =>
    d.documentElement.removeAttribute(a.name)
  );
  (snapshot.htmlAttrs || []).forEach(([name, value]) => {
    try {
      d.documentElement.setAttribute(name, value);
    } catch {
      /* ignore invalid attribute */
    }
  });
  Array.from(d.body.attributes).forEach((a) => d.body.removeAttribute(a.name));
  (snapshot.bodyAttrs || []).forEach(([name, value]) => {
    try {
      d.body.setAttribute(name, value);
    } catch {
      /* ignore invalid attribute */
    }
  });

  // 替换旧的快照样式
  d.head.querySelectorAll('[data-mirror-style]').forEach((el) => el.remove());
  const appendStyle = (css) => {
    if (!css) return;
    const style = d.createElement('style');
    style.setAttribute('data-mirror-style', '1');
    style.textContent = css;
    d.head.appendChild(style);
  };

  const parsedHead = new DOMParser().parseFromString(
    '<!doctype html><html><head>' + String(snapshot.headHtml || '') + '</head><body></body></html>',
    'text/html'
  );
  parsedHead.head.querySelectorAll('style').forEach((styleEl) => {
    appendStyle(styleEl.textContent);
  });
  (fetchedStyles || []).forEach((row) => appendStyle(row && row.css));
  (snapshot.extraStyles || []).forEach((css) => appendStyle(css));

  const toolbar = d.getElementById('zh2q-mirror-bar');
  while (d.body.firstChild) d.body.removeChild(d.body.firstChild);
  while (parsed.body.firstChild) d.body.appendChild(parsed.body.firstChild);
  if (toolbar) d.body.appendChild(toolbar);

  d.title = '中文镜像 · ' + (snapshot.title || '');
}

const SIDE_PANEL_REGION_ATTR = 'data-zh2q-region';
const SIDE_PANEL_WRAP_ATTR = 'data-zh2q-wrapper';

/**
 * 窄栏适配样式：只解除原页面外壳（祖先链）与聊天区域根节点的布局约束，
 * 不覆盖 svg / 内部元素的尺寸，避免图标被错误放大。
 */
const SIDE_PANEL_ADAPT_CSS = [
  // 原网页常把 html/body 设为 overflow:hidden 并自己管理滚动；按 CSS 规则 body 的 overflow
  // 会传播给视口，导致面板页面整体无法用滚轮滚动。这里强制由视口（html）承担纵向滚动。
  'html {',
  '  -webkit-text-size-adjust: 100%;',
  '  overflow-y: auto !important; overflow-x: hidden !important;',
  '}',
  'body {',
  '  margin: 0 !important; padding: 0 !important;',
  '  min-height: 100% !important; height: auto !important;',
  '  overflow-x: hidden !important;',
  '}',
  '[' + SIDE_PANEL_WRAP_ATTR + '] {',
  '  display: block !important;',
  '  position: static !important;',
  '  top: auto !important; right: auto !important; bottom: auto !important; left: auto !important;',
  '  float: none !important;',
  '  width: 100% !important; min-width: 0 !important; max-width: 100% !important;',
  '  height: auto !important; min-height: 0 !important; max-height: none !important;',
  '  margin-left: 0 !important; margin-right: 0 !important;',
  '  overflow: visible !important;',
  '  transform: none !important;',
  '  grid-template-columns: none !important;',
  '}',
  '[' + SIDE_PANEL_REGION_ATTR + '] {',
  '  width: 100% !important; min-width: 0 !important; max-width: 100% !important;',
  '  height: auto !important; min-height: 0 !important; max-height: none !important;',
  '  margin-left: 0 !important; margin-right: 0 !important;',
  '  position: static !important;',
  '  overflow: visible !important;',
  '}',
  '[' + SIDE_PANEL_REGION_ATTR + '] img,',
  '[' + SIDE_PANEL_REGION_ATTR + '] video { max-width: 100% !important; height: auto !important; }',
  // 解除内部滚动容器对滚轮的"吞没"，让滚动可以继续传递到面板页面
  '[' + SIDE_PANEL_REGION_ATTR + '] * { overscroll-behavior: auto !important; }',
].join('\n');

function escapeHtmlAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeStyleText(css) {
  return String(css == null ? '' : css).replace(/<\/style/gi, '<\\/style');
}

function safeTagName(tag) {
  const name = String(tag || '').toLowerCase();
  return /^[a-z][a-z0-9-]*$/.test(name) ? name : 'div';
}

function attrsToHtml(pairs, extraSkip) {
  const skip = new Set(extraSkip || []);
  return (pairs || [])
    .filter((pair) => {
      const name = String((pair && pair[0]) || '').toLowerCase();
      return name && !skip.has(name) && !name.startsWith('on') && name !== 'nonce';
    })
    .map((pair) => ' ' + pair[0] + '="' + escapeHtmlAttr(pair[1]) + '"')
    .join('');
}

function serializeStyleElement(el, baseUrl) {
  const attrs = attrPairs(el)
    .filter(([name]) => {
      const n = String(name).toLowerCase();
      return n && n !== 'nonce' && !n.startsWith('on');
    })
    .map(([name, value]) => ' ' + name + '="' + escapeHtmlAttr(value) + '"')
    .join('');
  return '<style' + attrs + '>' + escapeStyleText(rewriteCssUrls(el.textContent, baseUrl)) + '</style>';
}

function serializeLinkElement(el, href) {
  const attrs = attrPairs(el)
    .filter(([name]) => {
      const n = String(name).toLowerCase();
      return (
        n &&
        n !== 'nonce' &&
        n !== 'integrity' &&
        n !== 'href' &&
        !n.startsWith('on')
      );
    })
    .map(([name, value]) => ' ' + name + '="' + escapeHtmlAttr(value) + '"')
    .join('');
  return '<link' + attrs + ' href="' + escapeHtmlAttr(href) + '">';
}

function nodeContains(parent, child) {
  if (!parent || !child) return false;
  if (parent === child) return true;
  if (typeof parent.contains === 'function') {
    try {
      return parent.contains(child);
    } catch {
      /* fall through */
    }
  }
  let cur = child.parentNode;
  while (cur) {
    if (cur === parent) return true;
    cur = cur.parentNode;
  }
  return false;
}

/** 采集文档中全部样式（<style> 内联与 <link> 外链，保持原始顺序）。 */
function collectDocumentStyles(doc, url, regionEl, extraStyles) {
  const d = doc || document;
  const styleHtml = [];
  const stylesheetUrls = [];
  let nodes = [];
  try {
    nodes = Array.from(d.querySelectorAll('style, link[rel~="stylesheet"]') || []);
  } catch {
    nodes = [];
  }
  for (const node of nodes) {
    if (!node || !node.tagName) continue;
    if (regionEl && node !== regionEl && nodeContains(regionEl, node)) continue;
    if (node.tagName === 'STYLE') {
      styleHtml.push(serializeStyleElement(node, url));
      continue;
    }
    const href = absolutizeUrl(node.getAttribute && node.getAttribute('href'), url);
    if (!href || /^(javascript:|data:)/i.test(href)) continue;
    stylesheetUrls.push(href);
    styleHtml.push(serializeLinkElement(node, href));
  }
  const adopted = d.adoptedStyleSheets || [];
  for (const sheet of Array.from(adopted)) {
    try {
      const rules = sheet && sheet.cssRules;
      if (!rules) continue;
      let css = '';
      for (const rule of Array.from(rules)) css += rule.cssText + '\n';
      if (css) extraStyles.push(rewriteCssUrls(css, url));
    } catch {
      /* 跨域或不可读的构造样式表跳过 */
    }
  }
  return { styleHtml, stylesheetUrls };
}

/** 采集聊天区域到 body 之间的祖先链（标签 + 清理后的属性），用于还原原站选择器上下文。 */
function collectAncestors(doc, regionEl, url) {
  const d = doc || document;
  const ancestors = [];
  let cur = regionEl && regionEl.parentNode;
  while (cur && cur.nodeType === 1 && cur !== d.body && cur !== d.documentElement) {
    const attrs = [];
    for (const a of Array.from(cur.attributes || [])) {
      const name = String(a.name || '').toLowerCase();
      if (!name || name.startsWith('on') || name === 'nonce') continue;
      let value = a.value;
      if (name === 'srcset') value = absolutizeSrcset(value, url);
      else if (MIRROR_URL_ATTRS.indexOf(name) >= 0) value = absolutizeUrl(value, url);
      else if (name === 'style' && /url\(/i.test(value)) value = rewriteCssUrls(value, url);
      attrs.push([name, value]);
    }
    ancestors.unshift({ tag: String(cur.tagName || '').toLowerCase(), attrs });
    cur = cur.parentNode;
  }
  return ancestors;
}

/**
 * 只采集聊天主区域（而非整页），供原生 Side Panel 在隔离 iframe 中还原。
 * 同时采集全量样式（内联 <style> + 外链 <link>）与祖先链，保证字体、配色、
 * 列表、图标尺寸等与原页面一致。
 */
function collectRegionSnapshot(doc, regionEl, pageUrl) {
  const d = doc || document;
  const url = pageUrl || (d.location && d.location.href) || '';
  const region = regionEl || d.body;
  const extraStyles = [];
  const clone = region.cloneNode(true);
  expandShadowRoots(region, clone, url, extraStyles, d);
  clone.querySelectorAll(MIRROR_STRIP_SELECTOR).forEach((el) => el.remove());
  removeComposers(clone);
  clone.querySelectorAll('*').forEach((el) => sanitizeElement(el, url));
  if (clone.nodeType === 1) sanitizeElement(clone, url);

  const isBodyClone = String(clone.tagName || '').toUpperCase() === 'BODY';
  if (!isBodyClone && typeof clone.setAttribute === 'function') {
    clone.setAttribute(SIDE_PANEL_REGION_ATTR, '1');
  }
  const regionHtml = isBodyClone ? clone.innerHTML || '' : clone.outerHTML || '';
  const { styleHtml, stylesheetUrls } = collectDocumentStyles(d, url, region, extraStyles);
  const ancestors = isBodyClone ? [] : collectAncestors(d, region, url);

  return {
    url,
    title: String(d.title || ''),
    htmlAttrs: attrPairs(d.documentElement),
    bodyAttrs: attrPairs(d.body),
    ancestors,
    regionHtml,
    styleHtml: styleHtml.join('\n'),
    stylesheetUrls,
    extraStyles,
    capturedAt: Date.now(),
  };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 把已抓取的外链 CSS 原地替换进对应 <link> 的位置，
 * 保持与原页面一致的层叠顺序（内联 <style> 与外链 <link> 的相对先后）。
 */
function inlineFetchedStyles(styleHtml, fetchedStyles) {
  let html = String(styleHtml || '');
  const leftovers = [];
  for (const row of fetchedStyles || []) {
    if (!row || !row.url || !row.css) continue;
    const href = escapeHtmlAttr(row.url);
    const re = new RegExp(
      '<link\\b[^>]*\\bhref="' + escapeRegExp(href) + '"[^>]*>',
      'i'
    );
    const styleTag =
      '<style data-zh2q-fetched="1">' + escapeStyleText(row.css) + '</style>';
    if (re.test(html)) html = html.replace(re, styleTag);
    else leftovers.push(styleTag);
  }
  return html + leftovers.join('');
}

/**
 * 生成 Side Panel 内 iframe 的完整 HTML 文档：
 * 还原原页 html/body 属性、全部样式（外链 + 内联 + Shadow DOM）、祖先链与聊天区域，
 * 使原站 CSS 选择器、CSS 变量、字体与主题与真实页面一致。
 * @param {object} snapshot
 * @param {Array<{url:string,css:string}>} [fetchedStyles] 可选的回退样式
 * @returns {string}
 */
function buildSidePanelSrcdoc(snapshot, fetchedStyles) {
  const snap = snapshot || {};
  const head = [];
  head.push('<meta charset="utf-8">');
  if (snap.url) head.push('<base href="' + escapeHtmlAttr(snap.url) + '">');
  head.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  if (snap.styleHtml || (fetchedStyles && fetchedStyles.length)) {
    head.push(inlineFetchedStyles(snap.styleHtml, fetchedStyles));
  }
  (snap.extraStyles || []).forEach((css) => {
    if (css) head.push('<style>' + escapeStyleText(css) + '</style>');
  });
  head.push('<style data-zh2q-adapt="1">' + SIDE_PANEL_ADAPT_CSS + '</style>');

  const ancestors = Array.isArray(snap.ancestors) ? snap.ancestors : [];
  const openWrappers = ancestors
    .map(
      (a) =>
        '<' +
        safeTagName(a && a.tag) +
        attrsToHtml((a && a.attrs) || []) +
        ' ' +
        SIDE_PANEL_WRAP_ATTR +
        '="1">'
    )
    .join('');
  const closeWrappers = ancestors
    .slice()
    .reverse()
    .map((a) => '</' + safeTagName(a && a.tag) + '>')
    .join('');

  return (
    '<!doctype html><html' +
    attrsToHtml(snap.htmlAttrs) +
    '><head>' +
    head.join('') +
    '</head><body' +
    attrsToHtml(snap.bodyAttrs) +
    '>' +
    openWrappers +
    String(snap.regionHtml || '') +
    closeWrappers +
    '</body></html>'
  );
}

/**
 * 把快照挂载到侧边面板内的 iframe，等待其加载完成后返回 iframe 文档。
 * @param {HTMLIFrameElement} frame
 * @param {object} snapshot
 * @param {Array} [fetchedStyles]
 * @returns {Promise<Document|null>}
 */
function mountSidePanelSnapshot(frame, snapshot, fetchedStyles) {
  const html = buildSidePanelSrcdoc(snapshot, fetchedStyles);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(frame && frame.contentDocument ? frame.contentDocument : null);
    };
    try {
      if (frame && typeof frame.addEventListener === 'function') {
        frame.addEventListener('load', finish, { once: true });
      }
    } catch {
      /* ignore */
    }
    try {
      if (frame) frame.srcdoc = html;
    } catch {
      /* ignore */
    }
    setTimeout(finish, 2000);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MIRROR_URL_ATTRS,
    MIRROR_STRIP_SELECTOR,
    SIDE_PANEL_REGION_ATTR,
    SIDE_PANEL_WRAP_ATTR,
    SIDE_PANEL_ADAPT_CSS,
    absolutizeUrl,
    absolutizeSrcset,
    rewriteCssUrls,
    collectMirrorSnapshot,
    renderMirrorSnapshot,
    collectRegionSnapshot,
    buildSidePanelSrcdoc,
    mountSidePanelSnapshot,
  };
}
