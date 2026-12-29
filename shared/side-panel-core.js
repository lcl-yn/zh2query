/**
 * 中文对照侧栏的共享核心逻辑：
 * 1. 自动识别页面中的聊天主区域（跳过侧边导航等）
 * 2. 在同一 document 内高保真克隆选中区域（继承原站 CSS + 内联计算样式）
 * 3. 生成稳定的 CSS 选择器路径，用于记住用户框选的区域
 */

const PANEL_IGNORE_ATTR = 'data-zh2query-ignore';
const PANEL_ID = 'zh2q-side-panel';
const PICK_HIGHLIGHT_ID = 'zh2q-pick-highlight';

const SKIP_CLONE_TAGS = new Set([
  'SCRIPT',
  'NOSCRIPT',
  'TEMPLATE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'LINK',
  'META',
  'BASE',
  'STYLE',
]);

const EXCLUDE_CONTAINER_TAGS = new Set([
  'NAV',
  'ASIDE',
  'HEADER',
  'FOOTER',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'BUTTON',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'SVG',
]);

// 仅内联布局/排版/配色相关属性；刻意跳过 position/top/left/overflow/height，
// 避免把原页面的定位或滚动容器搬到侧栏里导致错位。
const CLONE_STYLE_PROPS = [
  'display',
  'flex-direction',
  'flex-wrap',
  'align-items',
  'justify-content',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'flex',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'order',
  'box-sizing',
  'width',
  'min-width',
  'max-width',
  'min-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-width',
  'border-style',
  'border-color',
  'border-radius',
  'background',
  'background-color',
  'background-image',
  'color',
  'font',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'text-indent',
  'text-decoration',
  'white-space',
  'word-break',
  'overflow-wrap',
  'vertical-align',
  'list-style',
  'list-style-type',
  'table-layout',
  'border-collapse',
  'box-shadow',
  'opacity',
  'fill',
  'stroke',
];

const CHAT_HINT_RE =
  /(conversation|chat|thread|message|prompt|response|transcript|dialog|main-content)/i;

function textLength(el) {
  let n = 0;
  const walk = (node) => {
    if (node.nodeType === 3) {
      n += (node.nodeValue || '').trim().length;
      return;
    }
    for (const child of node.childNodes || []) walk(child);
  };
  walk(el);
  return n;
}

function countDesc(el, tags) {
  let n = 0;
  const walk = (node) => {
    if (node.nodeType === 1) {
      if (tags.has(node.tagName)) n++;
      for (const child of node.childNodes || []) walk(child);
    }
  };
  walk(el);
  return n;
}

function isExcluded(el) {
  if (!el || el.nodeType !== 1) return true;
  if (el.id === PANEL_ID || el.id === PICK_HIGHLIGHT_ID) return true;
  if (el.hasAttribute && el.hasAttribute(PANEL_IGNORE_ATTR)) return true;
  if (EXCLUDE_CONTAINER_TAGS.has(el.tagName)) return true;
  const cls = String(el.className || '');
  if (/(^|\s)(nav|sidebar|side-bar|toolbar|menu|header|footer)(\s|$)/i.test(cls)) {
    return true;
  }
  return false;
}

/** 是否位于导航栏 / 侧边栏内部（即使内层是普通 div，也不应被当作聊天区）。 */
function isInsideLandmark(el, doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  let cur = el && el.parentNode;
  while (cur && cur.nodeType === 1) {
    if (cur.tagName === 'NAV' || cur.tagName === 'ASIDE') return true;
    const role = cur.getAttribute && cur.getAttribute('role');
    if (role === 'navigation' || role === 'complementary') return true;
    if (d && (cur === d.body || cur === d.documentElement)) break;
    cur = cur.parentNode;
  }
  return false;
}

/**
 * 向上扩展到包含同一份内容的完整对话容器：
 * 只要外层容器没有导航/侧栏等额外 UI，就继续向上，直到遇到带其他 UI 的外壳为止。
 * @param {Element} el 起始节点
 * @param {Document} doc
 * @param {(el: Element) => boolean} canEnter 外层节点必须满足的条件
 * @param {boolean} [textRule] 是否要求外层容器文字量与当前节点相近（自动识别用）
 */
