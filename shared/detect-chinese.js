function hasChinese(text) {
  if (typeof text !== 'string' || !text) return false;
  return /[\u4e00-\u9fff]/.test(text);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { hasChinese };
}
