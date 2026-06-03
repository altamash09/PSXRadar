// lib/fetch.js
// Single, authoritative data source: the official Pakistan Stock Exchange
// Data Portal (https://dps.psx.com.pk). Native fetch(), no npm packages, no API key.
//
//   • /market-watch          → live snapshot of EVERY listed symbol (one request)
//   • /timeseries/eod/{SYM}   → daily close + volume history (JSON)
//   • /company/{SYM}          → P/E (TTM), 52-week range, market cap, sector, name
//
// We deliberately do NOT use Yahoo Finance: its Karachi (.KA) feed returns stale,
// wrong-scale prices and bogus daily-change figures.

const PSX = "https://dps.psx.com.pk";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/html, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "X-Requested-With": "XMLHttpRequest",
};

function num(s) {
  if (s == null) return null;
  const n = parseFloat(String(s).replace(/[, %]/g, ""));
  return isFinite(n) ? n : null;
}

function stripTags(s) {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Market watch: snapshot of all symbols, keyed by ticker ──────────────────
// Row columns: symbol | sectorCode | listed | ldcp | open | high | low | close
//              | change | %change | volume | (order book columns…)
let _mwCache = { ts: 0, map: null };
const MW_TTL = 60 * 1000;

export async function psxMarketWatch() {
  if (_mwCache.map && Date.now() - _mwCache.ts < MW_TTL) return _mwCache.map;

  const res = await fetch(`${PSX}/market-watch`, { headers: HEADERS });
  if (!res.ok) throw new Error(`PSX market-watch returned ${res.status}`);
  const html = await res.text();

  const map = {};
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => stripTags(c[1]));
    if (cells.length < 11) continue;
    const symbol = cells[0];
    if (!symbol || !/^[A-Z0-9][A-Z0-9.&-]*$/.test(symbol)) continue;
    const price = num(cells[7]);
    if (price == null) continue;
    map[symbol] = {
      symbol,
      sectorCode: cells[1],
      ldcp:   num(cells[3]),
      open:   num(cells[4]),
      high:   num(cells[5]),
      low:    num(cells[6]),
      price,                       // last traded / close
      change: num(cells[8]),
      changePct: num(cells[9]),
      volume: num(cells[10]),
    };
  }

  if (!Object.keys(map).length) throw new Error("PSX market-watch returned no rows");
  _mwCache = { ts: Date.now(), map };
  return map;
}

// ── End-of-day history → chronological [{ t, close, volume }] ───────────────
export async function psxEod(symbol) {
  const sym = symbol.toUpperCase().replace(/\.KA$/i, "");
  const res = await fetch(`${PSX}/timeseries/eod/${encodeURIComponent(sym)}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`PSX EOD returned ${res.status} for ${sym}`);
  const json = await res.json();
  if (json?.status !== 1 || !Array.isArray(json.data) || !json.data.length) {
    throw new Error(`No PSX history for "${sym}". Verify it is a valid PSX ticker.`);
  }
  // Source is newest-first: [timestamp, close, volume, …]
  return json.data
    .map(r => ({ t: r[0], close: num(r[1]), volume: num(r[2]) }))
    .filter(r => r.close != null && r.close > 0)
    .sort((a, b) => a.t - b.t);
}

// ── Company fundamentals (best-effort, returns null on failure) ─────────────
export async function psxCompany(symbol) {
  const sym = symbol.toUpperCase().replace(/\.KA$/i, "");
  try {
    const res = await fetch(`${PSX}/company/${encodeURIComponent(sym)}`, { headers: HEADERS });
    if (!res.ok) return null;
    const html = await res.text();

    const stat = (label) => {
      // Label text may contain nested tags (e.g. "Market Cap (000'<span>s</span>)"),
      // so match lazily up to the first closing </div>.
      const re = new RegExp(`stats_label">\\s*${label}[\\s\\S]*?<\\/div>\\s*<div class="stats_value">([\\s\\S]*?)<\\/div>`, "i");
      const m = html.match(re);
      return m ? stripTags(m[1]) : null;
    };

    const range = stat("52-WEEK RANGE");
    let w52Low = null, w52High = null;
    if (range) {
      const parts = range.split(/[—–-]/).map(s => num(s)).filter(v => v != null);
      if (parts.length >= 2) { w52Low = Math.min(...parts); w52High = Math.max(...parts); }
    }

    const name   = stripTags((html.match(/quote__name">([\s\S]*?)<\/div>/) || [, ""])[1]) || null;
    const sector = stripTags((html.match(/quote__sector">([\s\S]*?)<\/div>/) || [, ""])[1]) || null;

    return {
      pe:        num(stat("P/E Ratio")),
      marketCap: num(stat("Market Cap")),     // in thousands
      shares:    num(stat("Shares")),
      w52High, w52Low,
      name, sector,
    };
  } catch {
    return null;
  }
}

export function fmtVol(v) {
  if (!v) return "—";
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return String(Math.round(v));
}