function expandUpward(el, doc, canEnter, textRule) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!el) return el;
  let cur = el;
  let parent = cur.parentNode;
  while (parent && parent.nodeType === 1 && parent !== d.body && parent !== d.documentElement) {
    if (canEnter && !canEnter(parent)) break;
    const parentNavs =
      typeof parent.querySelectorAll === 'function'
        ? parent.querySelectorAll('nav, aside')
        : [];
    if (parentNavs && parentNavs.length) break;
    if (textRule) {
      const curChars = textLength(cur);
      const parentChars = textLength(parent);
      if (parentChars <= curChars || parentChars > curChars * 1.6 + 200) break;
    }
    cur = parent;
    parent = parent.parentNode;
  }
  return cur;
}

/**
 * 手动选区：把用户单击的节点向上扩展为完整对话区域。
 * 用户往往点在某一条消息的段落上，真正想看的是整段对话，
 * 因此只要外层容器不含导航/侧栏就继续向上。
 */
function expandPickedRegion(el, doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!el || el.nodeType !== 1 || !d) return el;
  const vw = (d.defaultView && d.defaultView.innerWidth) || 1440;
  return expandUpward(el, d, (parent) => {
    if (isExcluded(parent)) return false;
    // 接近整页宽度的容器已经是最外层外壳，不再向上
    const rect =
      typeof parent.getBoundingClientRect === 'function'
        ? parent.getBoundingClientRect()
        : { width: 0 };
    return rect.width <= vw * 0.88;
  });
}

/**
 * 自动识别聊天主区域。返回 Element 或 null（不把 body / 导航栏当作聊天区）。
 */
function detectChatContainer(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || !d.body) return null;
  const view = d.defaultView || {};
  const vw = view.innerWidth || 1440;
  const vh = view.innerHeight || 900;
  const candidates = d.querySelectorAll('*') || [];

  const MIN_WIDTH = 260;
  const MIN_HEIGHT = 180;
  const qualifies = (el) => {
    if (isExcluded(el)) return false;
    if (el === d.body || el === d.documentElement) return false;
    const rect =
      typeof el.getBoundingClientRect === 'function'
        ? el.getBoundingClientRect()
        : { width: 0, height: 0 };
    // 长对话可以非常长，只排除异常巨大的容器（接近整页的壳）
    if (rect.width < MIN_WIDTH || rect.height < MIN_HEIGHT) return false;
    if (rect.width > vw * 0.88 || rect.height > vh * 20) return false;
    // 完全贴在视口左/右两侧的窄栏是导航或侧边栏，不可能是居中的聊天区
    if (rect.left + rect.width <= vw * 0.3 || rect.left >= vw * 0.7) return false;
    // 位于 nav / aside 内部的普通 div 也属于侧边栏
    if (isInsideLandmark(el, d)) return false;
    if (textLength(el) < 120) return false;
    return (
      countDesc(el, new Set(['P', 'LI', 'H1', 'H2', 'H3', 'BLOCKQUOTE'])) >= 2
    );
  };

  let best = null;
  let bestScore = 0;
  for (const el of candidates) {
    if (!qualifies(el)) continue;
    const rect = el.getBoundingClientRect();
    const chars = textLength(el);
    const blocks = countDesc(el, new Set(['P', 'LI', 'H1', 'H2', 'H3', 'BLOCKQUOTE']));

    const hint = String(el.className || '') + ' ' + String(el.id || '');
    let score = Math.min(chars, 6000) / 100 + blocks * 3;
    if (CHAT_HINT_RE.test(hint)) score += 30;
    if (el.tagName === 'MAIN' || el.getAttribute('role') === 'main') score += 12;
    // 宽度越接近 40%~60% 视口越像居中对话栏
    const ratio = rect.width / vw;
    if (ratio >= 0.35 && ratio <= 0.65) score += 15;
    if (ratio > 0.75) score -= 20;
    // 含导航/侧栏子元素则降权
    const navs =
      typeof el.querySelectorAll === 'function' ? el.querySelectorAll('nav, aside') : [];
    score -= (navs ? navs.length : 0) * 25;
    // 轻微偏好紧凑容器；长对话只是内容多，不应因此输给内部的小列表
    score -= Math.min(8, (rect.height / vh) * 1.5);

    if (score > bestScore) {
      bestScore = score;
      best = el;
    }
  }

  // 向上兜底：若选中节点的外层容器几乎只包含同一份内容（没有导航等额外 UI），
  // 则采用外层容器，避免只截到回答中的某个列表或段落。
  if (best) best = expandUpward(best, d, qualifies, true);

  // 兜底：没有任何内容足够的候选时（如新对话页只有一句欢迎语和输入框），
  // 采用页面的主内容区 <main>，至少保证不会显示成左侧导航栏。
  if (!best) {
    const mains = d.querySelectorAll('main, [role="main"]');
    for (const el of mains) {
      const rect =
        typeof el.getBoundingClientRect === 'function'
          ? el.getBoundingClientRect()
          : { width: 0, height: 0 };
      if (rect.width >= MIN_WIDTH && !isInsideLandmark(el, d)) return el;
    }
    return null;
  }
  return best;
}

