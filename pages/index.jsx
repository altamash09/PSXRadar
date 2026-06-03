import Head from "next/head";
import { useState, useEffect } from "react";

/* ─── 23-point checklist schema ─── */
const CHECKLIST = [
  { id:1,  label:"Director / CEO report",                     cat:"Fundamental"  },
  { id:2,  label:"Breakup value in balance sheet",            cat:"Fundamental"  },
  { id:3,  label:"Unappropriated profit / retained earnings", cat:"Fundamental"  },
  { id:4,  label:"EPS current vs previous period",            cat:"Fundamental"  },
  { id:5,  label:"Net profit current vs previous period",     cat:"Fundamental"  },
  { id:6,  label:"Closing cashflow",                          cat:"Fundamental"  },
  { id:7,  label:"P/E ratio vs industry benchmark",           cat:"Valuation"    },
  { id:8,  label:"Economic conditions",                       cat:"Macro"        },
  { id:9,  label:"Pivot point",                               cat:"Technical"    },
  { id:10, label:"Support – S1 / S2 / S3",                   cat:"Technical"    },
  { id:11, label:"Resistance – R1 / R2 / R3",                cat:"Technical"    },
  { id:12, label:"MA50 medium-term trend",                    cat:"Technical"    },
  { id:13, label:"MA100 long-term trend",                     cat:"Technical"    },
  { id:14, label:"MA200 very long-term trend",                cat:"Technical"    },
  { id:15, label:"RSI (Relative Strength Index)",             cat:"Technical"    },
  { id:16, label:"Bull / Bear power",                         cat:"Technical"    },
  { id:17, label:"Fear index overall",                        cat:"Sentiment"    },
  { id:18, label:"Trading volumes – last one month",          cat:"Sentiment"    },
  { id:19, label:"High / Low – inception to date",            cat:"Price Action" },
  { id:20, label:"Dividend payout – last 2 years",            cat:"Fundamental"  },
  { id:21, label:"Expected range – High",                     cat:"Target"       },
  { id:22, label:"Expected range – Low",                      cat:"Target"       },
  { id:23, label:"Expected range – Avg / Current rate",       cat:"Target"       },
];

const CAT_COLORS = {
  Fundamental:"#EDF0F6", Technical:"#E9F2ED", Valuation:"#F6F0E7",
  Macro:"#E9F0F4", Sentiment:"#F1ECF3", "Price Action":"#F4F1E5", Target:"#E9F2EC",
};

/* ─── Soft colour tokens ─── */
const T = {
  bg:"#F5F3EE", bgTint:"#FBFAF7", card:"#FFFFFF",
  border:"rgba(60,55,48,0.09)", hair:"rgba(60,55,48,0.055)",
  text:"#34302A", muted:"#817A70", light:"#B1AA9F",
  accent:"#5E927A", accentSoft:"#EAF2EC",
  buy:"#4F9277",  buyBg:"#EDF5F0",  buyBd:"#D2E7DB",
  sell:"#C57E72", sellBg:"#F8EFEC", sellBd:"#EED9D2",
  hold:"#BF9858", holdBg:"#F7F1E6", holdBd:"#EADFC8",
  nav:"#3B473F", navTxt:"#F3F1EA",
  shadow:"0 1px 2px rgba(60,55,48,0.04), 0 10px 30px rgba(60,55,48,0.055)",
  shadowSoft:"0 1px 2px rgba(60,55,48,0.035), 0 4px 14px rgba(60,55,48,0.045)",
};

/* ─── Signal badge ─── */
function Badge({ sig, lg }) {
  const M = {
    BUY:  { bg:T.buyBg,  tc:T.buy,  bd:T.buyBd,  i:"▲" },
    SELL: { bg:T.sellBg, tc:T.sell, bd:T.sellBd, i:"▼" },
    HOLD: { bg:T.holdBg, tc:T.hold, bd:T.holdBd, i:"●" },
  };
  const s = M[sig] ?? M.HOLD;
  return (
    <span style={{
      display:"inline-flex", alignItems:"center", gap:4,
      padding: lg ? "5px 14px" : "2px 8px",
      borderRadius:6, border:`1px solid ${s.bd}`,
      background:s.bg, color:s.tc,
      fontSize: lg ? 13 : 11, fontWeight:700, letterSpacing:"0.07em",
    }}>{s.i} {sig}</span>
  );
}

