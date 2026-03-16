import { useState, useEffect, useCallback } from "react";

// ─── Utility ─────────────────────────────────────────────────────────────────
function pad(n) { return String(n).padStart(2, "0"); }
function fmtTime(ts) { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function fmtDate(ts) { const d = new Date(ts); return `${d.getDate().toString().padStart(2,"0")}/${(d.getMonth()+1).toString().padStart(2,"0")}/${d.getFullYear()}`; }
function fmtDuration(minutes) { const h = Math.floor(minutes/60), m = minutes%60; return h ? `${h}h ${m}m` : `${m}m`; }
function elapsedMinutes(s, e) { return Math.ceil((e - s) / 60000); }
function newId() { return Math.random().toString(36).slice(2,10).toUpperCase(); }

function liveTicker(startTs) {
  const secs = Math.floor((Date.now() - startTs) / 1000);
  const h = Math.floor(secs/3600), m = Math.floor((secs%3600)/60), s = secs%60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function computeCharge(startTs, endTs, settings) {
  const totalMin = Math.ceil((endTs - startTs) / 60000);
  if (totalMin <= (settings.freeMinutes||0)) return { charge: 0, billable: 0, totalMin };
  let billable = totalMin - (settings.freeMinutes||0);
  const ru = settings.roundingUnit||0;
  if (ru > 0) billable = Math.ceil(billable/ru)*ru;
  const charge = Math.round(billable * (settings.ratePerHour/60) * 100) / 100;
  return { charge, billable, totalMin };
}

// ─── Storage ──────────────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  ratePerHour: 30, freeMinutes: 0, roundingUnit: 0,
  currency: "₹", venueName: "Pool Arena",
  tables: [
    { id: "t1", name: "Table 1" },
    { id: "t2", name: "Table 2" },
    { id: "t3", name: "Table 3" },
  ],
};

async function loadData(key, fallback) {
  try { const r = await window.storage.get(key); return r ? JSON.parse(r.value) : fallback; }
  catch { return fallback; }
}
async function saveData(key, val) {
  try { await window.storage.set(key, JSON.stringify(val)); } catch {}
}

// ─── CSS ──────────────────────────────────────────────────────────────────────
const css = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;700&family=Manrope:wght@400;500;600;700;800&display=swap');

  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
  :root {
    --bg: #111816;
    --felt: #1a5c2e;
    --felt-dark: #134a24;
    --felt-light: #217a3a;
    --rail: #8B5E3C;
    --rail-dark: #6b4520;
    --surface: #181e1b;
    --surface2: #1e2620;
    --border: #2a3530;
    --green: #3ddc60;
    --green-dim: #1a4a28;
    --green-glow: rgba(61,220,96,0.12);
    --amber: #f5a623;
    --amber-dim: #6b4400;
    --red: #e84040;
    --text: #e8f0ea;
    --text2: #8ba898;
    --text3: #4a6358;
    --mono: 'IBM Plex Mono', monospace;
    --sans: 'Manrope', sans-serif;
    --r: 10px;
  }

  html,body,#root { height:100%; }
  body { background:var(--bg); color:var(--text); font-family:var(--sans); overflow:hidden; }

  .app { display:flex; height:100dvh; }

  /* Sidebar */
  .sidebar {
    width:64px; flex-shrink:0;
    background:var(--surface);
    border-right:1px solid var(--border);
    display:flex; flex-direction:column; align-items:center;
    padding:16px 0; z-index:10;
  }
  .sidebar-logo {
    width:40px; height:40px; border-radius:10px;
    background:var(--green); display:flex; align-items:center; justify-content:center;
    font-size:20px; margin-bottom:20px;
  }
  .nav-icon-btn {
    width:44px; height:44px; border-radius:10px; border:none;
    background:transparent; color:var(--text3); cursor:pointer;
    display:flex; align-items:center; justify-content:center;
    font-size:20px; transition:all 0.15s; margin-bottom:6px;
    position:relative;
  }
  .nav-icon-btn:hover { background:var(--surface2); color:var(--text); }
  .nav-icon-btn.active { background:var(--green-glow); color:var(--green); }
  .nav-icon-btn .tooltip {
    display:none; position:absolute; left:54px; top:50%; transform:translateY(-50%);
    background:#000; color:#fff; font-size:11px; font-weight:700; letter-spacing:0.06em;
    padding:5px 10px; border-radius:6px; white-space:nowrap; pointer-events:none; z-index:100;
  }
  .nav-icon-btn:hover .tooltip { display:block; }
  .sidebar-clock {
    margin-top:auto;
    font-family:var(--mono); font-size:10px; color:var(--text3);
    text-align:center; letter-spacing:0.05em; line-height:1.6;
  }

  /* Main */
  .main { flex:1; display:flex; flex-direction:column; overflow:hidden; }
  .topbar {
    height:58px; padding:0 24px;
    display:flex; align-items:center; justify-content:space-between;
    border-bottom:1px solid var(--border);
    background:var(--surface); flex-shrink:0;
  }
  .topbar-left { display:flex; align-items:center; gap:12px; }
  .topbar-title { font-size:17px; font-weight:800; letter-spacing:-0.02em; }
  .venue-tag { font-size:11px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase; color:var(--text3); }
  .topbar-right { display:flex; align-items:center; gap:10px; }

  .content { flex:1; overflow-y:auto; padding:24px; }

  /* Buttons */
  .btn {
    display:inline-flex; align-items:center; justify-content:center; gap:7px;
    padding:10px 18px; border-radius:8px; border:none;
    font-family:var(--sans); font-size:13px; font-weight:700; letter-spacing:0.02em;
    cursor:pointer; transition:all 0.15s; white-space:nowrap;
  }
  .btn-green { background:var(--green); color:#000; }
  .btn-green:hover { filter:brightness(1.1); transform:translateY(-1px); box-shadow:0 4px 16px rgba(61,220,96,0.3); }
  .btn-outline { background:transparent; color:var(--text); border:1px solid var(--border); }
  .btn-outline:hover { border-color:var(--text2); background:var(--surface2); }
  .btn-ghost { background:transparent; color:var(--text2); border:1px solid var(--border); }
  .btn-ghost:hover { color:var(--text); }
  .btn-sm { padding:7px 13px; font-size:12px; }
  .btn-lg { padding:13px 26px; font-size:15px; }
  .icon-btn {
    width:36px; height:36px; border-radius:8px; border:1px solid var(--border);
    background:transparent; color:var(--text2); cursor:pointer;
    display:flex; align-items:center; justify-content:center; font-size:16px; transition:all 0.15s;
  }
  .icon-btn:hover { color:var(--text); border-color:var(--text2); }

  /* Stats strip */
  .stats-strip {
    display:flex; gap:0; margin-bottom:24px;
    background:var(--surface); border:1px solid var(--border); border-radius:var(--r);
    overflow:hidden;
  }
  .stat-item { flex:1; padding:16px 20px; }
  .stat-item+.stat-item { border-left:1px solid var(--border); }
  .stat-label { font-size:10px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:var(--text3); margin-bottom:5px; }
  .stat-val { font-family:var(--mono); font-size:22px; font-weight:700; color:var(--text); }
  .stat-val.g { color:var(--green); }
  .stat-val.a { color:var(--amber); }

  /* Floor grid */
  .floor-header { display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; }
  .floor-title { font-size:11px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:var(--text3); }
  .floor-grid {
    display:grid;
    grid-template-columns:repeat(auto-fill, minmax(210px, 1fr));
    gap:18px;
  }

  /* Pool Table Card */
  .table-card {
    border-radius:12px; overflow:hidden; cursor:pointer;
    transition:transform 0.15s, box-shadow 0.15s;
    border:2px solid var(--border);
    background:var(--surface);
  }
  .table-card:hover { transform:translateY(-3px); }
  .table-card.active { border-color:var(--green); box-shadow:0 0 28px rgba(61,220,96,0.18); }

  .table-card-label {
    background:var(--surface2); padding:10px 14px;
    display:flex; align-items:center; justify-content:space-between;
    border-bottom:1px solid var(--border);
  }
  .table-name { font-size:13px; font-weight:800; letter-spacing:0.04em; }
  .table-badge {
    font-size:10px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase;
    padding:3px 8px; border-radius:4px; display:flex; align-items:center; gap:5px;
  }
  .badge-idle { background:var(--surface); color:var(--text3); }
  .badge-active { background:var(--green-dim); color:var(--green); }

  /* The pool table felt area */
  .table-felt-area {
    padding:10px 12px;
    display:flex; align-items:center; justify-content:center;
    min-height:160px; position:relative;
    background:#0d1810;
  }
  .table-felt-area.active-felt { background:#0a1a10; }

  .pool-table-svg { width:100%; max-width:190px; display:block; }

  /* Overlay when active */
  .felt-overlay {
    position:absolute; inset:0; display:flex; flex-direction:column;
    align-items:center; justify-content:center; gap:3px;
    background:rgba(5,10,7,0.65); padding:10px;
  }
  .felt-timer { font-family:var(--mono); font-size:24px; font-weight:700; color:var(--green); letter-spacing:0.06em; }
  .felt-customer { font-size:12px; font-weight:700; color:rgba(255,255,255,0.9); text-align:center; }
  .felt-charge { font-family:var(--mono); font-size:14px; color:var(--amber); }
  .felt-started { font-size:10px; color:var(--text2); }

  /* Card footer */
  .table-card-footer {
    background:var(--surface); padding:10px 14px;
    display:flex; align-items:center; justify-content:space-between;
    border-top:1px solid var(--border);
  }
  .footer-hint { font-size:12px; font-weight:700; display:flex; align-items:center; gap:5px; }

  /* Add table card */
  .add-table-card {
    border-radius:12px; border:2px dashed var(--border);
    display:flex; flex-direction:column; align-items:center; justify-content:center;
    gap:10px; cursor:pointer; transition:all 0.15s;
    min-height:230px; color:var(--text3); background:transparent;
  }
  .add-table-card:hover { border-color:var(--text2); color:var(--text2); background:var(--surface2); }
  .add-plus { font-size:32px; width:50px; height:50px; border-radius:50%; border:2px dashed currentColor; display:flex; align-items:center; justify-content:center; transition:inherit; }
  .add-label { font-size:13px; font-weight:700; letter-spacing:0.04em; }

  /* Live dot */
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
  .live-dot { display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--green); animation:pulse 1.5s ease-in-out infinite; flex-shrink:0; }

  /* Modal */
  .backdrop {
    position:fixed; inset:0; z-index:200;
    background:rgba(0,0,0,0.78); backdrop-filter:blur(6px);
    display:flex; align-items:center; justify-content:center; padding:20px;
  }
  .modal {
    background:var(--surface); border:1px solid var(--border);
    border-radius:14px; width:100%; max-width:460px;
    box-shadow:0 24px 80px rgba(0,0,0,0.7); max-height:92dvh; overflow-y:auto;
  }
  .modal-hd {
    padding:20px 22px 18px; border-bottom:1px solid var(--border);
    display:flex; align-items:center; justify-content:space-between;
  }
  .modal-title { font-size:17px; font-weight:800; letter-spacing:-0.02em; }
  .modal-bd { padding:22px; }
  .modal-ft { padding:14px 22px; border-top:1px solid var(--border); display:flex; gap:10px; justify-content:flex-end; }

  /* Form */
  .fgrp { margin-bottom:16px; }
  .flbl { display:block; font-size:10px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:var(--text2); margin-bottom:7px; }
  .finput {
    width:100%; padding:10px 13px;
    background:var(--surface2); border:1px solid var(--border);
    border-radius:8px; color:var(--text); font-family:var(--sans); font-size:14px;
    outline:none; transition:border-color 0.15s;
  }
  .finput:focus { border-color:var(--green); }
  .frow { display:grid; grid-template-columns:1fr 1fr; gap:14px; }

  /* Payment picker */
  .pay-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
  .pay-opt {
    padding:12px 8px; border-radius:8px; border:2px solid var(--border);
    background:var(--surface2); color:var(--text2); cursor:pointer;
    font-family:var(--sans); font-size:13px; font-weight:700;
    text-align:center; transition:all 0.15s; display:flex; flex-direction:column; align-items:center; gap:4px;
  }
  .pay-opt .pay-icon { font-size:20px; }
  .pay-opt:hover { border-color:var(--text2); color:var(--text); }
  .pay-opt.sel { border-color:var(--green); color:var(--green); background:var(--green-glow); }

  /* Charge display */
  .charge-box {
    background:var(--surface2); border:1px solid var(--green-dim);
    border-radius:10px; padding:20px; margin-bottom:18px; text-align:center;
  }
  .charge-big { font-family:var(--mono); font-size:44px; font-weight:700; color:var(--green); }
  .charge-sub { font-size:12px; color:var(--text2); margin-top:4px; }
  .breakdown { margin-top:14px; border-top:1px solid var(--border); padding-top:12px; }
  .brow { display:flex; justify-content:space-between; font-size:12px; color:var(--text2); padding:3px 0; font-family:var(--mono); }

  /* Table */
  .table-wrap { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; }
  th { font-size:10px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:var(--text3); padding:10px 14px; text-align:left; border-bottom:1px solid var(--border); }
  td { padding:11px 14px; font-size:13px; border-bottom:1px solid var(--border); }
  tr:last-child td { border-bottom:none; }
  tr:hover td { background:var(--surface2); }
  .tmono { font-family:var(--mono); }
  .ta { color:var(--amber); }

  /* Tabs */
  .tabs { display:flex; gap:3px; background:var(--surface2); padding:4px; border-radius:9px; border:1px solid var(--border); width:fit-content; margin-bottom:20px; }
  .tab { padding:7px 16px; border-radius:7px; font-size:12px; font-weight:700; cursor:pointer; color:var(--text3); transition:all 0.15s; }
  .tab.active { background:var(--green); color:#000; }
  .tab:not(.active):hover { color:var(--text); }

  /* Empty */
  .empty { text-align:center; padding:60px 20px; color:var(--text3); }
  .empty-icon { font-size:48px; margin-bottom:12px; }
  .empty-msg { font-size:15px; color:var(--text2); margin-bottom:6px; font-weight:600; }

  /* Settings */
  .ssec { margin-bottom:28px; }
  .ssec-title { font-size:11px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:var(--text3); margin-bottom:14px; padding-bottom:8px; border-bottom:1px solid var(--border); }
  .lane-chip { display:inline-flex; align-items:center; gap:6px; background:var(--surface2); border:1px solid var(--border); border-radius:6px; padding:6px 11px; font-size:13px; margin:4px; }
  .chip-del { background:none; border:none; color:var(--text3); cursor:pointer; font-size:14px; }

  /* Reports */
  .report-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:14px; margin-bottom:24px; }
  .report-big { background:var(--surface); border:1px solid var(--border); border-radius:var(--r); padding:22px; text-align:center; }
  .report-big .rv { font-family:var(--mono); font-size:34px; font-weight:700; }
  .report-big .rl { font-size:10px; letter-spacing:0.12em; text-transform:uppercase; color:var(--text3); margin-top:6px; }

  /* Receipt */
  .receipt-paper { background:#fff; color:#111; border-radius:8px; padding:22px; font-family:var(--mono); max-width:300px; margin:0 auto; }
  .rp-title { text-align:center; font-size:16px; font-weight:700; }
  .rp-sub { text-align:center; font-size:11px; color:#888; margin-bottom:14px; }
  .rp-div { border:none; border-top:1px dashed #ccc; margin:10px 0; }
  .rp-row { display:flex; justify-content:space-between; font-size:12px; margin-bottom:5px; }
  .rp-total { font-size:20px; font-weight:700; text-align:center; padding-top:10px; border-top:2px solid #000; margin-top:10px; }

  /* Scrollbar */
  ::-webkit-scrollbar{width:5px;height:5px}
  ::-webkit-scrollbar-thumb{background:var(--border);border-radius:3px}

  @keyframes fadein{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  .fadein{animation:fadein 0.2s ease}

  @media(max-width:640px){
    .stats-strip{flex-wrap:wrap}
    .stat-item+.stat-item{border-left:none;border-top:1px solid var(--border)}
    .report-grid{grid-template-columns:1fr}
    .frow{grid-template-columns:1fr}
  }
`;

// ─── Ball helper ─────────────────────────────────────────────────────────────
function Ball({ cx, cy, r = 5.5, color, stripe, label }) {
  const id = `ball-${cx}-${cy}`;
  return (
    <g>
      <defs>
        <radialGradient id={`rg-${id}`} cx="35%" cy="30%" r="65%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.7"/>
          <stop offset="40%" stopColor={color} stopOpacity="1"/>
          <stop offset="100%" stopColor={color} stopOpacity="0.6"/>
        </radialGradient>
        <clipPath id={`cp-${id}`}>
          <circle cx={cx} cy={cy} r={r}/>
        </clipPath>
      </defs>
      {/* Shadow */}
      <circle cx={cx+0.8} cy={cy+1} r={r} fill="rgba(0,0,0,0.35)"/>
      {/* Base */}
      <circle cx={cx} cy={cy} r={r} fill={`url(#rg-${id})`}/>
      {/* Stripe band */}
      {stripe && (
        <rect x={cx - r} y={cy - r * 0.45} width={r * 2} height={r * 0.9}
          fill="#f5f5f5" clipPath={`url(#cp-${id})`} opacity="0.92"/>
      )}
      {/* Gloss highlight */}
      <ellipse cx={cx - r*0.25} cy={cy - r*0.3} rx={r*0.32} ry={r*0.2}
        fill="white" opacity="0.55"/>
      {/* Number dot for active balls */}
      {label && (
        <>
          <circle cx={cx} cy={cy} r={r * 0.48} fill="white" opacity="0.9"/>
          <text x={cx} y={cy + r*0.18} textAnchor="middle" fontSize={r * 0.72}
            fontFamily="sans-serif" fontWeight="700" fill={color}>{label}</text>
        </>
      )}
    </g>
  );
}

// ─── Pool Table SVG ───────────────────────────────────────────────────────────
function PoolTableSVG({ active }) {
  return (
    <svg viewBox="0 0 220 126" className="pool-table-svg" xmlns="http://www.w3.org/2000/svg">
      <defs>
        {/* Overhead spotlight for active */}
        <radialGradient id="spotlight" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor={active ? "#6aff9a" : "#3a7a50"} stopOpacity="0.18"/>
          <stop offset="100%" stopColor="transparent" stopOpacity="0"/>
        </radialGradient>
        {/* Rail wood gradient */}
        <linearGradient id="railGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a0703a"/>
          <stop offset="40%" stopColor="#7a4e22"/>
          <stop offset="100%" stopColor="#4a2e10"/>
        </linearGradient>
        {/* Felt gradient - rich baize */}
        <linearGradient id="feltGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={active ? "#1e8040" : "#155230"}/>
          <stop offset="50%" stopColor={active ? "#166633" : "#0f3d22"}/>
          <stop offset="100%" stopColor={active ? "#1a7038" : "#124428"}/>
        </linearGradient>
        {/* Felt nap sheen */}
        <linearGradient id="napSheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="white" stopOpacity="0"/>
          <stop offset="45%" stopColor="white" stopOpacity={active ? "0.06" : "0.03"}/>
          <stop offset="55%" stopColor="white" stopOpacity={active ? "0.09" : "0.04"}/>
          <stop offset="100%" stopColor="white" stopOpacity="0"/>
        </linearGradient>
        {/* Pocket gradient */}
        <radialGradient id="pocketGrad" cx="40%" cy="35%" r="60%">
          <stop offset="0%" stopColor="#2a2a2a"/>
          <stop offset="100%" stopColor="#050505"/>
        </radialGradient>
        {/* Cue stick gradient */}
        <linearGradient id="cueGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e8c888"/>
          <stop offset="50%" stopColor="#c8a050"/>
          <stop offset="100%" stopColor="#a07830"/>
        </linearGradient>
        <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="pocketShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="black" floodOpacity="0.8"/>
        </filter>
      </defs>

      {/* ── Outer table shadow ── */}
      <rect x="7" y="7" width="206" height="112" rx="16" fill="rgba(0,0,0,0.6)"/>

      {/* ── Rail — outer frame ── */}
      <rect x="1" y="1" width="206" height="112" rx="15" fill="url(#railGrad)"/>

      {/* ── Rail — inner bevel highlight ── */}
      <rect x="2" y="2" width="204" height="108" rx="14"
        fill="none" stroke="rgba(200,160,80,0.25)" strokeWidth="1.5"/>

      {/* ── Rail — cushion inner shadow line ── */}
      <rect x="12" y="9" width="184" height="90" rx="5"
        fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth="1.5"/>

      {/* ── Felt surface ── */}
      <rect x="13" y="10" width="182" height="88" rx="4" fill="url(#feltGrad)"/>

      {/* ── Felt nap sheen ── */}
      <rect x="13" y="10" width="182" height="88" rx="4" fill="url(#napSheen)"/>

      {/* ── Spotlight from overhead lamp ── */}
      <ellipse cx="104" cy="54" rx="80" ry="44" fill="url(#spotlight)"/>

      {/* ── Baulk line ── */}
      <line x1="68" y1="12" x2="68" y2="96" stroke={active?"rgba(120,220,150,0.25)":"rgba(80,150,100,0.18)"} strokeWidth="0.6"/>

      {/* ── D semi-circle ── */}
      <path d="M 68 40 A 14 14 0 0 0 68 68"
        fill="none" stroke={active?"rgba(120,220,150,0.25)":"rgba(80,150,100,0.18)"} strokeWidth="0.6"/>

      {/* ── Center spot ── */}
      <circle cx="140" cy="54" r="1.5" fill={active?"rgba(120,220,150,0.5)":"rgba(80,160,110,0.35)"}/>

      {/* ── Pink spot ── */}
      <circle cx="104" cy="54" r="1.2" fill={active?"rgba(120,220,150,0.4)":"rgba(80,160,110,0.25)"}/>

      {/* ── Black spot ── */}
      <circle cx="166" cy="54" r="1.2" fill={active?"rgba(120,220,150,0.4)":"rgba(80,160,110,0.25)"}/>

      {/* ── Corner pockets ── */}
      {[[14,11],[194,11],[14,97],[194,97]].map(([x,y],i) => (
        <g key={i} filter="url(#pocketShadow)">
          <circle cx={x} cy={y} r="7" fill="url(#pocketGrad)"/>
          <circle cx={x} cy={y} r="5.5" fill="#030504"/>
          <circle cx={x-1.5} cy={y-1.5} r="1.5" fill="rgba(255,255,255,0.07)"/>
        </g>
      ))}

      {/* ── Side pockets ── */}
      {[[104,10],[104,98]].map(([x,y],i) => (
        <g key={i} filter="url(#pocketShadow)">
          <ellipse cx={x} cy={y} rx="6.5" ry="5" fill="url(#pocketGrad)"/>
          <ellipse cx={x} cy={y} rx="5" ry="3.8" fill="#030504"/>
        </g>
      ))}

      {/* ── Rail cushion bumpers ── */}
      {/* Top cushions */}
      <rect x="22" y="9" width="75" height="4" rx="2" fill="rgba(80,180,110,0.2)"/>
      <rect x="110" y="9" width="75" height="4" rx="2" fill="rgba(80,180,110,0.2)"/>
      {/* Bottom cushions */}
      <rect x="22" y="101" width="75" height="4" rx="2" fill="rgba(80,180,110,0.2)"/>
      <rect x="110" y="101" width="75" height="4" rx="2" fill="rgba(80,180,110,0.2)"/>
      {/* Left/Right cushions */}
      <rect x="9" y="19" width="4" height="70" rx="2" fill="rgba(80,180,110,0.2)"/>
      <rect x="201" y="19" width="4" height="70" rx="2" fill="rgba(80,180,110,0.2)"/>

      {active ? (
        <>
          {/* ── Active: full triangle rack + cue ball ── */}
          {/* Cue ball */}
          <Ball cx={52} cy={54} r={6} color="#f0f0f0"/>

          {/* Triangle formation: 5-row rack */}
          {/* Row 1 (tip) */}
          <Ball cx={148} cy={54} r={5.8} color="#f5a623" label="1"/>
          {/* Row 2 */}
          <Ball cx={158} cy={48.5} r={5.8} color="#4488ff" label="2"/>
          <Ball cx={158} cy={59.5} r={5.8} color="#e84040" stripe label="3"/>
          {/* Row 3 */}
          <Ball cx={168} cy={43} r={5.8} color="#e84040" label="4"/>
          <Ball cx={168} cy={54} r={5.8} color="#1a1a1a" label="8"/>
          <Ball cx={168} cy={65} r={5.8} color="#4488ff" stripe label="5"/>
          {/* Row 4 */}
          <Ball cx={178} cy={37.5} r={5.8} color="#9b59b6" label="6"/>
          <Ball cx={178} cy={48.5} r={5.8} color="#3ddc60" stripe label="7"/>
          <Ball cx={178} cy={59.5} r={5.8} color="#f5a623" stripe label="9"/>
          <Ball cx={178} cy={70.5} r={5.8} color="#e84040" stripe label="10"/>

          {/* Cue stick — angled toward cue ball */}
          <g filter="url(#glow)">
            <line x1="14" y1="82" x2="46" y2={57} stroke="url(#cueGrad)" strokeWidth="3" strokeLinecap="round"/>
            {/* Ferrule (white tip area) */}
            <line x1="46" y1={57} x2={48.5} y2={55.5} stroke="#e8e8e8" strokeWidth="3" strokeLinecap="round"/>
            {/* Tip */}
            <circle cx={49} cy={55} r="1.8" fill="#2266cc"/>
          </g>

          {/* Motion lines for active feel */}
          <line x1="34" y1="54" x2="44" y2="54" stroke="rgba(255,255,255,0.15)" strokeWidth="1" strokeDasharray="2,2"/>
        </>
      ) : (
        <>
          {/* ── Idle: clean racked balls, desaturated / dim ── */}
          {/* Triangle outline only — "waiting" feel */}
          <polygon points="148,54 183,36 183,72"
            fill="none" stroke="rgba(80,160,110,0.12)" strokeWidth="0.8" strokeDasharray="3,2"/>

          {/* Ghost ball positions */}
          {[
            [148,54],[158,48.5],[158,59.5],
            [168,43],[168,54],[168,65],
            [178,37.5],[178,48.5],[178,59.5],[178,70.5]
          ].map(([cx,cy],i) => (
            <circle key={i} cx={cx} cy={cy} r="5.5"
              fill="rgba(30,80,50,0.6)" stroke="rgba(80,160,110,0.18)" strokeWidth="0.8"/>
          ))}

          {/* Cue ball ghost */}
          <circle cx="52" cy="54" r="6"
            fill="rgba(40,70,55,0.5)" stroke="rgba(160,200,170,0.2)" strokeWidth="0.8"/>

          {/* Cue stick — resting */}
          <line x1="22" y1="88" x2="155" y2="32"
            stroke="#7a5530" strokeWidth="2.5" strokeLinecap="round" opacity="0.4"/>
          <line x1="22" y1="88" x2="26" y2="85"
            stroke="#a07840" strokeWidth="3.5" strokeLinecap="round" opacity="0.4"/>
          <circle cx="155" cy="32" r="1.8" fill="#5566aa" opacity="0.3"/>

          {/* "Available" subtle glow dot at center */}
          <circle cx="104" cy="54" r="3"
            fill="rgba(80,200,120,0.1)" stroke="rgba(80,200,120,0.2)" strokeWidth="0.5"/>
        </>
      )}
    </svg>
  );
}

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState("dashboard");
  const [sessions, setSessions] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [modal, setModal] = useState(null);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    Promise.all([loadData("pm_sessions",[]), loadData("pm_settings", DEFAULT_SETTINGS)]).then(([s,st]) => {
      setSessions(s);
      setSettings({...DEFAULT_SETTINGS,...st});
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const t = setInterval(() => { setTick(v=>v+1); setNow(new Date()); }, 1000);
    return () => clearInterval(t);
  }, []);

  const updateSessions = useCallback((fn) => {
    setSessions(prev => { const next = fn(prev); saveData("pm_sessions", next); return next; });
  }, []);
  const updateSettings = useCallback((fn) => {
    setSettings(prev => { const next = fn(prev); saveData("pm_settings", next); return next; });
  }, []);

  const activeSessions = sessions.filter(s => !s.endTs);
  const todaySessions = sessions.filter(s => new Date(s.startTs).toDateString() === new Date().toDateString());
  const todayRevenue = todaySessions.filter(s=>s.endTs).reduce((a,s)=>a+(s.charge||0),0);
  const todayClosed = todaySessions.filter(s=>s.endTs);
  const avgMin = todayClosed.length ? Math.round(todayClosed.reduce((a,s)=>a+elapsedMinutes(s.startTs,s.endTs),0)/todayClosed.length) : 0;

  const getTableSession = (tableId) => activeSessions.find(s => s.tableId === tableId) || null;

  const handleStart = (data) => {
    updateSessions(prev => [{
      id: newId(), tableId: data.tableId, lane: data.lane,
      customerName: data.customerName || "Walk-in",
      startTs: Date.now(), endTs: null, charge: null, paymentMethod: null,
    }, ...prev]);
    setModal(null);
  };

  const handleEnd = (id, data) => {
    updateSessions(prev => prev.map(s => s.id!==id ? s : {...s, ...data}));
    setModal(null);
  };

  const handleAddTable = () => {
    const n = (settings.tables?.length||0) + 1;
    updateSettings(prev => ({...prev, tables:[...(prev.tables||[]), {id:`t${Date.now()}`, name:`Table ${n}`}]}));
  };

  if (loading) return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100dvh",background:"#111816",color:"#3ddc60",fontFamily:"monospace",fontSize:"16px"}}>
      Loading…
    </div>
  );

  return (
    <>
      <style>{css}</style>
      <div className="app">
        <aside className="sidebar">
          <div className="sidebar-logo">🎱</div>
          {[
            {id:"dashboard",icon:"🟩",label:"Floor"},
            {id:"receipts",icon:"🧾",label:"Receipts"},
            {id:"reports",icon:"📊",label:"Reports"},
            {id:"settings",icon:"⚙️",label:"Settings"},
          ].map(n=>(
            <button key={n.id} className={`nav-icon-btn ${page===n.id?"active":""}`} onClick={()=>setPage(n.id)}>
              {n.icon}<span className="tooltip">{n.label}</span>
            </button>
          ))}
          <div className="sidebar-clock">
            {pad(now.getHours())}:{pad(now.getMinutes())}<br/>{pad(now.getSeconds())}
          </div>
        </aside>

        <main className="main">
          <div className="topbar">
            <div className="topbar-left">
              <span className="venue-tag">{settings.venueName}</span>
              <div style={{width:1,height:16,background:"var(--border)"}}/>
              <span className="topbar-title">
                {{dashboard:"Floor View",receipts:"Receipts",reports:"Reports",settings:"Settings"}[page]}
              </span>
            </div>
            <div className="topbar-right">
              {activeSessions.length>0 && (
                <span style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"var(--green)",fontWeight:700}}>
                  <span className="live-dot"/>{activeSessions.length} active
                </span>
              )}
            </div>
          </div>

          <div className="content">
            {page==="dashboard" && (
              <FloorPage
                settings={settings} tick={tick}
                activeSessions={activeSessions}
                todaySessions={todaySessions} todayRevenue={todayRevenue} avgMin={avgMin}
                getTableSession={getTableSession}
                onStartTable={table=>setModal({type:"start",data:{table}})}
                onEndTable={(table,session)=>setModal({type:"end",data:{session}})}
                onAddTable={handleAddTable}
              />
            )}
            {page==="receipts" && <ReceiptsPage sessions={sessions} settings={settings} onReceipt={s=>setModal({type:"receipt",data:{session:s}})} />}
            {page==="reports" && <ReportsPage sessions={sessions} settings={settings} />}
            {page==="settings" && <SettingsPage settings={settings} updateSettings={updateSettings} />}
          </div>
        </main>

        {modal?.type==="start" && <StartModal table={modal.data.table} settings={settings} onConfirm={handleStart} onClose={()=>setModal(null)} />}
        {modal?.type==="end" && <EndModal session={modal.data.session} settings={settings} onConfirm={d=>handleEnd(modal.data.session.id,d)} onClose={()=>setModal(null)} />}
        {modal?.type==="receipt" && <ReceiptModal session={modal.data.session} settings={settings} onClose={()=>setModal(null)} />}
      </div>
    </>
  );
}

// ─── Floor Page ───────────────────────────────────────────────────────────────
function FloorPage({ settings, tick, activeSessions, todaySessions, todayRevenue, avgMin, getTableSession, onStartTable, onEndTable, onAddTable }) {
  const tables = settings.tables || [];
  return (
    <div className="fadein">
      <div className="stats-strip">
        <div className="stat-item">
          <div className="stat-label">Active Tables</div>
          <div className="stat-val g">{activeSessions.length} / {tables.length}</div>
        </div>
        <div className="stat-item">
          <div className="stat-label">Today Sessions</div>
          <div className="stat-val">{todaySessions.length}</div>
        </div>
        <div className="stat-item">
          <div className="stat-label">Avg Duration</div>
          <div className="stat-val">{fmtDuration(avgMin)}</div>
        </div>
      </div>

      <div className="floor-header">
        <div className="floor-title">🏢 Floor — {tables.length} Tables</div>
        <span style={{fontSize:11,color:"var(--text3)"}}>Tap a table to start/end</span>
      </div>

      <div className="floor-grid">
        {tables.map(table => {
          const session = getTableSession(table.id);
          return (
            <PoolTableCard
              key={table.id} table={table} session={session}
              settings={settings} tick={tick}
              onStart={()=>onStartTable(table)}
              onEnd={()=>onEndTable(table, session)}
            />
          );
        })}
        <div className="add-table-card" onClick={onAddTable}>
          <div className="add-plus">＋</div>
          <div className="add-label">Add Table</div>
        </div>
      </div>
    </div>
  );
}

// ─── Pool Table Card ──────────────────────────────────────────────────────────
function PoolTableCard({ table, session, settings, tick, onStart, onEnd }) {
  const active = !!session;
  const charge = active ? computeCharge(session.startTs, Date.now(), settings).charge : 0;

  return (
    <div className={`table-card ${active?"active":""}`} onClick={active ? onEnd : onStart}>
      <div className="table-card-label">
        <span className="table-name">{table.name}</span>
        <span className={`table-badge ${active?"badge-active":"badge-idle"}`}>
          {active ? <><span className="live-dot"/>Live</> : "Idle"}
        </span>
      </div>

      <div className={`table-felt-area ${active?"active-felt":""}`}>
        <PoolTableSVG active={active} />
        {active && (
          <div className="felt-overlay">
            <div className="felt-customer">{session.customerName}</div>
            <div className="felt-timer">{liveTicker(session.startTs)}</div>
            <div className="felt-charge">{settings.currency}{charge.toFixed(2)}</div>
            <div className="felt-started">since {fmtTime(session.startTs)}</div>
          </div>
        )}
      </div>

      <div className="table-card-footer">
        <span className="footer-hint" style={{color:active?"var(--red)":"var(--green)"}}>
          {active ? "■ Tap to End" : "▶ Tap to Start"}
        </span>
        <span style={{fontSize:10,color:"var(--text3)",fontFamily:"var(--mono)"}}>
          {settings.currency}{settings.ratePerHour}/hr
        </span>
      </div>
    </div>
  );
}

// ─── Start Modal ──────────────────────────────────────────────────────────────
function StartModal({ table, settings, onConfirm, onClose }) {
  const [name, setName] = useState("");
  return (
    <div className="backdrop" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal fadein">
        <div className="modal-hd">
          <div className="modal-title">▶ Start — {table.name}</div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-bd">
          <div className="fgrp">
            <label className="flbl">Customer Name (optional)</label>
            <input className="finput" placeholder="Walk-in" value={name} autoFocus
              onChange={e=>setName(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&onConfirm({tableId:table.id,lane:table.name,customerName:name})}/>
          </div>
          <div style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"13px 15px",fontSize:13,color:"var(--text2)"}}>
            ⏱ Timer starts immediately<br/>
            <span style={{color:"var(--green)",fontFamily:"var(--mono)"}}>
              {settings.currency}{settings.ratePerHour}/hr{settings.freeMinutes>0&&` · ${settings.freeMinutes}min free`}{settings.roundingUnit>0&&` · round ${settings.roundingUnit}min`}
            </span>
          </div>
        </div>
        <div className="modal-ft">
          <button className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green btn-lg" onClick={()=>onConfirm({tableId:table.id,lane:table.name,customerName:name})}>
            ▶ Start Session
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── End Modal ────────────────────────────────────────────────────────────────
function EndModal({ session, settings, onConfirm, onClose }) {
  const [endTs, setEndTs] = useState(Date.now());
  const [payment, setPayment] = useState("Cash");
  const [showBreak, setShowBreak] = useState(false);
  const {charge, billable, totalMin} = computeCharge(session.startTs, endTs, settings);

  const handleTime = (val) => {
    const [h,m]=val.split(":").map(Number);
    const d=new Date(); d.setHours(h,m,0,0); setEndTs(d.getTime());
  };

  return (
    <div className="backdrop" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal fadein">
        <div className="modal-hd">
          <div className="modal-title">■ End — {session.lane}</div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-bd">
          <div style={{fontSize:14,color:"var(--text2)",marginBottom:16}}>
            <strong style={{color:"var(--text)"}}>{session.customerName}</strong> · started {fmtTime(session.startTs)}
          </div>
          <div className="charge-box">
            <div className="charge-big">{settings.currency}{charge.toFixed(2)}</div>
            <div className="charge-sub">{fmtDuration(totalMin)} · {settings.currency}{settings.ratePerHour}/hr</div>
            <button style={{background:"none",border:"none",color:"var(--text3)",fontSize:11,cursor:"pointer",marginTop:8,textDecoration:"underline"}}
              onClick={()=>setShowBreak(!showBreak)}>
              {showBreak?"Hide":"Show"} breakdown
            </button>
            {showBreak && (
              <div className="breakdown">
                <div className="brow"><span>Total time</span><span>{totalMin} min</span></div>
                {settings.freeMinutes>0&&<div className="brow"><span>Free minutes</span><span>−{settings.freeMinutes}</span></div>}
                {settings.roundingUnit>0&&<div className="brow"><span>Rounded ({settings.roundingUnit}min blocks)</span><span>{billable} min</span></div>}
                <div className="brow"><span>Rate/min</span><span>{settings.currency}{(settings.ratePerHour/60).toFixed(3)}</span></div>
                <div className="brow" style={{borderTop:"1px solid var(--border)",marginTop:4,paddingTop:6,fontWeight:700,color:"var(--amber)"}}>
                  <span>Total</span><span>{settings.currency}{charge.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>
          <div className="frow" style={{marginBottom:16}}>
            <div className="fgrp" style={{margin:0}}>
              <label className="flbl">Start</label>
              <input className="finput" value={fmtTime(session.startTs)} readOnly style={{opacity:0.5}}/>
            </div>
            <div className="fgrp" style={{margin:0}}>
              <label className="flbl">End (editable)</label>
              <input className="finput" type="time" defaultValue={`${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`} onChange={e=>handleTime(e.target.value)}/>
            </div>
          </div>
          <div className="fgrp" style={{marginBottom:0}}>
            <label className="flbl">Payment Method</label>
            <div className="pay-grid">
              {[["Cash","💵"],["Card","💳"],["UPI","📲"]].map(([m,ic])=>(
                <div key={m} className={`pay-opt ${payment===m?"sel":""}`} onClick={()=>setPayment(m)}>
                  <span className="pay-icon">{ic}</span>{m}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="modal-ft">
          <button className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green btn-lg" onClick={()=>onConfirm({endTs,charge,paymentMethod:payment})}>
            ✓ Collect {settings.currency}{charge.toFixed(2)}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Receipt Modal ────────────────────────────────────────────────────────────
function ReceiptModal({ session, settings, onClose }) {
  const mins = session.endTs ? elapsedMinutes(session.startTs,session.endTs) : 0;
  const handlePrint = () => {
    const el = document.getElementById("rp-inner");
    const w = window.open("","_blank");
    w.document.write(`<html><head><title>Receipt</title><style>body{font-family:monospace;padding:20px}</style></head><body>${el.innerHTML}</body></html>`);
    w.document.close(); w.print();
  };
  return (
    <div className="backdrop" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal fadein" style={{maxWidth:360}}>
        <div className="modal-hd">
          <div className="modal-title">Receipt</div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="modal-bd">
          <div id="rp-inner" className="receipt-paper">
            <div className="rp-title">{settings.venueName}</div>
            <div className="rp-sub">Receipt #{session.id}</div>
            <hr className="rp-div"/>
            <div className="rp-row"><span>Date</span><span>{fmtDate(session.startTs)}</span></div>
            <div className="rp-row"><span>Table</span><span>{session.lane}</span></div>
            <div className="rp-row"><span>Customer</span><span>{session.customerName}</span></div>
            <hr className="rp-div"/>
            <div className="rp-row"><span>Start</span><span>{fmtTime(session.startTs)}</span></div>
            <div className="rp-row"><span>End</span><span>{fmtTime(session.endTs)}</span></div>
            <div className="rp-row"><span>Duration</span><span>{fmtDuration(mins)}</span></div>
            <div className="rp-row"><span>Rate</span><span>{settings.currency}{settings.ratePerHour}/hr</span></div>
            <div className="rp-row"><span>Payment</span><span>{session.paymentMethod}</span></div>
            <div className="rp-total">TOTAL: {settings.currency}{(session.charge||0).toFixed(2)}</div>
            <div style={{textAlign:"center",fontSize:11,color:"#999",marginTop:10}}>Thank you for visiting!</div>
          </div>
        </div>
        <div className="modal-ft">
          <button className="btn btn-outline" onClick={onClose}>Close</button>
          <button className="btn btn-green" onClick={handlePrint}>🖨️ Print</button>
        </div>
      </div>
    </div>
  );
}

// ─── Receipts Page ────────────────────────────────────────────────────────────
function ReceiptsPage({ sessions, settings, onReceipt }) {
  const [search, setSearch] = useState("");
  const closed = sessions.filter(s=>s.endTs).filter(s=>{
    if(!search) return true;
    const q=search.toLowerCase();
    return s.customerName.toLowerCase().includes(q)||s.lane.toLowerCase().includes(q)||s.id.toLowerCase().includes(q);
  });
  return (
    <div className="fadein">
      <div style={{marginBottom:16}}>
        <input className="finput" style={{maxWidth:280}} placeholder="Search name, table, ID…" value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>
      {closed.length===0 ? (
        <div className="empty"><div className="empty-icon">🧾</div><div className="empty-msg">No receipts yet</div></div>
      ) : (
        <div style={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:"var(--r)"}}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Customer</th><th>Table</th><th>Date</th><th>Start</th><th>End</th><th>Duration</th><th>Charge</th><th>Pay</th><th></th></tr></thead>
              <tbody>
                {closed.map(s=>(
                  <tr key={s.id}>
                    <td className="tmono" style={{fontSize:11,color:"var(--text3)"}}>{s.id}</td>
                    <td>{s.customerName}</td>
                    <td style={{color:"var(--text2)"}}>{s.lane}</td>
                    <td className="tmono" style={{fontSize:11}}>{fmtDate(s.startTs)}</td>
                    <td className="tmono" style={{fontSize:12}}>{fmtTime(s.startTs)}</td>
                    <td className="tmono" style={{fontSize:12}}>{fmtTime(s.endTs)}</td>
                    <td className="tmono" style={{color:"var(--text2)"}}>{fmtDuration(elapsedMinutes(s.startTs,s.endTs))}</td>
                    <td className="tmono ta">{settings.currency}{(s.charge||0).toFixed(2)}</td>
                    <td style={{fontSize:12,color:"var(--text2)"}}>{s.paymentMethod}</td>
                    <td><button className="btn btn-sm btn-ghost" onClick={()=>onReceipt(s)}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Reports Page ─────────────────────────────────────────────────────────────
function ReportsPage({ sessions, settings }) {
  const [tab, setTab] = useState("today");
  const filtered = sessions.filter(s=>{
    if(!s.endTs) return false;
    const d=new Date(s.startTs), now=new Date();
    if(tab==="today") return d.toDateString()===now.toDateString();
    if(tab==="week"){const wa=new Date(now);wa.setDate(now.getDate()-7);return d>=wa;}
    if(tab==="month") return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();
    return true;
  });
  const revenue=filtered.reduce((a,s)=>a+(s.charge||0),0);
  const avgMin=filtered.length?Math.round(filtered.reduce((a,s)=>a+elapsedMinutes(s.startTs,s.endTs),0)/filtered.length):0;
  const byDay={};
  filtered.forEach(s=>{const k=fmtDate(s.startTs);if(!byDay[k])byDay[k]={n:0,r:0};byDay[k].n++;byDay[k].r+=s.charge||0;});
  const byPay={};
  filtered.forEach(s=>{const k=s.paymentMethod||"?";if(!byPay[k])byPay[k]=0;byPay[k]+=s.charge||0;});

  const exportCSV=()=>{
    const rows=[["ID","Customer","Table","Date","Start","End","Min","Charge","Payment"]];
    filtered.forEach(s=>rows.push([s.id,s.customerName,s.lane,fmtDate(s.startTs),fmtTime(s.startTs),fmtTime(s.endTs),elapsedMinutes(s.startTs,s.endTs),(s.charge||0).toFixed(2),s.paymentMethod]));
    const a=document.createElement("a");a.href="data:text/csv;charset=utf-8,"+encodeURIComponent(rows.map(r=>r.join(",")).join("\n"));a.download=`report_${tab}.csv`;a.click();
  };

  return (
    <div className="fadein">
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20}}>
        <div className="tabs">
          {["today","week","month","all"].map(t=>(
            <div key={t} className={`tab ${tab===t?"active":""}`} onClick={()=>setTab(t)}>
              {t.charAt(0).toUpperCase()+t.slice(1)}
            </div>
          ))}
        </div>
        <button className="btn btn-outline btn-sm" onClick={exportCSV}>⬇ CSV</button>
      </div>
      <div className="report-grid">
        <div className="report-big"><div className="rv" style={{color:"var(--green)"}}>{filtered.length}</div><div className="rl">Sessions</div></div>
        <div className="report-big"><div className="rv" style={{color:"var(--amber)"}}>{settings.currency}{revenue.toFixed(2)}</div><div className="rl">Revenue</div></div>
        <div className="report-big"><div className="rv">{fmtDuration(avgMin)}</div><div className="rl">Avg Duration</div></div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
        {[["By Day",Object.entries(byDay).sort((a,b)=>b[0]>a[0]?1:-1).map(([date,d])=>(
          <tr key={date}><td className="tmono" style={{fontSize:11}}>{date}</td><td className="tmono">{d.n}</td><td className="tmono ta">{settings.currency}{d.r.toFixed(2)}</td></tr>
        )),["Date","Sessions","Revenue"]],
        ["By Payment",Object.entries(byPay).map(([m,r])=>(
          <tr key={m}><td>{m}</td><td className="tmono ta">{settings.currency}{r.toFixed(2)}</td></tr>
        )),["Method","Revenue"]]].map(([title,rows,headers])=>(
          <div key={title} style={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:"var(--r)"}}>
            <div style={{padding:"12px 16px",borderBottom:"1px solid var(--border)",fontSize:11,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:"var(--text3)"}}>{title}</div>
            <div className="table-wrap">
              {rows.length===0?<div style={{padding:20,color:"var(--text3)",fontSize:13}}>No data</div>:(
                <table>
                  <thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
                  <tbody>{rows}</tbody>
                </table>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Settings Page ────────────────────────────────────────────────────────────
function SettingsPage({ settings, updateSettings }) {
  const [local, setLocal] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [newTable, setNewTable] = useState("");
  const upd=(k,v)=>setLocal(p=>({...p,[k]:v}));
  const save=()=>{updateSettings(()=>local);setSaved(true);setTimeout(()=>setSaved(false),2000);};
  const addTable=()=>{
    if(!newTable.trim()) return;
    setLocal(p=>({...p,tables:[...(p.tables||[]),{id:`t${Date.now()}`,name:newTable.trim()}]}));
    setNewTable("");
  };
  const removeTable=(id)=>setLocal(p=>({...p,tables:p.tables.filter(t=>t.id!==id)}));

  return (
    <div className="fadein" style={{maxWidth:540}}>
      <div className="ssec">
        <div className="ssec-title">Venue</div>
        <div className="fgrp"><label className="flbl">Venue Name</label><input className="finput" value={local.venueName} onChange={e=>upd("venueName",e.target.value)}/></div>
        <div className="fgrp"><label className="flbl">Currency Symbol</label><input className="finput" value={local.currency} onChange={e=>upd("currency",e.target.value)} style={{maxWidth:80}}/></div>
      </div>
      <div className="ssec">
        <div className="ssec-title">Pricing Rules</div>
        <div className="frow">
          <div className="fgrp"><label className="flbl">Hourly Rate ({local.currency})</label><input className="finput" type="number" min="0" step="0.5" value={local.ratePerHour} onChange={e=>upd("ratePerHour",parseFloat(e.target.value)||0)}/></div>
          <div className="fgrp"><label className="flbl">Free Minutes (grace)</label><input className="finput" type="number" min="0" value={local.freeMinutes} onChange={e=>upd("freeMinutes",parseInt(e.target.value)||0)}/></div>
        </div>
        <div className="fgrp"><label className="flbl">Rounding Unit (min, 0 = off)</label><input className="finput" type="number" min="0" step="5" value={local.roundingUnit} onChange={e=>upd("roundingUnit",parseInt(e.target.value)||0)} style={{maxWidth:160}}/></div>
        <div style={{background:"var(--surface2)",border:"1px solid var(--border)",borderRadius:8,padding:"13px 15px",fontSize:13,color:"var(--text2)"}}>
          Example 145 min → <span style={{color:"var(--green)",fontFamily:"var(--mono)"}}>{local.currency}{computeCharge(0,145*60000,local).charge.toFixed(2)}</span>
        </div>
      </div>
      <div className="ssec">
        <div className="ssec-title">Pool Tables</div>
        <div style={{marginBottom:12,display:"flex",flexWrap:"wrap"}}>
          {(local.tables||[]).map(t=>(
            <span key={t.id} className="lane-chip">{t.name}<button className="chip-del" onClick={()=>removeTable(t.id)}>✕</button></span>
          ))}
        </div>
        <div style={{display:"flex",gap:8}}>
          <input className="finput" placeholder="New table name…" value={newTable} onChange={e=>setNewTable(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addTable()} style={{maxWidth:220}}/>
          <button className="btn btn-outline" onClick={addTable}>Add</button>
        </div>
      </div>
      <button className="btn btn-green btn-lg" onClick={save}>{saved?"✓ Saved!":"Save Settings"}</button>
    </div>
  );
}
