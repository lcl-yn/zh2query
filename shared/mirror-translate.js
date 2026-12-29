/**
 * 中文对照侧栏的文本采集与分批翻译工具。
 * 在克隆出的侧栏副本内「原地替换文本节点」，不重建 DOM，因此样式与布局完全保留。
 */

const MIRROR_SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'CODE',
  'PRE',
  'KBD',
  'SVG',
  'MATH',
  'TEXTAREA',
  'IFRAME',
]);

const MIRROR_TRANSLATE_ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];

const CHINESE_RE = /[\u4e00-\u9fff]/;
const KANA_RE = /[\u3040-\u30ff\u31f0-\u31ff]/;
const HANGUL_RE = /[\uac00-\ud7af\u1100-\u11ff]/;
const CYRILLIC_RE = /[\u0400-\u04ff]/;
const LETTER_RE = /[A-Za-z\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af\u0400-\u04ff\u4e00-\u9fff]/;

function normalizeInlineText(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

/** 判断一段文本是否值得发送翻译请求。 */
function isTranslatableText(text) {
  const s = normalizeInlineText(text);
  if (!s || s.length > 2000) return false;
  if (!LETTER_RE.test(s)) return false;
  if (/^(https?:\/\/|www\.|\S+@\S+\.\S+|[a-f0-9]{16,})$/i.test(s)) return false;
  if (/^[A-Za-z]$/.test(s)) return false;
  // 纯 ASCII 长令牌（URL 片段、ID、哈希）不翻译
  if (!/\s/.test(s) && /^[A-Za-z0-9_./:+=-]{24,}$/.test(s)) return false;
  return true;
}

/** 页面是否整体已是中文（混合日语界面 + 英文正文时仍能正确判定为需要翻译）。 */
function isPredominantlyChinese(texts) {
  const usable = (texts || []).filter(isTranslatableText);
  if (usable.length === 0) return true;
  const chinese = usable.filter(
    (t) => CHINESE_RE.test(t) && !KANA_RE.test(t) && !HANGUL_RE.test(t)
  ).length;
  return usable.length < 4 ? chinese === usable.length : chinese / usable.length >= 0.7;
}

/** 粗略语言标签，用于对照侧栏状态栏展示。 */
function detectLanguageLabel(texts) {
  const labels = new Set();
  for (const raw of texts || []) {
    const s = String(raw || '');
    if (KANA_RE.test(s)) labels.add('日语');
    else if (HANGUL_RE.test(s)) labels.add('韩语');
    else if (CYRILLIC_RE.test(s)) labels.add('俄语');
    else if (/[A-Za-z]/.test(s)) labels.add('英语');
  }
  if (labels.size === 0) return '自动检测';
  return Array.from(labels).slice(0, 3).join(' / ');
}

/** 读取元素内的全部文字（兼容没有 textContent 的轻量 DOM）。 */
function elementText(el) {
  let out = '';
  const walk = (node) => {
    if (node.nodeType === 3) out += node.nodeValue || '';
    else for (const child of node.childNodes || []) walk(child);
  };
  if (el) walk(el);
  return out;
}

/**
 * 判断 <pre>/<code> 块里装的是自然语言而非代码。
 * AI 对话常把「自定义指令」「提示词」「邮件草稿」等整段文字放进代码块展示，
 * 这些内容用户同样需要看中文，而真正的代码保持原样不翻译。
 */
function isProseCodeBlock(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length < 20) return false;
  // 明显的代码特征：括号配对、赋值/箭头、标签、分号结尾、注释
  if (/[{}[\]]|=>|<\/|\w+\(\)|;\s*$|\/\/|#\w*\{| \$ \w+|`/.test(s.replace(/\([^)]*\)/g, ''))) {
    return false;
  }
  // 统计"非文字"字符占比：字母、数字、空白和常见标点之外的字符合计不得超过 3%
  const total = s.length;
  const other = s.replace(/[\p{L}\p{N}\s.,:;!?()（）「」『』、。！？：；"'“”‘’\-–—…*·]/gu, '').length;
  if (other / total > 0.03) return false;
  // 常见命令 / 编程关键字开头的内容视为代码
  if (
    /^(npm|npx|yarn|pnpm|pip|pip3|python|python3|node|git|docker|kubectl|cd|ls|curl|wget|sudo|apt|brew|java|gradle|mvn|go|cargo|make|echo|export|const|let|var|function|class|import|from|def|if|for|while|return|public|private|async|await)\b/i.test(
      s
    )
  ) {
    return false;
  }
  // 至少要有若干个"单词"（空格分隔），或足够多的 CJK 字符
  const words = s.split(/\s+/).filter(Boolean);
  const cjk = s.match(/[\u3040-\u30ff\u3400-\u9fff]/g) || [];
  return words.length >= 6 || cjk.length >= 20;
}

function isNodeHidden(el, doc, boundary) {
  if (!el || el.nodeType !== 1) return false;
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
    return true;
  }
  // 仅检查 boundary 之内的祖先，避免克隆区外层容器（侧栏本身）的 ignore 标记误伤副本
  let cur = el;
  while (cur && cur.nodeType === 1) {
    if (
      cur.id === 'zh2q-page-bar' ||
      cur.id === 'zh2q-mirror-bar' ||
      cur.id === 'zh2q-side-panel' ||
      cur.hasAttribute('data-zh2query-ignore')
    ) {
      return true;
    }
    if (cur === boundary) break;
    cur = cur.parentNode;
  }
  const view = doc && doc.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    try {
      const style = view.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

/**
 * 收集需要翻译的文本节点与属性项。
 * @param {Element} root
 * @param {Document} doc
 * @returns {Array<{kind:'text'|'attr',node:Node,attr?:string,original:string,text:string}>}
 */
function collectMirrorItems(root, doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const items = [];
  if (!root) return items;

  const walk = (node) => {
    if (node.nodeType === 1) {
      const el = node;
      const tag = el.tagName;
      if (MIRROR_SKIP_TAGS.has(tag)) {
        // 代码块里装的是整段自然语言（如自定义指令、提示词）时仍然翻译
        const proseBlock =
          (tag === 'CODE' || tag === 'PRE') && isProseCodeBlock(elementText(el));
        if (!proseBlock) return;
      }
      if (isNodeHidden(el, d, root)) return;

      for (const attr of MIRROR_TRANSLATE_ATTRS) {
        const value = el.getAttribute && el.getAttribute(attr);
        if (value && isTranslatableText(value)) {
          items.push({
            kind: 'attr',
            node: el,
            attr,
            original: value,
            text: normalizeInlineText(value),
          });
        }
      }
    } else if (node.nodeType === 3) {
      const raw = node.nodeValue || '';
      if (isTranslatableText(raw)) {
        items.push({
          kind: 'text',
          node,
          original: raw,
          text: normalizeInlineText(raw),
        });
      }
    }
    const children = node.childNodes || [];
    for (let i = 0; i < children.length; i++) {
      walk(children[i]);
    }
  };

  walk(root);
  return items;
}

/**
 * 将文本项按行分批，用 \n 连接以便一次请求翻译多段。
 * @param {Array<{text:string}>} items
 * @param {number} [maxChars]
 * @param {number} [maxItems]
 * @returns {Array<{items:Array,joined:string}>}
 */
function makeBatches(items, maxChars, maxItems) {
  const limitChars = maxChars || 1200;
  const limitItems = maxItems || 20;
  const batches = [];
  let current = [];
  let chars = 0;

  const flush = () => {
    if (!current.length) return;
    batches.push({
      items: current,
      joined: current.map((x) => x.text).join('\n'),
    });
    current = [];
    chars = 0;
  };

  for (const item of items || []) {
    const text = normalizeInlineText(item.text);
    if (!text) continue;
    const cost = text.length + 1;
    if (current.length && (chars + cost > limitChars || current.length >= limitItems)) {
      flush();
    }
    current.push(Object.assign({}, item, { text }));
    chars += cost;
  }
  flush();
  return batches;
}

/** 按行数对齐批量译文；行数不一致时返回 null，交由调用方逐条重试。 */
function splitBatchResult(translated, expectedCount) {
  const text = String(translated == null ? '' : translated).replace(/\r\n?/g, '\n');
  const lines = text.split('\n').map((line) => line.trim());
  if (lines.length !== expectedCount) return null;
  return lines;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MIRROR_SKIP_TAGS,
    MIRROR_TRANSLATE_ATTRS,
    normalizeInlineText,
    isTranslatableText,
    isProseCodeBlock,
    isPredominantlyChinese,
    detectLanguageLabel,
    isNodeHidden,
    collectMirrorItems,
    makeBatches,
    splitBatchResult,
  };
}
