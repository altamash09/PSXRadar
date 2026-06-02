// lib/fetch.js
// Two data sources — Yahoo Finance first, Stooq as fallback.
// No npm packages, pure native fetch(). Works on any Node.js 18+ environment.

const YH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
  "Referer": "https://finance.yahoo.com/",
  "Origin": "https://finance.yahoo.com",
};

// ── Yahoo Finance v8 chart  (price history + basic meta) ────────────────────
export async function yahooChart(psxTicker, range = "2y") {
  const sym = `${psxTicker.toUpperCase()}.KA`;
  // Try query2 first (different cluster, less aggressively blocked)
  for (const host of ["query2", "query1"]) {
    try {
      const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=${range}&includePrePost=false`;
      const res = await fetch(url, { headers: YH_HEADERS });
      if (!res.ok) continue;
      const txt = await res.text();
      if (txt.trim().startsWith("<")) continue; // HTML block page — try next
      const json = JSON.parse(txt);
      const result = json?.chart?.result?.[0];
      if (!result) continue;
      return result;
    } catch { continue; }
  }
  return null; // Both hosts failed
}

// ── Yahoo Finance v7 quote  (fundamentals: P/E, EPS, book value, etc.) ──────
export async function yahooQuote(psxTicker) {
  const sym = `${psxTicker.toUpperCase()}.KA`;
  for (const host of ["query2", "query1"]) {
    try {
      const url = `https://${host}.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(sym)}`;
      const res = await fetch(url, { headers: YH_HEADERS });
      if (!res.ok) continue;
      const txt = await res.text();
      if (txt.trim().startsWith("<")) continue;
      const json = JSON.parse(txt);
      const q = json?.quoteResponse?.result?.[0];
      if (q?.regularMarketPrice) return q;
    } catch { continue; }
  }
  return null;
}

// ── Stooq CSV  (reliable fallback — historical OHLCV, no auth needed) ────────
export async function stooqHistory(psxTicker) {
  const s = `${psxTicker.toLowerCase()}.ka`;
  const url = `https://stooq.com/q/d/l/?s=${s}&i=d`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible)", "Accept": "text/csv" },
  });
  if (!res.ok) throw new Error(`Stooq ${res.status} for ${psxTicker}`);
  const text = await res.text();
  if (!text || text.length < 30 || /no data/i.test(text)) {
    throw new Error(`${psxTicker} not found on Stooq`);
  }
  // Parse CSV: Date,Open,High,Low,Close,Volume (Stooq returns newest-first)
  const lines = text.trim().split("\n");
  const rows = lines.slice(1)
    .map(l => {
      const p = l.split(",");
      return { date: p[0]?.trim(), open: +p[1]||null, high: +p[2]||null, low: +p[3]||null, close: +p[4]||null, volume: +p[5]||null };
    })
    .filter(r => r.close && !isNaN(r.close));
  rows.sort((a, b) => a.date.localeCompare(b.date)); // ensure chronological
  if (rows.length < 20) throw new Error(`Insufficient data for ${psxTicker}`);
  return rows;
}

export function fmtVol(v) {
  if (!v) return "—";
  if (v >= 1e6) return `${(v/1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v/1e3).toFixed(0)}K`;
  return String(v);
}
