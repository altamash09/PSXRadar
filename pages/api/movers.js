// pages/api/movers.js
// ZERO npm dependencies — native fetch only.
// Tries Yahoo Finance v7 batch quote first; falls back to Stooq per-stock.

import { yahooQuote, stooqHistory, fmtVol } from "../../lib/fetch";

const FEATURED = [
  { symbol:"LUCK",  name:"Lucky Cement Ltd",    sector:"Cement"     },
  { symbol:"OGDC",  name:"Oil & Gas Dev. Co.",  sector:"Energy"     },
  { symbol:"MCB",   name:"MCB Bank Limited",    sector:"Banking"    },
  { symbol:"ENGRO", name:"Engro Corporation",   sector:"Fertilizer" },
  { symbol:"HBL",   name:"Habib Bank Ltd",      sector:"Banking"    },
  { symbol:"PSO",   name:"Pakistan State Oil",  sector:"Energy"     },
  { symbol:"UBL",   name:"United Bank Ltd",     sector:"Banking"    },
  { symbol:"MARI",  name:"Mari Petroleum",      sector:"Energy"     },
  { symbol:"TRG",   name:"TRG Pakistan",        sector:"Technology" },
  { symbol:"EFERT", name:"Engro Fertilizers",   sector:"Fertilizer" },
  { symbol:"FFC",   name:"Fauji Fertilizer",    sector:"Fertilizer" },
  { symbol:"HUBC",  name:"Hub Power Co.",       sector:"Utilities"  },
];

function fmt(n, d=2) { return n!=null ? parseFloat(n.toFixed(d)) : null; }

export default async function handler(req, res) {
  // Content-Type set first — guarantees JSON even if something crashes
  res.setHeader("Content-Type", "application/json");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    // ── Attempt 1: Yahoo Finance batch quote (fast, one request) ────────────
    const batchResults = await Promise.allSettled(
      FEATURED.map(s => yahooQuote(s.symbol))
    );

    const yahooData = batchResults
      .map((r, i) => ({ result: r.status === "fulfilled" ? r.value : null, meta: FEATURED[i] }))
      .filter(d => d.result?.regularMarketPrice != null);

    if (yahooData.length >= 4) {
      // Enough Yahoo Finance data — use it
      const movers = yahooData
        .sort((a, b) => Math.abs(b.result.regularMarketChangePercent||0) - Math.abs(a.result.regularMarketChangePercent||0))
        .slice(0, 8)
        .map(d => {
          const q = d.result;
          const chg = q.regularMarketChange ?? 0;
          return {
            symbol:        q.symbol.replace(/\.KA$/i, ""),
            name:          q.longName || q.shortName || d.meta.name,
            sector:        q.sector || q.industry || d.meta.sector,
            currentPrice:  fmt(q.regularMarketPrice),
            change:        chg >= 0 ? `+${fmt(chg)}` : String(fmt(chg)),
            changePercent: fmt(q.regularMarketChangePercent, 2),
            volume:        fmtVol(q.regularMarketVolume),
            source:        "yahoo",
          };
        });
      res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
      return res.status(200).json(movers);
    }

    // ── Attempt 2: Stooq fallback (individual CSV requests) ─────────────────
    const stooqResults = await Promise.allSettled(
      FEATURED.map(s => stooqHistory(s.symbol))
    );

    const stooqData = stooqResults
      .map((r, i) => ({ rows: r.status === "fulfilled" ? r.value : null, meta: FEATURED[i] }))
      .filter(d => d.rows && d.rows.length >= 2);

    if (stooqData.length === 0) {
      throw new Error("Both Yahoo Finance and Stooq are unavailable right now. Please try again in a few minutes.");
    }

    const movers = stooqData
      .map(d => {
        const rows = d.rows;
        const last  = rows.at(-1);
        const prev  = rows.at(-2);
        const chg   = last.close - prev.close;
        const chgPct = (chg / prev.close) * 100;
        return {
          symbol:        d.meta.symbol,
          name:          d.meta.name,
          sector:        d.meta.sector,
          currentPrice:  fmt(last.close),
          change:        chg >= 0 ? `+${fmt(chg)}` : String(fmt(chg)),
          changePercent: fmt(chgPct, 2),
          volume:        fmtVol(last.volume),
          source:        "stooq",
        };
      })
      .sort((a, b) => Math.abs(b.changePercent||0) - Math.abs(a.changePercent||0))
      .slice(0, 8);

    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(movers);

  } catch (err) {
    console.error("[movers]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
