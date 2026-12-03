/**
 * SmartFlow Official Pakistan Fuel Price Serverless Endpoint
 * Zero-dependency Node.js handler for Vercel (Hobby Free Tier compatible)
 * Sources strictly restricted to official Pakistani government domains:
 *   - https://www.ogra.org.pk/district-pump-wise-oil-prices-2 (Official Pump-Wise Retail Prices)
 *   - https://www.ogra.org.pk/price-publications (Official Daily/Periodic Ex-Depot Computation)
 *   - https://price.ogra.org.pk/ (Official OGRA Price Publication Portal fallback)
 *   - https://petroleum.gov.pk/LatestNews (Secondary official fallback)
 */

'use strict';

const zlib = require('zlib');
const crypto = require('crypto');
const fs = require('fs');

const DEFAULT_FIREBASE_PROJECT_ID = 'income-tracker-4c2a5';
const FIRESTORE_COLLECTION_APP_CONFIG = 'app_config';
const FIRESTORE_DOC_OFFICIAL_FUEL = 'official_fuel_prices';

const oauthTokenCache = {
  accessToken: '',
  expiresAtMs: 0,
  projectId: ''
};

const ALLOWLIST_HOSTS = new Set([
  'www.ogra.org.pk',
  'ogra.org.pk',
  'price.ogra.org.pk',
  'www.petroleum.gov.pk',
  'petroleum.gov.pk'
]);

const MONTH_MAP = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12
};

const CACHE_TTL_MS = 15 * 60 * 1000;            // 15 min fresh cache
const REFRESH_COOLDOWN_MS = 25 * 1000;          // 25s anti-flood cooldown for forced refresh
const STALE_MAX_MS = 24 * 60 * 60 * 1000;       // 24h stale backup if upstream down
const FIRESTORE_CACHE_TTL_MS = 15 * 60 * 1000;  // 15 min memory cache for Firestore snapshot reads
const FIRESTORE_REFRESH_COOLDOWN_MS = 15 * 1000;// 15s cooldown on forced refresh to minimize Firestore reads
const OGRA_BLOCK_BACKOFF_MS = 5 * 60 * 1000;    // 5 min backoff when upstream OGRA challenges/blocks datacenter IPs
const FETCH_TIMEOUT_MS = 9500;
const PDF_MAX_BYTES = 2 * 1024 * 1024;
const INDEX_STREAM_STOP_BYTES = 72 * 1024;

const firestoreSnapshotCache = {
  fetchedAtMs: 0,
  snapshot: null
};
let ograBlockedUntilMs = 0;

// Standard HTTP browser-compatible headers so Cloudflare WAF does not reject custom bot UAs
const UPSTREAM_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/pdf,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache'
};

const memoryCache = {
  latest: null,         // { fetchedAtMs, data }
  lastAttemptMs: 0
};

function createRequestLogger(reqId) {
  const safeJson = (obj) => {
    try {
      return JSON.stringify(obj);
    } catch (e) {
      return `{"serializationError":${JSON.stringify(e?.message || 'unknown')}}`;
    }
  };
  return {
    reqId,
    info(event, meta = {}) {
      console.log(`[fuel-prices][${reqId}] ${event} ${safeJson(meta)}`);
    },
    warn(event, meta = {}) {
      console.warn(`[fuel-prices][${reqId}] WARN ${event} ${safeJson(meta)}`);
    },
    error(event, err, meta = {}) {
      console.error(
        `[fuel-prices][${reqId}] ERROR ${event} ${safeJson({
          ...meta,
          errName: err?.name || null,
          errMessage: err?.message || String(err || ''),
          errCode: err?.code || err?.cause?.code || null,
          errStack: err?.stack || null
        })}`
      );
    }
  };
}

function getDefaultLogger() {
  return createRequestLogger('internal');
}

function sanitizeTextPreview(rawText, maxLen = 160) {
  return String(rawText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function getPakistanTodayYMD(nowDate = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(nowDate);
  const y = parts.find(p => p.type === 'year')?.value || '1970';
  const m = parts.find(p => p.type === 'month')?.value || '01';
  const d = parts.find(p => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function getPakistanIsoTimestamp(nowDate = new Date()) {
  const f = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(nowDate);
  return f.replace(' ', 'T') + '+05:00';
}

function assertAllowedUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch (err) {
    throw new Error(`Invalid URL blocked (${err?.message || 'parse error'})`);
  }
  if (u.protocol !== 'https:') {
    throw new Error(`Insecure protocol blocked: ${u.protocol}`);
  }
  if (!ALLOWLIST_HOSTS.has(u.hostname.toLowerCase())) {
    throw new Error(`Non-allowlisted host blocked: ${u.hostname}`);
  }
  return u;
}

async function fetchAllowlisted(rawUrl, options = {}) {
  const log = options.logger || getDefaultLogger();
  const label = options.label || 'upstream_fetch';
  const timeoutMs = Number(options.timeoutMs || FETCH_TIMEOUT_MS);
  const maxBytes = Number(options.maxBytes || PDF_MAX_BYTES);
  const stopAfterEntries = Number(options.stopAfterEntries || 0);

  let currentUrl = assertAllowedUrl(rawUrl).toString();
  const totalStartMs = Date.now();

  for (let hop = 0; hop < 4; hop++) {
    assertAllowedUrl(currentUrl);
    const ctrl = new AbortController();
    const hopStartMs = Date.now();
    let didTimeout = false;
    const timer = setTimeout(() => {
      didTimeout = true;
      ctrl.abort(new Error(`Request timeout after ${timeoutMs}ms for ${currentUrl}`));
    }, timeoutMs);

    try {
      log.info(`${label}.fetch_start`, { hop, url: currentUrl, timeoutMs, maxBytes });
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          ...UPSTREAM_HEADERS,
          'Referer': `https://${new URL(currentUrl).hostname}/`
        }
      });

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const cd = res.headers.get('content-disposition') || '';
      const serverHdr = res.headers.get('server') || null;
      const cfRay = res.headers.get('cf-ray') || null;
      const cfMitigated = res.headers.get('cf-mitigated') || null;
      const clHdr = res.headers.get('content-length') || null;

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        log.warn(`${label}.http_redirect`, {
          hop,
          url: currentUrl,
          status: res.status,
          location: loc || null,
          server: serverHdr,
          cfRay,
          elapsedMs: Date.now() - hopStartMs
        });
        await res.body?.cancel?.().catch(cancelErr => {
          log.warn(`${label}.redirect_body_cancel_warn`, { url: currentUrl, error: cancelErr?.message });
        });
        if (!loc) throw new Error(`Redirect without location from ${currentUrl}`);
        currentUrl = new URL(loc, currentUrl).toString();
        assertAllowedUrl(currentUrl);
        continue;
      }

      if (!res.ok) {
        let errorPreview = '';
        try {
          const errBuf = Buffer.from(await res.arrayBuffer());
          errorPreview = sanitizeTextPreview(errBuf.toString('utf8', 0, Math.min(errBuf.length, 600)), 180);
        } catch (readErr) {
          log.warn(`${label}.http_error_body_read_failed`, { url: currentUrl, status: res.status, error: readErr?.message });
        }
        log.warn(`${label}.http_error_status`, {
          url: currentUrl,
          status: res.status,
          contentType: ct,
          contentLength: clHdr,
          server: serverHdr,
          cfRay,
          cfMitigated,
          elapsedMs: Date.now() - hopStartMs,
          preview: errorPreview
        });
        throw new Error(`HTTP ${res.status} (${cfMitigated || serverHdr || 'upstream'}) from ${currentUrl}`);
      }

      if (options.asText && stopAfterEntries > 0 && res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let text = '';
        let totalBytes = 0;
        let stoppedEarly = false;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
              totalBytes += value.byteLength;
              text += decoder.decode(value, { stream: true });
              const dlMatches = text.match(/\/download\/\d+|\/document\/\d+\/file/gi);
              if (
                totalBytes >= INDEX_STREAM_STOP_BYTES &&
                dlMatches &&
                dlMatches.length >= stopAfterEntries * 2 &&
                text.lastIndexOf('</li>') > text.lastIndexOf(dlMatches[dlMatches.length - 1])
              ) {
                stoppedEarly = true;
                break;
              }
              if (totalBytes >= maxBytes) {
                stoppedEarly = true;
                break;
              }
            }
          }
          text += decoder.decode();
        } finally {
          reader.cancel().catch(cancelErr => {
            if (cancelErr && !/abort|cancel/i.test(String(cancelErr.message || ''))) {
              log.warn(`${label}.stream_cancel_warn`, { url: currentUrl, error: cancelErr.message });
            }
          });
        }
        log.info(`${label}.http_success`, {
          url: currentUrl,
          status: res.status,
          contentType: ct,
          bytesRead: totalBytes,
          contentLength: clHdr,
          stoppedEarly,
          server: serverHdr,
          cfRay,
          cfMitigated,
          elapsedMs: Date.now() - hopStartMs
        });
        return {
          url: currentUrl,
          status: res.status,
          contentType: ct,
          contentDisposition: cd,
          bytes: totalBytes,
          text,
          headers: res.headers
        };
      }

      const chunks = [];
      let total = 0;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > maxBytes) {
              reader.cancel().catch(cancelErr => {
                log.warn(`${label}.maxbytes_cancel_warn`, { url: currentUrl, error: cancelErr?.message });
              });
              throw new Error(`Response exceeded ${maxBytes} bytes (${total} bytes read) from ${currentUrl}`);
            }
            chunks.push(Buffer.from(value));
          }
        }
      } else {
        const ab = await res.arrayBuffer();
        total = ab.byteLength;
        if (ab.byteLength > maxBytes) {
          throw new Error(`Response exceeded ${maxBytes} bytes (${ab.byteLength} bytes) from ${currentUrl}`);
        }
        chunks.push(Buffer.from(ab));
      }

      const buffer = Buffer.concat(chunks);
      log.info(`${label}.http_success`, {
        url: currentUrl,
        status: res.status,
        contentType: ct,
        bytesRead: buffer.length,
        contentLength: clHdr,
        server: serverHdr,
        cfRay,
        cfMitigated,
        elapsedMs: Date.now() - hopStartMs
      });

      return {
        url: currentUrl,
        status: res.status,
        contentType: ct,
        contentDisposition: cd,
        bytes: buffer.length,
        buffer,
        text: options.asText ? buffer.toString('utf8') : null,
        headers: res.headers
      };
    } catch (err) {
      const elapsedMs = Date.now() - hopStartMs;
      if (didTimeout || err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        const timeoutErr = new Error(`[TIMEOUT] Timed out after ${elapsedMs}ms (limit ${timeoutMs}ms) fetching ${currentUrl}`);
        timeoutErr.name = 'TimeoutError';
        timeoutErr.code = 'ETIMEDOUT';
        timeoutErr.cause = err;
        log.error(`${label}.timeout`, timeoutErr, { url: currentUrl, timeoutMs, elapsedMs, totalElapsedMs: Date.now() - totalStartMs });
        throw timeoutErr;
      }
      log.error(`${label}.fetch_error`, err, { url: currentUrl, hop, elapsedMs });
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  const redirErr = new Error(`Too many redirects fetching ${rawUrl}`);
  log.error(`${label}.redirect_limit`, redirErr, { rawUrl });
  throw redirErr;
}

