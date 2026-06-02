// pages/api/analyze.js
// ZERO npm dependencies — native fetch only.
// Price history : Yahoo Finance v8 chart (open endpoint)
// Fundamentals  : Yahoo Finance v7 quote (cookie + crumb authenticated)

import { yahooChart, yahooQuote } from "../../lib/fetch";
import { sma, ema, rsi, annualizedVolatility, avgOf, fmt, fmtVol, SECTOR_PE, SECTOR_BY_SYMBOL } from "../../lib/indicators";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  const { symbol } = req.query;
  if (!symbol) return res.status(400).json({ error: "symbol is required" });

  const sym = symbol.toUpperCase().replace(/\.KA$/i, "");

  try {
    // ── Step 1: Price history + fundamentals (fetched in parallel) ──────────
    let closes=[], highs=[], lows=[], volumes=[], currentPrice=null, stockName=sym;
    let priceSource = "unknown";

    const [yhChart, fundQ] = await Promise.all([
      yahooChart(sym, "2y"),
      yahooQuote(sym).catch(() => null),
    ]);

    if (yhChart) {
      priceSource = "yahoo";
      const q = yhChart.indicators.quote[0];
      closes  = (q.close  || []).filter(v => v != null);
      highs   = (q.high   || []).filter(v => v != null);
      lows    = (q.low    || []).filter(v => v != null);
      volumes = (q.volume || []).filter(v => v != null);
      currentPrice = yhChart.meta?.regularMarketPrice ?? closes.at(-1);
      stockName    = yhChart.meta?.longName || yhChart.meta?.shortName || sym;
    }

    if (closes.length < 30) {
      throw new Error(
        `Could not fetch enough price history for "${sym}" from Yahoo Finance. ` +
        `Please verify it is a valid PSX ticker (e.g. LUCK, OGDC, MCB, HBL).`
      );
    }

    if (fundQ?.longName || fundQ?.shortName) stockName = fundQ.longName || fundQ.shortName;

    // The chart close series is the canonical price. Yahoo's quote
    // regularMarketPrice is corrupt for .KA tickers (wrong scale), so we ignore
    // it and use the latest close — which is consistent with the moving
    // averages, 52-week range and the rest of the technical data.
    const price = closes.at(-1) ?? currentPrice;
    if (!price) throw new Error(`No price data available for ${sym}`);
    currentPrice = price;

    // ── Step 3: Technical indicators ─────────────────────────────────────────
    const ma50  = sma(closes, 50)  ?? fundQ?.fiftyDayAverage    ?? null;
    const ma100 = sma(closes, 100) ?? null;
    const ma200 = sma(closes, 200) ?? fundQ?.twoHundredDayAverage ?? null;
    const rsiVal = rsi(closes, 14);
    const ema13  = ema(closes, 13) ?? price;

    // Pivot (previous session)
    const pH = highs.at(-2)  ?? highs.at(-1);
    const pL = lows.at(-2)   ?? lows.at(-1);
    const pC = closes.at(-2) ?? closes.at(-1);
    const PP = (pH + pL + pC) / 3;
    const S1 = 2*PP - pH, S2 = PP - (pH-pL), S3 = pL - 2*(pH-pL);
    const R1 = 2*PP - pL, R2 = PP + (pH-pL), R3 = pH + 2*(PP-pL);

    // Elder Ray
    const bullPow = (highs.at(-1)  ?? price) - ema13;
    const bearPow = (lows.at(-1)   ?? price) - ema13;

    // Volume trend
    const recentVol = avgOf(volumes.slice(-10));
    const priorVol  = avgOf(volumes.slice(-30, -10));
    const volRatio  = priorVol > 0 ? recentVol / priorVol : 1;
    const volTrend  = volRatio > 1.1 ? "Rising" : volRatio < 0.9 ? "Declining" : "Stable";

    // Fear score
    const fearScore = Math.min(100, Math.round(annualizedVolatility(closes, 20) * 100));

    // ── Step 4: Fundamentals from Yahoo ──────────────────────────────────────
    // Per-share figures (EPS, book value, dividend rate) are scale-independent
    // and reliable. Yahoo's ratio fields (trailingPE, priceToBook, forwardPE)
    // are derived from the CORRUPT regularMarketPrice, so we recompute them
    // ourselves against the canonical close price.
    const eps       = fundQ?.epsTrailingTwelveMonths ?? null;
    let   fwdEps    = fundQ?.epsForward      ?? null;
    // Guard against Yahoo's occasionally garbage forward EPS for PSX.
    if (eps != null && fwdEps != null && (fwdEps > eps * 3 || fwdEps < eps * 0.2)) fwdEps = null;
    const bookVal   = fundQ?.bookValue       ?? null;
    const pe        = eps != null && eps > 0      ? price / eps      : null;
    const fwdPE     = fwdEps != null && fwdEps > 0 ? price / fwdEps  : null;
    const p2b       = bookVal != null && bookVal > 0 ? price / bookVal : null;
    const annualDiv = fundQ?.trailingAnnualDividendRate ?? fundQ?.dividendRate ?? 0;
    const divYield  = (annualDiv > 0 && price) ? (annualDiv / price * 100).toFixed(2) : null;
    const w52H      = fundQ?.fiftyTwoWeekHigh ?? (closes.length > 20 ? Math.max(...closes.slice(-252)) : null);
    const w52L      = fundQ?.fiftyTwoWeekLow  ?? (closes.length > 20 ? Math.min(...closes.slice(-252)) : null);
    const sector    = fundQ?.sector ?? SECTOR_BY_SYMBOL[sym] ?? (req.query.sector && req.query.sector !== "PSX" ? req.query.sector : null);
    const benchPE   = SECTOR_PE[sector] ?? 12;
    const w52Avg    = w52H && w52L ? (w52H + w52L) / 2 : null;
    const pctFrom52H = w52H ? (price - w52H) / w52H * 100 : null;
    const pctFrom52L = w52L ? (price - w52L) / w52L * 100 : null;
    const hasFund   = fundQ != null; // flag for UI notes

    // ── Step 5: 23-point checklist ───────────────────────────────────────────
    const items = [
      { id:1,  val:"Visit PSX website for latest board/director announcements",
        ok:true,
        note:"Marked positive by default — verify CEO/Director commentary at psx.com.pk" },

      { id:2,
        val: bookVal!=null ? `Book value: Rs ${fmt(bookVal)} | P/B: ${fmt(p2b)}×` : hasFund?"Not in Yahoo data":"Requires PSX balance sheet",
        ok:  bookVal!=null && p2b!=null && p2b<3,
        note:bookVal==null?`Check annual report at psx.com.pk`:p2b<1?"Below book — undervalued":p2b<2?"Modest premium":p2b<3?"Moderate premium":"High premium to book" },

      { id:3,  val:"Requires PSX quarterly/annual balance sheet",
        ok:false, note:"Retained earnings not available via Yahoo Finance. Check psx.com.pk." },

      { id:4,
        val: eps!=null ? `EPS (TTM): Rs ${fmt(eps)} | Forward: ${fwdEps!=null?"Rs "+fmt(fwdEps):"N/A"}` : hasFund?"Not in Yahoo data":"Requires annual report",
        ok:  eps!=null && eps>0 && (fwdEps==null||fwdEps>=eps*0.9),
        note:eps==null?"Check annual report":eps<=0?"Company reporting losses":fwdEps>eps?"EPS growth expected":fwdEps<eps*0.9?"EPS may decline":"Stable earnings" },

      { id:5,  val:eps!=null?`Proxy: EPS Rs ${fmt(eps)}/share (TTM)`:"Requires income statement",
        ok:eps!=null&&eps>0, note:"Net profit requires PSX reports. EPS used as proxy here." },

      { id:6,  val:"Requires PSX cashflow statement",
        ok:false, note:"Not available via Yahoo Finance. Check quarterly cashflow at psx.com.pk." },

      { id:7,
        val: pe!=null ? `P/E: ${fmt(pe,1)}× | Sector avg: ${benchPE}× | Fwd P/E: ${fwdPE!=null?fmt(fwdPE,1)+"×":"N/A"}` : hasFund?"P/E unavailable (may be loss-making)":"Requires PSX data",
        ok:  pe!=null && pe>0 && pe<=benchPE*1.25,
        note:pe==null||pe<=0?"Verify profitability":pe<benchPE*0.8?`Discount to sector (${benchPE}×)`:pe<=benchPE?"At or below sector":pe<=benchPE*1.25?"Slight premium, acceptable":"Expensive vs sector" },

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

      { id:20, val:annualDiv>0?`Annual div: Rs ${fmt(annualDiv)} | Yield: ${divYield}%`:"No dividend data — verify in PSX reports",
        ok:annualDiv>0&&divYield!=null&&parseFloat(divYield)>=2,
        note:annualDiv<=0?"Check dividend history in PSX annual reports":parseFloat(divYield)>=5?`High yield ${divYield}% — attractive income`:parseFloat(divYield)>=2?`Moderate yield ${divYield}%`:`Low yield ${divYield}%` },

      { id:21, val:w52H?`Rs ${fmt(w52H)} (52-wk high) | R3: Rs ${fmt(R3)}`:`Rs ${fmt(price*1.15,2)} (est. +15%)`,
        ok:true, note:`Upper range. A break above Rs ${fmt(w52H??price*1.15)} signals new highs.` },

      { id:22, val:w52L?`Rs ${fmt(w52L)} (52-wk low) | S3: Rs ${fmt(S3)}`:`Rs ${fmt(price*0.88,2)} (est. -12%)`,
        ok:true, note:`Lower range. Swing trade stops should hold Rs ${fmt(Math.max(w52L??0,S2))}.` },

      { id:23, val:w52Avg!=null?`Current: Rs ${fmt(price)} | 52-wk avg: Rs ${fmt(w52Avg)} | ${price<w52Avg?"below avg":"above avg"}`:`Current: Rs ${fmt(price)}`,
        ok:w52Avg!=null&&price<=w52Avg*1.05,
        note:w52Avg==null?"Insufficient data":price<w52Avg?`${fmt((1-price/w52Avg)*100,1)}% below avg — potential value`:price<w52Avg*1.05?"Near avg — fairly priced":`${fmt((price/w52Avg-1)*100,1)}% above avg` },
    ];

    // ── Step 6: Score and signals ─────────────────────────────────────────────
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
    const risks     = [rsiVal>65?"Overbought RSI.":null,fearScore>40?"Elevated volatility.":null,volTrend==="Declining"?"Declining volume.":null,pe!=null&&pe>benchPE*1.5?`Rich P/E ${fmt(pe,1)}×.`:null,(eps??1)<=0?"Reporting losses.":null].filter(Boolean).join(" ")||"Standard market risks apply.";
    const stStrat   = stSig==="BUY"?`Enter above Rs ${fmt(PP)}, target Rs ${stTarget}, stop Rs ${stStop}. Hold while above MA50 (Rs ${fmt(ma50)}).`:stSig==="SELL"?`Reduce below S1 Rs ${fmt(S1)}, target Rs ${stTarget}, stop Rs ${stStop}.`:`Score ${score}/23 below 15. Wait for MA crossover or RSI improvement.`;
    const ltStrat   = ltSig==="BUY"?`Accumulate near MA200 (Rs ${fmt(ma200??price*0.85)}). Target Rs ${ltTarget}, stop Rs ${ltStop}.`:ltSig==="SELL"?`Avoid — below MA200. Target Rs ${ltTarget}.`:`Wait for 15+ checklist criteria.`;

    // Day change is computed from the canonical close series (quote change
    // fields are on the corrupt price scale and unusable for .KA tickers).
    const prevClose = closes.at(-2) ?? null;
    const chgVal    = prevClose != null ? price - prevClose : null;
    const chgPctVal = prevClose ? (price / prevClose - 1) * 100 : null;
    const volVal    = volumes.at(-1) ?? fundQ?.averageDailyVolume3Month ?? null;

    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return res.status(200).json({
      info: {
        sym, name:stockName,
        price:fmt(price), chg:fmt(chgVal),
        chgPct:fmt(chgPctVal,2),
        sector:sector??"—", vol:fmtVol(volVal),
        dataSource:priceSource,
        hasFundamentals: hasFund,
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
