// pages/api/analyze.js
// ZERO npm dependencies — native fetch only.
// All data comes from the official PSX Data Portal (dps.psx.com.pk):
//   • market-watch  → live price, day OHLC, change, volume, sector
//   • EOD history   → daily closes/volumes for MA, RSI, volatility, volume trend
//   • company page  → P/E (TTM), 52-week range, market cap
// No mock/sample data: if PSX has no data for the ticker, we return an error.

import { psxMarketWatch, psxEod, psxCompany, fmtVol } from "../../lib/fetch";
import { sma, ema, rsi, annualizedVolatility, avgOf, fmt, SECTOR_BY_SYMBOL, benchmarkPE } from "../../lib/indicators";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  const { symbol } = req.query;
  if (!symbol) return res.status(400).json({ error: "symbol is required" });

  const sym = symbol.toUpperCase().replace(/\.KA$/i, "");

  try {
    // ── Step 1: Pull PSX data (history is required; the rest best-effort) ────
    const [eodRows, mw, company] = await Promise.all([
      psxEod(sym),                          // throws if ticker invalid
      psxMarketWatch().catch(() => ({})),
      psxCompany(sym).catch(() => null),
    ]);

    const closes  = eodRows.map(r => r.close);
    const volumes = eodRows.map(r => r.volume ?? 0);

    if (closes.length < 30) {
      throw new Error(`Not enough PSX price history for "${sym}" to run the analysis.`);
    }

    const row = mw[sym] || null;

    // Canonical live price: market-watch last trade, else most recent EOD close.
    const price = row?.price ?? closes.at(-1);
    if (!price) throw new Error(`No price data available for ${sym}`);

    const stockName = company?.name || sym;
    const sector    = company?.sector || SECTOR_BY_SYMBOL[sym]
                      || (req.query.sector && req.query.sector !== "PSX" ? req.query.sector : null);
    const benchPE   = benchmarkPE(sector);

    // ── Step 2: Technical indicators (from EOD closes/volumes) ──────────────
    const ma50  = sma(closes, 50);
    const ma100 = sma(closes, 100);
    const ma200 = sma(closes, 200);
    const rsiVal = rsi(closes, 14);
    const ema13  = ema(closes, 13) ?? price;

    // Pivot from the latest completed session (today's H/L/C from market-watch).
    const pH = row?.high ?? price;
    const pL = row?.low  ?? price;
    const pC = row?.price ?? closes.at(-1);
    const PP = (pH + pL + pC) / 3;
    const S1 = 2*PP - pH, S2 = PP - (pH-pL), S3 = pL - 2*(pH-pL);
    const R1 = 2*PP - pL, R2 = PP + (pH-pL), R3 = pH + 2*(PP-pL);

    // Elder Ray (today's high/low vs EMA13)
    const bullPow = (row?.high ?? price) - ema13;
    const bearPow = (row?.low  ?? price) - ema13;

    // Volume trend
    const recentVol = avgOf(volumes.slice(-10));
    const priorVol  = avgOf(volumes.slice(-30, -10));
    const volRatio  = priorVol > 0 ? recentVol / priorVol : 1;
    const volTrend  = volRatio > 1.1 ? "Rising" : volRatio < 0.9 ? "Declining" : "Stable";

    // Fear score (annualised volatility)
    const fearScore = Math.min(100, Math.round(annualizedVolatility(closes, 20) * 100));

    // ── Step 3: Fundamentals (official PSX figures only) ────────────────────
    const pe  = company?.pe != null && company.pe > 0 ? company.pe : null;   // TTM, standalone
    const eps = pe != null ? price / pe : null;                              // implied from PSX P/E
    const marketCap = company?.marketCap != null ? company.marketCap * 1000 : null; // portal is in 000's

    const w52H = company?.w52High ?? (closes.length > 60 ? Math.max(...closes.slice(-252)) : null);
    const w52L = company?.w52Low  ?? (closes.length > 60 ? Math.min(...closes.slice(-252)) : null);
    const w52Avg = w52H && w52L ? (w52H + w52L) / 2 : null;
    const pctFrom52H = w52H ? (price - w52H) / w52H * 100 : null;
    const pctFrom52L = w52L ? (price - w52L) / w52L * 100 : null;

    // ── Step 4: 23-point checklist ──────────────────────────────────────────
    const items = [
      { id:1,  val:"Visit PSX website for latest board/director announcements",
        ok:true,
        note:"Marked positive by default — verify CEO/Director commentary at psx.com.pk" },

      { id:2,  val:"Requires PSX balance sheet (book value not in free PSX feed)",
        ok:false,
        note:"Breakup value isn't exposed by the PSX market feed. Check the latest balance sheet at psx.com.pk." },

      { id:3,  val:"Requires PSX quarterly/annual balance sheet",
        ok:false, note:"Retained earnings are not in the live PSX feed. Check psx.com.pk." },

      { id:4,
        val: eps!=null ? `EPS (TTM, implied): Rs ${fmt(eps)} — from P/E ${fmt(pe,2)}×` : "P/E not published by PSX",
        ok:  eps!=null && eps>0,
        note:eps==null?"PSX P/E unavailable — verify EPS in the annual report":eps<=0?"Negative implied earnings":"Positive trailing earnings (implied from PSX P/E)" },

      { id:5,  val:eps!=null?`Proxy: implied EPS Rs ${fmt(eps)}/share (TTM)`:"Requires income statement",
        ok:eps!=null&&eps>0, note:"Net profit requires PSX financial statements. Implied EPS used as a proxy." },

      { id:6,  val:"Requires PSX cashflow statement",
        ok:false, note:"Cashflow is not in the live PSX feed. Check quarterly cashflow at psx.com.pk." },

      { id:7,
        val: pe!=null ? `P/E (TTM): ${fmt(pe,1)}× | Sector benchmark: ${benchPE}×` : "P/E not published by PSX",
        ok:  pe!=null && pe>0 && pe<=benchPE*1.25,
        note:pe==null?"PSX did not publish a P/E for this symbol":pe<benchPE*0.8?`Discount to sector (${benchPE}×)`:pe<=benchPE?"At or below sector benchmark":pe<=benchPE*1.25?"Slight premium, acceptable":`Expensive vs sector (${benchPE}×) — note PSX P/E is standalone` },

      { id:8,  val:"Pakistan macro: SBP policy rate, CPI, PKR stability",
        ok:true, note:"Monitor SBP Monetary Policy Committee decisions and inflation data." },

      { id:9,  val:`Pivot: Rs ${fmt(PP)} | H: ${fmt(pH)} L: ${fmt(pL)} C: ${fmt(pC)}`,
        ok:price>PP,
        note:price>PP?`Rs ${fmt(price)} above pivot Rs ${fmt(PP)} — bullish bias`:`Below pivot — bearish bias` },

      { id:10, val:`S1: Rs ${fmt(S1)} | S2: Rs ${fmt(S2)} | S3: Rs ${fmt(S3)}`,
        ok:price>S1,
        note:price>S1?`Holding above S1 (Rs ${fmt(S1)})`:price>S2?`S1 broken, at S2 Rs ${fmt(S2)}`:`Below S2 — deep support Rs ${fmt(S3)}` },

      { id:11, val:`R1: Rs ${fmt(R1)} | R2: Rs ${fmt(R2)} | R3: Rs ${fmt(R3)}`,
        ok:price<R2,
        note:price<R1?`Upside to R1 Rs ${fmt(R1)} (+${fmt((R1/price-1)*100,1)}%)`:price<R2?`Between R1–R2`:` Near R2 — limited upside` },

      { id:12, val:ma50!=null?`MA50: Rs ${fmt(ma50)} | ${price>ma50?"ABOVE ▲":"BELOW ▼"}`:"Insufficient history",
        ok:ma50!=null&&price>ma50,
        note:ma50==null?"Need 50+ days of data":price>ma50?`${fmt((price/ma50-1)*100,1)}% above MA50 — medium-term bullish`:`${fmt((ma50/price-1)*100,1)}% below MA50 — bearish` },

      { id:13, val:ma100!=null?`MA100: Rs ${fmt(ma100)} | ${price>ma100?"ABOVE ▲":"BELOW ▼"}`:"Insufficient history",
        ok:ma100!=null&&price>ma100,
        note:ma100==null?"Need 100+ days":price>ma100?"Above 100-day MA — long-term bullish":"Below 100-day MA — bearish" },

      { id:14, val:ma200!=null?`MA200: Rs ${fmt(ma200)} | ${price>ma200?"ABOVE ▲":"BELOW ▼"}`:"Insufficient history",
        ok:ma200!=null&&price>ma200,
        note:ma200==null?"Need 200+ days":price>ma200?"Above 200-day MA — very long-term uptrend intact":"Below 200-day MA — very long-term bearish" },

      { id:15, val:`RSI(14): ${fmt(rsiVal,1)} — ${rsiVal>70?"Overbought":rsiVal<30?"Oversold":rsiVal>=50?"Neutral-Bullish":"Neutral-Bearish"}`,
        ok:rsiVal>=40&&rsiVal<=70,
        note:rsiVal>70?"Overbought — pullback risk":rsiVal<30?"Oversold — bounce opportunity":rsiVal>=50?"RSI bullish neutral zone":"RSI below 50 — slightly bearish" },

      { id:16, val:`Bull power: ${fmt(bullPow,3)} | Bear power: ${fmt(bearPow,3)}`,
        ok:bullPow>0,
        note:bullPow>0&&bearPow<0?"Bulls dominating — strong signal":bullPow>0?"Bull power positive — buying active":"Bear power dominant" },

      { id:17, val:`Volatility score: ${fearScore} — ${fearScore>40?"Elevated fear":fearScore>25?"Moderate":"Calm market"}`,
        ok:fearScore<=35,
        note:fearScore<=20?"Low volatility — good entry conditions":fearScore<=35?"Moderate — acceptable risk":fearScore<=55?"Elevated — widen stops":"Very high — reduce size" },

      { id:18, val:`${volTrend} | Recent avg: ${fmtVol(Math.round(recentVol))} | Prior avg: ${fmtVol(Math.round(priorVol))}`,
        ok:volTrend!=="Declining",
        note:volTrend==="Rising"?`Volume ${fmt((volRatio-1)*100,0)}% above prior — trend confirmed`:volTrend==="Stable"?"Volume stable":"Volume declining — weakening conviction" },

      { id:19, val:w52H&&w52L?`52-wk H: Rs ${fmt(w52H)} | L: Rs ${fmt(w52L)} | Now: Rs ${fmt(price)}`:"Calculated from price history",
        ok:pctFrom52L!=null&&pctFrom52L>15&&(pctFrom52H==null||pctFrom52H>-25),
        note:pctFrom52H!=null?`${fmt(Math.abs(pctFrom52H),1)}% from 52-wk high · ${fmt(pctFrom52L,1)}% from low`:"Range computed from available price history" },

      { id:20, val:"Dividend payout not in live PSX feed",
        ok:false, note:"Check the company's payout history under Announcements at psx.com.pk." },

      { id:21, val:w52H?`Rs ${fmt(w52H)} (52-wk high) | R3: Rs ${fmt(R3)}`:`Rs ${fmt(price*1.15,2)} (est. +15%)`,
        ok:true, note:`Upper range. A break above Rs ${fmt(w52H??price*1.15)} signals new highs.` },

      { id:22, val:w52L?`Rs ${fmt(w52L)} (52-wk low) | S3: Rs ${fmt(S3)}`:`Rs ${fmt(price*0.88,2)} (est. -12%)`,
        ok:true, note:`Lower range. Swing trade stops should hold Rs ${fmt(Math.max(w52L??0,S2))}.` },

      { id:23, val:w52Avg!=null?`Current: Rs ${fmt(price)} | 52-wk avg: Rs ${fmt(w52Avg)} | ${price<w52Avg?"below avg":"above avg"}`:`Current: Rs ${fmt(price)}`,
        ok:w52Avg!=null&&price<=w52Avg*1.05,
        note:w52Avg==null?"Insufficient data":price<w52Avg?`${fmt((1-price/w52Avg)*100,1)}% below avg — potential value`:price<w52Avg*1.05?"Near avg — fairly priced":`${fmt((price/w52Avg-1)*100,1)}% above avg` },
    ];

    // ── Step 5: Score and signals ───────────────────────────────────────────
    const score = items.filter(i => i.ok).length;
    const pass  = score >= 15;

    const bullPoints = [price>(ma50??0), price>(ma100??0), price>(ma200??0), rsiVal>50, bullPow>0, price>PP, volTrend!=="Declining"].filter(Boolean).length;
    const stSig = !pass?"HOLD":bullPoints>=4?"BUY":bullPoints<=2?"SELL":"HOLD";
    const ltSig = !pass?"HOLD":(price>(ma200??0)&&(eps??1)>0)?"BUY":(eps!=null&&eps<=0)?"SELL":"HOLD";

    const stTarget = stSig==="BUY"?fmt(Math.min(price*1.09,R2)):stSig==="SELL"?fmt(Math.max(price*0.92,S2)):fmt(price);
    const stStop   = stSig==="BUY"?fmt(Math.max(price*0.94,S1)):stSig==="SELL"?fmt(Math.min(price*1.05,R1)):fmt(price*0.95);
    const ltTarget = ltSig==="BUY"?fmt(price*1.25):ltSig==="SELL"?fmt(price*0.80):fmt(price*1.10);
    const ltStop   = ltSig==="BUY"?fmt(Math.max(price*0.87,ma200??price*0.87)):ltSig==="SELL"?fmt(price*1.13):fmt(price*0.90);

    const trendDesc = [ma50&&price>ma50?"MA50":null,ma100&&price>ma100?"MA100":null,ma200&&price>ma200?"MA200":null].filter(Boolean);
    const summary   = `${sym} trading at Rs ${fmt(price)}, currently ${trendDesc.length?"above its "+trendDesc.join(", "):"below key moving averages"}. RSI at ${fmt(rsiVal,1)} (${rsiVal>70?"overbought":rsiVal<30?"oversold":"neutral"}) with ${volTrend.toLowerCase()} volume. ${pass?`Score ${score}/23 qualifies: ${stSig} short-term, ${ltSig} long-term.`:`Score ${score}/23 does not qualify (min 15). Monitor for improvement.`}`;
    const risks     = [rsiVal>65?"Overbought RSI.":null,fearScore>40?"Elevated volatility.":null,volTrend==="Declining"?"Declining volume.":null,pe!=null&&pe>benchPE*1.5?`Rich P/E ${fmt(pe,1)}× (standalone).`:null,(eps??1)<=0?"Negative earnings.":null].filter(Boolean).join(" ")||"Standard market risks apply.";
    const stStrat   = stSig==="BUY"?`Enter above Rs ${fmt(PP)}, target Rs ${stTarget}, stop Rs ${stStop}. Hold while above MA50 (Rs ${fmt(ma50)}).`:stSig==="SELL"?`Reduce below S1 Rs ${fmt(S1)}, target Rs ${stTarget}, stop Rs ${stStop}.`:`Score ${score}/23 below 15. Wait for MA crossover or RSI improvement.`;
    const ltStrat   = ltSig==="BUY"?`Accumulate near MA200 (Rs ${fmt(ma200??price*0.85)}). Target Rs ${ltTarget}, stop Rs ${ltStop}.`:ltSig==="SELL"?`Avoid — below MA200. Target Rs ${ltTarget}.`:`Wait for 15+ checklist criteria.`;

    // Day change — official PSX figures when available, else from EOD closes.
    const prevClose = closes.at(-2) ?? null;
    const chgVal    = row?.change ?? (prevClose != null ? price - prevClose : null);
    const chgPctVal = row?.changePct ?? (prevClose ? (price / prevClose - 1) * 100 : null);
    const volVal    = row?.volume ?? volumes.at(-1) ?? null;

    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json({
      info: {
        sym, name:stockName,
        price:fmt(price), chg:fmt(chgVal),
        chgPct:fmt(chgPctVal,2),
        sector:sector??"—", vol:fmtVol(volVal),
        marketCap: marketCap != null ? fmt(marketCap) : null,
        dataSource:"psx",
      },
      items, score, pass, stSig, ltSig,
      stTarget, stStop, ltTarget, ltStop,
      stStrat, ltStrat, summary, risks,
    });

  } catch (err) {
    console.error("[analyze]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
