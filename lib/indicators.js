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

// Maps featured PSX tickers to a readable sector label.
export const SECTOR_BY_SYMBOL = {
  LUCK:"Cement", OGDC:"Oil & Gas", MCB:"Banking", ENGRO:"Fertilizer",
  HBL:"Banking", PSO:"Oil & Gas", UBL:"Banking", MARI:"Oil & Gas",
  TRG:"Technology", EFERT:"Fertilizer", FFC:"Fertilizer", HUBC:"Power",
};

// PSX sectors trade at structurally low multiples. Resolve a benchmark P/E from
// any PSX/readable sector string via keyword matching (robust to exact wording).
export function benchmarkPE(sector) {
  const s = (sector || "").toUpperCase();
  if (/BANK/.test(s))                         return 7;
  if (/CEMENT/.test(s))                       return 9;
  if (/FERTILIZER|FERTILISER/.test(s))        return 8;
  if (/OIL|GAS|REFIN|ENERGY|PETROL/.test(s))  return 7;
  if (/POWER|UTILIT|ELECTRIC/.test(s))        return 8;
  if (/TECH|COMMUNICATION|SOFTWARE/.test(s))  return 15;
  if (/AUTOMOBILE|AUTO/.test(s))              return 9;
  if (/FOOD|TOBACCO|PERSONAL|CONSUMER/.test(s)) return 14;
  if (/PHARMA|HEALTH/.test(s))                return 16;
  if (/CHEMICAL/.test(s))                     return 10;
  if (/TEXTILE/.test(s))                      return 8;
  if (/INSURANCE|INVESTMENT|FINANC/.test(s))  return 8;
  return 10;
}
