// pages/api/analyze.js
// Uses yahoo-finance2 which handles Yahoo Finance cookie/crumb auth automatically.
// Raw fetch() from Vercel IPs gets blocked by Yahoo — this package solves that.

import yahooFinance from "yahoo-finance2";
import {
  sma, ema, rsi, annualizedVolatility, avgOf,
  fmt, fmtVol, SECTOR_PE,
} from "../../lib/indicators";

yahooFinance.setGlobalConfig({ validation: { logErrors: false } });

export default async function handler(req, res) {
  const { symbol } = req.query;
  if (!symbol) return res.status(400).json({ error: "symbol is required" });

  const sym      = symbol.toUpperCase().replace(/\.KA$/i, "");
  const yahooSym = `${sym}.KA`;

  try {
    const twoYearsAgo = new Date();
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

    const [quote, historical] = await Promise.all([
      yahooFinance.quote(yahooSym, {}, { validateResult: false }),
      yahooFinance.historical(yahooSym, { period1: twoYearsAgo, interval: "1d" }, { validateResult: false }),
    ]);

    if (!quote?.regularMarketPrice) {
      throw new Error(`"${sym}" not found. Check it is a valid PSX ticker (e.g. LUCK, OGDC, MCB).`);
    }
    if (!historical || historical.length < 30) {
      throw new Error(`Insufficient price history for ${sym}.`);
    }

    const closes  = historical.map(h => h.close).filter(v => v != null);
    const highs   = historical.map(h => h.high).filter(v => v != null);
    const lows    = historical.map(h => h.low).filter(v => v != null);
    const volumes = historical.map(h => h.volume).filter(v => v != null);
    const price   = quote.regularMarketPrice;

    const ma50    = sma(closes, 50)  ?? quote.fiftyDayAverage    ?? null;
    const ma100   = sma(closes, 100) ?? null;
    const ma200   = sma(closes, 200) ?? quote.twoHundredDayAverage ?? null;
    const rsiVal  = rsi(closes, 14);
    const ema13   = ema(closes, 13) ?? price;

    const pH  = highs.at(-2)  ?? highs.at(-1);
    const pL  = lows.at(-2)   ?? lows.at(-1);
    const pC  = closes.at(-2) ?? closes.at(-1);
    const PP  = (pH + pL + pC) / 3;
    const S1  = 2 * PP - pH;
    const S2  = PP - (pH - pL);
    const S3  = pL - 2 * (pH - pL);
    const R1  = 2 * PP - pL;
    const R2  = PP + (pH - pL);
    const R3  = pH + 2 * (PP - pL);

    const bullPow   = (highs.at(-1) ?? price) - ema13;
    const bearPow   = (lows.at(-1)  ?? price) - ema13;
    const recentVol = avgOf(volumes.slice(-10));
    const priorVol  = avgOf(volumes.slice(-30, -10));
    const volRatio  = priorVol > 0 ? recentVol / priorVol : 1;
    const volTrend  = volRatio > 1.1 ? "Rising" : volRatio < 0.9 ? "Declining" : "Stable";
    const fearScore = Math.min(100, Math.round(annualizedVolatility(closes, 20) * 100));

    const pe        = quote.trailingPE;
    const fwdPE     = quote.forwardPE;
    const eps       = quote.epsTrailingTwelveMonths;
    const fwdEps    = quote.epsForward;
    const bookVal   = quote.bookValue;
    const p2b       = quote.priceToBook;
    const annualDiv = quote.trailingAnnualDividendRate ?? quote.dividendRate ?? 0;
    const divYield  = quote.dividendYield != null ? (quote.dividendYield * 100).toFixed(2) : null;
    const w52H      = quote.fiftyTwoWeekHigh;
    const w52L      = quote.fiftyTwoWeekLow;
    const benchPE   = SECTOR_PE[quote.sector] ?? 12;
    const w52Avg    = w52H && w52L ? (w52H + w52L) / 2 : null;
    const pctFrom52H = w52H ? (price - w52H) / w52H * 100 : null;
    const pctFrom52L = w52L ? (price - w52L) / w52L * 100 : null;

    const items = [
      { id:1,  val:"Visit PSX website for latest board/director announcements", ok:true, note:"Marked positive by default — verify latest CEO commentary at psx.com.pk" },
      { id:2,  val:bookVal!=null?`Book value: Rs ${fmt(bookVal)} | P/B: ${fmt(p2b)}x`:"Not available", ok:bookVal!=null&&p2b!=null&&p2b<3, note:p2b==null?"Check PSX annual report":p2b<1?"Below book value — undervalued":p2b<2?"Modest premium":p2b<3?"Moderate premium":"High premium to book" },
      { id:3,  val:"Requires latest PSX balance sheet", ok:false, note:"Retained earnings not on Yahoo Finance. Check psx.com.pk financial statements." },
      { id:4,  val:eps!=null?`EPS (TTM): Rs ${fmt(eps)} | Forward: ${fwdEps!=null?"Rs "+fmt(fwdEps):"N/A"}`:"EPS not available", ok:eps!=null&&eps>0&&(fwdEps==null||fwdEps>=eps*0.9), note:eps==null?"Check annual report":eps<=0?"Company reporting losses":fwdEps>eps?"EPS growth expected":fwdEps<eps*0.9?"EPS likely to decline":"Stable earnings" },
      { id:5,  val:eps!=null?`EPS proxy: Rs ${fmt(eps)} (TTM)`:"Requires income statement", ok:eps!=null&&eps>0, note:"Net profit requires PSX reports. EPS used as proxy." },
      { id:6,  val:"Requires PSX cashflow statement", ok:false, note:"Not available via Yahoo Finance. Check psx.com.pk quarterly reports." },
      { id:7,  val:pe!=null?`P/E: ${fmt(pe,1)}x | Sector avg: ${benchPE}x | Fwd P/E: ${fwdPE!=null?fmt(fwdPE,1)+"x":"N/A"}`:"P/E not available", ok:pe!=null&&pe>0&&pe<=benchPE*1.25, note:pe==null||pe<=0?"Verify profitability":pe<benchPE*0.8?`Discount to sector (${benchPE}x)`:pe<=benchPE?"At or below sector":"Premium to sector" },
      { id:8,  val:"Pakistan macro: SBP policy rate, CPI, PKR", ok:true, note:"Assessed neutral. Track SBP MPC decisions and CPI prints independently." },
      { id:9,  val:`Pivot: Rs ${fmt(PP)} | H: ${fmt(pH)} L: ${fmt(pL)} C: ${fmt(pC)}`, ok:price>PP, note:price>PP?`Rs ${fmt(price)} above pivot Rs ${fmt(PP)} — bullish`:`Below pivot Rs ${fmt(PP)} — bearish` },
      { id:10, val:`S1: Rs ${fmt(S1)} | S2: Rs ${fmt(S2)} | S3: Rs ${fmt(S3)}`, ok:price>S1, note:price>S1?`Holding above S1 (Rs ${fmt(S1)})`:price>S2?`S1 broken, testing S2 at Rs ${fmt(S2)}`:`Below S2 — deep support Rs ${fmt(S3)}` },
      { id:11, val:`R1: Rs ${fmt(R1)} | R2: Rs ${fmt(R2)} | R3: Rs ${fmt(R3)}`, ok:price<R2, note:price<R1?`Upside to R1 Rs ${fmt(R1)} (+${fmt((R1/price-1)*100,1)}%)`:price<R2?`Between R1–R2`:` Near R2 — limited upside` },
      { id:12, val:ma50!=null?`MA50: Rs ${fmt(ma50)} | Price ${price>ma50?"ABOVE ▲":"BELOW ▼"}`:"Insufficient data", ok:ma50!=null&&price>ma50, note:ma50==null?"Need 50+ days":price>ma50?`${fmt((price/ma50-1)*100,1)}% above MA50 — medium-term bullish`:`${fmt((ma50/price-1)*100,1)}% below MA50 — bearish` },
      { id:13, val:ma100!=null?`MA100: Rs ${fmt(ma100)} | Price ${price>ma100?"ABOVE ▲":"BELOW ▼"}`:"Insufficient data", ok:ma100!=null&&price>ma100, note:ma100==null?"Need 100+ days":price>ma100?"Above 100-day MA — bullish":"Below 100-day MA — bearish" },
      { id:14, val:ma200!=null?`MA200: Rs ${fmt(ma200)} | Price ${price>ma200?"ABOVE ▲":"BELOW ▼"}`:"Insufficient data", ok:ma200!=null&&price>ma200, note:ma200==null?"Need 200+ days":price>ma200?"Above 200-day MA — very long-term uptrend intact":"Below 200-day MA — long-term bearish" },
      { id:15, val:`RSI(14): ${fmt(rsiVal,1)} — ${rsiVal>70?"Overbought":rsiVal<30?"Oversold":rsiVal>=50?"Neutral-Bullish":"Neutral-Bearish"}`, ok:rsiVal>=40&&rsiVal<=70, note:rsiVal>70?"Overbought — pullback risk":rsiVal<30?"Oversold — bounce opportunity":rsiVal>=50?"RSI bullish neutral":"RSI below 50 — slightly bearish" },
      { id:16, val:`Bull power: ${fmt(bullPow,3)} | Bear power: ${fmt(bearPow,3)}`, ok:bullPow>0, note:bullPow>0&&bearPow<0?"Bulls dominating — strong bullish":bullPow>0?"Bull power positive":"Bear power dominant" },
      { id:17, val:`Volatility index: ${fearScore} ${fearScore>40?"— Elevated fear":fearScore>25?"— Moderate":"— Calm"}`, ok:fearScore<=35, note:fearScore<=20?"Low vol — good entry":fearScore<=35?"Moderate — acceptable":fearScore<=55?"Elevated — widen stops":"Very high — reduce size" },
      { id:18, val:`${volTrend} | Recent: ${fmtVol(Math.round(recentVol))} | Prior: ${fmtVol(Math.round(priorVol))}`, ok:volTrend!=="Declining", note:volTrend==="Rising"?`Volume ${fmt((volRatio-1)*100,0)}% above prior avg — trend confirmed`:volTrend==="Stable"?"Volume stable":"Volume declining — weakening conviction" },
      { id:19, val:w52H&&w52L?`52-wk H: Rs ${fmt(w52H)} L: Rs ${fmt(w52L)} | Now: Rs ${fmt(price)}`:"52-week range unavailable", ok:pctFrom52L!=null&&pctFrom52L>15&&(pctFrom52H==null||pctFrom52H>-25), note:pctFrom52H!=null?`${fmt(Math.abs(pctFrom52H),1)}% from 52-wk high · ${fmt(pctFrom52L,1)}% from 52-wk low`:"Historical range unavailable" },
      { id:20, val:annualDiv>0?`Annual div: Rs ${fmt(annualDiv)} | Yield: ${divYield}%`:"No dividend data", ok:annualDiv>0&&divYield!=null&&parseFloat(divYield)>=2, note:annualDiv<=0?"Verify dividends in PSX annual reports":parseFloat(divYield)>=5?`High yield ${divYield}%`:parseFloat(divYield)>=2?`Moderate yield ${divYield}%`:`Low yield ${divYield}%` },
      { id:21, val:w52H?`Rs ${fmt(w52H)} (52-wk high) | R3: Rs ${fmt(R3)}`:`Rs ${fmt(price*1.15,2)} (est. +15%)`, ok:true, note:`Upper boundary. Break above Rs ${fmt(w52H??price*1.15)} signals new highs.` },
      { id:22, val:w52L?`Rs ${fmt(w52L)} (52-wk low) | S3: Rs ${fmt(S3)}`:`Rs ${fmt(price*0.88,2)} (est. -12%)`, ok:true, note:`Lower boundary. Stops should not breach Rs ${fmt(Math.max(w52L??0,S2))}.` },
      { id:23, val:w52Avg!=null?`Current: Rs ${fmt(price)} | 52-wk avg: Rs ${fmt(w52Avg)} | ${price<w52Avg?"below avg":"above avg"}`:`Current: Rs ${fmt(price)}`, ok:w52Avg!=null&&price<=w52Avg*1.05, note:w52Avg==null?"Insufficient data":price<w52Avg?`${fmt((1-price/w52Avg)*100,1)}% below avg — potential value entry`:price<w52Avg*1.05?"Near avg — fairly priced":`${fmt((price/w52Avg-1)*100,1)}% above avg — watch mean reversion` },
    ];

    const score = items.filter(i => i.ok).length;
    const pass  = score >= 15;

    const bullPoints = [price>(ma50??0), price>(ma100??0), price>(ma200??0), rsiVal>50, bullPow>0, price>PP, volTrend!=="Declining"].filter(Boolean).length;
    const stSig = !pass?"HOLD":bullPoints>=4?"BUY":bullPoints<=2?"SELL":"HOLD";
    const ltSig = !pass?"HOLD":(price>(ma200??0)&&(eps??0)>0)?"BUY":(eps??0)<=0?"SELL":"HOLD";

    const stTarget = stSig==="BUY"?fmt(Math.min(price*1.09,R2)):stSig==="SELL"?fmt(Math.max(price*0.92,S2)):fmt(price);
    const stStop   = stSig==="BUY"?fmt(Math.max(price*0.94,S1)):stSig==="SELL"?fmt(Math.min(price*1.05,R1)):fmt(price*0.95);
    const ltTarget = ltSig==="BUY"?fmt(price*1.25):ltSig==="SELL"?fmt(price*0.80):fmt(price*1.10);
    const ltStop   = ltSig==="BUY"?fmt(Math.max(price*0.87,ma200??price*0.87)):ltSig==="SELL"?fmt(price*1.13):fmt(price*0.90);

    const trendDesc = [ma50&&price>ma50?"MA50":null,ma100&&price>ma100?"MA100":null,ma200&&price>ma200?"MA200":null].filter(Boolean);
    const summary = `${sym} trading at Rs ${fmt(price)}, currently ${trendDesc.length?"above "+trendDesc.join(", "):"below key moving averages"}. RSI at ${fmt(rsiVal,1)} (${rsiVal>70?"overbought":rsiVal<30?"oversold":"neutral"}) with ${volTrend.toLowerCase()} volume. ${pass?`With ${score}/23 points, signal is ${stSig} (short-term) and ${ltSig} (long-term).`:`With ${score}/23 points, does not qualify for a signal (minimum 15 required).`}`;

    const risks = [rsiVal>65?"Overbought RSI — pullback risk.":null,fearScore>40?"Elevated volatility — widen stops.":null,volTrend==="Declining"?"Declining volume may signal reversal.":null,pe!=null&&pe>benchPE*1.5?`Rich valuation at ${fmt(pe,1)}x P/E.`:null,(eps??0)<0?"Company reporting losses.":null].filter(Boolean).join(" ")||"Standard market risks apply.";
    const stStrat = stSig==="BUY"?`Enter above Rs ${fmt(PP)}, target Rs ${stTarget}, stop Rs ${stStop}. Hold while above MA50 (Rs ${fmt(ma50)}).`:stSig==="SELL"?`Reduce on break below S1 (Rs ${fmt(S1)}), target Rs ${stTarget}, stop Rs ${stStop}.`:`Score ${score}/23 below threshold. Watch for MA50 crossover.`;
    const ltStrat = ltSig==="BUY"?`Accumulate on dips to MA200 (Rs ${fmt(ma200??price*0.85)}). Target Rs ${ltTarget}, stop Rs ${ltStop}.`:ltSig==="SELL"?`Avoid — price below MA200. Target Rs ${ltTarget}.`:`Hold cash until 15+ criteria met.`;

    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return res.status(200).json({
      info:{ sym, name:quote.longName||quote.shortName||sym, price:fmt(price), chg:fmt(quote.regularMarketChange), chgPct:fmt(quote.regularMarketChangePercent,2), sector:quote.sector??quote.industry??"—", vol:fmtVol(quote.regularMarketVolume) },
      items, score, pass, stSig, ltSig, stTarget, stStop, ltTarget, ltStop, stStrat, ltStrat, summary, risks,
    });

  } catch (err) {
    console.error("[analyze]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
