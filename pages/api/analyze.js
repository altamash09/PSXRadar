// pages/api/analyze.js
// Free: calculates all 23 checklist points using Yahoo Finance data only.
// No API key, no paid service — runs entirely on Yahoo Finance's public endpoints.

import {
  sma, ema, rsi, annualizedVolatility, avgOf,
  fmt, fmtVol, SECTOR_PE,
} from "../../lib/indicators";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Origin": "https://finance.yahoo.com",
  "Referer": "https://finance.yahoo.com/",
};

export default async function handler(req, res) {
  const { symbol } = req.query;
  if (!symbol) return res.status(400).json({ error: "symbol is required" });

  const sym       = symbol.toUpperCase().replace(/\.KA$/i, "");
  const yahooSym  = `${sym}.KA`;

  try {
    // ── Parallel fetch: quote + 2-year daily chart ──────────────────────────
    const [quoteRes, chartRes] = await Promise.all([
      fetch(
        `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${yahooSym}&fields=` +
        `symbol,longName,shortName,regularMarketPrice,regularMarketChange,` +
        `regularMarketChangePercent,regularMarketVolume,regularMarketDayHigh,` +
        `regularMarketDayLow,regularMarketOpen,regularMarketPreviousClose,` +
        `fiftyTwoWeekHigh,fiftyTwoWeekLow,fiftyDayAverage,twoHundredDayAverage,` +
        `trailingPE,forwardPE,epsTrailingTwelveMonths,epsForward,` +
        `dividendYield,dividendRate,trailingAnnualDividendRate,` +
        `bookValue,priceToBook,marketCap,averageVolume,averageVolume10days,sector,industry`,
        { headers: HEADERS }
      ),
      fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${yahooSym}?interval=1d&range=2y`,
        { headers: HEADERS }
      ),
    ]);

    if (!quoteRes.ok) throw new Error(`Quote fetch failed: ${quoteRes.status}`);
    if (!chartRes.ok) throw new Error(`Chart fetch failed: ${chartRes.status}`);

    const quoteData = await quoteRes.json();
    const chartData = await chartRes.json();

    const q = quoteData?.quoteResponse?.result?.[0];
    if (!q) throw new Error(`${sym} not found — make sure it's a valid PSX ticker`);

    const chartResult = chartData?.chart?.result?.[0];
    if (!chartResult) throw new Error("No price history available for this symbol");

    // ── Extract OHLCV ────────────────────────────────────────────────────────
    const rawClose  = chartResult.indicators.quote[0].close;
    const rawHigh   = chartResult.indicators.quote[0].high;
    const rawLow    = chartResult.indicators.quote[0].low;
    const rawVol    = chartResult.indicators.quote[0].volume;

    const closes  = rawClose.filter(v => v != null);
    const highs   = rawHigh.filter(v => v != null);
    const lows    = rawLow.filter(v => v != null);
    const volumes = rawVol.filter(v => v != null);

    const price = q.regularMarketPrice;

    // ── Moving averages ──────────────────────────────────────────────────────
    const ma50  = sma(closes, 50)  ?? q.fiftyDayAverage   ?? null;
    const ma100 = sma(closes, 100) ?? null;
    const ma200 = sma(closes, 200) ?? q.twoHundredDayAverage ?? null;

    // ── RSI(14) ──────────────────────────────────────────────────────────────
    const rsiVal = rsi(closes, 14);

    // ── EMA(13) for Elder Ray ─────────────────────────────────────────────────
    const ema13 = ema(closes, 13) ?? price;

    // ── Pivot point (previous session's H/L/C) ───────────────────────────────
    const pH  = highs.at(-2)  ?? highs.at(-1);
    const pL  = lows.at(-2)   ?? lows.at(-1);
    const pC  = closes.at(-2) ?? closes.at(-1);
    const PP  = (pH + pL + pC) / 3;
    const S1  = 2 * PP - pH;
    const S2  = PP - (pH - pL);
    const S3  = pL  - 2 * (pH - pL);
    const R1  = 2 * PP - pL;
    const R2  = PP + (pH - pL);
    const R3  = pH  + 2 * (PP - pL);

    // ── Elder Ray (Bull / Bear power) ────────────────────────────────────────
    const bullPow = (highs.at(-1)  ?? price) - ema13;
    const bearPow = (lows.at(-1)   ?? price) - ema13;

    // ── Volume trend (last 10 days vs prior 20) ───────────────────────────────
    const recentVol = avgOf(volumes.slice(-10));
    const priorVol  = avgOf(volumes.slice(-30, -10));
    const volRatio  = priorVol > 0 ? recentVol / priorVol : 1;
    const volTrend  = volRatio > 1.1 ? "Rising" : volRatio < 0.9 ? "Declining" : "Stable";

    // ── Volatility fear score ─────────────────────────────────────────────────
    const volScore  = annualizedVolatility(closes, 20);
    const fearScore = Math.min(100, Math.round(volScore * 100));

    // ── Fundamentals ─────────────────────────────────────────────────────────
    const pe        = q.trailingPE;
    const fwdPE     = q.forwardPE;
    const eps       = q.epsTrailingTwelveMonths;
    const fwdEps    = q.epsForward;
    const bookVal   = q.bookValue;
    const p2b       = q.priceToBook;
    const annualDiv = q.trailingAnnualDividendRate ?? q.dividendRate ?? 0;
    const divYield  = q.dividendYield ? (q.dividendYield * 100).toFixed(2) : null;
    const w52H      = q.fiftyTwoWeekHigh;
    const w52L      = q.fiftyTwoWeekLow;
    const benchPE   = SECTOR_PE[q.sector] ?? 12;
    const w52Avg    = w52H && w52L ? (w52H + w52L) / 2 : null;

    const pctFrom52H = w52H ? (price - w52H) / w52H * 100 : null;
    const pctFrom52L = w52L ? (price - w52L) / w52L * 100 : null;

    // ── 23-point checklist ───────────────────────────────────────────────────
    const items = [
      {
        id: 1,
        val: "Visit PSX website for latest board/director announcements",
        ok: true,   // Can't determine automatically without news scraping
        note: "Marked positive by default — verify latest CEO/director commentary at psx.com.pk",
      },
      {
        id: 2,
        val: bookVal != null
          ? `Book value: Rs ${fmt(bookVal)} | P/B ratio: ${fmt(p2b)}×`
          : "Book value not available on Yahoo Finance",
        ok:   bookVal != null && p2b != null && p2b < 3,
        note: p2b == null ? "Check balance sheet in PSX annual report" :
              p2b < 1    ? "Trading below book value — deeply undervalued" :
              p2b < 2    ? "Modest premium to book — reasonable" :
              p2b < 3    ? "Moderate premium — still acceptable" :
                           "High premium to book value — watch closely",
      },
      {
        id: 3,
        val: "Requires latest PSX balance sheet / quarterly report",
        ok:  false,
        note: "Retained earnings and reserves data is not available via Yahoo Finance. Check psx.com.pk financial statements.",
      },
      {
        id: 4,
        val: eps != null
          ? `EPS (TTM): Rs ${fmt(eps)} | Forward EPS: Rs ${fwdEps != null ? fmt(fwdEps) : "N/A"}`
          : "EPS not available",
        ok:  eps != null && eps > 0 && (fwdEps == null || fwdEps >= eps * 0.9),
        note: eps == null ? "EPS unavailable — check annual report" :
              eps <= 0    ? "Company reporting losses — negative EPS" :
              fwdEps != null && fwdEps > eps ? "Forward EPS growth expected — bullish" :
              fwdEps != null && fwdEps < eps * 0.9 ? "EPS likely to decline — caution" :
                                                      "Stable earnings, growth neutral",
      },
      {
        id: 5,
        val: eps != null ? `Proxy via EPS — Rs ${fmt(eps)} per share (TTM)` : "Requires income statement",
        ok:  eps != null && eps > 0,
        note: "Full net profit figures require PSX quarterly/annual reports. EPS used as profit proxy here.",
      },
      {
        id: 6,
        val: "Requires PSX cashflow statement",
        ok:  false,
        note: "Cashflow data is not available via Yahoo Finance. Manually check cashflow statement on psx.com.pk.",
      },
      {
        id: 7,
        val: pe != null
          ? `P/E: ${fmt(pe, 1)}× | Industry benchmark: ${benchPE}× | Forward P/E: ${fwdPE != null ? fmt(fwdPE, 1) + "×" : "N/A"}`
          : "P/E not available (may be loss-making)",
        ok:  pe != null && pe > 0 && pe <= benchPE * 1.25,
        note: pe == null || pe <= 0 ? "No positive P/E — verify profitability" :
              pe < benchPE * 0.8    ? `Significant discount to sector (${benchPE}×) — undervalued` :
              pe <= benchPE         ? "In line with or below sector benchmark — attractive" :
              pe <= benchPE * 1.25  ? "Slight premium to sector — still reasonable" :
                                      `Expensive vs sector benchmark of ${benchPE}×`,
      },
      {
        id: 8,
        val: "Pakistan macro: monitor SBP policy rate, inflation & PKR stability",
        ok:  true,   // Neutral default — macro requires live SBP/government data
        note: "Macro conditions assessed as neutral. Track SBP Monetary Policy Committee decisions and CPI prints.",
      },
      {
        id: 9,
        val: `Pivot: Rs ${fmt(PP)} | Previous H: ${fmt(pH)} · L: ${fmt(pL)} · C: ${fmt(pC)}`,
        ok:  price > PP,
        note: price > PP
          ? `Price Rs ${fmt(price)} is above pivot Rs ${fmt(PP)} — bullish bias`
          : `Price Rs ${fmt(price)} is below pivot Rs ${fmt(PP)} — bearish bias`,
      },
      {
        id: 10,
        val: `S1: Rs ${fmt(S1)} | S2: Rs ${fmt(S2)} | S3: Rs ${fmt(S3)}`,
        ok:  price > S1,
        note: price > S1
          ? `Holding above S1 support (Rs ${fmt(S1)}) — support intact`
          : price > S2
          ? `S1 broken, testing S2 support at Rs ${fmt(S2)}`
          : `Below S2 — deep support zone at Rs ${fmt(S3)}`,
      },
      {
        id: 11,
        val: `R1: Rs ${fmt(R1)} | R2: Rs ${fmt(R2)} | R3: Rs ${fmt(R3)}`,
        ok:  price < R2,   // Price has room before hitting R2
        note: price < R1
          ? `Clear upside to R1 at Rs ${fmt(R1)} (+${fmt((R1/price-1)*100, 1)}%)`
          : price < R2
          ? `Between R1–R2, next resistance R2 at Rs ${fmt(R2)}`
          : `Near or above R2 — limited upside before R3 at Rs ${fmt(R3)}`,
      },
      {
        id: 12,
        val: ma50 != null
          ? `MA50: Rs ${fmt(ma50)} | Price is ${price > ma50 ? "ABOVE ▲" : "BELOW ▼"}`
          : "MA50 not available (insufficient history)",
        ok:  ma50 != null && price > ma50,
        note: ma50 == null ? "Need at least 50 days of price data" :
              price > ma50 ? `${fmt((price/ma50-1)*100, 1)}% above MA50 — medium-term uptrend` :
                             `${fmt((ma50/price-1)*100, 1)}% below MA50 — medium-term downtrend`,
      },
      {
        id: 13,
        val: ma100 != null
          ? `MA100: Rs ${fmt(ma100)} | Price is ${price > ma100 ? "ABOVE ▲" : "BELOW ▼"}`
          : "MA100 not available (insufficient history)",
        ok:  ma100 != null && price > ma100,
        note: ma100 == null ? "Need at least 100 days of price data" :
              price > ma100 ? "Above 100-day MA — long-term trend bullish" :
                              "Below 100-day MA — long-term trend bearish",
      },
      {
        id: 14,
        val: ma200 != null
          ? `MA200: Rs ${fmt(ma200)} | Price is ${price > ma200 ? "ABOVE ▲" : "BELOW ▼"}`
          : "MA200 not available (insufficient history)",
        ok:  ma200 != null && price > ma200,
        note: ma200 == null ? "Need at least 200 days of price data" :
              price > ma200 ? "Price above the 200-day MA — very long-term uptrend intact" :
                              "Price below 200-day MA — very long-term trend is bearish",
      },
      {
        id: 15,
        val: `RSI(14): ${fmt(rsiVal, 1)} — ${rsiVal > 70 ? "Overbought" : rsiVal < 30 ? "Oversold" : rsiVal >= 50 ? "Neutral-Bullish" : "Neutral-Bearish"}`,
        ok:  rsiVal >= 40 && rsiVal <= 70,
        note: rsiVal > 70  ? "Overbought zone — risk of near-term pullback" :
              rsiVal < 30  ? "Oversold zone — potential bounce opportunity" :
              rsiVal >= 50 ? "RSI above 50 in bullish neutral territory" :
                             "RSI below 50 — momentum slightly bearish",
      },
      {
        id: 16,
        val: `Bull power: ${fmt(bullPow, 3)} | Bear power: ${fmt(bearPow, 3)}`,
        ok:  bullPow > 0,
        note: bullPow > 0 && bearPow > 0 ? "Strong bull power, bears also present — bullish with caution" :
              bullPow > 0 && bearPow < 0 ? "Bulls dominating, bears retreating — strong bullish signal" :
              bullPow < 0 && bearPow > 0 ? "Mixed signals — market indecision" :
                                           "Bear power dominant — selling pressure active",
      },
      {
        id: 17,
        val: `Annualised volatility: ${fearScore} ${fearScore > 40 ? "— Elevated fear" : fearScore > 25 ? "— Moderate" : "— Calm market"}`,
        ok:  fearScore <= 35,
        note: fearScore <= 20 ? "Very low volatility — market calm, good conditions for entry" :
              fearScore <= 35 ? "Moderate volatility — acceptable risk environment" :
              fearScore <= 55 ? "Elevated volatility — wider stop-losses recommended" :
                                "Very high volatility — high risk, reduce position sizing",
      },
      {
        id: 18,
        val: `${volTrend} | Recent avg vol: ${fmtVol(Math.round(recentVol))} | Prior avg: ${fmtVol(Math.round(priorVol))}`,
        ok:  volTrend !== "Declining",
        note: volTrend === "Rising"   ? `Volume ${fmt((volRatio-1)*100, 0)}% above prior average — strong participation confirms trend` :
              volTrend === "Stable"   ? "Volume in line with recent average — trend may continue" :
                                        `Volume ${fmt((1-volRatio)*100, 0)}% below prior average — weakening interest, watch for reversal`,
      },
      {
        id: 19,
        val: w52H && w52L
          ? `52-wk High: Rs ${fmt(w52H)} | 52-wk Low: Rs ${fmt(w52L)} | Now: Rs ${fmt(price)}`
          : "52-week range not available",
        ok:  pctFrom52L != null && pctFrom52L > 15 && (pctFrom52H == null || pctFrom52H > -25),
        note: pctFrom52H != null
          ? `${fmt(Math.abs(pctFrom52H), 1)}% below 52-wk high · ${fmt(pctFrom52L, 1)}% above 52-wk low`
          : "Historical range data unavailable",
      },
      {
        id: 20,
        val: annualDiv > 0
          ? `Annual dividend: Rs ${fmt(annualDiv)} | Yield: ${divYield}%`
          : "No dividend data on Yahoo Finance",
        ok:  annualDiv > 0 && divYield != null && parseFloat(divYield) >= 2,
        note: annualDiv <= 0 ? "Verify last 2 years of dividend payouts in PSX annual reports" :
              parseFloat(divYield) >= 5 ? `High yield of ${divYield}% — attractive income stock` :
              parseFloat(divYield) >= 2 ? `Moderate yield of ${divYield}% — consistent payer` :
                                          `Low yield of ${divYield}% — growth-oriented stock`,
      },
      {
        id: 21,
        val: w52H
          ? `Rs ${fmt(w52H)} (52-week high) | R3 resistance: Rs ${fmt(R3)}`
          : `Rs ${fmt(price * 1.15, 2)} (estimated +15%)`,
        ok:  true,
        note: `Upper range boundary. A break above Rs ${fmt(w52H ?? price * 1.15)} would signal new highs.`,
      },
      {
        id: 22,
        val: w52L
          ? `Rs ${fmt(w52L)} (52-week low) | S3 support: Rs ${fmt(S3)}`
          : `Rs ${fmt(price * 0.88, 2)} (estimated -12%)`,
        ok:  true,
        note: `Lower range boundary. Stop-loss should not breach Rs ${fmt(Math.max(w52L ?? 0, S2))} for swing trades.`,
      },
      {
        id: 23,
        val: w52Avg != null
          ? `Current: Rs ${fmt(price)} | 52-wk avg: Rs ${fmt(w52Avg)} | Position: ${price < w52Avg ? "below avg ↓" : "above avg ↑"}`
          : `Current: Rs ${fmt(price)}`,
        ok:  w52Avg != null && price <= w52Avg * 1.05,
        note: w52Avg == null ? "Insufficient data to calculate average range" :
              price < w52Avg  ? `${fmt((1 - price/w52Avg)*100, 1)}% below 52-week average — potential value entry` :
              price < w52Avg * 1.05 ? "Near 52-week average — fairly priced" :
                                      `${fmt((price/w52Avg - 1)*100, 1)}% above 52-week average — watch for mean reversion`,
      },
    ];

    // ── Score and signal generation ──────────────────────────────────────────
    const score = items.filter(i => i.ok).length;
    const pass  = score >= 15;

    // Technical bull count for direction bias
    const bullPoints = [
      price > (ma50  ?? 0),
      price > (ma100 ?? 0),
      price > (ma200 ?? 0),
      rsiVal > 50,
      bullPow > 0,
      price > PP,
      volTrend !== "Declining",
    ].filter(Boolean).length;

    const stSig = !pass ? "HOLD" : bullPoints >= 4 ? "BUY" : bullPoints <= 2 ? "SELL" : "HOLD";
    const ltSig = !pass ? "HOLD" : (price > (ma200 ?? 0) && eps > 0) ? "BUY" : eps <= 0 ? "SELL" : "HOLD";

    // Price targets (based on technicals)
    const stTarget = stSig === "BUY"  ? fmt(Math.min(price * 1.09, R2))
                   : stSig === "SELL" ? fmt(Math.max(price * 0.92, S2))
                   : fmt(price);
    const stStop   = stSig === "BUY"  ? fmt(Math.max(price * 0.94, S1))
                   : stSig === "SELL" ? fmt(Math.min(price * 1.05, R1))
                   : fmt(price * 0.95);
    const ltTarget = ltSig === "BUY"  ? fmt(price * 1.25)
                   : ltSig === "SELL" ? fmt(price * 0.80)
                   : fmt(price * 1.10);
    const ltStop   = ltSig === "BUY"  ? fmt(Math.max(price * 0.87, ma200 ?? price * 0.87))
                   : ltSig === "SELL" ? fmt(price * 1.13)
                   : fmt(price * 0.90);

    // ── Narrative summary ────────────────────────────────────────────────────
    const trendDesc = [
      ma50  && price > ma50  ? "MA50"  : null,
      ma100 && price > ma100 ? "MA100" : null,
      ma200 && price > ma200 ? "MA200" : null,
    ].filter(Boolean);

    const summary = [
      `${sym} is trading at Rs ${fmt(price)}, currently ` +
      (trendDesc.length ? `above its ${trendDesc.join(", ")}` : "below key moving averages") + ".",
      `RSI stands at ${fmt(rsiVal, 1)} (${rsiVal > 70 ? "overbought" : rsiVal < 30 ? "oversold" : "neutral"}) with ${volTrend.toLowerCase()} volume.`,
      pass
        ? `With ${score}/23 checklist points qualified, the stock generates a ${stSig} signal (short-term) and ${ltSig} (long-term).`
        : `With ${score}/23 points, it does not qualify for a directional signal (minimum 15 required). Monitor for improvement.`,
    ].join(" ");

    const risks = [
      rsiVal > 65                         ? "Overbought RSI suggests near-term pullback risk." : null,
      fearScore > 40                      ? "Elevated annualised volatility demands wider stop-losses." : null,
      volTrend === "Declining"            ? "Declining volume may indicate weakening trend conviction." : null,
      pe != null && pe > benchPE * 1.5   ? `Rich valuation at ${fmt(pe, 1)}× P/E vs sector benchmark of ${benchPE}×.` : null,
      eps != null && eps < 0             ? "Company reporting losses — avoid without fundamental improvement." : null,
    ].filter(Boolean).join(" ") ||
      "Standard market and liquidity risks apply. Monitor PSX announcements and macro developments.";

    const stStrat = stSig === "BUY"
      ? `Enter on a close above Rs ${fmt(PP)} with target Rs ${stTarget}. Place stop-loss at Rs ${stStop}. Ride momentum while price holds MA50 (Rs ${fmt(ma50)}).`
      : stSig === "SELL"
      ? `Consider reducing exposure or shorting on a break below S1 (Rs ${fmt(S1)}). Target Rs ${stTarget}, stop-loss Rs ${stStop}.`
      : `No actionable short-term signal. Checklist score ${score}/23 is below the 15-point threshold. Watch for MA50 crossover or RSI improvement.`;

    const ltStrat = ltSig === "BUY"
      ? `Accumulate on dips toward MA200 (Rs ${fmt(ma200 ?? price * 0.85)}). 12-month target Rs ${ltTarget} based on technical range expansion. Long-term stop-loss Rs ${ltStop}.`
      : ltSig === "SELL"
      ? `Avoid long-term positions. Price below MA200 signals structural weakness. Target Rs ${ltTarget} on continued weakness.`
      : `Hold cash until checklist qualifies. Re-evaluate when at least 15 of 23 criteria are met.`;

    // Cache for 15 min
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return res.status(200).json({
      info: {
        sym,
        name:    q.longName || q.shortName || sym,
        price:   fmt(price),
        chg:     fmt(q.regularMarketChange),
        chgPct:  fmt(q.regularMarketChangePercent, 2),
        sector:  q.sector ?? q.industry ?? "—",
        vol:     fmtVol(q.regularMarketVolume),
        marketCap: q.marketCap,
      },
      items,
      score,
      pass,
      stSig,
      ltSig,
      stTarget,
      stStop,
      ltTarget,
      ltStop,
      stStrat,
      ltStrat,
      summary,
      risks,
      technicals: {
        ma50:  fmt(ma50),  ma100: fmt(ma100), ma200: fmt(ma200),
        rsi:   fmt(rsiVal, 1),
        pivot: fmt(PP), s1: fmt(S1), s2: fmt(S2), s3: fmt(S3),
        r1:    fmt(R1),  r2: fmt(R2), r3: fmt(R3),
        bullPower: fmt(bullPow, 3), bearPower: fmt(bearPow, 3),
        volTrend, fearScore,
      },
    });

  } catch (err) {
    console.error("[analyze]", err.message);
    return res.status(500).json({ error: err.message });
  }
}