/** 清理克隆节点：剥离脚本、事件属性、id、可编辑与焦点属性。 */
function sanitizeClone(root, doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const walk = (node) => {
    const children = Array.from(node.childNodes || []);
    for (const child of children) {
      if (child.nodeType === 1) {
        if (SKIP_CLONE_TAGS.has(child.tagName) || child.id === PANEL_ID) {
          child.remove();
          continue;
        }
        if (typeof child.getAttributeNames === 'function') {
          for (const name of child.getAttributeNames()) {
            if (
              /^on/i.test(name) ||
              name === 'id' ||
              name === 'contenteditable' ||
              name === 'tabindex' ||
              name === 'name' ||
              name === 'form'
            ) {
              child.removeAttribute(name);
            }
          }
        } else {
          // 兼容轻量 DOM
          for (const name of ['id', 'contenteditable', 'tabindex', 'name', 'form']) {
            if (child.hasAttribute && child.hasAttribute(name)) child.removeAttribute(name);
          }
        }
      }
      walk(child);
    }
  };
  walk(root);
  return root;
}

function inlineComputedStyles(orig, copy, view) {
  if (!view || typeof view.getComputedStyle !== 'function') return;
  let style;
  try {
    style = view.getComputedStyle(orig);
  } catch {
    return;
  }
  const parts = [];
  for (const prop of CLONE_STYLE_PROPS) {
    const value =
      typeof style.getPropertyValue === 'function'
        ? style.getPropertyValue(prop)
        : style[prop];
    if (value && value !== 'none' && value !== 'normal' && value !== 'auto') {
      parts.push(prop + ': ' + value + ';');
    }
  }
  if (!parts.length) return;
  const existing = copy.style ? copy.style.cssText || '' : '';
  if (copy.style) {
    copy.style.cssText = existing.replace(/;?\s*$/, '; ') + parts.join(' ');
  } else if (copy.setAttribute) {
    copy.setAttribute('style', existing + parts.join(' '));
  }
}

