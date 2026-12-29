const assert = require('assert');
const t = require('../shared/mirror-translate.js');

assert.strictEqual(t.isTranslatableText('What is AI?'), true);
assert.strictEqual(t.isTranslatableText('   '), false);
assert.strictEqual(t.isTranslatableText('123 456 !!!'), false);
assert.strictEqual(t.isTranslatableText('A'), false);
assert.strictEqual(t.isTranslatableText('https://gemini.google.com/app'), false);
assert.strictEqual(t.isTranslatableText('user@example.com'), false);
assert.strictEqual(t.isTranslatableText('AIzaSyATBXajvzQLTDHEQbcpq0Ihe0vWDHmO520'), false);
assert.strictEqual(t.isTranslatableText('スレッドを検索'), true);
assert.strictEqual(t.normalizeInlineText('Hello\n  world\r\n!'), 'Hello world !');

assert.strictEqual(t.isPredominantlyChinese(['你好', '世界', '搜索', '设置']), true);
assert.strictEqual(
  t.isPredominantlyChinese([
    'What the Data Shows',
    'Job Creation vs. Displacement',
    'Who Faces the Highest Risk?',
    'スレッドを検索',
  ]),
  false
);
assert.strictEqual(
  t.isPredominantlyChinese(['スレッドを検索', 'Ai は雇用に影響を与える', '設定']),
  false
);
assert.strictEqual(t.detectLanguageLabel(['Hello world', 'スレッドを検索']), '英语 / 日语');

const items = [
  { id: 1, text: 'What the Data Shows' },
  { id: 2, text: 'Who Faces the Highest Risk?' },
  { id: 3, text: '数据与风险' },
];
const batches = t.makeBatches(items, 60, 2);
assert.strictEqual(batches.length, 2);
assert.deepStrictEqual(
  batches[0].joined,
  'What the Data Shows\nWho Faces the Highest Risk?'
);
assert.deepStrictEqual(batches[1].joined, '数据与风险');
assert.deepStrictEqual(t.splitBatchResult('数据展示\n谁面临最高风险？', 2), [
  '数据展示',
  '谁面临最高风险？',
]);
assert.strictEqual(t.splitBatchResult('只返回一行', 2), null);

// 文本节点与属性采集
function makeTextNode(value) {
  return { nodeType: 3, nodeValue: value, childNodes: [] };
}
function makeEl(tagName, attrs, children) {
  const attrMap = Object.assign({}, attrs || {});
  const el = {
    nodeType: 1,
    tagName,
    childNodes: children || [],
    getAttribute: (name) =>
      Object.prototype.hasOwnProperty.call(attrMap, name) ? attrMap[name] : null,
    hasAttribute: (name) => Object.prototype.hasOwnProperty.call(attrMap, name),
    closest: (sel) =>
      sel === '#zh2q-mirror-bar' && tagName === 'DIV' && attrMap.id === 'zh2q-mirror-bar'
        ? el
        : null,
  };
  return el;
}
const code = makeEl('CODE', {}, [makeTextNode('const foo = 1;')]);
const btn = makeEl('BUTTON', { placeholder: 'Enter your question' }, [
  makeTextNode('送信'),
]);
const root = makeEl('BODY', {}, [
  makeTextNode('What the Data Shows'),
  makeTextNode('   '),
  code,
  btn,
]);
const collected = t.collectMirrorItems(root, {});
const texts = collected.map((x) => x.text);
assert.ok(texts.includes('What the Data Shows'), texts.join(' | '));
assert.ok(texts.includes('送信'), texts.join(' | '));
assert.ok(texts.includes('Enter your question'), texts.join(' | '));
assert.ok(!texts.includes('const foo = 1;'), texts.join(' | '));
assert.strictEqual(
  collected.find((x) => x.text === 'Enter your question').attr,
  'placeholder'
);

// 代码块判定：整段自然语言（如 ChatGPT「自定义指令」）可翻译，真正的代码保持原样
{
  const prose =
    'Always respond in Japanese (日本語) in every conversation, including new chats. ' +
    'Never use Chinese (中文), Simplified Chinese, or Traditional Chinese unless I explicitly request it. ' +
    'This is my permanent language preference.';
  assert.strictEqual(t.isProseCodeBlock(prose), true, '自然语言代码块应可翻译');
  assert.strictEqual(t.isProseCodeBlock('const foo = 1; bar();'), false);
  assert.strictEqual(
    t.isProseCodeBlock('git commit -m "Fix the thing that breaks when the input is empty"'),
    false,
    '命令行不应被翻译'
  );
  assert.strictEqual(
    t.isProseCodeBlock('npm install --save-dev some-package-name-here and more'),
    false
  );
  assert.strictEqual(
    t.isProseCodeBlock('public class UserService { private final UserRepository repository; }'),
    false
  );
  assert.strictEqual(t.isProseCodeBlock('short text'), false);

  const proseCode = makeEl('CODE', {}, [
    makeTextNode(prose),
  ]);
  const pre = makeEl('PRE', {}, [proseCode]);
  const collected2 = t.collectMirrorItems(pre, {});
  assert.strictEqual(collected2.length, 1, '自然语言代码块内应有 1 个待翻译文本');
  assert.strictEqual(collected2[0].text, prose.replace(/\s+/g, ' ').trim());
}

console.log('mirror-translate: ok');
