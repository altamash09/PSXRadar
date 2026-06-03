// pages/api/movers.js
// Live KSE-100 movers straight from the official PSX Data Portal market-watch.
// One request returns every listed symbol; we surface a curated KSE-100 set.
// No mock or cached sample data — if PSX is unreachable, we return an error.

import { psxMarketWatch, fmtVol } from "../../lib/fetch";

const FEATURED = [
  { symbol:"LUCK",  name:"Lucky Cement Ltd",    sector:"Cement"     },
  { symbol:"OGDC",  name:"Oil & Gas Dev. Co.",  sector:"Oil & Gas"  },
  { symbol:"MCB",   name:"MCB Bank Limited",     sector:"Banking"    },
  { symbol:"ENGRO", name:"Engro Holdings",       sector:"Fertilizer" },
  { symbol:"HBL",   name:"Habib Bank Ltd",       sector:"Banking"    },
  { symbol:"PSO",   name:"Pakistan State Oil",   sector:"Oil & Gas"  },
  { symbol:"UBL",   name:"United Bank Ltd",       sector:"Banking"    },
  { symbol:"MARI",  name:"Mari Energies",         sector:"Oil & Gas"  },
  { symbol:"TRG",   name:"TRG Pakistan",          sector:"Technology" },
  { symbol:"EFERT", name:"Engro Fertilizers",     sector:"Fertilizer" },
  { symbol:"FFC",   name:"Fauji Fertilizer",      sector:"Fertilizer" },
  { symbol:"HUBC",  name:"Hub Power Co.",         sector:"Power"      },
];

function round(n, d = 2) { return n != null && isFinite(n) ? parseFloat(n.toFixed(d)) : null; }

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const mw = await psxMarketWatch();

    const movers = FEATURED
      .map(f => ({ f, row: mw[f.symbol] }))
      .filter(x => x.row && x.row.price != null)
      .map(({ f, row }) => ({
        symbol:        f.symbol,
        name:          f.name,
        sector:        f.sector,
        currentPrice:  round(row.price),
        change:        (row.change ?? 0) >= 0 ? `+${round(row.change)}` : String(round(row.change)),
        changePercent: round(row.changePct, 2),
        volume:        fmtVol(row.volume),
        source:        "psx",
      }))
      .sort((a, b) => Math.abs(b.changePercent || 0) - Math.abs(a.changePercent || 0));

    if (movers.length === 0) {
      throw new Error("PSX market data is unavailable right now. Please try again shortly.");
    }

    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json(movers.slice(0, 8));

  } catch (err) {
    console.error("[movers]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
