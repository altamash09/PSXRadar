// lib/fetch.js
// Single data source — Yahoo Finance public endpoints, native fetch(), no npm packages.
//
// Yahoo now gates the v7 "quote" API behind a cookie + crumb handshake (otherwise 401).
// We obtain a session crumb once, cache it, and reuse it for all quote calls.
// The v8 "chart" API is still open and is used for price history + as a price fallback.

const YH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
};

const HOSTS = ["query2", "query1"];

// ── Session (cookie + crumb) management ─────────────────────────────────────
let _session = { cookie: null, crumb: null, ts: 0 };
let _sessionPromise = null;
const SESSION_TTL = 25 * 60 * 1000; // refresh crumb every 25 minutes

async function buildSession() {
  // Step 1 — obtain a consent/session cookie.
  let cookie = null;
  for (const url of ["https://fc.yahoo.com", "https://finance.yahoo.com"]) {
    try {
      const res = await fetch(url, { headers: YH_HEADERS, redirect: "manual" });
      const setCookie = res.headers.getSetCookie?.() ?? [];
      if (setCookie.length) {
        cookie = setCookie.map(c => c.split(";")[0]).join("; ");
        break;
      }
    } catch { /* try next */ }
  }
  if (!cookie) throw new Error("Yahoo Finance: unable to obtain session cookie");

  // Step 2 — exchange the cookie for a crumb token.
  let crumb = null;
  for (const host of HOSTS) {
    try {
      const res = await fetch(`https://${host}.finance.yahoo.com/v1/test/getcrumb`, {
        headers: { ...YH_HEADERS, Cookie: cookie },
      });
      if (!res.ok) continue;
      const txt = (await res.text()).trim().replace(/^"|"$/g, "");
      if (txt && !txt.startsWith("<") && txt.length < 40) { crumb = txt; break; }
    } catch { /* try next */ }
  }
  if (!crumb) throw new Error("Yahoo Finance: unable to obtain crumb token");

  _session = { cookie, crumb, ts: Date.now() };
  return _session;
}

async function getSession(force = false) {
  if (!force && _session.crumb && Date.now() - _session.ts < SESSION_TTL) return _session;
  if (!force && _sessionPromise) return _sessionPromise;
  _sessionPromise = buildSession();
  try {
    return await _sessionPromise;
  } finally {
    _sessionPromise = null;
  }
}

// ── Yahoo Finance v7 quote (fundamentals + live price/change) ───────────────
// Accepts one or many PSX tickers. Returns an array of raw quote objects.
export async function yahooQuotes(psxTickers) {
  const list = Array.isArray(psxTickers) ? psxTickers : [psxTickers];
  const symbols = list.map(t => `${t.toUpperCase().replace(/\.KA$/i, "")}.KA`).join(",");

  for (let attempt = 0; attempt < 2; attempt++) {
    let session;
    try {
      session = await getSession(attempt === 1); // force-refresh crumb on 2nd try
    } catch {
      return [];
    }
    for (const host of HOSTS) {
      try {
        const url = `https://${host}.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(symbols)}&crumb=${encodeURIComponent(session.crumb)}`;
        const res = await fetch(url, { headers: { ...YH_HEADERS, Cookie: session.cookie } });
        if (res.status === 401 || res.status === 403) break; // stale crumb — refresh & retry
        if (!res.ok) continue;
        const txt = await res.text();
        if (txt.trim().startsWith("<")) continue;
        const arr = JSON.parse(txt)?.quoteResponse?.result;
        if (Array.isArray(arr) && arr.length) return arr;
      } catch { /* try next host */ }
    }
  }
  return [];
}

// Convenience: single-symbol quote (fundamentals). Returns object or null.
export async function yahooQuote(psxTicker) {
  const arr = await yahooQuotes(psxTicker);
  const q = arr.find(r => r?.regularMarketPrice != null) ?? arr[0] ?? null;
  return q?.regularMarketPrice != null ? q : null;
}

// ── Yahoo Finance v8 chart (price history + meta, open / no auth needed) ─────
export async function yahooChart(psxTicker, range = "2y") {
  const sym = `${psxTicker.toUpperCase().replace(/\.KA$/i, "")}.KA`;
  for (const host of HOSTS) {
    try {
      const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=${range}&includePrePost=false`;
      const res = await fetch(url, { headers: YH_HEADERS });
      if (!res.ok) continue;
      const txt = await res.text();
      if (txt.trim().startsWith("<")) continue; // HTML block page — try next host
      const result = JSON.parse(txt)?.chart?.result?.[0];
      if (result?.indicators?.quote?.[0]) return result;
    } catch { /* try next host */ }
  }
  return null;
}

// Lightweight price snapshot from the chart API — used as a fallback when the
// authenticated quote endpoint is unavailable (still gives price + day change).
export async function yahooChartSnapshot(psxTicker) {
  const r = await yahooChart(psxTicker, "5d");
  if (!r) return null;
  const meta = r.meta ?? {};
  const closes = (r.indicators?.quote?.[0]?.close ?? []).filter(v => v != null);
  const volumes = (r.indicators?.quote?.[0]?.volume ?? []).filter(v => v != null);
  // NOTE: Yahoo's meta.regularMarketPrice / chartPreviousClose are corrupt for
  // Karachi (.KA) listings — they are on a different scale than every other
  // field (52-wk range, moving averages, the close series). The close series is
  // the canonical, internally-consistent price, so we use it exclusively.
  const price = closes.at(-1) ?? null;
  const prev = closes.at(-2) ?? null;
  if (price == null) return null;
  const change = prev != null ? price - prev : null;
  return {
    symbol: (meta.symbol ?? `${psxTicker}.KA`).replace(/\.KA$/i, ""),
    name: meta.longName || meta.shortName || null,
    regularMarketPrice: price,
    regularMarketChange: change,
    regularMarketChangePercent: change != null && prev ? (change / prev) * 100 : null,
    regularMarketVolume: volumes.at(-1) ?? null,
    fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: meta.fiftyTwoWeekLow ?? null,
  };
}

export function fmtVol(v) {
  if (!v) return "—";
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return String(Math.round(v));
}
