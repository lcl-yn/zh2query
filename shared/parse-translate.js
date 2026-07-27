function parseTranslateResponse(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Unexpected translate response');
  }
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
