/**
 * 解析 Google 免费翻译接口返回。
 * 兼容：
 * - 旧版 gtx：[[["Hello","你好",null,null,10]]]
 * - clients5 dict-chrome-ex：["Hello"] 或 [["Hello","zh-CN"]]
 * - translate-pa：[["Hello"]]
 * @param {unknown} data
 * @returns {string}
 */
function parseTranslateResponse(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Unexpected translate response');
  }

  // clients5：["translated"]
  if (typeof data[0] === 'string') {
    if (!data[0]) throw new Error('Empty translate response');
    return data[0];
  }

  if (!Array.isArray(data[0])) {
    throw new Error('Unexpected translate response');
  }

  // clients5 / translate-pa：[["translated", ...]] 或多段 [["a"],["b"]]
  if (typeof data[0][0] === 'string') {
    const parts = data
      .map((row) =>
        Array.isArray(row) && typeof row[0] === 'string' ? row[0] : ''
      )
      .filter(Boolean);
    if (!parts.length) throw new Error('Empty translate response');
    return parts.join('');
  }

  // 旧版 gtx：[[["translated","source",...], ...]]
  const parts = data[0]
    .filter((seg) => Array.isArray(seg) && typeof seg[0] === 'string')
    .map((seg) => seg[0]);
  if (parts.length === 0) {
    throw new Error('Empty translate response');
  }
  return parts.join('');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseTranslateResponse };
}
