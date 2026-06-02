// lib/indicators.js — all calculations run server-side, no API key needed

export function sma(arr, period) {
  const valid = arr.filter(v => v != null);
  if (valid.length < Math.floor(period * 0.75)) return null;
  const slice = valid.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

export function ema(arr, period) {
  const valid = arr.filter(v => v != null);
  if (valid.length < period) return null;
  const k = 2 / (period + 1);
  let val = valid.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < valid.length; i++) val = valid[i] * k + val * (1 - k);
  return val;
}

export function rsi(closes, period = 14) {
  const valid = closes.filter(v => v != null);
  if (valid.length < period + 1) return 50;
  const slice = valid.slice(-(period + 1));
  const changes = slice.slice(1).map((v, i) => v - slice[i]);
  const gains = changes.map(c => Math.max(c, 0));
  const losses = changes.map(c => Math.abs(Math.min(c, 0)));
  const avgG = gains.reduce((a, b) => a + b, 0) / period;
  const avgL = losses.reduce((a, b) => a + b, 0) / period;
  if (avgL === 0) return 100;
  return 100 - 100 / (1 + avgG / avgL);
}

export function annualizedVolatility(closes, period = 20) {
  const valid = closes.filter(v => v != null).slice(-period);
  if (valid.length < 5) return 0.02;
  const returns = valid.slice(1).map((v, i) => Math.log(v / valid[i]));
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length;
  return Math.sqrt(variance * 252);
}

export function avgOf(arr) {
  const valid = arr.filter(v => v != null && v > 0);
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
}

export function fmt(n, dec = 2) {
  return n != null ? parseFloat(n.toFixed(dec)) : null;
}

export function fmtVol(vol) {
  if (!vol) return "—";
  if (vol >= 1e6) return `${(vol / 1e6).toFixed(1)}M`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(0)}K`;
  return String(vol);
}

// Sector average P/E benchmarks. Includes both Yahoo GICS sector names and the
// simpler PSX sector labels used across this app.
export const SECTOR_PE = {
  // Yahoo GICS-style
  "Basic Materials": 10, "Financial Services": 8, "Energy": 9,
  "Consumer Defensive": 15, "Consumer Cyclical": 13, "Industrials": 12,
  "Technology": 20, "Utilities": 11, "Healthcare": 18, "Communication Services": 14,
  // PSX-style (these markets trade at structurally low multiples)
  "Banking": 6, "Cement": 9, "Fertilizer": 8, "Oil & Gas": 7,
};

// Maps featured PSX tickers to a sector label (Yahoo's quote API omits sector
// for Karachi-listed instruments, so we backfill it here for a sensible P/E benchmark).
export const SECTOR_BY_SYMBOL = {
  LUCK:"Cement", OGDC:"Energy", MCB:"Banking", ENGRO:"Fertilizer",
  HBL:"Banking", PSO:"Energy", UBL:"Banking", MARI:"Energy",
  TRG:"Technology", EFERT:"Fertilizer", FFC:"Fertilizer", HUBC:"Utilities",
};
