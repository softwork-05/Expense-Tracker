/**
 * SmartFlow Official Pakistan Fuel Price Serverless Endpoint
 * Zero-dependency Node.js handler for Vercel (Hobby Free Tier compatible)
 * Sources strictly restricted to official Pakistani government domains:
 *   - https://www.ogra.org.pk/district-pump-wise-oil-prices-2 (Official Pump-Wise Retail Prices)
 *   - https://www.ogra.org.pk/price-publications (Official Daily/Periodic Ex-Depot Computation)
 *   - https://price.ogra.org.pk/ (Official OGRA Price Publication Portal fallback)
 *   - https://www.petroleum.gov.pk/LatestNews (Secondary official fallback)
 */

'use strict';

const zlib = require('zlib');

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

const CACHE_TTL_MS = 15 * 60 * 1000;      // 15 min fresh cache
const REFRESH_COOLDOWN_MS = 25 * 1000;    // 25s anti-flood cooldown for forced refresh
const STALE_MAX_MS = 24 * 60 * 60 * 1000; // 24h stale backup if upstream down
const FETCH_TIMEOUT_MS = 8500;
const PDF_MAX_BYTES = 2 * 1024 * 1024;
const INDEX_STREAM_STOP_BYTES = 56 * 1024;

const memoryCache = {
  latest: null,         // { fetchedAtMs, data }
  lastAttemptMs: 0
};