function parseEnglishDateToYMD(text) {
  if (!text) return null;
  const s = String(text).replace(/\s+/g, ' ').trim();

  // ISO YYYY-MM-DD
  let m = s.match(/\b(202[0-9]|203[0-9])-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // "December 01, 2026" / "November 28, 2026"
  m = s.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i);
  if (m) {
    const mon = MONTH_MAP[m[1].toLowerCase()];
    const day = Number(m[2]);
    const yr = Number(m[3]);
    if (mon && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // "1st December 2026" / "1-Dec-26"
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[.,\s-]+(\d{2,4})\b/i);
  if (m) {
    const day = Number(m[1]);
    const mon = MONTH_MAP[m[2].toLowerCase()];
    let yr = Number(m[3]);
    if (yr < 100) yr += 2000;
    if (mon && day >= 1 && day <= 31 && yr >= 2020 && yr <= 2039) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

function isValidFuelPrice(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 50 && val <= 1200;
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function medianOf(nums) {
  const valid = nums.filter(isValidFuelPrice).sort((a, b) => a - b);
  if (!valid.length) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) return round2(valid[mid]);
  return round2((valid[mid - 1] + valid[mid]) / 2);
}

// Pure Node linear PDF text & ToUnicode extractor (zero external binaries / zero backtracking)
function extractPdfTextChunks(buf, statsOut = null, logger = null) {
  const log = logger || getDefaultLogger();
  if (!buf || buf.length < 16 || !buf.slice(0, 16).toString('latin1').includes('%PDF-')) {
    if (statsOut) {
      statsOut.isPdfHeader = false;
      statsOut.headerPreview = buf ? sanitizeTextPreview(buf.slice(0, 180).toString('utf8'), 120) : 'empty';
    }
    return [];
  }
  if (statsOut) {
    statsOut.isPdfHeader = true;
    statsOut.inflateErrors = 0;
  }
  const rawStr = buf.toString('latin1');
  const objs = new Map();
  const objRegex = /(\d+)\s+\d+\s+obj\b/g;
  const offsets = [];
  let m;
  while ((m = objRegex.exec(rawStr)) !== null) {
    offsets.push({ id: m[1], idx: m.index });
  }
  if (statsOut) statsOut.objectCount = offsets.length;

  for (let i = 0; i < offsets.length; i++) {
    const start = offsets[i].idx;
    const end = i + 1 < offsets.length ? offsets[i + 1].idx : rawStr.length;
    const slice = rawStr.slice(start, end);
    const sIdx = slice.indexOf('stream');
    const dict = sIdx !== -1 ? slice.slice(0, sIdx) : slice;
    let streamTxt = '';
    if (sIdx !== -1) {
      let st = start + sIdx + 6;
      if (buf[st] === 0x0d && buf[st + 1] === 0x0a) st += 2;
      else if (buf[st] === 0x0a || buf[st] === 0x0d) st += 1;
      const eIdx = buf.indexOf(Buffer.from('endstream'), st);
      if (eIdx !== -1 && eIdx > st) {
        const raw = buf.slice(st, eIdx);
        if (dict.includes('/FlateDecode')) {
          try {
            streamTxt = zlib.inflateSync(raw).toString('latin1');
          } catch (inflateErr) {
            try {
              streamTxt = zlib.inflateRawSync(raw).toString('latin1');
            } catch (rawErr) {
              if (statsOut) statsOut.inflateErrors = (statsOut.inflateErrors || 0) + 1;
              if (!statsOut || statsOut.inflateErrors <= 2) {
                log.warn('pdf.flate_inflate_failed', {
                  objId: offsets[i].id,
                  inflateErr: inflateErr?.message,
                  rawErr: rawErr?.message
                });
              }
              streamTxt = '';
            }
          }
        } else {
          streamTxt = raw.toString('latin1');
        }
      }
    }
    objs.set(offsets[i].id, { dict, streamTxt });
  }

  function hexToUni(hex) {
    let out = '';
    if (hex.length % 4 === 0) {
      for (let i = 0; i < hex.length; i += 4) {
        const cp = parseInt(hex.slice(i, i + 4), 16);
        if (cp >= 32) out += String.fromCharCode(cp);
      }
    } else {
      for (let i = 0; i < hex.length; i += 2) {
        const cp = parseInt(hex.slice(i, i + 2), 16);
        if (cp >= 32) out += String.fromCharCode(cp);
      }
    }
    return out;
  }

  function parseCmap(cmapStr) {
    const map = new Map();
    if (!cmapStr) return map;
    for (const sec of cmapStr.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const pair of sec[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
        map.set(pair[1].toUpperCase().padStart(4, '0'), hexToUni(pair[2]));
      }
    }
    for (const sec of cmapStr.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const rng of sec[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
        const s = parseInt(rng[1], 16), e = parseInt(rng[2], 16);
        let dst = parseInt(rng[3], 16);
        for (let g = s; g <= e && (g - s) < 512; g++) {
          map.set(g.toString(16).toUpperCase().padStart(4, '0'), String.fromCodePoint(dst++));
        }
      }
      for (const rng of sec[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g)) {
        const s = parseInt(rng[1], 16), e = parseInt(rng[2], 16);
        const dests = [...rng[3].matchAll(/<([0-9A-Fa-f]+)>/g)].map(x => hexToUni(x[1]));
        for (let g = s; g <= e && (g - s) < dests.length; g++) {
          map.set(g.toString(16).toUpperCase().padStart(4, '0'), dests[g - s]);
        }
      }
    }
    return map;
  }

  const fontCmaps = new Map();
  const fallbackCmap = new Map();
  for (const [id, o] of objs.entries()) {
    const tu = o.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (tu && objs.has(tu[1])) {
      const m2 = parseCmap(objs.get(tu[1]).streamTxt);
      fontCmaps.set(id, m2);
      for (const [k, v] of m2) {
        if (!fallbackCmap.has(k)) fallbackCmap.set(k, v);
      }
    }
  }

  const fontNameToCmap = new Map();
  for (const [, o] of objs.entries()) {
    for (const fm of o.dict.matchAll(/\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+\d+\s+R/g)) {
      if (fontCmaps.has(fm[2])) fontNameToCmap.set(fm[1], fontCmaps.get(fm[2]));
    }
  }

  const chunks = [];
  for (const [, o] of objs.entries()) {
    const st = o.streamTxt;
    if (!st || (!st.includes('Tj') && !st.includes('TJ'))) continue;
    let curFont = null;
    let cur = '', i = 0, n = st.length;
    while (i < n) {
      if (st[i] === '/' && /^\/([A-Za-z0-9_+.-]+)\s+[0-9.]+\s+Tf\b/.test(st.slice(i, i + 32))) {
        const tfm = st.slice(i, i + 32).match(/^\/([A-Za-z0-9_+.-]+)\s+[0-9.]+\s+Tf\b/);
        if (tfm) curFont = fontNameToCmap.get(tfm[1]) || null;
        i += tfm[0].length;
      } else if (st[i] === '(') {
        i++;
        let s = '';
        while (i < n) {
          const c = st[i];
          if (c === '\\') {
            i++;
            if (i < n) {
              const e = st[i];
              if (e === 'n') s += '\n';
              else if (e === 'r') s += '\r';
              else if (e === 't') s += '\t';
              else s += e;
              i++;
            }
          } else if (c === ')') {
            i++;
            break;
          } else {
            s += c;
            i++;
          }
        }
        cur += s;
      } else if (st[i] === '<' && st[i + 1] !== '<') {
        const end = st.indexOf('>', i + 1);
        if (end !== -1 && end - i < 400) {
          const hex = st.slice(i + 1, end).replace(/\s+/g, '').toUpperCase();
          if (/^[0-9A-F]+$/.test(hex) && hex.length >= 2) {
            const cmap = curFont || fallbackCmap;
            if (cmap.size > 0 && hex.length % 4 === 0) {
              for (let k = 0; k < hex.length; k += 4) {
                cur += cmap.get(hex.slice(k, k + 4)) ?? '';
              }
            } else {
              cur += hexToUni(hex);
            }
          }
          i = end + 1;
        } else {
          i++;
        }
      } else if (
        st.slice(i, i + 2) === 'Tm' ||
        st.slice(i, i + 2) === 'Td' ||
        st.slice(i, i + 2) === 'TD' ||
        st.slice(i, i + 2) === 'ET'
      ) {
        if (cur.trim()) {
          chunks.push(cur.trim());
          cur = '';
        }
        i += 2;
      } else {
        i++;
      }
    }
    if (cur.trim()) chunks.push(cur.trim());
  }
  if (statsOut) statsOut.chunkCount = chunks.length;
  return chunks;
}

function parseOgraIndexLinks(html, baseUrl, hrefFilterRegex, statsOut = null, logger = null) {
  const log = logger || getDefaultLogger();
  const results = [];
  const seenUrls = new Set();
  const safeHtml = String(html || '');
  let rawMatches = 0;
  let skippedUrdu = 0;
  let blockedOrInvalidUrl = 0;
  let filteredOutHref = 0;
  let unparseableDates = 0;

  const tryPushLink = (title, rawHref, langLabel = '') => {
    rawMatches++;
    if (langLabel === 'UR' || /lang=ur\b/i.test(rawHref)) {
      skippedUrdu++;
      return;
    }
    let absUrl;
    try {
      absUrl = new URL(rawHref, baseUrl).toString();
      assertAllowedUrl(absUrl);
    } catch (err) {
      blockedOrInvalidUrl++;
      if (blockedOrInvalidUrl <= 3) {
        log.warn('index.link_url_rejected', { baseUrl, rawHref: rawHref.slice(0, 120), reason: err?.message });
      }
      return;
    }
    if (hrefFilterRegex && !hrefFilterRegex.test(absUrl)) {
      filteredOutHref++;
      return;
    }
    if (seenUrls.has(absUrl)) return;
    const effectiveDate = parseEnglishDateToYMD(title);
    if (!effectiveDate) {
      unparseableDates++;
      return;
    }
    seenUrls.add(absUrl);
    results.push({ title, url: absUrl, effectiveDate });
  };

  // Primary OGRA markup pattern (<li>...<p>Title</p>...<a href="...">EN</a>...</li>)
  const liRegex = /<li>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/li>/gi;
  let m;
  while ((m = liRegex.exec(safeHtml)) !== null) {
    const title = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const rawHref = m[2].trim();
    const langLabel = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
    tryPushLink(title, rawHref, langLabel);
  }

  // Fallback pattern if OGRA/portal adjusts list wrapper (<a href=".../download/..."> or /document/.../file)
  if (results.length === 0) {
    const fallbackRegex = /<a[^>]+href=["']([^"']*(?:\/download\/\d+|\/document\/\d+\/file)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = fallbackRegex.exec(safeHtml)) !== null) {
      const rawHref = m[1].trim();
      const ctxStart = Math.max(0, m.index - 280);
      const contextTitle = safeHtml.slice(ctxStart, m.index + m[0].length).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const anchorText = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
      tryPushLink(contextTitle, rawHref, anchorText);
    }
  }

  if (statsOut) {
    statsOut.rawMatches = rawMatches;
    statsOut.validEntries = results.length;
    statsOut.skippedUrdu = skippedUrdu;
    statsOut.blockedOrInvalidUrl = blockedOrInvalidUrl;
    statsOut.filteredOutHref = filteredOutHref;
    statsOut.unparseableDates = unparseableDates;
  }
  return results;
}

function parsePumpWisePdf(chunks, fallbackTitle, fallbackDate) {
  const joined = chunks.join('\n');
  let omcName = '';
  const omcMatch = joined.match(/Name of OMC:\s*([^\n]+)/i);
  if (omcMatch) omcName = omcMatch[1].trim();

  let effectiveDate = fallbackDate || null;
  const effMatch = joined.match(/period effective:\s*([^\n]+)/i);
  if (effMatch) {
    effectiveDate = parseEnglishDateToYMD(effMatch[1]) || effectiveDate;
  }

  const stations = [];
  for (let i = 2; i < chunks.length; i++) {
    const msNum = Number(chunks[i]);
    const hsdNum = Number(chunks[i - 1]);
    if (
      /^\d{3}\.\d{2}$/.test(chunks[i]) &&
      /^\d{3}\.\d{2}$/.test(chunks[i - 1]) &&
      isValidFuelPrice(msNum) &&
      isValidFuelPrice(hsdNum) &&
      chunks[i - 2] &&
      !/^\d+$/.test(chunks[i - 2])
    ) {
      const depot = String(chunks[i - 2]).trim();
      let contextText = '';
      for (let b = Math.max(0, i - 10); b < i - 2; b++) {
        contextText += ' ' + chunks[b];
      }
      stations.push({
        depot,
        hsd: round2(hsdNum),
        ms: round2(msNum),
        context: contextText.trim()
      });
    }
  }

  if (!stations.length) return null;

  const msPrices = stations.map(s => s.ms);
  const hsdPrices = stations.map(s => s.hsd);

  const byDepot = new Map();
  for (const st of stations) {
    const key = st.depot;
    if (!byDepot.has(key)) byDepot.set(key, []);
    byDepot.get(key).push(st);
  }
  const depotSummary = {};
  for (const [dep, list] of byDepot.entries()) {
    depotSummary[dep] = {
      ms: medianOf(list.map(x => x.ms)),
      hsd: medianOf(list.map(x => x.hsd)),
      count: list.length
    };
  }

  const cityToDepot = {
    lahore: 'Machike',
    sialkot: 'Machike',
    gujranwala: 'Machike',
    rawalpindi: 'Sihala',
    islamabad: 'Sihala',
    attock: 'Sihala',
    sargodha: 'Gatti',
    faisalabad: 'Gatti',
    khushab: 'Gatti',
    sahiwal: 'Sahiwal',
    bahawalnagar: 'Sahiwal',
    pakpattan: 'Sahiwal',
    multan: 'Vehari',
    vehari: 'Vehari',
    khanewal: 'Vehari',
    lodhran: 'Vehari',
    rahimyarkhan: 'Mehmoodkot',
    layyah: 'Mehmoodkot'
  };

  const districtPrices = {};
  for (const [city, dep] of Object.entries(cityToDepot)) {
    if (depotSummary[dep]) {
      districtPrices[city] = {
        depot: dep,
        ms: depotSummary[dep].ms,
        hsd: depotSummary[dep].hsd
      };
    }
  }

  return {
    type: 'official_retail_pump',
    omcName: omcName || 'OGRA OMC Retail Publication',
    title: fallbackTitle,
    effectiveDate,
    stationCount: stations.length,
    msMedian: medianOf(msPrices),
    msMin: round2(Math.min(...msPrices)),
    msMax: round2(Math.max(...msPrices)),
    hsdMedian: medianOf(hsdPrices),
    hsdMin: round2(Math.min(...hsdPrices)),
    hsdMax: round2(Math.max(...hsdPrices)),
    depotSummary,
    districtPrices,
    stationsSample: stations.slice(0, 8)
  };
}

function parseDailyPricePubPdf(chunks, fallbackTitle, fallbackDate) {
  const joined = chunks.join('\n');
  let effectiveDate = fallbackDate || null;
  const effMatch =
    joined.match(/Petrol\s*\(MS\)\s*Price\s*Effective\s*([^\n]+)/i) ||
    joined.match(/Diesel\s*\(HSD\)\s*Price\s*Effective\s*([^\n]+)/i) ||
    joined.match(/Price Components[^\n]*?(\d{1,2}-[A-Za-z]{3}-\d{2})/i);
  if (effMatch) {
    effectiveDate = parseEnglishDateToYMD(effMatch[1]) || effectiveDate;
  }

  let msExDepot = null;
  let hsdExDepot = null;

  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (/Total\s+Petrol\s+Price\s*\(excl\.?\s*Secondary/i.test(c) || /^Total\s+Calculated\s+Petrol\s+Price$/i.test(c)) {
      for (let j = i + 1; j < Math.min(chunks.length, i + 6); j++) {
        const val = Number(chunks[j]);
        if (/^\d{3}\.\d{2}$/.test(chunks[j]) && isValidFuelPrice(val)) {
          if (/Total\s+Petrol\s+Price/i.test(c) || msExDepot === null) {
            msExDepot = round2(val);
          }
          break;
        }
      }
    }
    if (/Total\s+Diesel\s+Price\s*\(excl\.?\s*Secondary/i.test(c) || /Total\s+Calculated\s+Diesel\s+Price/i.test(c)) {
      for (let j = i + 1; j < Math.min(chunks.length, i + 6); j++) {
        const val = Number(chunks[j]);
        if (/^\d{3}\.\d{2}$/.test(chunks[j]) && isValidFuelPrice(val)) {
          if (/Total\s+Diesel\s+Price/i.test(c) || hsdExDepot === null) {
            hsdExDepot = round2(val);
          }
          break;
        }
      }
    }
  }

  if (!isValidFuelPrice(msExDepot) && !isValidFuelPrice(hsdExDepot)) return null;

  return {
    type: 'official_ex_depot',
    title: fallbackTitle,
    effectiveDate,
    msExDepot: isValidFuelPrice(msExDepot) ? msExDepot : null,
    hsdExDepot: isValidFuelPrice(hsdExDepot) ? hsdExDepot : null
  };
}

function selectActiveAndPrevious(entries, maxDateYMD) {
  const dated = entries
    .filter(e => e && e.effectiveDate)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));

  const upcoming = dated.filter(e => e.effectiveDate > maxDateYMD);
  const eligible = dated.filter(e => e.effectiveDate <= maxDateYMD);

  const uniqueByDate = [];
  const seenDate = new Set();
  for (const item of eligible) {
    if (!seenDate.has(item.effectiveDate)) {
      seenDate.add(item.effectiveDate);
      uniqueByDate.push(item);
    }
  }

  return {
    latest: uniqueByDate[0] || null,
    previous: uniqueByDate[1] || null,
    upcoming: upcoming[upcoming.length - 1] || null,
    eligibleList: uniqueByDate
  };
}

function buildDistrictLookup(pumpParsed, districtQuery) {
  if (!pumpParsed) return null;
  const q = String(districtQuery || '').trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
  if (!q) return null;
  if (pumpParsed.districtPrices && pumpParsed.districtPrices[q]) {
    return { query: districtQuery, ...pumpParsed.districtPrices[q], ms: pumpParsed.districtPrices[q].ms };
  }
  for (const [dep, info] of Object.entries(pumpParsed.depotSummary || {})) {
    if (dep.toLowerCase().includes(q) || q.includes(dep.toLowerCase())) {
      return { query: districtQuery, depot: dep, ms: info.ms, hsd: info.hsd };
    }
  }
  return null;
}

async function downloadAndParsePdf(key, entry, parserFn, logger, diagnostics, timeoutMs) {
  const log = logger || getDefaultLogger();
  const t0 = Date.now();
  try {
    const r = await fetchAllowlisted(entry.url, {
      maxBytes: PDF_MAX_BYTES,
      timeoutMs,
      logger: log,
      label: `pdf.${key}`
    });

    const pdfStats = {};
    const chunks = extractPdfTextChunks(r.buffer, pdfStats, log);
    const parsed = parserFn(chunks, entry.title, entry.effectiveDate);

    if (!parsed) {
      const reason = !pdfStats.isPdfHeader
        ? `not_a_pdf (ct=${r.contentType || 'unknown'}, preview=${pdfStats.headerPreview || ''})`
        : chunks.length === 0
          ? `empty_pdf_text_chunks (objs=${pdfStats.objectCount || 0}, inflateErrors=${pdfStats.inflateErrors || 0})`
          : `price_pattern_not_matched (chunks=${chunks.length})`;
      log.warn(`pdf.${key}.parse_null`, {
        url: r.url,
        status: r.status,
        contentType: r.contentType,
        bytes: r.bytes,
        reason,
        pdfStats,
        sampleChunks: chunks.slice(0, 6),
        elapsedMs: Date.now() - t0
      });
      diagnostics.push({
        source: key,
        ok: false,
        url: entry.url,
        status: r.status,
        contentType: r.contentType,
        bytes: r.bytes,
        chunks: chunks.length,
        error: reason
      });
      return null;
    }

    log.info(`pdf.${key}.parse_success`, {
      url: r.url,
      status: r.status,
      bytes: r.bytes,
      chunks: chunks.length,
      type: parsed.type,
      effectiveDate: parsed.effectiveDate,
      msMedian: parsed.msMedian ?? null,
      msExDepot: parsed.msExDepot ?? null,
      hsdMedian: parsed.hsdMedian ?? null,
      hsdExDepot: parsed.hsdExDepot ?? null,
      stationCount: parsed.stationCount ?? null,
      elapsedMs: Date.now() - t0
    });
    diagnostics.push({
      source: key,
      ok: true,
      url: entry.url,
      bytes: r.bytes,
      chunks: chunks.length,
      effectiveDate: parsed.effectiveDate
    });
    return { ...parsed, notificationUrl: entry.url };
  } catch (err) {
    log.error(`pdf.${key}.failed`, err, { url: entry.url, elapsedMs: Date.now() - t0 });
    diagnostics.push({
      source: key,
      ok: false,
      url: entry.url,
      error: err?.message || 'PDF download/parse error'
    });
    return null;
  }
}

async function fetchFromOfficialSources(options = {}) {
  const log = options.logger || getDefaultLogger();
  const startMs = Date.now();
  const todayPst = getPakistanTodayYMD();
  let targetYMD = todayPst;
  if (options.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(options.targetDate)) {
    targetYMD = options.targetDate <= todayPst ? options.targetDate : todayPst;
  }

  const pumpIndexUrl = 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2';
  const pubIndexUrl = 'https://www.ogra.org.pk/price-publications';

  log.info('ogra.indexes.start', { targetYMD, todayPst, sources: [pumpIndexUrl, pubIndexUrl] });

  const diagnostics = [];

  // 1. Fetch OGRA District/Pump-Wise Retail Prices Index + Price Publications Ex-Depot Index in parallel
  const [pumpIndexRes, pubIndexRes] = await Promise.allSettled([
    fetchAllowlisted(pumpIndexUrl, {
      asText: true,
      timeoutMs: 9500,
      maxBytes: 320 * 1024,
      stopAfterEntries: 5,
      logger: log,
      label: 'index.ogra_district_pump'
    }),
    fetchAllowlisted(pubIndexUrl, {
      asText: true,
      timeoutMs: 9000,
      maxBytes: 320 * 1024,
      stopAfterEntries: 6,
      logger: log,
      label: 'index.ogra_price_publications'
    })
  ]);

  let pumpLinks = [];
  if (pumpIndexRes.status === 'fulfilled') {
    const parseStats = {};
    pumpLinks = parseOgraIndexLinks(
      pumpIndexRes.value.text,
      pumpIndexUrl,
      /\/download\/\d+/i,
      parseStats,
      log
    );
    log.info('index.ogra_district_pump.links_discovered', {
      status: pumpIndexRes.value.status,
      contentType: pumpIndexRes.value.contentType,
      bytes: pumpIndexRes.value.bytes,
      ...parseStats,
      sampleDates: pumpLinks.slice(0, 4).map(l => l.effectiveDate)
    });
    diagnostics.push({ source: 'ogra_district_pump', ok: pumpLinks.length > 0, entriesFound: pumpLinks.length, ...parseStats });
  } else {
    log.error('index.ogra_district_pump.failed', pumpIndexRes.reason, { url: pumpIndexUrl });
    diagnostics.push({ source: 'ogra_district_pump', ok: false, url: pumpIndexUrl, error: pumpIndexRes.reason?.message || 'Fetch error' });
  }

  let pubLinks = [];
  if (pubIndexRes.status === 'fulfilled') {
    const parseStats = {};
    pubLinks = parseOgraIndexLinks(
      pubIndexRes.value.text,
      pubIndexUrl,
      /\/download\/\d+/i,
      parseStats,
      log
    );
    log.info('index.ogra_price_publications.links_discovered', {
      status: pubIndexRes.value.status,
      contentType: pubIndexRes.value.contentType,
      bytes: pubIndexRes.value.bytes,
      ...parseStats,
      sampleDates: pubLinks.slice(0, 4).map(l => l.effectiveDate)
    });
    diagnostics.push({ source: 'ogra_price_publications', ok: pubLinks.length > 0, entriesFound: pubLinks.length, ...parseStats });
  } else {
    log.error('index.ogra_price_publications.failed', pubIndexRes.reason, { url: pubIndexUrl });
    diagnostics.push({ source: 'ogra_price_publications', ok: false, url: pubIndexUrl, error: pubIndexRes.reason?.message || 'Fetch error' });
  }

  const pumpSel = selectActiveAndPrevious(pumpLinks, targetYMD);
  const pubSel = selectActiveAndPrevious(pubLinks, targetYMD);
  log.info('ogra.candidates_selected', {
    targetYMD,
    pumpLatest: pumpSel.latest ? { date: pumpSel.latest.effectiveDate, url: pumpSel.latest.url } : null,
    pumpPrevious: pumpSel.previous ? { date: pumpSel.previous.effectiveDate, url: pumpSel.previous.url } : null,
    pubLatest: pubSel.latest ? { date: pubSel.latest.effectiveDate, url: pubSel.latest.url } : null,
    pubPrevious: pubSel.previous ? { date: pubSel.previous.effectiveDate, url: pubSel.previous.url } : null
  });

  // 2. Download & parse latest + previous PDFs in parallel cleanly
  const pdfJobs = {};
  const tasks = [];
  const enqueuePdf = (key, entry, parserFn) => {
    if (!entry) return;
    tasks.push(
      downloadAndParsePdf(key, entry, parserFn, log, diagnostics, 8000).then(parsed => {
        if (parsed) pdfJobs[key] = parsed;
      })
    );
  };

  enqueuePdf('pumpLatest', pumpSel.latest, parsePumpWisePdf);
  enqueuePdf('pumpPrev', pumpSel.previous, parsePumpWisePdf);
  enqueuePdf('pubLatest', pubSel.latest, parseDailyPricePubPdf);
  enqueuePdf('pubPrev', pubSel.previous, parseDailyPricePubPdf);
  await Promise.all(tasks);

  // 3. If latest Ex-Depot PDF failed, promote already-parsed pubPrev immediately before re-downloading older links
  if (!pdfJobs.pubLatest && pdfJobs.pubPrev) {
    log.info('pdf.pubLatest_promoted_from_pubPrev', { effectiveDate: pdfJobs.pubPrev.effectiveDate, msExDepot: pdfJobs.pubPrev.msExDepot });
    pdfJobs.pubLatest = pdfJobs.pubPrev;
  } else if (!pdfJobs.pubLatest && pubSel.eligibleList.length > 1) {
    for (let k = 1; k < Math.min(3, pubSel.eligibleList.length); k++) {
      const candidate = pubSel.eligibleList[k];
      log.warn('pdf.pubLatest_fallback_attempt', { attemptIndex: k, url: candidate.url, effectiveDate: candidate.effectiveDate });
      const parsed = await downloadAndParsePdf(`pubLatest_fallback_${k}`, candidate, parseDailyPricePubPdf, log, diagnostics, 6500);
      if (parsed) {
        pdfJobs.pubLatest = parsed;
        break;
      }
    }
  }

  // 4. Backup portals if www.ogra.org.pk returned neither Retail nor Ex-Depot!
  if (!pdfJobs.pumpLatest && !pdfJobs.pubLatest) {
    const portalUrl = `https://price.ogra.org.pk/?section=daily-fuel&category=price-publications&date_from=${targetYMD.slice(0, 7)}-01&date_to=${targetYMD}`;
    log.warn('ogra.backup_portals.start', { portalUrl, elapsedSoFarMs: Date.now() - startMs });
    let portalChallenged = false;
    try {
      const portalRes = await fetchAllowlisted(portalUrl, {
        asText: true,
        maxBytes: 250 * 1024,
        timeoutMs: 4500,
        logger: log,
        label: 'backup.ogra_portal'
      });
      const portalStats = {};
      const portalLinks = parseOgraIndexLinks(
        portalRes.text,
        portalUrl,
        /\/document\/\d+\/file/i,
        portalStats,
        log
      );
      log.info('backup.ogra_portal.links_discovered', {
        status: portalRes.status,
        bytes: portalRes.bytes,
        ...portalStats,
        sampleUrls: portalLinks.slice(0, 3).map(l => l.url)
      });
      diagnostics.push({ source: 'ogra_portal_backup', ok: portalLinks.length > 0, bytes: portalRes.bytes, entriesFound: portalLinks.length });

      const portalSel = selectActiveAndPrevious(portalLinks, targetYMD);
      if (portalSel.latest) {
        const portalParsed = await downloadAndParsePdf('portalPubLatest', portalSel.latest, parseDailyPricePubPdf, log, diagnostics, 5500);
        if (portalParsed) pdfJobs.pubLatest = portalParsed;
      }
    } catch (e) {
      if (/HTTP 403/i.test(String(e?.message || ''))) portalChallenged = true;
      log.error('backup.ogra_portal.failed', e, { portalUrl });
      diagnostics.push({ source: 'ogra_portal_backup', ok: false, url: portalUrl, error: e?.message || 'Portal unavailable' });
    }

    const bothPrimaryChallenged =
      pumpIndexRes.status === 'rejected' &&
      pubIndexRes.status === 'rejected' &&
      /HTTP 403/i.test(String(pumpIndexRes.reason?.message || '')) &&
      /HTTP 403/i.test(String(pubIndexRes.reason?.message || ''));

    // Secondary government fallback (Petroleum Division) — skip useless multi-second hang when all OGRA portals already blocked via 403
    if (!bothPrimaryChallenged || !portalChallenged) {
      const petroleumUrl = 'https://petroleum.gov.pk/LatestNews';
      try {
        const petRes = await fetchAllowlisted(petroleumUrl, {
          asText: true,
          maxBytes: 350 * 1024,
          timeoutMs: 3000,
          logger: log,
          label: 'backup.petroleum_gov'
        });
        log.info('backup.petroleum_gov.fetched', { status: petRes.status, bytes: petRes.bytes });
        diagnostics.push({ source: 'petroleum_gov_pk', ok: true, bytes: petRes.bytes });
      } catch (e) {
        log.error('backup.petroleum_gov.failed', e, { petroleumUrl });
        diagnostics.push({ source: 'petroleum_gov_pk', ok: false, url: petroleumUrl, error: e?.message || 'Unavailable' });
      }
    }
  }

  const retailLatest = pdfJobs.pumpLatest || null;
  const retailPrev = pdfJobs.pumpPrev || null;
  const exLatest = pdfJobs.pubLatest || null;
  const exPrev = pdfJobs.pubPrev || null;

  if (!retailLatest && !exLatest) {
    const noDataErr = new Error('Could not parse any valid OGRA fuel price notification');
    noDataErr.diagnostics = diagnostics;
    log.error('ogra.no_valid_notification_parsed', noDataErr, {
      diagnostics,
      elapsedMs: Date.now() - startMs
    });
    throw noDataErr;
  }

  const districtMatch = buildDistrictLookup(retailLatest, options.district);

  const petrolRetailPrice = districtMatch?.ms ?? retailLatest?.msMedian ?? null;
  const petrolExDepotPrice = exLatest?.msExDepot ?? null;
  const petrolApplicable = isValidFuelPrice(petrolRetailPrice)
    ? petrolRetailPrice
    : (isValidFuelPrice(petrolExDepotPrice) ? petrolExDepotPrice : null);

  if (!isValidFuelPrice(petrolApplicable)) {
    const boundsErr = new Error('Extracted petrol price failed sanity bounds check');
    boundsErr.diagnostics = diagnostics;
    log.error('ogra.price_bounds_failed', boundsErr, { petrolRetailPrice, petrolExDepotPrice, diagnostics });
    throw boundsErr;
  }

  const petrolBasis = isValidFuelPrice(petrolRetailPrice) ? 'official_retail_pump' : 'official_ex_depot';
  const petrolEffective = (petrolBasis === 'official_retail_pump' ? retailLatest?.effectiveDate : exLatest?.effectiveDate) || todayPst;

  const petrolPrevMatch = buildDistrictLookup(retailPrev, options.district);
  const petrolPrevious = petrolBasis === 'official_retail_pump'
    ? (petrolPrevMatch?.ms ?? retailPrev?.msMedian ?? null)
    : (exPrev?.msExDepot ?? null);
  const petrolChange = isValidFuelPrice(petrolPrevious) ? round2(petrolApplicable - petrolPrevious) : null;

  const dieselRetailPrice = districtMatch?.hsd ?? retailLatest?.hsdMedian ?? null;
  const dieselExDepotPrice = exLatest?.hsdExDepot ?? null;
  const dieselApplicable = isValidFuelPrice(dieselRetailPrice)
    ? dieselRetailPrice
    : (isValidFuelPrice(dieselExDepotPrice) ? dieselExDepotPrice : null);
  const dieselBasis = isValidFuelPrice(dieselRetailPrice) ? 'official_retail_pump' : 'official_ex_depot';
  const dieselPrevious = dieselBasis === 'official_retail_pump'
    ? (petrolPrevMatch?.hsd ?? retailPrev?.hsdMedian ?? null)
    : (exPrev?.hsdExDepot ?? null);
  const dieselChange = isValidFuelPrice(dieselApplicable) && isValidFuelPrice(dieselPrevious)
    ? round2(dieselApplicable - dieselPrevious)
    : null;

  log.info('ogra.prices_extracted', {
    petrolApplicable,
    petrolBasis,
    petrolEffective,
    petrolPrevious,
    petrolRetailPrice,
    petrolExDepotPrice,
    dieselApplicable,
    districtRequested: options.district || null,
    districtMatchedDepot: districtMatch?.depot || null,
    elapsedMs: Date.now() - startMs
  });

  const sourceUrl = petrolBasis === 'official_retail_pump'
    ? 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2'
    : 'https://www.ogra.org.pk/price-publications';
  const notificationUrl = petrolBasis === 'official_retail_pump'
    ? retailLatest?.notificationUrl
    : exLatest?.notificationUrl;
  const notificationTitle = petrolBasis === 'official_retail_pump'
    ? `${retailLatest?.omcName || 'OGRA Pump-Wise'} (${retailLatest?.title || petrolEffective})`
    : (exLatest?.title || 'OGRA Official Price Publication');

  const historyPoints = [];
  if (retailPrev?.msMedian) {
    historyPoints.push({
      date: retailPrev.effectiveDate,
      petrolPrice: retailPrev.msMedian,
      dieselPrice: retailPrev.hsdMedian || null,
      exDepotPetrol: exPrev?.msExDepot || null,
      priceType: 'official_retail_pump',
      sourceName: 'OGRA Official District / Pump-Wise',
      sourceUrl: retailPrev.notificationUrl
    });
  }
  historyPoints.push({
    date: petrolEffective,
    petrolPrice: petrolApplicable,
    dieselPrice: isValidFuelPrice(dieselApplicable) ? dieselApplicable : null,
    exDepotPetrol: petrolExDepotPrice,
    priceType: petrolBasis,
    sourceName: 'OGRA Official',
    sourceUrl: notificationUrl || sourceUrl
  });

  return {
    ok: true,
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    todayPst,
    fetchedAt: getPakistanIsoTimestamp(),
    petrol: {
      fuelType: 'Petrol (MS)',
      applicablePrice: petrolApplicable,
      priceBasis: petrolBasis,
      priceBasisLabel: petrolBasis === 'official_retail_pump'
        ? (districtMatch ? `Official Retail (${districtMatch.depot} Depot)` : 'Official Retail Pump Median')
        : 'Official Ex-Depot Base (excl. secondary freight)',
      retailPrice: petrolRetailPrice,
      retailRange: retailLatest ? {
        min: retailLatest.msMin,
        max: retailLatest.msMax,
        stationCount: retailLatest.stationCount,
        omcName: retailLatest.omcName
      } : null,
      exDepotPrice: petrolExDepotPrice,
      exDepotDate: exLatest?.effectiveDate || null,
      previousPrice: petrolPrevious,
      priceChange: petrolChange,
      effectiveDate: petrolEffective,
      sourceName: 'OGRA Pakistan',
      sourceUrl,
      notificationUrl,
      notificationTitle,
      exDepotNotificationUrl: exLatest?.notificationUrl || null
    },
    diesel: isValidFuelPrice(dieselApplicable) ? {
      fuelType: 'Diesel (HSD)',
      applicablePrice: dieselApplicable,
      priceBasis: dieselBasis,
      retailPrice: dieselRetailPrice,
      exDepotPrice: dieselExDepotPrice,
      previousPrice: dieselPrevious,
      priceChange: dieselChange,
      effectiveDate: (dieselBasis === 'official_retail_pump' ? retailLatest?.effectiveDate : exLatest?.effectiveDate) || petrolEffective,
      sourceName: 'OGRA Pakistan',
      notificationUrl: dieselBasis === 'official_retail_pump' ? retailLatest?.notificationUrl : exLatest?.notificationUrl
    } : null,
    districts: retailLatest?.districtPrices || {},
    depots: retailLatest?.depotSummary || {},
    upcomingNotice: (pumpSel.upcoming || pubSel.upcoming) ? {
      effectiveDate: (pumpSel.upcoming || pubSel.upcoming).effectiveDate,
      title: (pumpSel.upcoming || pubSel.upcoming).title,
      applied: false,
      note: 'Future notification detected but NOT applied before Pakistan Standard Time effective date.'
    } : null,
    historySeed: historyPoints,
    diagnostics
  };
}

// --------------------------------------------------------------------------
// Firestore Official Snapshot REST + Service Account OAuth2 (Zero Dependencies)
// --------------------------------------------------------------------------

function parseServiceAccountCredentials(explicitPath = '') {
  let rawObj = null;
  try {
    if (explicitPath && fs.existsSync(explicitPath)) {
      rawObj = JSON.parse(fs.readFileSync(explicitPath, 'utf8'));
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
      rawObj = JSON.parse(fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
      rawObj = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const txt = process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
      const decoded = txt.startsWith('{') ? txt : Buffer.from(txt, 'base64').toString('utf8');
      rawObj = JSON.parse(decoded);
    } else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
      rawObj = {
        project_id: process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID,
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        private_key: process.env.FIREBASE_PRIVATE_KEY
      };
    }
  } catch (err) {
    throw new Error(`Invalid Firebase service account configuration (${err?.message || 'parse error'})`);
  }
  if (!rawObj || !rawObj.client_email || !rawObj.private_key) return null;
  return {
    projectId: rawObj.project_id || process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID,
    clientEmail: String(rawObj.client_email).trim(),
    privateKey: String(rawObj.private_key).replace(/\\n/g, '\n')
  };
}

async function getFirestoreAccessToken(options = {}) {
  const log = options.logger || getDefaultLogger();
  const sa = parseServiceAccountCredentials(options.serviceAccountPath || '');
  if (!sa) return null;

  const nowMs = Date.now();
  if (
    oauthTokenCache.accessToken &&
    oauthTokenCache.projectId === sa.projectId &&
    nowMs < oauthTokenCache.expiresAtMs - 120000
  ) {
    return { token: oauthTokenCache.accessToken, projectId: sa.projectId, fromCache: true };
  }

  const nowSec = Math.floor(nowMs / 1000);
  const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = b64u({ alg: 'RS256', typ: 'JWT' });
  const claim = b64u({
    iss: sa.clientEmail,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    exp: nowSec + 3600,
    iat: nowSec
  });
  const unsigned = `${header}.${claim}`;
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.privateKey, 'base64url');
  const assertion = `${unsigned}.${signature}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7500);
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(assertion)}`
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    if (!res.ok || !json?.access_token) {
      throw new Error(`OAuth token exchange HTTP ${res.status}: ${json?.error_description || json?.error || 'failed'}`);
    }
    const expiresInSec = Number(json.expires_in || 3600);
    oauthTokenCache.accessToken = json.access_token;
    oauthTokenCache.expiresAtMs = Date.now() + expiresInSec * 1000;
    oauthTokenCache.projectId = sa.projectId;
    log.info('firestore.oauth_token_acquired', { projectId: sa.projectId, expiresInSec });
    return { token: json.access_token, projectId: sa.projectId, fromCache: false };
  } finally {
    clearTimeout(timer);
  }
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(fv) {
  if (!fv || typeof fv !== 'object') return null;
  if ('nullValue' in fv) return null;
  if ('booleanValue' in fv) return Boolean(fv.booleanValue);
  if ('integerValue' in fv) return Number(fv.integerValue);
  if ('doubleValue' in fv) return Number(fv.doubleValue);
  if ('stringValue' in fv) return String(fv.stringValue);
  if ('timestampValue' in fv) return String(fv.timestampValue);
  if ('arrayValue' in fv) {
    const vals = Array.isArray(fv.arrayValue?.values) ? fv.arrayValue.values : [];
    return vals.map(fromFirestoreValue);
  }
  if ('mapValue' in fv) {
    const obj = {};
    const fields = fv.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = fromFirestoreValue(v);
    }
    return obj;
  }
  return null;
}

