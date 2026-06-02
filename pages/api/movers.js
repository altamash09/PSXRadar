// pages/api/movers.js
// Uses yahoo-finance2 package which handles Yahoo's cookie/crumb auth
// automatically — this is why raw fetch fails from Vercel but this works.

import yahooFinance from "yahoo-finance2";
import { fmtVol, fmt } from "../../lib/indicators";

// Suppress yahoo-finance2 validation warnings for non-US stocks
yahooFinance.setGlobalConfig({ validation: { logErrors: false } });

const KSE100 = [
  "LUCK","OGDC","MCB","ENGRO","HBL","PSO","UBL","MARI",
  "EFERT","FFC","HUBC","POL","PPL","TRG","BAFL","NBP",
  "MEBL","BAHL","FCCL","DGKC","MLCF","PIOC","EPCL","ICI",
  "SEARL","SSGC","SNGP","KAPCO","KOHC","KEL","MTL","ATRL",
  "ACPL","AGTL","COLG","DAWH","BATA","ISIL","PIBTL","FABL",
];

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();

  try {
    // Fetch all in parallel — individual failures are caught and skipped
    const results = await Promise.allSettled(
      KSE100.map(sym =>
        yahooFinance.quote(`${sym}.KA`, {
          fields: [
            "symbol","longName","shortName","regularMarketPrice",
            "regularMarketChange","regularMarketChangePercent",
            "regularMarketVolume","sector","industry",
          ],
        }, { validateResult: false })
      )
    );

    const quotes = results
      .filter(r => r.status === "fulfilled" && r.value?.regularMarketPrice != null)
      .map(r => r.value);

    if (quotes.length === 0) {
      throw new Error("Yahoo Finance returned no data. Please try again in a moment.");
    }

    const movers = quotes
      .sort((a, b) =>
        Math.abs(b.regularMarketChangePercent || 0) -
        Math.abs(a.regularMarketChangePercent || 0)
      )
      .slice(0, 8)
      .map(q => ({
        symbol:        q.symbol.replace(/\.KA$/i, ""),
        name:          q.longName || q.shortName || q.symbol,
        sector:        q.sector || q.industry || "PSX",
        currentPrice:  fmt(q.regularMarketPrice),
        change:        (q.regularMarketChange || 0) >= 0
                         ? `+${fmt(q.regularMarketChange)}`
                         : String(fmt(q.regularMarketChange)),
        changePercent: fmt(q.regularMarketChangePercent, 2),
        volume:        fmtVol(q.regularMarketVolume),
      }));

    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(movers);

  } catch (err) {
    console.error("[movers]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