/* ─── Circular score gauge ─── */
function ScoreRing({ score, total = 23, color, size = 96 }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, score / total));
  return (
    <div style={{ position:"relative", width:size, height:size, flexShrink:0 }}>
      <svg width={size} height={size} style={{ transform:"rotate(-90deg)" }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(60,55,48,0.10)" strokeWidth="6" />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="6"
          strokeLinecap="round" strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition:"stroke-dashoffset .9s cubic-bezier(.22,.61,.36,1)" }} />
      </svg>
      <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center" }}>
        <span style={{ fontSize:size*0.3, fontWeight:700, color:T.text, lineHeight:1 }}>{score}</span>
        <span style={{ fontSize:size*0.12, color:T.light, marginTop:2 }}>of {total}</span>
      </div>
    </div>
  );
}

/* ─── Brand mark ─── */
function Mark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <circle cx="16" cy="16" r="13.5" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" />
      <circle cx="16" cy="16" r="8" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.2" />
      <path d="M16 16 L25 8.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.4" fill={T.accent} />
    </svg>
  );
}

/* ─── Skeleton card ─── */
function Skeleton() {
  return (
    <div style={{ background:T.card, borderRadius:16, padding:18, border:`1px solid ${T.border}`, boxShadow:T.shadowSoft }}>
      {[38,65,45,28,80].map((w,i) => (
        <div key={i} style={{
          background:T.bg, borderRadius:5, marginBottom:i===2?14:8,
          height:i===2?20:11, width:`${w}%`, animation:"shim 1.5s ease infinite",
        }}/>
      ))}
    </div>
  );
}

/* ─── Stock card ─── */
function StockCard({ s, onAnalyze }) {
  const up = parseFloat(s.changePercent) >= 0;
  const [hov, setHov] = useState(false);
  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background:T.card, borderRadius:16, padding:"18px 18px 14px",
        border:`1px solid ${T.border}`,
        boxShadow: hov ? "0 10px 30px rgba(60,55,48,0.10)" : T.shadowSoft,
        transform: hov ? "translateY(-3px)" : "none",
        transition:"transform .22s cubic-bezier(.22,.61,.36,1), box-shadow .22s ease",
      }}
    >
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:10 }}>
        <div>
          <div style={{ fontSize:18, fontWeight:700, color:T.text, letterSpacing:"-0.02em" }}>{s.symbol}</div>
          <div style={{ fontSize:11, color:T.muted, marginTop:2, lineHeight:1.3 }}>{s.name}</div>
        </div>
        <span style={{
          fontSize:9, padding:"3px 7px", borderRadius:4, letterSpacing:".04em",
          background:T.bg, color:T.muted, border:`0.5px solid ${T.border}`, fontWeight:500,
        }}>{s.sector || "PSX"}</span>
      </div>
      <div style={{ fontSize:20, fontWeight:600, color:T.text, letterSpacing:"-0.025em", marginBottom:4 }}>
        Rs {s.currentPrice}
      </div>
      <div style={{ fontSize:12, fontWeight:600, color: up ? T.buy : T.sell, marginBottom:3 }}>
        {up ? "▲" : "▼"} {s.change} ({Math.abs(parseFloat(s.changePercent)||0).toFixed(2)}%)
      </div>
      <div style={{ fontSize:10, color:T.light, marginBottom:14 }}>Vol: {s.volume || "—"}</div>
      <button onClick={() => onAnalyze(s)} className="btn-dark" style={{
        width:"100%", padding:"8px", borderRadius:8, border:"none",
        background:T.nav, color:T.navTxt, cursor:"pointer",
        fontSize:12, fontWeight:500, fontFamily:"inherit", transition:"opacity .18s",
      }}>Deep Analyze →</button>
    </div>
  );
}

