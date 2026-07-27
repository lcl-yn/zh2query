function buildBaiduSign(appid, q, salt, secret) {
  const hash =
    typeof md5Hex === 'function' ? md5Hex : require('./md5.js').md5Hex;
  return hash(String(appid) + String(q) + String(salt) + String(secret));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildBaiduSign };
}
