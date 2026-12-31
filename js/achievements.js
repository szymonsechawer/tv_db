// ============================================================
// achievements.js — Osiągnięcia: odznaki za progi (filmy, odcinki,
// seriale, kraje, maratony, serie dni, książki, czas).
// Karta w Statystykach → Ogólne oraz okienko przy zdobyciu nowej
// (zapamiętane w db.ach_known; pierwsze uruchomienie bez okienka).
// ============================================================

const ACH_DEFS = [
  // [grupa, klucz wartości, progi, podpis(n)]
  ["Filmy",    "movies",   [50, 100, 250, 500, 1000, 2000], n=>`${polishPlural(n,"film","filmy","filmów")}`],
  ["Odcinki",  "episodes", [500, 1000, 2500, 5000, 10000, 20000], n=>`${polishPlural(n,"odcinek","odcinki","odcinków")}`],
  ["Seriale",  "series",   [10, 25, 50, 100, 250, 500], n=>"zakończonych seriali"],
  ["Kraje",    "flags",    [10, 25, 50, 75, 100], n=>`${polishPlural(n,"kraj","kraje","krajów")}`],
  ["Maraton",  "dayEps",   [5, 10, 15, 20], n=>"odc. jednego dnia"],
  ["Filmy/dzień", "dayMov", [2, 3, 5], n=>"filmy jednego dnia"],
  ["Seria",    "streak",   [7, 14, 30, 60, 100], n=>"dni z rzędu"],
  ["Czas",     "days",     [30, 100, 200, 365, 500], n=>"dni przed ekranem"],
  ["Książki",  "books",    [1, 10, 25, 50, 100], n=>`${polishPlural(n,"książka","książki","książek")}`],
];

function achValues(){
  const s = computeStats();
  const v = {
    movies: s.moviesCount,
    episodes: s.episodesWatched,
    series: s.seriesCount,
    days: Math.floor((s.episodesMinutes + s.moviesMinutes) / 1440),
    flags: 0, dayEps: 0, dayMov: 0, streak: 0,
    books: (typeof Books !== "undefined" && Books.totals) ? (Books.totals().read || 0) : 0,
  };
  try { const d = computeFlagData(); v.flags = FLAG_CODES.filter(c=>d[c]).length; } catch(e) {}
  try {
    const ep = new Map(), mv = new Map();
    for (const e of sxEntriesDetailed()) {
      const k = dayKeyLocal(e.ts);
      const m = e.kind === "mov" ? mv : ep;
      m.set(k, (m.get(k) || 0) + 1);
    }
    v.dayEps = Math.max(0, ...ep.values());
    v.dayMov = Math.max(0, ...mv.values());
    const keys = [...new Set([...ep.keys(), ...mv.keys()])].sort();
    let run = 0, prev = null;
    for (const k of keys) {
      const d = new Date(k + "T00:00:00");
      run = (prev && Math.round((d - prev)/86400000) === 1) ? run + 1 : 1;
      if (run > v.streak) v.streak = run;
      prev = d;
    }
  } catch(e) {}
  return v;
}

function computeAchievements(){
  const v = achValues();
  const list = [];
  for (const [group, key, steps, label] of ACH_DEFS) {
    for (const need of steps) {
      list.push({id: `${key}-${need}`, group, key, need, have: v[key] || 0, done: (v[key] || 0) >= need, label: label(need)});
    }
  }
  return list;
}

function achTile(a){
  const pct = Math.min(100, Math.round(a.have / a.need * 100));
  return `<div class="ach${a.done ? " on" : ""}">
    <div class="ach-g">${escapeHtml(a.group)}</div>
    <b>${fmtNum(a.need)}</b><small>${escapeHtml(a.label)}</small>
    ${a.done ? "" : `<div class="ach-p"><i style="width:${pct}%"></i></div><div class="ach-h">${fmtNum(a.have)} / ${fmtNum(a.need)}</div>`}
  </div>`;
}