// 解除原页面容器在克隆根链上的固定宽高/弹性约束，使其在浮窗内自适应宽度
function resetRootSizing(el, blockDisplay) {
  if (!el || !el.style) return;
  const drop =
    /^(width|min-width|max-width|flex|flex-grow|flex-shrink|flex-basis|grid-template-columns|grid-template-rows)\s*:/i;
  const kept = String(el.style.cssText || '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s && !drop.test(s));
  el.style.cssText =
    kept.join('; ') +
    '; width: 100% !important; min-width: 0 !important; max-width: 100% !important; box-sizing: border-box !important;' +
    (blockDisplay ? ' display: block !important;' : '');
}

function copyWrapperAttrs(orig, copy) {
  const tag =
    orig.tagName === 'BODY' || orig.tagName === 'HTML' ? 'div' : orig.tagName.toLowerCase();
  const el = copy || document.createElement(tag);
  el.setAttribute('class', String(orig.className || ''));
  if (orig.style && orig.style.cssText) el.setAttribute('style', orig.style.cssText);
  for (const attr of ['dir', 'lang', 'data-theme', 'data-mode']) {
    const val = orig.getAttribute && orig.getAttribute(attr);
    if (val) el.setAttribute(attr, val);
  }
  return el;
}

/**
 * 在同一 document 内克隆聊天区域：重建祖先包装链以命中原有 CSS 选择器，
 * 并逐节点内联计算样式保证版式、字体、配色一致。
 * @returns {Element} 可直接放入侧栏内容区的根节点
 */
function cloneRegionWithStyles(container, doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!container || !d) return null;
  const view = d.defaultView || {};

  const ancestors = [];
  let cur = container.parentNode;
  while (cur && cur.nodeType === 1 && cur !== d.documentElement) {
    ancestors.unshift(cur);
    if (cur === d.body) break;
    cur = cur.parentNode;
  }

  let outer = null;
  let parent = null;
  for (const a of ancestors) {
    const wrap = copyWrapperAttrs(a, d.createElement('div'));
    inlineComputedStyles(a, wrap, view);
    resetRootSizing(wrap, true);
    if (!outer) outer = wrap;
    if (parent) parent.appendChild(wrap);
    parent = wrap;
  }
  if (!outer) {
    outer = d.createElement('div');
    parent = outer;
  }

  const copy = container.cloneNode(true);
  const walk = (origNode, copyNode) => {
    if (copyNode.nodeType === 1) {
      inlineComputedStyles(origNode, copyNode, view);
    }
    const origKids = origNode.childNodes || [];
    const copyKids = copyNode.childNodes || [];
    for (let i = 0; i < copyKids.length && i < origKids.length; i++) {
      walk(origKids[i], copyKids[i]);
    }
  };
  walk(container, copy);
  resetRootSizing(copy, false);
  parent.appendChild(copy);
  outer.setAttribute('class', ((outer.className || '') + ' zh2q-panel-content').trim());
  sanitizeClone(outer, d);
  return outer;
}

function escapeCssIdent(value) {
  return String(value || '').replace(/([^\w-])/g, '\\$1');
}

/** 生成稳定、可用于 querySelectorAll 的 CSS 选择器路径（不含易变的随机 id）。 */
function getElementSelector(el) {
  if (!el || el.nodeType !== 1) return '';
  const parts = [];
  let cur = el;
  while (cur && cur.nodeType === 1 && cur.tagName !== 'HTML') {
    const tag = cur.tagName.toLowerCase();
    const classes = String(cur.className || '')
      .split(/\s+/)
      .filter(Boolean)
      .filter((c) => !/^zh2q-/.test(c))
      .slice(0, 2);
    let part = tag;
    for (const c of classes) part += '.' + escapeCssIdent(c);
    const parent = cur.parentNode;
    if (parent) {
      const sameTagSiblings = (parent.childNodes || []).filter(
        (s) => s.nodeType === 1 && s.tagName === cur.tagName
      );
      if (sameTagSiblings.length > 1) {
        const idx = sameTagSiblings.indexOf(cur) + 1;
        part += ':nth-of-type(' + idx + ')';
      }
    }
    parts.unshift(part);
    if (cur.tagName === 'BODY') break;
    cur = parent;
  }
  return parts.join(' ');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PANEL_ID,
    PANEL_IGNORE_ATTR,
    PICK_HIGHLIGHT_ID,
    CLONE_STYLE_PROPS,
    detectChatContainer,
    isInsideLandmark,
    expandPickedRegion,
    sanitizeClone,
    cloneRegionWithStyles,
    getElementSelector,
  };
} else {
  window.Zh2qSidePanelCore = {
    PANEL_ID,
    PANEL_IGNORE_ATTR,
    PICK_HIGHLIGHT_ID,
    CLONE_STYLE_PROPS,
    detectChatContainer,
    isInsideLandmark,
    expandPickedRegion,
    sanitizeClone,
    cloneRegionWithStyles,
    getElementSelector,
  };
}
