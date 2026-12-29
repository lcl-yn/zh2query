const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function createEnv() {
  const listeners = {};
  const sentToTab = [];
  const openedPanels = [];
  let menuClick = null;
  const fetchCalls = [];

  const sandbox = {
    console,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    encodeURIComponent,
    fetch: async (url) => {
      fetchCalls.push(String(url));
      return {
        ok: true,
        status: 200,
        text: async () => '.bg{background:url("/img.png")}',
      };
    },
    importScripts(...files) {
      for (const f of files) {
        vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, {
          filename: f,
        });
      }
    },
    chrome: {
      storage: {
        sync: {
          get(defaults, cb) {
            cb(Object.assign({}, defaults, { translateProvider: 'google_gtx' }));
          },
          set() {},
        },
        local: {
          get(defaults, cb) {
            cb(Object.assign({}, defaults, { baiduAppId: '', baiduSecret: '' }));
          },
          set() {},
        },
      },
      runtime: {
        lastError: null,
        getURL: (p) => 'chrome-extension://test/' + p,
        onMessage: { addListener: (fn) => (listeners.message = fn) },
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
      },
      contextMenus: {
        onClicked: { addListener: (fn) => (menuClick = fn) },
        create() {},
        removeAll(cb) {
          if (cb) cb();
        },
      },
      tabs: {
        query: () => Promise.resolve([{ id: 42, index: 3 }]),
        create: () => Promise.resolve({ id: 99 }),
        sendMessage(tabId, message, cb) {
          sentToTab.push({ tabId, message });
          if (message.type === 'SIDE_PANEL_COLLECT') {
            cb({
              ok: true,
              snapshot: {
                url: 'https://gemini.google.com/app',
                stylesheetUrls: ['https://gemini.google.com/static/app.css'],
                regionHtml: '<main>What the Data Shows</main>',
              },
            });
          } else {
            cb({ ok: true });
          }
        },
      },
      sidePanel: {
        open(opts) {
          openedPanels.push(opts);
          return Promise.resolve();
        },
        setPanelBehavior() {},
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'background.js'), 'utf8'), sandbox, {
    filename: 'background.js',
  });

  function dispatch(message) {
    return new Promise((resolve) => {
      listeners.message(message, {}, resolve);
    });
  }

  return { dispatch, sentToTab, openedPanels, fetchCalls, menuClick, sandbox };
}

async function run() {
  const env = createEnv();

  // 1. SIDE_PANEL_SNAPSHOT：转发采集并抓取/重写 CSS
  const res = await env.dispatch({ type: 'SIDE_PANEL_SNAPSHOT', tabId: 42 });
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  assert.strictEqual(res.tabId, 42);
  assert.ok(res.snapshot.regionHtml.includes('What the Data Shows'));
  assert.strictEqual(res.fetchedStyles.length, 1);
  assert.ok(
    res.fetchedStyles[0].css.includes('https://gemini.google.com/img.png'),
    res.fetchedStyles[0].css
  );
  assert.strictEqual(env.sentToTab[0].message.type, 'SIDE_PANEL_COLLECT');
  assert.deepStrictEqual(env.fetchCalls, ['https://gemini.google.com/static/app.css']);

  // 2. 框选与区域保存转发到目标标签页
  const pick = await env.dispatch({ type: 'SIDE_PANEL_PICK', tabId: 42 });
  assert.strictEqual(pick.ok, true);
  assert.strictEqual(env.sentToTab[1].message.type, 'SIDE_PANEL_PICK');
  const setRegion = await env.dispatch({
    type: 'SIDE_PANEL_SET_REGION',
    tabId: 42,
    selector: 'main.conversation-container',
  });
  assert.strictEqual(setRegion.ok, true);
  assert.strictEqual(env.sentToTab[2].message.selector, 'main.conversation-container');

  // 3. 右键菜单使用浏览器原生 sidePanel.open（不新开标签页）
  env.menuClick({ menuItemId: 'zh2q-side-panel' }, { id: 42 });
  assert.strictEqual(JSON.stringify(env.openedPanels), JSON.stringify([{ tabId: 42 }]));
  assert.strictEqual(env.sandbox.chrome.tabs.createCalls || 0, 0);

  console.log('background-sidepanel: ok');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