// Karta w Ogólnych: zdobyte (najwyższy próg z każdej grupy) + najbliższe do zdobycia
function achievementsCardHtml(){
  const list = computeAchievements();
  const done = list.filter(a=>a.done).length;
  const best = [];
  const groups = [...new Set(list.map(a=>a.key))];
  for (const k of groups) {
    const g = list.filter(a=>a.key === k);
    const lastDone = [...g].reverse().find(a=>a.done);
    const next = g.find(a=>!a.done);
    if (lastDone) best.push(lastDone);
    if (next) best.push(next);
  }
  // najpierw zdobyte, potem najbliższe (po % postępu)
  const got = best.filter(a=>a.done), next = best.filter(a=>!a.done).sort((a,b)=>b.have/b.need - a.have/a.need);
  const nNext = Math.min(next.length, 4), nGot = Math.min(got.length, 8 - nNext);
  const shown = [...got.slice(0, nGot), ...next.slice(0, 8 - nGot)];
  const all = list.map(achTile).join("");
  return `<div class="sx-card ach-card"><h3>Osiągnięcia <span class="ach-cnt">${done} z ${list.length}</span><button type="button" class="st-all ach-all"></button></h3>
    <div class="ach-grid ach-short">${shown.map(achTile).join("")}</div>
    <div class="ach-grid ach-full">${all}</div></div>`;
}
document.addEventListener("click", (e)=>{
  const b = e.target.closest(".ach-all");
  if (!b) return;
  e.stopPropagation();
  const card = b.closest(".ach-card");
  card.classList.toggle("ach-open");
  achUpdateLink(card);
}, true);
function achUpdateLink(card){
  const b = card && card.querySelector(".ach-all");
  if (b) { b.hidden = false; b.textContent = card.classList.contains("ach-open") ? "zwiń ‹" : "wszystkie ›"; }
}

// ---- Nowe osiągnięcie: okienko ----
let _achT = null;
function checkNewAchievements(){
  clearTimeout(_achT);
  _achT = setTimeout(()=>{
    try {
      if (typeof db === "undefined" || !db || !Array.isArray(db.items)) return;
      const list = computeAchievements();
      const now = list.filter(a=>a.done).map(a=>a.id);
      if (!Array.isArray(db.ach_known)) { db.ach_known = now; setDirty(true); return; }
      const known = new Set(db.ach_known);
      const fresh = list.filter(a=>a.done && !known.has(a.id));
      if (fresh.length || now.length !== db.ach_known.length) { db.ach_known = now; setDirty(true); }
      // tylko pojedyncze zdobycze (nie przy imporcie/synchronizacji)
      if (fresh.length && fresh.length <= 3) showNewAchievementDialog(fresh, now.length, list.length);
    } catch(e) { console.error(e); }
  }, 900);   // po okienku flagi
}
function showNewAchievementDialog(items, done, total){
  const ov = openOverlay(`<div class="modal-body nf-body">
      <div class="nf-top">${items.length === 1 ? "Nowe osiągnięcie!" : "Nowe osiągnięcia!"}</div>
      <div class="ach-grid ach-pop">${items.map(achTile).join("")}</div>
      <div class="nf-count"><b>${done}</b> / ${total} zdobytych</div>
      <div class="fl-bar nf-bar"><i style="width:${(done/total*100).toFixed(1)}%"></i></div>
    </div>
    <div class="modal-footer nf-foot"><button class="btn secondary" id="ach-show">Zobacz wszystkie</button><button class="btn" id="ach-ok">Super!</button></div>`);
  ov.classList.add("nf-overlay");
  const close = ()=>closeOverlay(ov);
  ov.querySelector("#ach-ok").addEventListener("click", close);
  ov.querySelector("#ach-show").addEventListener("click", ()=>{
    close();
    if (typeof switchMainTab === "function") switchMainTab("stats");
    if (typeof switchStatsTab === "function") switchStatsTab("general");
    setTimeout(()=>{ const c = document.querySelector(".ach-card"); if (c) { c.classList.add("ach-open"); achUpdateLink(c); c.scrollIntoView({block:"start", behavior:"smooth"}); } }, 300);
  });
  ov.addEventListener("click", (e)=>{ if (e.target === ov) close(); });
}
