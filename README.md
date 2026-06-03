# PSX Radar — KSE-100 Signal Intelligence

A free, open-source signal scanner for Pakistan Stock Exchange.
Scans any KSE-100 stock against a 23-point checklist and generates
BUY / SELL / HOLD signals for short-term and long-term horizons.

**No API key. No paid service. Completely free.**
Data sourced live from the official PSX Data Portal (dps.psx.com.pk).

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
│   ├── fetch.js             # PSX Data Portal layer (market-watch, EOD, company)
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

**Single source: the official [PSX Data Portal](https://dps.psx.com.pk)** — live,
free, no API key.

| Checklist item | Data source |
|---|---|
| Live price, day change, volume, OHLC | PSX `market-watch` (all symbols, one request) |
| MA50, MA100, MA200 | Calculated from PSX `timeseries/eod` close history |
| RSI, Bull/Bear power | Calculated from PSX price data |
| Pivot point, Support/Resistance | Calculated from the latest session H/L/C |
| Volume trend | Calculated from PSX daily volume history |
| Fear index | Annualised volatility (calculated) |
| 52-week High/Low | PSX company page (`/company/{SYM}`) |
| P/E (TTM) | PSX company page (official, standalone basis) |
| Implied EPS | Derived = price ÷ PSX P/E |
| Market cap, shares | PSX company page |
| Director report, Book value, Retained earnings, Cashflow, Dividend | Not in the live PSX feed — flagged for manual review at psx.com.pk |

### Why not Yahoo Finance?

Earlier versions used Yahoo, but its Karachi (`.KA`) feed is unreliable:
its `quote` price field is on the wrong scale and its daily-change figures are
simply wrong (e.g. it reported TRG at +7% on a day the stock actually fell 4.6%).
The app now reads directly from the exchange's own portal, so prices and changes
match the PSX exactly.

> **Note on P/E:** the PSX portal publishes a *standalone (unconsolidated)* TTM
> P/E. For diversified holding companies (e.g. LUCK) this can look high versus
> the consolidated figure; the checklist labels this clearly.

There is **no mock or sample data anywhere** — if the PSX portal is unreachable
or a ticker isn't listed, the app shows an error instead of fabricated prices.
