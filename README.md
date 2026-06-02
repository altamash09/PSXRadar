# PSX Radar — KSE-100 Signal Intelligence

A free, open-source signal scanner for Pakistan Stock Exchange.
Scans any KSE-100 stock against a 23-point checklist and generates
BUY / SELL / HOLD signals for short-term and long-term horizons.

**No API key. No paid service. Completely free.**
Data sourced from Yahoo Finance's public endpoints.

---

## Deploy to Vercel (5 minutes, no setup needed)

### Step 1 — Push to GitHub

```bash
git init
git add .
git commit -m "PSX Radar — initial commit"

# Create a new repo on github.com, then:
git remote add origin https://github.com/YOUR_USERNAME/psx-radar.git
git branch -M main
git push -u origin main
```

### Step 2 — Deploy on Vercel

1. Go to https://vercel.com → **Add New Project**
2. Import your GitHub repo
3. Click **Deploy** — no environment variables needed
4. Done ✓ Live in ~60 seconds

---

## Run locally

```bash
npm install
npm run dev
# Open http://localhost:3000
```

---

## Project structure

```
psx-radar/
├── lib/
│   ├── fetch.js             # Yahoo Finance data layer (crumb auth + chart)
│   └── indicators.js        # SMA, EMA, RSI, volatility helpers (shared)
├── pages/
│   ├── _app.js
│   ├── index.jsx             # Main portal UI
│   └── api/
│       ├── movers.js         # Live KSE-100 top movers (Yahoo Finance)
│       └── analyze.js        # 23-point checklist analysis (Yahoo Finance)
├── styles/
│   └── globals.css
├── .gitignore
├── next.config.js
└── package.json
```

## What data comes from where

| Checklist item | Data source |
|---|---|
| Price, day change, volume | Yahoo Finance **v8 chart** close series |
| MA50, MA100, MA200 | Calculated from 2-year OHLCV history |
| RSI, Bull/Bear power | Calculated from price data |
| Pivot point, Support/Resistance | Calculated from previous session H/L/C |
| Volume trend | Calculated from rolling averages |
| Fear index | Annualised volatility (calculated) |
| 52-week High/Low | Yahoo Finance quote (verified against history) |
| EPS, Book value, Dividend rate | Yahoo Finance **v7 quote** (cookie + crumb auth) |
| P/E, P/B, Dividend yield | **Recomputed locally** from the canonical price |
| Director/CEO report | Manual — links to psx.com.pk |
| Retained earnings, Cashflow | Manual — requires PSX annual report |

### Data integrity notes (important)

Yahoo's public endpoints have two quirks for Karachi (`.KA`) listings that
this app explicitly works around:

1. **The v7 `quote` API requires a cookie + crumb handshake** (otherwise it
   returns `401 Unauthorized`). `lib/fetch.js` performs that handshake once and
   caches the crumb.
2. **`quote.regularMarketPrice` is corrupt for `.KA` tickers** — it sits on a
   different scale than every other field (52-week range, moving averages, the
   chart series). The app therefore treats the **chart close series** as the
   single source of truth for price and recomputes P/E, P/B and dividend yield
   from it, so all valuation ratios stay internally consistent.

Items 3 and 6 (retained earnings, cashflow) require manual review of PSX
quarterly/annual reports. The portal flags these clearly.