/* ─── Analysis page ─── */
function AnalysisPage({ ticker, analysis, loading, error, onRetry }) {
  if (loading) return (
    <div style={{ textAlign:"center", padding:"88px 20px" }}>
      <div style={{
        width:44, height:44, margin:"0 auto 22px",
        border:`3px solid ${T.border}`, borderTopColor:T.text,
        borderRadius:"50%", animation:"spin 0.9s linear infinite",
      }}/>
      <div style={{ fontFamily:"'Playfair Display',serif", fontSize:20, color:T.text, marginBottom:8 }}>
        Scanning {ticker?.symbol}
      </div>
      <div style={{ fontSize:13, color:T.muted }}>
        Fetching live data from the PSX Data Portal · Computing 23-point checklist…
      </div>
    </div>
  );

  if (error) return (
    <div style={{ textAlign:"center", padding:"80px 20px" }}>
      <div style={{ fontSize:32, marginBottom:16 }}>⚠</div>
      <div style={{ fontFamily:"'Playfair Display',serif", fontSize:18, color:T.text, marginBottom:10 }}>
        Analysis failed for {ticker?.symbol}
      </div>
      <div style={{
        maxWidth:480, margin:"0 auto 24px",
        padding:"12px 18px", background:T.sellBg,
        border:`1px solid ${T.sellBd}`, borderRadius:8,
        fontSize:13, color:T.sell, lineHeight:1.6,
      }}>
        {error}
      </div>
      <div style={{ fontSize:12, color:T.muted, marginBottom:20, maxWidth:420, margin:"0 auto 20px", lineHeight:1.7 }}>
        This usually means the ticker isn&apos;t listed on the PSX, or there&apos;s a
        temporary data issue. Check the symbol and try again.
      </div>
      <button onClick={onRetry} style={{
        padding:"10px 24px", borderRadius:8, border:"none",
        background:T.nav, color:T.navTxt, cursor:"pointer",
        fontSize:13, fontWeight:500, fontFamily:"inherit",
      }}>Retry →</button>
    </div>
  );

  if (!analysis) return (
    <div style={{ textAlign:"center", padding:80, color:T.muted, fontSize:14 }}>
      No data returned — please try again.
    </div>
  );

  const { info, items=[], score=0, pass=false,
    stSig="HOLD", ltSig="HOLD", stStrat="", ltStrat="",
    stTarget=0, stStop=0, ltTarget=0, ltStop=0,
    summary="", risks="" } = analysis;

  const pct = (score / 23) * 100;
  const barColor = pass ? T.buy : pct > 52 ? T.hold : T.sell;

  return (
    <div>
      {/* Stock header */}
      <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, padding:"22px 24px", border:`0.5px solid ${T.border}`, marginBottom:18 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:12, marginBottom:18 }}>
          <div>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:5 }}>
              <h1 style={{ fontFamily:"'Playfair Display',serif", fontSize:26, margin:0, color:T.text, letterSpacing:"-0.02em" }}>
                {info?.sym || ticker?.symbol}
              </h1>
              {info?.sector && (
                <span style={{ fontSize:10, padding:"2px 8px", borderRadius:4, fontWeight:500, background:T.bg, color:T.muted, border:`0.5px solid ${T.border}` }}>
                  {info.sector}
                </span>
              )}
            </div>
            <div style={{ fontSize:14, color:T.muted }}>{info?.name || ticker?.name}</div>
          </div>
          <div style={{ textAlign:"right" }}>
            <div style={{ fontSize:26, fontWeight:700, color:T.text, letterSpacing:"-0.03em" }}>
              Rs {info?.price || ticker?.currentPrice}
            </div>
            <div style={{ fontSize:13, fontWeight:600, color: parseFloat(info?.chgPct||0) >= 0 ? T.buy : T.sell }}>
              {parseFloat(info?.chgPct||0) >= 0 ? "▲" : "▼"} {info?.chg || ticker?.change} ({Math.abs(parseFloat(info?.chgPct||0)).toFixed(2)}%)
            </div>
          </div>
        </div>
        {/* Score */}
        <div style={{ background:T.bg, borderRadius:10, padding:"16px 18px", display:"flex", alignItems:"center", gap:18 }}>
          <ScoreRing score={score} total={23} color={barColor} size={92} />
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8, marginBottom:9 }}>
              <span style={{ fontSize:12, fontWeight:600, color:T.text, letterSpacing:".02em" }}>Checklist score</span>
              <span style={{
                padding:"3px 10px", borderRadius:6, fontSize:11, fontWeight:700, letterSpacing:".02em",
                background:pass?T.buyBg:T.sellBg, color:pass?T.buy:T.sell,
                border:`1px solid ${pass?T.buyBd:T.sellBd}`,
              }}>{pass ? "✓ QUALIFIED · ≥15" : "✗ NOT QUALIFIED · <15"}</span>
            </div>
            <div style={{ background:T.hair, borderRadius:99, height:7, overflow:"hidden" }}>
              <div style={{ height:"100%", borderRadius:99, width:`${pct}%`, background:barColor, transition:"width .9s cubic-bezier(.22,.61,.36,1)" }}/>
            </div>
            <div style={{ fontSize:11, color:T.light, marginTop:7, lineHeight:1.5 }}>
              A minimum of 15 / 23 criteria must be met to generate a BUY or SELL signal.
            </div>
          </div>
        </div>
      </div>

      {/* Two-column layout */}
      <div className="analysis-grid" style={{ display:"grid", gridTemplateColumns:"clamp(260px,34%,340px) 1fr", gap:16, alignItems:"start" }}>

        {/* LEFT column */}
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>

          <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, padding:"18px 20px", border:`0.5px solid ${T.border}` }}>
            <h3 style={{ fontFamily:"'Playfair Display',serif", fontSize:15, margin:"0 0 14px", color:T.text }}>Trading signals</h3>
            <div style={{ display:"flex", gap:10 }}>
              {[["Short term", stSig, "2–4 wks"], ["Long term", ltSig, "6–12 mo"]].map(([lbl, sig, tf]) => (
                <div key={lbl} style={{ flex:1, padding:"12px", borderRadius:8, background:T.bg, textAlign:"center" }}>
                  <div style={{ fontSize:10, color:T.muted, marginBottom:6, letterSpacing:".07em", textTransform:"uppercase" }}>{lbl}</div>
                  <Badge sig={sig} lg />
                  <div style={{ fontSize:10, color:T.light, marginTop:6 }}>{tf}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, padding:"18px 20px", border:`0.5px solid ${T.border}` }}>
            <h3 style={{ fontFamily:"'Playfair Display',serif", fontSize:15, margin:"0 0 14px", color:T.text }}>Price targets</h3>
            {[["Short term", stTarget, stStop, "2–4 weeks"], ["Long term", ltTarget, ltStop, "6–12 months"]].map(([lbl, tgt, stp, tf], i) => (
              <div key={lbl}>
                {i > 0 && <div style={{ height:"0.5px", background:T.border, margin:"12px 0" }}/>}
                <div style={{ fontSize:10, textTransform:"uppercase", letterSpacing:".07em", color:T.muted, marginBottom:7 }}>{lbl} · {tf}</div>
                <div style={{ display:"flex", gap:8 }}>
                  <div style={{ flex:1, padding:10, borderRadius:8, background:T.buyBg, border:`1px solid ${T.buyBd}` }}>
                    <div style={{ fontSize:9, color:T.buy, fontWeight:600, marginBottom:2 }}>TARGET</div>
                    <div style={{ fontSize:17, fontWeight:700, color:T.buy }}>Rs {tgt ?? "—"}</div>
                  </div>
                  <div style={{ flex:1, padding:10, borderRadius:8, background:T.sellBg, border:`1px solid ${T.sellBd}` }}>
                    <div style={{ fontSize:9, color:T.sell, fontWeight:600, marginBottom:2 }}>STOP LOSS</div>
                    <div style={{ fontSize:17, fontWeight:700, color:T.sell }}>Rs {stp ?? "—"}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {summary && (
            <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, padding:"18px 20px", border:`0.5px solid ${T.border}` }}>
              <h3 style={{ fontFamily:"'Playfair Display',serif", fontSize:15, margin:"0 0 10px", color:T.text }}>Summary</h3>
              <p style={{ fontSize:13, lineHeight:1.75, color:T.muted, margin:0 }}>{summary}</p>
            </div>
          )}

          {(stStrat || ltStrat) && (
            <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, padding:"18px 20px", border:`0.5px solid ${T.border}` }}>
              <h3 style={{ fontFamily:"'Playfair Display',serif", fontSize:15, margin:"0 0 14px", color:T.text }}>Strategies</h3>
              {stStrat && <>
                <div style={{ fontSize:10, textTransform:"uppercase", letterSpacing:".07em", color:T.muted, marginBottom:6 }}>Short term</div>
                <p style={{ fontSize:13, lineHeight:1.65, color:T.text, margin:"0 0 12px" }}>{stStrat}</p>
              </>}
              {ltStrat && <>
                <div style={{ height:"0.5px", background:T.border, marginBottom:12 }}/>
                <div style={{ fontSize:10, textTransform:"uppercase", letterSpacing:".07em", color:T.muted, marginBottom:6 }}>Long term</div>
                <p style={{ fontSize:13, lineHeight:1.65, color:T.text, margin:0 }}>{ltStrat}</p>
              </>}
            </div>
          )}

          {risks && (
            <div style={{ background:T.holdBg, borderRadius:12, padding:"14px 18px", border:`1px solid ${T.holdBd}` }}>
              <div style={{ fontSize:11, fontWeight:600, color:T.hold, marginBottom:5 }}>⚠ Key risks</div>
              <p style={{ fontSize:12, lineHeight:1.65, color:"#8A6A3C", margin:0 }}>{risks}</p>
            </div>
          )}
        </div>

        {/* RIGHT column — checklist */}
        <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, border:`0.5px solid ${T.border}`, overflow:"hidden" }}>
          <div style={{ padding:"14px 18px", borderBottom:`0.5px solid ${T.border}`, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <h3 style={{ fontFamily:"'Playfair Display',serif", fontSize:15, margin:0, color:T.text }}>23-point checklist</h3>
            <span style={{ fontSize:11, color:T.muted }}>{score} / 23 qualified</span>
          </div>
          <table style={{ width:"100%", borderCollapse:"collapse" }}>
            <thead>
              <tr style={{ background:T.bg }}>
                {["#","Criterion","Observed value","✓"].map((h, i) => (
                  <th key={h} style={{
                    padding:"8px 14px", fontSize:10, color:T.muted, fontWeight:500,
                    textAlign:i===3?"center":"left", letterSpacing:".05em",
                    borderBottom:`0.5px solid ${T.border}`,
                    width: i===0?28 : i===3?48 : "auto",
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CHECKLIST.map(c => {
                const it = (items||[]).find(x => x.id === c.id) || { ok:false, val:"—", note:"" };
                return (
                  <tr key={c.id} style={{ borderTop:`0.5px solid ${T.hair}`, background:it.ok?"rgba(94,146,122,0.055)":"transparent" }}>
                    <td style={{ padding:"10px 14px", fontSize:11, color:T.light, verticalAlign:"top" }}>{c.id}</td>
                    <td style={{ padding:"10px 14px", verticalAlign:"top" }}>
                      <div style={{ fontSize:12, fontWeight:500, color:T.text, lineHeight:1.3 }}>{c.label}</div>
                      <span style={{
                        display:"inline-block", marginTop:3, fontSize:9,
                        padding:"1px 6px", borderRadius:3, fontWeight:500, letterSpacing:".04em",
                        background:CAT_COLORS[c.cat]||T.bg, color:T.muted,
                      }}>{c.cat}</span>
                      {it.note && (
                        <div style={{ fontSize:10, color:T.muted, marginTop:4, fontStyle:"italic", lineHeight:1.4 }}>{it.note}</div>
                      )}
                    </td>
                    <td style={{ padding:"10px 14px", fontSize:12, color:T.muted, verticalAlign:"top", maxWidth:130 }}>
                      {it.val || "—"}
                    </td>
                    <td style={{ padding:"10px 14px", textAlign:"center", verticalAlign:"top" }}>
                      <span style={{
                        display:"inline-flex", alignItems:"center", justifyContent:"center",
                        width:22, height:22, borderRadius:"50%", fontSize:11, fontWeight:700,
                        background:it.ok?T.buyBg:T.sellBg, color:it.ok?T.buy:T.sell,
                        border:`1px solid ${it.ok?T.buyBd:T.sellBd}`,
                      }}>{it.ok ? "✓" : "✗"}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════ MAIN PAGE ═══════════════ */
export default function PSXRadar() {
  const [page,        setPage]       = useState("home");
  const [stocks,      setStocks]     = useState([]);
  const [loading,     setLoading]    = useState(true);
  const [moversErr,   setMoversErr]  = useState("");
  const [ticker,      setTicker]     = useState(null);
  const [analysis,    setAnalysis]   = useState(null);
  const [loadingA,    setLoadingA]   = useState(false);
  const [analyzeErr,  setAnalyzeErr] = useState(null);
  const [query,       setQuery]      = useState("");

  useEffect(() => { fetchMovers(); }, []);

  async function fetchMovers() {
    setLoading(true);
    setMoversErr("");
    try {
      const res  = await fetch("/api/movers");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load live data");
      if (Array.isArray(data) && data.length) {
        setStocks(data);
      } else {
        setStocks([]);
        throw new Error("Live data returned empty. Please try again shortly.");
      }
    } catch (e) {
      setStocks([]);
      setMoversErr(e.message || "Could not reach the live data source.");
    }
    setLoading(false);
  }

  async function analyze(stock) {
    setTicker(stock);
    setPage("analysis");
    setAnalysis(null);
    setAnalyzeErr(null);
    setLoadingA(true);
    try {
      const sectorQ = stock.sector && stock.sector !== "PSX" ? `&sector=${encodeURIComponent(stock.sector)}` : "";
      const res  = await fetch(`/api/analyze?symbol=${encodeURIComponent(stock.symbol)}${sectorQ}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      setAnalysis(data);
    } catch (e) {
      setAnalyzeErr(e.message);
    }
    setLoadingA(false);
  }

  async function searchStock() {
    if (!query.trim()) return;
    await analyze({
      symbol: query.trim().toUpperCase(),
      name: query.trim().toUpperCase() + " — PSX",
      currentPrice:"—", change:"—", changePercent:0, sector:"PSX", volume:"—",
    });
  }

  const dateStr = new Date().toLocaleDateString("en-PK", {
    weekday:"short", year:"numeric", month:"short", day:"numeric",
  });

  return (
    <>
      <Head>
        <title>PSX Radar — KSE-100 Signal Intelligence v2</title>
        <meta name="description" content="Scan PSX stocks against a 23-point checklist. Get free BUY, SELL & HOLD signals powered by Altamash." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div style={{
        fontFamily:"'IBM Plex Sans',sans-serif", minHeight:"100vh", color:T.text,
        background:`radial-gradient(1100px 520px at 80% -8%, rgba(94,146,122,0.07), transparent 60%), radial-gradient(900px 480px at -5% 0%, rgba(191,152,88,0.05), transparent 55%), ${T.bg}`,
      }}>

        {/* Navigation */}
        <nav style={{
          background:T.nav, color:T.navTxt, height:64,
          padding:"0 20px", display:"flex", alignItems:"center",
          justifyContent:"space-between",
          position:"sticky", top:0, zIndex:200,
          borderBottom:"1px solid rgba(255,255,255,.06)",
        }}>
          <div style={{ display:"flex", alignItems:"center", gap:14 }}>
            {page === "analysis" && (
              <button className="btn-ghost" onClick={() => { setPage("home"); setAnalysis(null); }}
                style={{ background:"rgba(255,255,255,.1)", border:"none", color:"white", padding:"7px 13px", borderRadius:7, cursor:"pointer", fontSize:12 }}>
                ← Back
              </button>
            )}
            <div style={{ display:"flex", alignItems:"center", gap:11, color:T.navTxt }}>
              <Mark size={30} />
              <div>
                <div style={{ fontFamily:"'Playfair Display',serif", fontSize:19, fontWeight:700, letterSpacing:"-0.01em", lineHeight:1.05 }}>
                  PSX Radar
                </div>
                <div style={{ fontSize:9, opacity:.42, letterSpacing:".18em", textTransform:"uppercase", marginTop:2 }}>
                  KSE-100 · Signal Intelligence
                </div>
              </div>
            </div>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:16 }}>
            <span style={{ fontSize:10, opacity:.38, letterSpacing:".04em" }}>Official PSX Data Portal · Free</span>
            <span style={{ fontSize:11, opacity:.5, paddingLeft:16, borderLeft:"1px solid rgba(255,255,255,.12)" }}>{dateStr}</span>
          </div>
        </nav>

        <main style={{ maxWidth:1180, margin:"0 auto", padding:"22px 16px 48px" }}>

          {/* ── HOME ── */}
          {page === "home" && (
            <>
              {/* Hero */}
              <div className="rise" style={{ marginBottom:26 }}>
                <div style={{ display:"inline-flex", alignItems:"center", gap:7, marginBottom:12,
                  padding:"4px 11px", borderRadius:99, background:T.accentSoft, border:`1px solid ${T.buyBd}` }}>
                  <span style={{ width:7, height:7, borderRadius:"50%", background:T.accent, boxShadow:`0 0 0 3px ${T.accentSoft}` }}/>
                  <span style={{ fontSize:11, fontWeight:600, color:T.accent, letterSpacing:".04em" }}>Live PSX data · no API key</span>
                </div>
                <h2 style={{ fontFamily:"'Playfair Display',serif", fontSize:34, color:T.text, marginBottom:8, letterSpacing:"-0.025em", lineHeight:1.1 }}>
                  KSE-100 Signal Radar
                </h2>
                <p style={{ fontSize:15, color:T.muted, maxWidth:560, lineHeight:1.6 }}>
                  Every stock is scanned against a 23-point checklist spanning fundamentals, technicals and
                  sentiment. A score of <strong style={{ color:T.text }}>15 / 23 or higher</strong> generates a
                  BUY or SELL signal — otherwise it&apos;s a HOLD.
                </p>
              </div>

              {/* Search bar */}
              <div style={{ display:"flex", gap:10, marginBottom:28, flexWrap:"wrap" }}>
                <input
                  className="field"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && searchStock()}
                  placeholder="Enter any PSX ticker  (e.g. LUCK, OGDC, MCB, ENGRO, HBL, ATRL…)"
                  style={{
                    flex:1, minWidth:220, padding:"11px 16px",
                    borderRadius:9, border:`1px solid ${T.border}`,
                    fontSize:14, background:T.card, color:T.text,
                    outline:"none", fontFamily:"inherit", transition:"border-color .18s, box-shadow .18s",
                  }}
                />
                <button className="btn-dark" onClick={searchStock} disabled={!query.trim()}
                  style={{
                    padding:"10px 22px", borderRadius:8, border:"none",
                    background:T.nav, color:T.navTxt, cursor:"pointer",
                    fontSize:14, fontWeight:500, fontFamily:"inherit",
                    transition:"opacity .18s", opacity:query.trim()?1:.4,
                  }}>Scan →</button>
                <button className="btn-ghost" onClick={fetchMovers} disabled={loading}
                  style={{
                    padding:"10px 14px", borderRadius:8, border:`0.5px solid ${T.border}`,
                    background:T.card, cursor:"pointer", fontSize:13, color:T.muted,
                    fontFamily:"inherit", transition:"background .18s",
                  }}>{loading ? "Scanning…" : "↻ Refresh"}</button>
              </div>

              {/* Top movers */}
              <div style={{ display:"flex", alignItems:"baseline", justifyContent:"space-between", gap:12, marginBottom:14 }}>
                <div style={{ fontSize:12, color:T.muted, letterSpacing:".08em", textTransform:"uppercase", fontWeight:600 }}>
                  Today&apos;s top movers
                </div>
                <span style={{ fontSize:11, color:T.light }}>
                  {loading ? "Updating…" : moversErr ? "Live feed unavailable" : `${stocks.length} stocks · sorted by % move`}
                </span>
              </div>

              {loading ? (
                <div className="stocks-grid" style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:32 }}>
                  {[...Array(8)].map((_,i) => <Skeleton key={i}/>)}
                </div>
              ) : moversErr ? (
                <div style={{
                  background:T.card, border:`1px solid ${T.sellBd}`, borderRadius:12,
                  padding:"40px 24px", marginBottom:32, textAlign:"center",
                }}>
                  <div style={{ fontSize:28, marginBottom:12 }}>⚠</div>
                  <div style={{ fontFamily:"'Playfair Display',serif", fontSize:17, color:T.text, marginBottom:8 }}>
                    Live market data is unavailable
                  </div>
                  <div style={{ fontSize:13, color:T.muted, maxWidth:440, margin:"0 auto 20px", lineHeight:1.6 }}>
                    {moversErr} No cached or sample prices are shown — only verified live data.
                  </div>
                  <button className="btn-dark" onClick={fetchMovers} style={{
                    padding:"10px 22px", borderRadius:8, border:"none",
                    background:T.nav, color:T.navTxt, cursor:"pointer",
                    fontSize:13, fontWeight:500, fontFamily:"inherit",
                  }}>↻ Try again</button>
                </div>
              ) : (
                <div className="stocks-grid" style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:32 }}>
                  {stocks.map((s,i) => (
                    <div key={i} className="rise" style={{ animationDelay:`${i*45}ms` }}>
                      <StockCard s={s} onAnalyze={analyze}/>
                    </div>
                  ))}
                </div>
              )}

              {/* Info panel */}
              <div style={{ background:T.card, borderRadius:16, boxShadow:T.shadow, padding:"18px 22px", border:`0.5px solid ${T.border}` }}>
                <h3 style={{ fontFamily:"'Playfair Display',serif", fontSize:15, marginBottom:12, color:T.text }}>
                  How PSX Radar works
                </h3>
                <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(185px,1fr))", gap:6, marginBottom:14 }}>
                  {[
                    ["Fundamental",8],["Technical",8],["Sentiment",2],["Valuation",1],
                    ["Macro",1],["Price Action",1],["Target",2]
                  ].map(([cat,pts]) => (
                    <div key={cat} style={{ display:"flex", alignItems:"center", gap:7, padding:"6px 11px", borderRadius:8, background:CAT_COLORS[cat]||T.bg, fontSize:12, color:T.muted }}>
                      <span style={{ fontWeight:600, color:T.text }}>{cat}</span>
                      <span>({pts} pt{pts>1?"s":""})</span>
                    </div>
                  ))}
                </div>
                <div style={{ padding:"10px 14px", background:T.bg, borderRadius:8, fontSize:12, color:T.muted }}>
                  <strong style={{ color:T.text }}>Signal rule:</strong> A stock must score ≥ 15 / 23 to qualify for a BUY or SELL signal.
                  Below 15 = <strong style={{ color:T.hold }}>HOLD</strong>. All data sourced live from the official PSX Data Portal — no API key, no cost.
                </div>
              </div>
            </>
          )}

          {/* ── ANALYSIS ── */}
          {page === "analysis" && (
            <div className="fade">
              <AnalysisPage
                ticker={ticker} analysis={analysis}
                loading={loadingA} error={analyzeErr}
                onRetry={() => ticker && analyze(ticker)}
              />
            </div>
          )}
        </main>

        {/* Footer */}
        <footer style={{ borderTop:`1px solid ${T.border}`, background:T.card }}>
          <div style={{ maxWidth:1180, margin:"0 auto", padding:"22px 16px", display:"flex", flexWrap:"wrap", gap:14, justifyContent:"space-between", alignItems:"center" }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, color:T.text }}>
              <Mark size={22} />
              <span style={{ fontFamily:"'Playfair Display',serif", fontSize:14, fontWeight:600 }}>PSX Radar</span>
              <span style={{ fontSize:11, color:T.light }}>· KSE-100 Signal Intelligence</span>
            </div>
            <p style={{ fontSize:11, color:T.light, maxWidth:560, lineHeight:1.6, margin:0 }}>
              For educational and informational purposes only — not financial advice. Data is sourced from public
              the official PSX Data Portal (dps.psx.com.pk) and may be delayed. Always do your own research before trading.
            </p>
          </div>
        </footer>
      </div>
    </>
  );
}
