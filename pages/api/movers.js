// pages/api/movers.js
// Free: fetches live PSX quotes from Yahoo Finance — no API key required.

import { fmtVol, fmt } from "../../lib/indicators";

// Major KSE-100 constituents (PSX tickers use .KA suffix on Yahoo Finance)
const KSE100 = [
  "LUCK","OGDC","MCB","ENGRO","HBL","PSO","UBL","MARI",
  "EFERT","FFC","HUBC","POL","PPL","TRG","BAFL","NBP",
  "MEBL","BAHL","FCCL","DGKC","MLCF","PIOC","EPCL","ICI",
  "SEARL","SSGC","SNGP","KAPCO","KOHC","KEL","MTL","ISIL",
  "ACPL","AGTL","ATRL","BATA","COLG","DAWH","DFML","FABL",
];

const YAHOO_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Origin": "https://finance.yahoo.com",
  "Referer": "https://finance.yahoo.com/",
};

export default async function handler(req, res) {
  // Allow only GET
  if (req.method !== "GET") return res.status(405).end();

  try {
    const symbols = KSE100.map(s => `${s}.KA`).join(",");
    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(symbols)}&fields=symbol,longName,shortName,regularMarketPrice,regularMarketChange,regularMarketChangePercent,regularMarketVolume,sector,industry`;

    const response = await fetch(url, { headers: YAHOO_HEADERS });
    if (!response.ok) throw new Error(`Yahoo Finance returned ${response.status}`);

    const data = await response.json();
    const quotes = data?.quoteResponse?.result ?? [];

    // Sort by absolute % change — biggest movers first
    const movers = quotes
      .filter(q => q.regularMarketPrice != null && q.regularMarketChangePercent != null)
      .sort((a, b) => Math.abs(b.regularMarketChangePercent) - Math.abs(a.regularMarketChangePercent))
      .slice(0, 8)
      .map(q => ({
        symbol:        q.symbol.replace(".KA", ""),
        name:          q.longName || q.shortName || q.symbol,
        sector:        q.sector || q.industry || "PSX",
        currentPrice:  fmt(q.regularMarketPrice),
        change:        q.regularMarketChange >= 0
                         ? `+${fmt(q.regularMarketChange)}`
                         : String(fmt(q.regularMarketChange)),
        changePercent: fmt(q.regularMarketChangePercent, 2),
        volume:        fmtVol(q.regularMarketVolume),
      }));

    // Cache for 5 min on CDN
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(movers);

  } catch (err) {
    console.error("[movers]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