function getPakistanTodayYMD(nowDate = new Date()) {
  // Format explicitly in Asia/Karachi (UTC+5) without relying on host OS timezone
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
  } catch {
    throw new Error('Invalid URL blocked');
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
  const timeoutMs = Number(options.timeoutMs || FETCH_TIMEOUT_MS);
  const maxBytes = Number(options.maxBytes || PDF_MAX_BYTES);
  const stopAfterEntries = Number(options.stopAfterEntries || 0);

  let currentUrl = assertAllowedUrl(rawUrl).toString();
  for (let hop = 0; hop < 4; hop++) {
    assertAllowedUrl(currentUrl);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'SmartFlow-ExpenseTracker/1.0 (+https://expense-tracker-tau-lilac-66.vercel.app)',
          'Accept': 'text/html,application/pdf,*/*;q=0.8'
        }
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error(`Redirect without location from ${currentUrl}`);
        currentUrl = new URL(loc, currentUrl).toString();
        assertAllowedUrl(currentUrl);
        continue;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${currentUrl}`);
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const cd = res.headers.get('content-disposition') || '';

      if (options.asText && stopAfterEntries > 0 && res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let text = '';
        let totalBytes = 0;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
              totalBytes += value.byteLength;
              text += decoder.decode(value, { stream: true });
              const dlMatches = text.match(/ogra\.org\.pk\/download\/\d+/gi);
              if (totalBytes >= INDEX_STREAM_STOP_BYTES && dlMatches && dlMatches.length >= stopAfterEntries) {
                break;
              }
              if (totalBytes >= maxBytes) break;
            }
          }
          text += decoder.decode();
        } finally {
          reader.cancel().catch(() => {});
        }
        return { url: currentUrl, contentType: ct, contentDisposition: cd, text, headers: res.headers };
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
              reader.cancel().catch(() => {});
              throw new Error(`Response exceeded ${maxBytes} bytes from ${currentUrl}`);
            }
            chunks.push(Buffer.from(value));
          }
        }
      } else {
        const ab = await res.arrayBuffer();
        if (ab.byteLength > maxBytes) throw new Error(`Response exceeded ${maxBytes} bytes`);
        chunks.push(Buffer.from(ab));
      }

      const buffer = Buffer.concat(chunks);
      return {
        url: currentUrl,
        contentType: ct,
        contentDisposition: cd,
        buffer,
        text: options.asText ? buffer.toString('utf8') : null,
        headers: res.headers
      };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`Too many redirects fetching ${rawUrl}`);
}

function parseEnglishDateToYMD(text) {
  if (!text) return null;
  const s = String(text).replace(/\s+/g, ' ').trim();

  // ISO YYYY-MM-DD
  let m = s.match(/\b(202[0-9]|203[0-9])-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // "December 01, 2026" / "November 28, 2026" / "1st December 2026" / "1-Dec-26"
  m = s.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i);
  if (m) {
    const mon = MONTH_MAP[m[1].toLowerCase()];
    const day = Number(m[2]);
    const yr = Number(m[3]);
    if (mon && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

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
function extractPdfTextChunks(buf) {
  if (!buf || buf.length < 16 || !buf.slice(0, 8).toString('latin1').includes('%PDF-')) {
    return [];
  }
  const rawStr = buf.toString('latin1');
  const objs = new Map();
  const objRegex = /(\d+)\s+\d+\s+obj\b/g;
  const offsets = [];
  let m;
  while ((m = objRegex.exec(rawStr)) !== null) {
    offsets.push({ id: m[1], idx: m.index });
  }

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
          try { streamTxt = zlib.inflateSync(raw).toString('latin1'); } catch {
            try { streamTxt = zlib.inflateRawSync(raw).toString('latin1'); } catch { streamTxt = ''; }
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
  return chunks;
}

function parseOgraIndexLinks(html, baseUrl, hrefFilterRegex) {
  const results = [];
  const seenUrls = new Set();
  const liRegex = /<li>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/li>/gi;
  let m;
  while ((m = liRegex.exec(html)) !== null) {
    const title = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const rawHref = m[2].trim();
    const langLabel = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
    if (langLabel === 'UR' || /lang=ur\b/i.test(rawHref)) continue;
    let absUrl;
    try {
      absUrl = new URL(rawHref, baseUrl).toString();
      assertAllowedUrl(absUrl);
    } catch {
      continue;
    }
    if (hrefFilterRegex && !hrefFilterRegex.test(absUrl)) continue;
    if (seenUrls.has(absUrl)) continue;
    const effectiveDate = parseEnglishDateToYMD(title);
    if (!effectiveDate) continue;
    seenUrls.add(absUrl);
    results.push({ title, url: absUrl, effectiveDate });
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

  // Pump-wise table columns repeat tuples ending with: ... District | Division | Province | ... | Depot | HSD | MS
  // More reliably, in each row the last 2 numeric floats before the next row number are (HSD, MS) preceded by Depot name.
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
      // Look backwards briefly to extract province / district cues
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

  // Build district / depot medians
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

  // Map friendly Pakistan cities to their supply depots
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

  // Separate upcoming (strictly after today Pakistan date) vs active (<= targetDate)
  const upcoming = dated.filter(e => e.effectiveDate > maxDateYMD);
  const eligible = dated.filter(e => e.effectiveDate <= maxDateYMD);

  // Deduplicate by effectiveDate (keeping first non-duplicate url)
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

async function fetchFromOfficialSources(options = {}) {
  const todayPst = getPakistanTodayYMD();
  let targetYMD = todayPst;
  if (options.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(options.targetDate)) {
    // Clamp strictly <= todayPst so future prices are NEVER applied prematurely
    targetYMD = options.targetDate <= todayPst ? options.targetDate : todayPst;
  }

  const diagnostics = [];

  // 1. Fetch OGRA District/Pump-Wise Retail Prices Index + Price Publications Ex-Depot Index in parallel
  const [pumpIndexRes, pubIndexRes] = await Promise.allSettled([
    fetchAllowlisted('https://www.ogra.org.pk/district-pump-wise-oil-prices-2', {
      asText: true,
      timeoutMs: 9200,
      maxBytes: 220 * 1024,
      stopAfterEntries: 4
    }),
    fetchAllowlisted('https://www.ogra.org.pk/price-publications', {
      asText: true,
      timeoutMs: 8500,
      maxBytes: 220 * 1024,
      stopAfterEntries: 6
    })
  ]);

  let pumpLinks = [];
  if (pumpIndexRes.status === 'fulfilled') {
    pumpLinks = parseOgraIndexLinks(
      pumpIndexRes.value.text,
      'https://www.ogra.org.pk/district-pump-wise-oil-prices-2',
      /\/download\/\d+/i
    );
    diagnostics.push({ source: 'ogra_district_pump', ok: pumpLinks.length > 0, entriesFound: pumpLinks.length });
  } else {
    diagnostics.push({ source: 'ogra_district_pump', ok: false, error: pumpIndexRes.reason?.message || 'Fetch error' });
  }

  let pubLinks = [];
  if (pubIndexRes.status === 'fulfilled') {
    pubLinks = parseOgraIndexLinks(
      pubIndexRes.value.text,
      'https://www.ogra.org.pk/price-publications',
      /\/download\/\d+/i
    );
    diagnostics.push({ source: 'ogra_price_publications', ok: pubLinks.length > 0, entriesFound: pubLinks.length });
  } else {
    diagnostics.push({ source: 'ogra_price_publications', ok: false, error: pubIndexRes.reason?.message || 'Fetch error' });
  }

  const pumpSel = selectActiveAndPrevious(pumpLinks, targetYMD);
  const pubSel = selectActiveAndPrevious(pubLinks, targetYMD);

  // Download latest + previous PDFs from Pump Retail & Ex-Depot (up to 4 small PDFs)
  const pdfJobs = {};
  const tasks = [];
  const enqueuePdf = (key, entry, parserFn) => {
    if (!entry) return;
    tasks.push(
      fetchAllowlisted(entry.url, { maxBytes: PDF_MAX_BYTES })
        .then(r => {
          const chunks = extractPdfTextChunks(r.buffer);
          const parsed = parserFn(chunks, entry.title, entry.effectiveDate);
          if (parsed) pdfJobs[key] = { ...parsed, notificationUrl: entry.url };
        })
        .catch(err => {
          diagnostics.push({ source: key, ok: false, url: entry.url, error: err?.message || 'PDF parse error' });
        })
    );
  };

  // Try latest few pump candidates if top one turns out to be image-only
  enqueuePdf('pumpLatest', pumpSel.latest, parsePumpWisePdf);
  enqueuePdf('pumpPrev', pumpSel.previous, parsePumpWisePdf);
  enqueuePdf('pubLatest', pubSel.latest, parseDailyPricePubPdf);
  enqueuePdf('pubPrev', pubSel.previous, parseDailyPricePubPdf);
  await Promise.all(tasks);

  // If latest Ex-Depot PDF was unparseable (e.g., Dec 01 CID issue or scanned), try immediate preceding Ex-Depot link cleanly
  if (!pdfJobs.pubLatest && pubSel.eligibleList.length > 1) {
    for (let k = 1; k < Math.min(4, pubSel.eligibleList.length); k++) {
      const candidate = pubSel.eligibleList[k];
      try {
        const r = await fetchAllowlisted(candidate.url, { maxBytes: PDF_MAX_BYTES });
        const parsed = parseDailyPricePubPdf(extractPdfTextChunks(r.buffer), candidate.title, candidate.effectiveDate);
        if (parsed) {
          pdfJobs.pubLatest = { ...parsed, notificationUrl: candidate.url };
          break;
        }
      } catch {}
    }
  }

  // Backup: check price.ogra.org.pk portal only if www.ogra.org.pk returned neither Retail nor Ex-Depot!
  if (!pdfJobs.pumpLatest && !pdfJobs.pubLatest) {
    try {
      const portalRes = await fetchAllowlisted(
        `https://price.ogra.org.pk/?section=daily-fuel&category=price-publications&date_from=${todayPst.slice(0, 7)}-01&date_to=${todayPst}`,
        { asText: true, maxBytes: 250 * 1024 }
      );
      diagnostics.push({ source: 'ogra_portal_backup', ok: true, bytes: portalRes.text.length });
    } catch (e) {
      diagnostics.push({ source: 'ogra_portal_backup', ok: false, error: e?.message });
    }

    // Secondary government fallback (Petroleum Division) - fast timeout
    try {
      await fetchAllowlisted('https://www.petroleum.gov.pk/LatestNews', { asText: true, maxBytes: 300 * 1024, timeoutMs: 3500 });
      diagnostics.push({ source: 'petroleum_gov_pk', ok: true });
    } catch (e) {
      diagnostics.push({ source: 'petroleum_gov_pk', ok: false, error: e?.message || 'Unavailable' });
    }
  }

  const retailLatest = pdfJobs.pumpLatest || null;
  const retailPrev = pdfJobs.pumpPrev || null;
  const exLatest = pdfJobs.pubLatest || null;
  const exPrev = pdfJobs.pubPrev || null;

  if (!retailLatest && !exLatest) {
    throw new Error('Could not parse any valid OGRA fuel price notification');
  }

  const districtMatch = buildDistrictLookup(retailLatest, options.district);

  // Petrol (MS): Prefer applicable Official Retail Pump price over Ex-Depot base price
  const petrolRetailPrice = districtMatch?.ms ?? retailLatest?.msMedian ?? null;
  const petrolExDepotPrice = exLatest?.msExDepot ?? null;
  const petrolApplicable = isValidFuelPrice(petrolRetailPrice)
    ? petrolRetailPrice
    : (isValidFuelPrice(petrolExDepotPrice) ? petrolExDepotPrice : null);

  if (!isValidFuelPrice(petrolApplicable)) {
    throw new Error('Extracted petrol price failed sanity bounds check');
  }

  const petrolBasis = isValidFuelPrice(petrolRetailPrice) ? 'official_retail_pump' : 'official_ex_depot';
  const petrolEffective = (petrolBasis === 'official_retail_pump' ? retailLatest?.effectiveDate : exLatest?.effectiveDate) || todayPst;

  const petrolPrevMatch = buildDistrictLookup(retailPrev, options.district);
  const petrolPrevious = petrolBasis === 'official_retail_pump'
    ? (petrolPrevMatch?.ms ?? retailPrev?.msMedian ?? null)
    : (exPrev?.msExDepot ?? null);
  const petrolChange = isValidFuelPrice(petrolPrevious) ? round2(petrolApplicable - petrolPrevious) : null;

  // Diesel (HSD)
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

  const sourceUrl = petrolBasis === 'official_retail_pump'
    ? 'https://www.ogra.org.pk/district-pump-wise-oil-prices-2'
    : 'https://www.ogra.org.pk/price-publications';
  const notificationUrl = petrolBasis === 'official_retail_pump'
    ? retailLatest?.notificationUrl
    : exLatest?.notificationUrl;
  const notificationTitle = petrolBasis === 'official_retail_pump'
    ? `${retailLatest?.omcName || 'OGRA Pump-Wise'} (${retailLatest?.title || petrolEffective})`
    : (exLatest?.title || 'OGRA Official Price Publication');

  // Build real recent historical comparison points (max 2 parsed notices here + metadata)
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
  const origin = getCorsOrigin(req.headers?.origin);
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'GET') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
  }

  const urlObj = new URL(req.url || '/api/fuel-prices', 'https://localhost');
  const rawDistrict = (urlObj.searchParams.get('district') || '').replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 40);
  const rawDate = (urlObj.searchParams.get('date') || '').trim();
  const forceRefresh = urlObj.searchParams.get('refresh') === '1';

  const nowMs = Date.now();
  const isDefaultDateQuery = !rawDate;

  // Helper to project district onto cached payload cleanly in 0ms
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

  // Serve fresh cache (or enforce anti-flood cooldown if refresh=1)
  if (isDefaultDateQuery && memoryCache.latest) {
    const ageMs = nowMs - memoryCache.latest.fetchedAtMs;
    if ((!forceRefresh && ageMs < CACHE_TTL_MS) || (forceRefresh && (nowMs - memoryCache.lastAttemptMs) < REFRESH_COOLDOWN_MS)) {
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
      res.statusCode = 200;
      return res.end(JSON.stringify(
        projectForDistrict(memoryCache.latest.data, rawDistrict, { hit: true, stale: false, ageSeconds: Math.round(ageMs / 1000) })
      ));
    }
  }

  memoryCache.lastAttemptMs = nowMs;
  try {
    const payload = await fetchFromOfficialSources({ district: rawDistrict, targetDate: rawDate });
    if (isDefaultDateQuery && !rawDistrict) {
      memoryCache.latest = { fetchedAtMs: Date.now(), data: payload };
    }
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ...payload,
      cache: { hit: false, stale: false, ageSeconds: 0 }
    }));
  } catch (err) {
    if (memoryCache.latest && (nowMs - memoryCache.latest.fetchedAtMs) < STALE_MAX_MS) {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.statusCode = 200;
      return res.end(JSON.stringify({
        ...projectForDistrict(memoryCache.latest.data, rawDistrict, {
          hit: true,
          stale: true,
          ageSeconds: Math.round((nowMs - memoryCache.latest.fetchedAtMs) / 1000)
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
  isValidFuelPrice,
  fetchFromOfficialSources
};
