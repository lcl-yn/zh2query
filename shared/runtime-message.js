function describeRuntimeError(err) {
  const msg =
    err && err.message
      ? String(err.message)
      : err
        ? String(err)
        : '';
  if (
    /Receiving end does not exist/i.test(msg) ||
    /Extension context invalidated/i.test(msg)
  ) {
    return '扩展后台未连接。请到扩展管理页重新加载本扩展，然后关闭并重新打开本页再试。';
  }
  if (/message port closed/i.test(msg)) {
    return '后台响应中断，请再试一次。';
  }
  return msg || '与扩展后台通信失败';
}

function isTransientRuntimeError(err) {
  const msg = err && err.message ? String(err.message) : String(err || '');
  return (
    /Receiving end does not exist/i.test(msg) ||
    /message port closed/i.test(msg)
  );
}

function sendRuntimeMessage(message, retries) {
  const max = retries == null ? 3 : retries;
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      try {
        chrome.runtime.sendMessage(message, (res) => {
          const last = chrome.runtime.lastError;
          if (last) {
            const err = new Error(last.message || String(last));
            if (n < max && isTransientRuntimeError(err)) {
              setTimeout(() => attempt(n + 1), 80 * n);
              return;
            }
            reject(err);
            return;
          }
          resolve(res);
        });
      } catch (err) {
        reject(err);
      }
    };
    attempt(1);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    describeRuntimeError,
    isTransientRuntimeError,
    sendRuntimeMessage,
  };
}
