/**
 * 可编辑控件工具：同时兼容 input / textarea 与 contenteditable 富文本编辑器
 * （ChatGPT、Claude、Gemini、DeepSeek 等 AI 对话输入框普遍使用 contenteditable）。
 */

/** 判断元素是否为可编辑的 contenteditable 节点。 */
function isContentEditable(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.disabled || el.readOnly) return false;
  if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return false;
  if (typeof el.isContentEditable === 'boolean') return el.isContentEditable;
  const attr = el.getAttribute ? el.getAttribute('contenteditable') : null;
  return attr === '' || attr === 'true' || attr === 'plaintext-only';
}

/** 判断元素是否为本扩展可处理的文本输入控件。 */
function isEditableField(el) {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (isContentEditable(el)) return true;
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

/** 读取可编辑控件文本：contenteditable 用 innerText，表单控件用 value。 */
function getEditableText(el) {
  if (!el) return '';
  if (isContentEditable(el)) {
    const text =
      typeof el.innerText === 'string' ? el.innerText : el.textContent || '';
    return String(text).replace(/\u00a0/g, ' ');
  }
  return String(el.value || '');
}

/**
 * 写入可编辑控件文本并派发 input 事件，使 React / ProseMirror / Lexical 等
 * 受控编辑器同步内部状态。
 * @param {Element} el
 * @param {string} value
 * @param {Document} [doc]
 * @param {Window} [win]
 * @returns {boolean}
 */
function writeEditableValue(el, value, doc, win) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);
  if (!el || !d) return false;
  const text = String(value == null ? '' : value);

  if (isContentEditable(el)) {
    // 优先用 execCommand('insertText')：它会生成原生 beforeinput/input InputEvent，
    // 是受控 contenteditable 编辑器（ProseMirror / Lexical / Slate）最可靠的写入方式。
    try {
      if (typeof el.focus === 'function') el.focus();
      const range = d.createRange();
      range.selectNodeContents(el);
      const sel = w && w.getSelection ? w.getSelection() : null;
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      if (
        typeof d.execCommand === 'function' &&
        d.execCommand('insertText', false, text)
      ) {
        return true;
      }
    } catch (_err) {
      /* 回退到直接写 DOM */
    }

    try {
      el.textContent = text;
      const InputEventCtor =
        (w && w.InputEvent) ||
        (typeof InputEvent !== 'undefined' ? InputEvent : null);
      const EventCtor =
        (w && w.Event) || (typeof Event !== 'undefined' ? Event : null);
      if (InputEventCtor) {
        el.dispatchEvent(
          new InputEventCtor('input', {
            bubbles: true,
            inputType: 'insertText',
            data: text,
          })
        );
      } else if (EventCtor) {
        el.dispatchEvent(new EventCtor('input', { bubbles: true }));
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  // 原生 input / textarea：调用 prototype 上的 value setter 绕过 React 值缓存
  const proto = Object.getPrototypeOf(el);
  const descriptor = proto && Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, text);
  } else {
    el.value = text;
  }
  const EventCtor =
    (w && w.Event) || (typeof Event !== 'undefined' ? Event : null);
  if (EventCtor) {
    el.dispatchEvent(new EventCtor('input', { bubbles: true }));
    el.dispatchEvent(new EventCtor('change', { bubbles: true }));
  }
  return true;
}

/**
 * 重新派发 Enter keydown，让页面自身的提交逻辑处理译文
 * （AI 对话输入框通常不在 form 内，也没有可调用的 requestSubmit）。
 */
function dispatchEnterKey(el, win) {
  const w = win || (typeof window !== 'undefined' ? window : null);
  const KeyboardEventCtor =
    (w && w.KeyboardEvent) ||
    (typeof KeyboardEvent !== 'undefined' ? KeyboardEvent : null);
  if (!el || !KeyboardEventCtor || typeof el.dispatchEvent !== 'function') {
    return false;
  }
  el.dispatchEvent(
    new KeyboardEventCtor('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    })
  );
  return true;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    isContentEditable,
    isEditableField,
    getEditableText,
    writeEditableValue,
    dispatchEnterKey,
  };
}