function fromFirestoreDocument(docJson) {
  if (!docJson || !docJson.fields) return null;
  const out = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function buildFirestoreBaseUrl(projectId, emulatorHost) {
  const pid = projectId || process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
  const emu = emulatorHost || process.env.FIRESTORE_EMULATOR_HOST || '';
  if (emu) {
    const cleanEmu = emu.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    return `http://${cleanEmu}/v1/projects/${encodeURIComponent(pid)}/databases/(default)/documents`;
  }
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(pid)}/databases/(default)/documents`;
}

async function resolveFirestoreAuthHeader(options = {}) {
  const log = options.logger || getDefaultLogger();
  if (options.bearerToken) {
    return { authHeader: `Bearer ${options.bearerToken}`, authKind: 'explicit_bearer', projectId: options.projectId || DEFAULT_FIREBASE_PROJECT_ID };
  }
  try {
    const tok = await getFirestoreAccessToken(options);
    if (tok && tok.token) {
      return { authHeader: `Bearer ${tok.token}`, authKind: 'service_account', projectId: tok.projectId };
    }
  } catch (err) {
    log.warn('firestore.service_account_unavailable', { error: err?.message });
  }
  if (options.clientAuthHeader && /^Bearer\s+[A-Za-z0-9._-]+$/i.test(options.clientAuthHeader)) {
    return { authHeader: options.clientAuthHeader.trim(), authKind: 'client_id_token', projectId: options.projectId || DEFAULT_FIREBASE_PROJECT_ID };
  }
  return { authHeader: null, authKind: 'none', projectId: options.projectId || DEFAULT_FIREBASE_PROJECT_ID };
}

async function readOfficialFuelSnapshotFromFirestore(options = {}) {
  const log = options.logger || getDefaultLogger();
  let authHeader = null;
  let authKind = 'public_rest';
  let projectId = options.projectId || process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;

  if (!options.publicOnly) {
    const resolved = await resolveFirestoreAuthHeader(options);
    authHeader = resolved.authHeader;
    authKind = resolved.authKind === 'none' ? 'public_rest' : resolved.authKind;
    projectId = resolved.projectId;
  }

  const baseUrl = buildFirestoreBaseUrl(projectId, options.emulatorHost);
  const docUrl = `${baseUrl}/${FIRESTORE_COLLECTION_APP_CONFIG}/${FIRESTORE_DOC_OFFICIAL_FUEL}`;

  const headers = { 'Accept': 'application/json' };
  if (authHeader) headers['Authorization'] = authHeader;

  const ctrl = new AbortController();
  const t0 = Date.now();
  const timer = setTimeout(() => ctrl.abort(), Number(options.timeoutMs || 6500));
  try {
    const res = await fetch(docUrl, { method: 'GET', headers, signal: ctrl.signal });
    if (res.status === 404) {
      log.info('firestore.snapshot_not_found', { projectId, authKind, elapsedMs: Date.now() - t0 });
      return null;
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    if (!res.ok) {
      log.warn('firestore.snapshot_read_error', {
        status: res.status,
        authKind,
        message: json?.error?.message || text.slice(0, 140),
        elapsedMs: Date.now() - t0
      });
      return null;
    }
    const parsed = fromFirestoreDocument(json);
    log.info('firestore.snapshot_read_ok', {
      authKind,
      effectiveDate: parsed?.effectiveDate || null,
      petrolPrice: parsed?.petrolPrice ?? null,
      syncStatus: parsed?.syncStatus || null,
      lastVerifiedAt: parsed?.lastVerifiedAt || null,
      elapsedMs: Date.now() - t0
    });
    return parsed;
  } catch (err) {
    log.error('firestore.snapshot_read_exception', err, { authKind, elapsedMs: Date.now() - t0 });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function writeOfficialFuelSnapshotToFirestore(docData, options = {}) {
  const log = options.logger || getDefaultLogger();
  const docPath = options.docPath || `${FIRESTORE_COLLECTION_APP_CONFIG}/${FIRESTORE_DOC_OFFICIAL_FUEL}`;
  const { authHeader, authKind, projectId } = await resolveFirestoreAuthHeader(options);
  if (!authHeader && !options.emulatorHost && !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Firebase credentials required to write official fuel snapshot');
  }
  const baseUrl = buildFirestoreBaseUrl(projectId, options.emulatorHost);
  const urlObj = new URL(`${baseUrl}/${docPath}`);
  if (Array.isArray(options.updateMaskFields) && options.updateMaskFields.length > 0) {
    for (const f of options.updateMaskFields) {
      urlObj.searchParams.append('updateMask.fieldPaths', f);
    }
  }

  const fields = {};
  for (const [k, v] of Object.entries(docData || {})) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }

  const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
  if (authHeader) headers['Authorization'] = authHeader;

  const ctrl = new AbortController();
  const t0 = Date.now();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(urlObj.toString(), {
      method: 'PATCH',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({ fields })
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    if (!res.ok) {
      throw new Error(`Firestore write HTTP ${res.status} (${authKind}): ${json?.error?.message || text.slice(0, 180)}`);
    }
    log.info('firestore.snapshot_write_ok', { docPath, authKind, elapsedMs: Date.now() - t0 });
    return fromFirestoreDocument(json);
  } finally {
    clearTimeout(timer);
  }
}

function mergeDeduplicatedPriceHistory(existingHistory = [], incomingPoints = [], maxItems = 60) {
  const byKey = new Map();
  const ingest = (pt) => {
    if (!pt || !pt.date || !isValidFuelPrice(Number(pt.petrolPrice))) return;
    const priceType = pt.priceType || 'official_retail_pump';
    const key = `${pt.date}::${priceType}`;
    const prev = byKey.get(key) || {};
    byKey.set(key, {
      ...prev,
      date: String(pt.date),
      fuelType: pt.fuelType || prev.fuelType || 'Petrol (MS)',
      petrolPrice: round2(Number(pt.petrolPrice)),
      dieselPrice: isValidFuelPrice(Number(pt.dieselPrice)) ? round2(Number(pt.dieselPrice)) : (prev.dieselPrice ?? null),
      exDepotPetrol: isValidFuelPrice(Number(pt.exDepotPetrol)) ? round2(Number(pt.exDepotPetrol)) : (prev.exDepotPetrol ?? null),
      priceType,
      sourceName: pt.sourceName || prev.sourceName || 'OGRA Pakistan',
      sourceUrl: pt.sourceUrl || prev.sourceUrl || '',
      verifiedAt: pt.verifiedAt || prev.verifiedAt || ''
    });
  };
  if (Array.isArray(existingHistory)) existingHistory.forEach(ingest);
  if (Array.isArray(incomingPoints)) incomingPoints.forEach(ingest);
  return [...byKey.values()]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(-maxItems);
}

async function readOfficialFuelSnapshotCached(options = {}) {
  const log = options.logger || getDefaultLogger();
  const forceRefresh = Boolean(options.forceRefresh);
  const nowMs = Date.now();
  if (firestoreSnapshotCache.snapshot) {
    const ageMs = nowMs - firestoreSnapshotCache.fetchedAtMs;
    if ((!forceRefresh && ageMs < FIRESTORE_CACHE_TTL_MS) || (forceRefresh && ageMs < FIRESTORE_REFRESH_COOLDOWN_MS)) {
      const ageSeconds = Math.max(0, Math.round(ageMs / 1000));
      log.info('firestore.snapshot_memory_cache_hit', {
        ageSeconds,
        forceRefresh,
        effectiveDate: firestoreSnapshotCache.snapshot.effectiveDate || null,
        petrolPrice: firestoreSnapshotCache.snapshot.petrolPrice ?? null
      });
      return {
        snapshot: firestoreSnapshotCache.snapshot,
        fromCache: true,
        cacheAgeSeconds: ageSeconds
      };
    }
  }

  const snapshot = await readOfficialFuelSnapshotFromFirestore({
    ...options,
    publicOnly: options.publicOnly !== false
  });
  if (snapshot && isValidFuelPrice(Number(snapshot.petrolPrice))) {
    firestoreSnapshotCache.snapshot = snapshot;
    firestoreSnapshotCache.fetchedAtMs = Date.now();
  }
  return {
    snapshot,
    fromCache: false,
    cacheAgeSeconds: 0
  };
}

function buildFirestoreSnapshotFromPayload(payload, existingSnapshot = null, meta = {}) {
  if (!payload || !payload.petrol || !isValidFuelPrice(Number(payload.petrol.applicablePrice))) {
    throw new Error('Cannot build Firestore snapshot from invalid fuel payload');
  }
  const nowIso = getPakistanIsoTimestamp();
  const nowMs = Date.now();
  const p = payload.petrol;
  const d = payload.diesel || null;
  const districts = payload.districts && typeof payload.districts === 'object'
    ? payload.districts
    : (existingSnapshot?.regionalPrices || {});
  const depots = payload.depots && typeof payload.depots === 'object'
    ? payload.depots
    : (existingSnapshot?.depots || {});

  const isbPrice = districts?.islamabad?.ms ?? districts?.rawalpindi?.ms ?? existingSnapshot?.islamabadRetailPrice ?? null;
  const rwpPrice = districts?.rawalpindi?.ms ?? districts?.islamabad?.ms ?? existingSnapshot?.rawalpindiRetailPrice ?? null;
  const lhrPrice = districts?.lahore?.ms ?? existingSnapshot?.lahoreRetailPrice ?? null;

  const currentHistPt = {
    date: p.effectiveDate,
    fuelType: p.fuelType || 'Petrol (MS)',
    petrolPrice: round2(p.applicablePrice),
    dieselPrice: d && isValidFuelPrice(d.applicablePrice) ? round2(d.applicablePrice) : null,
    exDepotPetrol: isValidFuelPrice(p.exDepotPrice) ? round2(p.exDepotPrice) : null,
    priceType: p.priceBasis || 'official_retail_pump',
    sourceName: p.sourceName || 'OGRA Pakistan',
    sourceUrl: p.notificationUrl || p.sourceUrl || '',
    verifiedAt: nowIso
  };

  const mergedHistory = mergeDeduplicatedPriceHistory(
    existingSnapshot?.priceHistory || [],
    [...(Array.isArray(payload.historySeed) ? payload.historySeed : []), currentHistPt],
    60
  );

  return {
    schemaVersion: 1,
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    petrolPrice: round2(p.applicablePrice),
    dieselPrice: d && isValidFuelPrice(d.applicablePrice) ? round2(d.applicablePrice) : null,
    exDepotPetrol: isValidFuelPrice(p.exDepotPrice) ? round2(p.exDepotPrice) : (existingSnapshot?.exDepotPetrol ?? null),
    exDepotDiesel: d && isValidFuelPrice(d.exDepotPrice) ? round2(d.exDepotPrice) : (existingSnapshot?.exDepotDiesel ?? null),
    exDepotDate: p.exDepotDate || existingSnapshot?.exDepotDate || null,
    islamabadRetailPrice: isbPrice !== null ? round2(isbPrice) : null,
    rawalpindiRetailPrice: rwpPrice !== null ? round2(rwpPrice) : null,
    lahoreRetailPrice: lhrPrice !== null ? round2(lhrPrice) : null,
    regionalPrices: districts,
    depots,
    previousPetrolPrice: isValidFuelPrice(p.previousPrice) ? round2(p.previousPrice) : null,
    previousDieselPrice: d && isValidFuelPrice(d.previousPrice) ? round2(d.previousPrice) : null,
    petrolPriceChange: Number.isFinite(Number(p.priceChange)) ? round2(p.priceChange) : null,
    dieselPriceChange: d && Number.isFinite(Number(d.priceChange)) ? round2(d.priceChange) : null,
    effectiveDate: p.effectiveDate,
    priceBasis: p.priceBasis || 'official_retail_pump',
    priceBasisLabel: p.priceBasisLabel || 'Official Retail Pump Median',
    retailRange: p.retailRange || null,
    officialNotificationUrl: p.notificationUrl || p.sourceUrl || '',
    exDepotNotificationUrl: p.exDepotNotificationUrl || existingSnapshot?.exDepotNotificationUrl || null,
    sourceUrl: p.sourceUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2',
    sourceName: p.sourceName || 'OGRA Pakistan',
    notificationTitle: p.notificationTitle || 'OGRA Official Price Notification',
    fetchedAt: payload.fetchedAt || nowIso,
    lastVerifiedAt: nowIso,
    lastVerifiedAtMs: nowMs,
    syncStatus: meta.syncStatus || 'verified',
    priceHistory: mergedHistory
  };
}

function convertFirestoreSnapshotToApiPayload(snapshot, options = {}) {
  if (!snapshot || !isValidFuelPrice(Number(snapshot.petrolPrice))) return null;

  const todayPst = options.todayPst || getPakistanTodayYMD();
  const rawTargetDate = options.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(options.targetDate)
    ? (options.targetDate <= todayPst ? options.targetDate : todayPst)
    : '';
  const districtQuery = String(options.district || '').trim();
  const hist = Array.isArray(snapshot.priceHistory) ? snapshot.priceHistory : [];

  // Enforce PST effectiveDate <= todayPst and optional historical date lookup
  const eligibleHistory = hist
    .filter(h => h && h.date && h.date <= (rawTargetDate || todayPst) && isValidFuelPrice(Number(h.petrolPrice)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  let basePetrolPrice = Number(snapshot.petrolPrice);
  let baseDieselPrice = isValidFuelPrice(Number(snapshot.dieselPrice)) ? Number(snapshot.dieselPrice) : null;
  let baseExDepotPetrol = isValidFuelPrice(Number(snapshot.exDepotPetrol)) ? Number(snapshot.exDepotPetrol) : null;
  let baseEffective = String(snapshot.effectiveDate || todayPst);
  let baseBasis = snapshot.priceBasis || 'official_retail_pump';
  let baseNotifUrl = snapshot.officialNotificationUrl || snapshot.sourceUrl || '';
  let baseSourceName = snapshot.sourceName || 'OGRA Pakistan';
  let basePrevPetrol = isValidFuelPrice(Number(snapshot.previousPetrolPrice)) ? Number(snapshot.previousPetrolPrice) : null;
  let baseChangePetrol = Number.isFinite(Number(snapshot.petrolPriceChange)) ? Number(snapshot.petrolPriceChange) : null;
  let baseDieselPrev = isValidFuelPrice(Number(snapshot.previousDieselPrice)) ? Number(snapshot.previousDieselPrice) : null;
  let baseDieselChange = Number.isFinite(Number(snapshot.dieselPriceChange)) ? Number(snapshot.dieselPriceChange) : null;
  let isHistoricalLookup = false;

  if (baseEffective > todayPst || (rawTargetDate && rawTargetDate < baseEffective)) {
    const match = eligibleHistory[0] || null;
    if (!match) return null;
    basePetrolPrice = Number(match.petrolPrice);
    baseDieselPrice = isValidFuelPrice(Number(match.dieselPrice)) ? Number(match.dieselPrice) : null;
    baseExDepotPetrol = isValidFuelPrice(Number(match.exDepotPetrol)) ? Number(match.exDepotPetrol) : baseExDepotPetrol;
    baseEffective = match.date;
    baseBasis = match.priceType || baseBasis;
    baseNotifUrl = match.sourceUrl || baseNotifUrl;
    baseSourceName = match.sourceName || baseSourceName;
    const prevHist = eligibleHistory[1] || null;
    basePrevPetrol = prevHist ? Number(prevHist.petrolPrice) : null;
    baseChangePetrol = isValidFuelPrice(basePrevPetrol) ? round2(basePetrolPrice - basePrevPetrol) : null;
    isHistoricalLookup = rawTargetDate ? rawTargetDate < String(snapshot.effectiveDate || todayPst) : false;
  }

  const regionalPrices = snapshot.regionalPrices && typeof snapshot.regionalPrices === 'object' ? snapshot.regionalPrices : {};
  const depots = snapshot.depots && typeof snapshot.depots === 'object' ? snapshot.depots : {};
  let districtMatch = null;
  if (districtQuery && !isHistoricalLookup) {
    districtMatch = buildDistrictLookup({ districtPrices: regionalPrices, depotSummary: depots }, districtQuery);
  }

  const petrolApplicable = districtMatch?.ms ?? round2(basePetrolPrice);
  const dieselApplicable = districtMatch?.hsd ?? (baseDieselPrice !== null ? round2(baseDieselPrice) : null);
  const petrolLabel = districtMatch
    ? `Official Retail (${districtMatch.depot} Depot)`
    : (snapshot.priceBasisLabel || (baseBasis === 'official_ex_depot' ? 'Official Ex-Depot Base' : 'Official Retail Pump Median'));

  const verifiedMs = Number(snapshot.lastVerifiedAtMs || Date.parse(snapshot.lastVerifiedAt || '') || 0);
  const ageSeconds = options.fromApiCache
    ? Number(options.apiCacheAgeSeconds || 0)
    : (verifiedMs > 0 ? Math.max(0, Math.round((Date.now() - verifiedMs) / 1000)) : 0);
  const snapshotAgeSeconds = verifiedMs > 0 ? Math.max(0, Math.round((Date.now() - verifiedMs) / 1000)) : 0;
  const lastVerifiedStr = snapshot.lastVerifiedAt || snapshot.fetchedAt || getPakistanIsoTimestamp();

  // Honest staleness reporting: never claim an aged/pending snapshot as freshly fetched
  const isAgedSnapshot = verifiedMs > 0 && snapshotAgeSeconds > 18 * 3600;
  const isUpdatePending = snapshot.syncStatus === 'update_pending' || snapshot.syncStatus === 'cached' || snapshot.syncStatus === 'error';
  const isStale = isAgedSnapshot || isUpdatePending || (baseEffective < todayPst && isAgedSnapshot);
  const staleWarning = isStale
    ? `Showing verified cached price (${snapshot.syncStatus || 'cached'}) from ${baseEffective}`
    : undefined;

  return {
    ok: true,
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    todayPst,
    fetchedAt: lastVerifiedStr,
    lastVerifiedAt: lastVerifiedStr,
    syncStatus: snapshot.syncStatus || 'verified',
    sourceMode: 'firestore_verified_snapshot',
    petrol: {
      fuelType: 'Petrol (MS)',
      applicablePrice: round2(petrolApplicable),
      priceBasis: baseBasis,
      priceBasisLabel: petrolLabel,
      retailPrice: districtMatch?.ms ?? (baseBasis === 'official_retail_pump' ? round2(basePetrolPrice) : null),
      retailRange: snapshot.retailRange || null,
      exDepotPrice: baseExDepotPetrol,
      exDepotDate: snapshot.exDepotDate || null,
      previousPrice: basePrevPetrol,
      priceChange: baseChangePetrol,
      effectiveDate: baseEffective,
      sourceName: baseSourceName,
      sourceUrl: snapshot.sourceUrl || 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2',
      notificationUrl: baseNotifUrl,
      notificationTitle: snapshot.notificationTitle || `OGRA Verified (${baseEffective})`,
      exDepotNotificationUrl: snapshot.exDepotNotificationUrl || null
    },
    diesel: isValidFuelPrice(dieselApplicable) ? {
      fuelType: 'Diesel (HSD)',
      applicablePrice: round2(dieselApplicable),
      priceBasis: baseBasis,
      retailPrice: districtMatch?.hsd ?? round2(dieselApplicable),
      exDepotPrice: isValidFuelPrice(Number(snapshot.exDepotDiesel)) ? Number(snapshot.exDepotDiesel) : null,
      previousPrice: baseDieselPrev,
      priceChange: baseDieselChange,
      effectiveDate: baseEffective,
      sourceName: baseSourceName,
      notificationUrl: baseNotifUrl
    } : null,
    districts: regionalPrices,
    depots,
    islamabadRetailPrice: snapshot.islamabadRetailPrice ?? regionalPrices?.islamabad?.ms ?? null,
    lahoreRetailPrice: snapshot.lahoreRetailPrice ?? regionalPrices?.lahore?.ms ?? null,
    historySeed: eligibleHistory.slice().reverse(),
    ...(staleWarning ? { staleWarning } : {}),
    cache: {
      hit: Boolean(options.fromApiCache),
      stale: isStale,
      ageSeconds,
      source: 'firestore_verified_snapshot',
      lastVerifiedAt: lastVerifiedStr
    }
  };
}

function getCorsOrigin(reqOrigin) {
  if (!reqOrigin) return '*';
  const low = String(reqOrigin).toLowerCase();
  if (
    low === 'https://expense-tracker-tau-lilac-66.vercel.app' ||
    low.startsWith('http://localhost') ||
    low.startsWith('https://localhost') ||
    low.startsWith('http://127.0.0.1') ||
    low === 'capacitor://localhost' ||
    low === 'file://' ||
    low === 'null'
  ) {
    return reqOrigin;
  }
  return 'https://expense-tracker-tau-lilac-66.vercel.app';
}

async function handler(req, res) {
  const reqStartMs = Date.now();
  const reqId = crypto.randomBytes(4).toString('hex');
  const log = createRequestLogger(reqId);

  const origin = getCorsOrigin(req.headers?.origin);
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'GET') {
    log.warn('api.method_not_allowed', { method: req.method, durationMs: Date.now() - reqStartMs });
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
  }

  let urlObj;
  try {
    urlObj = new URL(req.url || '/api/fuel-prices', 'https://localhost');
  } catch (urlErr) {
    log.warn('api.url_parse_fallback', { error: urlErr?.message });
    urlObj = new URL('/api/fuel-prices', 'https://localhost');
  }
  const rawDistrict = (urlObj.searchParams.get('district') || '').replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 40);
  const rawDate = (urlObj.searchParams.get('date') || '').replace(/[^0-9-]/g, '').slice(0, 10);
  const forceRefresh = urlObj.searchParams.get('refresh') === '1';

  log.info('api.request_start', {
    nodeVersion: process.version,
    platform: process.platform,
    region: process.env.VERCEL_REGION || 'local',
    district: rawDistrict || null,
    targetDate: rawDate || null,
    forceRefresh,
    hasCorsOrigin: Boolean(req.headers?.origin)
  });

  const nowMs = Date.now();
  const isDefaultDateQuery = !rawDate;

  const projectForDistrict = (basePayload, districtQuery, cacheMeta) => {
    if (!districtQuery || !basePayload || !basePayload.districts) {
      return { ...basePayload, cache: cacheMeta };
    }
    const q = districtQuery.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
    let matched = basePayload.districts[q] || null;
    if (!matched && basePayload.depots) {
      for (const [dep, info] of Object.entries(basePayload.depots)) {
        if (dep.toLowerCase().includes(q) || q.includes(dep.toLowerCase())) {
          matched = { depot: dep, ms: info.ms, hsd: info.hsd };
          break;
        }
      }
    }
    if (!matched) return { ...basePayload, cache: cacheMeta };
    const nextPetrol = {
      ...basePayload.petrol,
      applicablePrice: matched.ms,
      retailPrice: matched.ms,
      priceBasis: 'official_retail_pump',
      priceBasisLabel: `Official Retail (${matched.depot} Depot)`
    };
    const nextDiesel = basePayload.diesel ? {
      ...basePayload.diesel,
      applicablePrice: matched.hsd,
      retailPrice: matched.hsd,
      priceBasis: 'official_retail_pump'
    } : null;
    return { ...basePayload, petrol: nextPetrol, diesel: nextDiesel, cache: cacheMeta };
  };

  if (isDefaultDateQuery && memoryCache.latest) {
    const ageMs = nowMs - memoryCache.latest.fetchedAtMs;
    if ((!forceRefresh && ageMs < CACHE_TTL_MS) || (forceRefresh && (nowMs - memoryCache.lastAttemptMs) < REFRESH_COOLDOWN_MS)) {
      const durationMs = Date.now() - reqStartMs;
      log.info('api.cache_hit', { ageSeconds: Math.round(ageMs / 1000), forceRefresh, durationMs });
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
      res.statusCode = 200;
      return res.end(JSON.stringify(
        projectForDistrict(memoryCache.latest.data, rawDistrict, { hit: true, stale: false, ageSeconds: Math.round(ageMs / 1000) })
      ));
    }
  }

  const serveFromPublicFirestore = async (upstreamErr) => {
    const { snapshot, fromCache, cacheAgeSeconds } = await readOfficialFuelSnapshotCached({
      logger: log,
      forceRefresh,
      publicOnly: true
    });
    if (!snapshot) return { served: false, snapshot: null };

    const fsPayload = convertFirestoreSnapshotToApiPayload(snapshot, {
      district: rawDistrict,
      targetDate: rawDate,
      todayPst: getPakistanTodayYMD(),
      fromApiCache: fromCache,
      apiCacheAgeSeconds: cacheAgeSeconds
    });
    if (!fsPayload) return { served: false, snapshot };

    const fsDurationMs = Date.now() - reqStartMs;
    log.info('api.firestore_fallback_served', {
      status: 200,
      petrolPrice: fsPayload.petrol?.applicablePrice,
      effectiveDate: fsPayload.petrol?.effectiveDate,
      lastVerifiedAt: fsPayload.lastVerifiedAt,
      fromMemoryCache: fromCache,
      stale: fsPayload.cache?.stale,
      ageSeconds: fsPayload.cache?.ageSeconds,
      durationMs: fsDurationMs
    });
    res.setHeader(
      'Cache-Control',
      forceRefresh
        ? 'public, max-age=60, s-maxage=60, stale-while-revalidate=300'
        : 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600'
    );
    res.statusCode = 200;
    res.end(JSON.stringify(fsPayload));
    return { served: true, snapshot, upstreamErr };
  };

  // If upstream OGRA recently blocked this IP (e.g. Vercel datacenter Cloudflare 403),
  // serve cached/public Firestore snapshot directly on normal requests without wasting latency
  if (!forceRefresh && nowMs < ograBlockedUntilMs) {
    const directRes = await serveFromPublicFirestore(null);
    if (directRes.served) return;
  }

  memoryCache.lastAttemptMs = nowMs;
  try {
    const payload = await fetchFromOfficialSources({ district: rawDistrict, targetDate: rawDate, logger: log });
    ograBlockedUntilMs = 0;
    if (isDefaultDateQuery && !rawDistrict) {
      memoryCache.latest = { fetchedAtMs: Date.now(), data: payload };
    }
    const durationMs = Date.now() - reqStartMs;
    log.info('api.request_success', {
      status: 200,
      source: 'ogra_live',
      petrolPrice: payload.petrol?.applicablePrice,
      effectiveDate: payload.petrol?.effectiveDate,
      priceBasis: payload.petrol?.priceBasis,
      dieselPrice: payload.diesel?.applicablePrice ?? null,
      durationMs
    });
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ...payload,
      cache: { hit: false, stale: false, ageSeconds: 0, source: 'ogra_live' }
    }));
  } catch (err) {
    const durationMs = Date.now() - reqStartMs;
    const isUpstreamBlocked = Array.isArray(err?.diagnostics)
      && err.diagnostics.some(d => String(d.source || '').startsWith('ogra_'))
      && err.diagnostics.filter(d => String(d.source || '').startsWith('ogra_')).every(d => !d.ok);
    if (isUpstreamBlocked) {
      ograBlockedUntilMs = Date.now() + OGRA_BLOCK_BACKOFF_MS;
    }
    log.warn('api.upstream_ogra_failed_trying_firestore', {
      errMessage: err?.message,
      durationMs,
      diagnostics: err?.diagnostics || null
    });

    // Fallback to public-GET Firestore official snapshot (no service account key required)
    const fsOutcome = await serveFromPublicFirestore(err);
    if (fsOutcome.served) return;
    const snapshot = fsOutcome.snapshot;

    const totalFailMs = Date.now() - reqStartMs;
    log.error('api.request_failed', err, {
      durationMs: totalFailMs,
      hasStaleCache: Boolean(memoryCache.latest),
      hasFirestoreSnapshot: Boolean(snapshot),
      diagnostics: err?.diagnostics || null
    });

    if (memoryCache.latest && (nowMs - memoryCache.latest.fetchedAtMs) < STALE_MAX_MS) {
      const ageSeconds = Math.round((nowMs - memoryCache.latest.fetchedAtMs) / 1000);
      log.warn('api.serving_stale_cache', { ageSeconds, durationMs: totalFailMs });
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.statusCode = 200;
      return res.end(JSON.stringify({
        ...projectForDistrict(memoryCache.latest.data, rawDistrict, {
          hit: true,
          stale: true,
          ageSeconds
        }),
        staleWarning: err?.message || 'Upstream OGRA source temporarily unavailable'
      }));
    }

    res.setHeader('Cache-Control', 'no-store');
    res.statusCode = 502;
    return res.end(JSON.stringify({
      ok: false,
      error: err?.message || 'Unable to fetch official government fuel prices',
      timezone: 'Asia/Karachi',
      todayPst: getPakistanTodayYMD()
    }));
  }
}

module.exports = handler;
module.exports._internals = {
  ALLOWLIST_HOSTS,
  assertAllowedUrl,
  parseEnglishDateToYMD,
  extractPdfTextChunks,
  parsePumpWisePdf,
  parseDailyPricePubPdf,
  selectActiveAndPrevious,
  getPakistanTodayYMD,
  getPakistanIsoTimestamp,
  isValidFuelPrice,
  fetchFromOfficialSources,
  toFirestoreValue,
  fromFirestoreValue,
  fromFirestoreDocument,
  readOfficialFuelSnapshotFromFirestore,
  readOfficialFuelSnapshotCached,
  writeOfficialFuelSnapshotToFirestore,
  mergeDeduplicatedPriceHistory,
  buildFirestoreSnapshotFromPayload,
  convertFirestoreSnapshotToApiPayload
};
