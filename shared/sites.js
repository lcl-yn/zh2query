const TARGET_LANGS = [
  { code: 'en', label: '中译英' },
  { code: 'ja', label: '中译日' },
  { code: 'ko', label: '中译韩' },
  { code: 'fr', label: '中译法' },
  { code: 'de', label: '中译德' },
  { code: 'es', label: '中译西' },
];

const ALLOWED_TL = TARGET_LANGS.map((x) => x.code);

const DEFAULT_SITES = [
  { host: 'google.com', tl: 'en', enabled: true },
  { host: 'google.com.hk', tl: 'en', enabled: true },
  { host: 'google.co.jp', tl: 'en', enabled: true },
  { host: 'google.co.uk', tl: 'en', enabled: true },
  { host: 'google.com.tw', tl: 'en', enabled: true },
  { host: 'google.com.sg', tl: 'en', enabled: true },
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
 * 规范化目标语言代码，非法则回退 en。
 * @param {string} tl
 * @returns {string}
 */
function normalizeTl(tl) {
  const code = String(tl || '').toLowerCase();
  return ALLOWED_TL.indexOf(code) >= 0 ? code : 'en';
}

/**
 * 取站点配置中的 host 字段（兼容旧版纯字符串）。
 * @param {string|{host:string,tl?:string}} site
 * @returns {string}
 */
function siteHost(site) {
  if (typeof site === 'string') return site;
  if (site && typeof site.host === 'string') return site.host;
  return '';
}

/**
 * 规范化站点启用开关，缺省为 true。
 * @param {unknown} enabled
 * @returns {boolean}
 */
function normalizeSiteEnabled(enabled) {
  return enabled !== false;
}

/**
 * 将任意 sites 存储值规范为 {host,tl,enabled}[]；若有迁移则返回 { sites, migrated }。
 * @param {unknown} raw
 * @returns {{ sites: Array<{host:string,tl:string,enabled:boolean}>, migrated: boolean }}
 */
function migrateSites(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return {
      sites: DEFAULT_SITES.map((s) => ({
        host: s.host,
        tl: s.tl,
        enabled: true,
      })),
      migrated: true,
    };
  }

  let migrated = false;
  const out = [];
  const seen = Object.create(null);

  for (const item of raw) {
    let host;
    let tl = 'en';
    let enabled = true;
    if (typeof item === 'string') {
      host = normalizeSite(item) || String(item).toLowerCase();
      tl = 'en';
      enabled = true;
      migrated = true;
    } else if (item && typeof item === 'object') {
      host =
        normalizeSite(item.host) ||
        (typeof item.host === 'string' ? item.host.toLowerCase() : '');
      tl = normalizeTl(item.tl);
      enabled = normalizeSiteEnabled(item.enabled);
      if (!item.tl || item.tl !== tl) migrated = true;
      if (typeof item.enabled !== 'boolean') migrated = true;
    } else {
      migrated = true;
      continue;
    }
    if (!host || seen[host]) {
      if (seen[host]) migrated = true;
      continue;
    }
    seen[host] = true;
    out.push({ host, tl, enabled });
  }

  if (out.length === 0) {
    return {
      sites: DEFAULT_SITES.map((s) => ({
        host: s.host,
        tl: s.tl,
        enabled: true,
      })),
      migrated: true,
    };
  }
  return { sites: out, migrated };
}

/**
 * 判断 hostname 是否匹配名单中的一项。
 * @param {string} hostname
 * @param {string|{host:string}} site
 * @returns {boolean}
 */
function hostMatchesSite(hostname, site) {
  const s = siteHost(site);
  if (!hostname || !s) return false;
  const h = String(hostname).toLowerCase();
  const host = String(s).toLowerCase();
  return h === host || h.endsWith('.' + host);
}

/**
 * 判断 hostname 是否命中任一站点。
 * @param {string} hostname
 * @param {Array<string|{host:string}>} sites
 * @returns {boolean}
 */
function hostMatchesAny(hostname, sites) {
  if (!Array.isArray(sites) || sites.length === 0) return false;
  return sites.some((site) => hostMatchesSite(hostname, site));
}

/**
 * 返回命中的站点配置（最长 host 优先，避免短域名误伤时仍可精确）。
 * @param {string} hostname
 * @param {Array<{host:string,tl:string,enabled?:boolean}>} sites
 * @returns {{host:string,tl:string,enabled:boolean}|null}
 */
function findSiteEntry(hostname, sites) {
  if (!Array.isArray(sites) || !hostname) return null;
  let best = null;
  for (const site of sites) {
    if (!hostMatchesSite(hostname, site)) continue;
    const host = siteHost(site);
    if (!best || host.length > siteHost(best).length) {
      if (typeof site === 'string') {
        best = { host, tl: 'en', enabled: true };
      } else {
        best = {
          host,
          tl: normalizeTl(site.tl),
          enabled: normalizeSiteEnabled(site.enabled),
        };
      }
    }
  }
  return best;
}

/**
 * 当前 host 的目标语言，默认 en。
 * @param {string} hostname
 * @param {Array<{host:string,tl:string}>} sites
 * @returns {string}
 */
function getTargetLang(hostname, sites) {
  const entry = findSiteEntry(hostname, sites);
  return entry ? entry.tl : 'en';
}

/**
 * 当前 host 是否在名单中且启用了翻译。
 * @param {string} hostname
 * @param {Array<{host:string,tl?:string,enabled?:boolean}>} sites
 * @returns {boolean}
 */
function isSiteTranslateEnabled(hostname, sites) {
  const entry = findSiteEntry(hostname, sites);
  return !!(entry && entry.enabled !== false);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TARGET_LANGS,
    ALLOWED_TL,
    DEFAULT_SITES,
    normalizeSite,
    normalizeTl,
    normalizeSiteEnabled,
    siteHost,
    migrateSites,
    hostMatchesSite,
    hostMatchesAny,
    findSiteEntry,
    getTargetLang,
    isSiteTranslateEnabled,
  };
}
