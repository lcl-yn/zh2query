const DEFAULT_SITES = [
  'google.com',
  'google.com.hk',
  'google.co.jp',
  'google.co.uk',
  'google.com.tw',
  'google.com.sg',
];

/**
 * 将用户输入规范化为可存储的域名（小写、无协议/路径/端口/www）。
 * @param {string} input
 * @returns {string|null}
 */
function normalizeSite(input) {
  if (typeof input !== 'string') return null;
  let raw = input.trim().toLowerCase();
  if (!raw) return null;

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    raw = 'https://' + raw;
  }

  let hostname;
  try {
    hostname = new URL(raw).hostname;
  } catch {
    return null;
  }

  if (!hostname || hostname.indexOf('.') === -1) return null;
  if (hostname.startsWith('www.')) hostname = hostname.slice(4);
  if (!/^[a-z0-9.-]+$/.test(hostname)) return null;
  return hostname;
}

/**
 * 判断 hostname 是否匹配名单中的一项。
 * @param {string} hostname
 * @param {string} site
 * @returns {boolean}
 */
function hostMatchesSite(hostname, site) {
  if (!hostname || !site) return false;
  const h = String(hostname).toLowerCase();
  const s = String(site).toLowerCase();
  return h === s || h.endsWith('.' + s);
}

/**
 * 判断 hostname 是否命中任一站点。
 * @param {string} hostname
 * @param {string[]} sites
 * @returns {boolean}
 */
function hostMatchesAny(hostname, sites) {
  if (!Array.isArray(sites) || sites.length === 0) return false;
  return sites.some((site) => hostMatchesSite(hostname, site));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_SITES,
    normalizeSite,
    hostMatchesSite,
    hostMatchesAny,
  };
}
