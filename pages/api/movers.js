// pages/api/movers.js
// ZERO npm dependencies — native fetch only.
//
// Prices come from Yahoo's v8 chart API (open endpoint). We deliberately do NOT
// use the v7 quote API for prices here: its regularMarketPrice field is corrupt
// for Karachi (.KA) listings (wrong scale) and it returns no volume for PSX.
// The chart close series is the canonical, internally-consistent price.

import { yahooChartSnapshot, fmtVol } from "../../lib/fetch";

const FEATURED = [
  { symbol:"LUCK",  name:"Lucky Cement Ltd",    sector:"Cement"     },
  { symbol:"OGDC",  name:"Oil & Gas Dev. Co.",  sector:"Energy"     },
  { symbol:"MCB",   name:"MCB Bank Limited",    sector:"Banking"    },
  { symbol:"ENGRO", name:"Engro Corporation",   sector:"Fertilizer" },
  { symbol:"HBL",   name:"Habib Bank Ltd",      sector:"Banking"    },
  { symbol:"PSO",   name:"Pakistan State Oil",  sector:"Energy"     },
  { symbol:"UBL",   name:"United Bank Ltd",      sector:"Banking"    },
  { symbol:"MARI",  name:"Mari Petroleum",       sector:"Energy"     },
  { symbol:"TRG",   name:"TRG Pakistan",         sector:"Technology" },
  { symbol:"EFERT", name:"Engro Fertilizers",    sector:"Fertilizer" },
  { symbol:"FFC",   name:"Fauji Fertilizer",     sector:"Fertilizer" },
  { symbol:"HUBC",  name:"Hub Power Co.",        sector:"Utilities"  },
];

function fmt(n, d = 2) { return n != null && isFinite(n) ? parseFloat(n.toFixed(d)) : null; }

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json"); // guarantee JSON even on crash
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const results = await Promise.allSettled(
      FEATURED.map(s => yahooChartSnapshot(s.symbol))
    );

    const movers = results
      .map((r, i) => ({ snap: r.status === "fulfilled" ? r.value : null, meta: FEATURED[i] }))
      .filter(d => d.snap?.regularMarketPrice != null)
      .map(({ snap, meta }) => {
        const chg = snap.regularMarketChange ?? 0;
        return {
          symbol:        meta.symbol,
          name:          snap.name || meta.name,
          sector:        meta.sector || "PSX",
          currentPrice:  fmt(snap.regularMarketPrice),
          change:        chg >= 0 ? `+${fmt(chg)}` : String(fmt(chg)),
          changePercent: fmt(snap.regularMarketChangePercent, 2),
          volume:        fmtVol(snap.regularMarketVolume),
          source:        "yahoo",
        };
      });

    if (movers.length === 0) {
      throw new Error("Yahoo Finance is unavailable right now. Please try again in a few minutes.");
    }

    movers.sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0));

    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(movers.slice(0, 8));

  } catch (err) {
    console.error("[movers]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
