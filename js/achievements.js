// ============================================================
// achievements.js — Osiągnięcia (osobna zakładka w menu „Więcej”).
// Ok. 1000 odznak generowanych z progów dla wielu kategorii:
// liczby, czas, maratony, gatunki, regiony, dekady, języki,
// kalendarz, ludzie, oceny, książki. Postęp liczony z bazy.
// Nowe zdobyte → okienko „Nowe osiągnięcie!” (db.ach_known).
// ============================================================

let activeAchCat = "all";

const ACH_CATS = [
  ["mov",    "Filmy"],
  ["ser",    "Seriale"],
  ["time",   "Łączny czas"],
  ["count",  "Filmy i seriale"],
  ["marathon","Maratony i serie"],
  ["genre",  "Gatunki"],
  ["region", "Kraje i regiony"],
  ["decade", "Dekady"],
  ["lang",   "Języki"],
  ["cal",    "Kalendarz"],
  ["people", "Ludzie i wytwórnie"],
  ["rate",   "Oceny i komentarze"],
  ["books",  "Książki"],
];

const ACH_GENRES = ["Dramat","Akcja","Przygodowy","Komedia","Thriller","Familijny","Kryminał","Sci-Fi","Animacja","Fantasy","Tajemnica","Horror","Sci-Fi & Fantasy","Akcja i Przygoda","Dokumentalny","Romans","Historyczny","Wojenny","War & Politics","Muzyczny","Western","Reality","Kids","film TV"];
const ACH_LANGS = ["angielski","polski","hiszpański","francuski","niemiecki","włoski","japoński","koreański","chiński","rosyjski","szwedzki","duński","norweski","fiński","niderlandzki","portugalski","hinduski","turecki","czeski","ukraiński"];
const ACH_BOOK_GENRES = ["Fantastyka","Kryminał","Thriller","Reportaż","Biografia","Romans","Horror","Literatura piękna","Science fiction","Historia","Poradnik","Literatura faktu"];
const ACH_WD = ["poniedziałki","wtorki","środy","czwartki","piątki","soboty","niedziele"];
const ACH_MON = ["styczniu","lutym","marcu","kwietniu","maju","czerwcu","lipcu","sierpniu","wrześniu","październiku","listopadzie","grudniu"];
const ACH_PART = [["rano",6,12],["po południu",12,18],["wieczorem",18,24],["w nocy",0,6]];

function achPl(n, a, b, c){ return polishPlural(n, a, b, c); }
// progi: start + kolejne co „step” aż do „max”
function achSteps(start, step, max){ const out = [...start]; let v = start[start.length-1]; while ((v += step) <= max) out.push(v); return out; }
// progi: start, potem kolejne wielokrotności „step” (np. 100 → 500, 1000, 1500…) aż do „max”
function achMult(start, step, max){ const out = [...start]; let v = (Math.floor(start[start.length-1]/step) + 1) * step; for (; v <= max; v += step) out.push(v); return out; }

// ---- Wartości z bazy ----
function achMetrics(){
  const items = db.items;
  const M = {};
  const movies = items.filter(i=>i.type===TYPE_MOVIE && i.status===STATUS_WATCHED);
  const seenSeries = items.filter(i=>i.type===TYPE_SERIES && (i.status===STATUS_WATCHED || (i.seasons||[]).some(s=>(s.episodes||[]).some(e=>e.watched))));
  const titles = [...movies, ...seenSeries];
  const s = computeStats();
  M.movies = movies.length;
  M.episodes = s.episodesWatched;
  M.seriesDone = s.seriesCount;
  M.seriesStarted = seenSeries.length;
  M.days = Math.floor((s.episodesMinutes + s.moviesMinutes) / 1440);
  M.hSer = Math.floor(s.episodesMinutes / 60);
  M.hMov = Math.floor(s.moviesMinutes / 60);
  M.seasons = 0; M.longSeries = 0;
  for (const it of items.filter(i=>i.type===TYPE_SERIES)) {
    const hist = it.watch_history||[];
    if (hist.length) {
      // był już obejrzany w całości – wszystkie sezony liczą się jako pełne (raz)
      M.seasons += (it.seasons||[]).filter(se=>se.number > 0 && (se.episodes||[]).length).length;
      for (const h of hist) M.longSeries = Math.max(M.longSeries, (h.eps||[]).length);
      continue;
    }
    if (!seenSeries.includes(it)) continue;
    let eps = 0;
    for (const se of it.seasons||[]) { const w = (se.episodes||[]).filter(e=>e.watched).length; eps += w; if (se.number > 0 && w && w === (se.episodes||[]).length) M.seasons++; }
    if (it.status === STATUS_WATCHED) M.longSeries = Math.max(M.longSeries, eps);
  }
  // kolekcje filmów (wszystkie części z bazy obejrzane), długie seriale, klasyka, „na świeżo”
  { const coll = {};
    for (const m of items.filter(i=>i.type===TYPE_MOVIE && i.collection)) { const c = coll[m.collection] || (coll[m.collection] = {all:0, seen:0}); c.all++; if (m.status === STATUS_WATCHED) c.seen++; }
    const cs = Object.values(coll);
    M.collDone = cs.filter(c=>c.all >= 2 && c.seen === c.all).length;
    M.collMov = cs.reduce((a,c)=>a + c.seen, 0); }
  M.longRun = seenSeries.filter(it=>it.status === STATUS_WATCHED && (it.seasons||[]).filter(se=>se.number > 0).length >= 5).length;
  M.classic = movies.filter(m=>{ const y = parseInt(String(m.premiere_date||"").slice(0,4), 10); return y && y < 1980; }).length;
  M.sameYear = 0; M.airDay = 0; M.seasonDay = 0;
  for (const m of movies) { const y = parseInt(String(m.premiere_date||"").slice(0,4), 10); if (y && m.watchedAt && new Date(m.watchedAt).getFullYear() === y) M.sameYear++; }
  for (const it of seenSeries) {
    let first = 0;
    const y = parseInt(String(it.premiere_date||"").slice(0,4), 10);
    for (const se of it.seasons||[]) {
      const eps = se.episodes||[];
      const days = new Set();
      let all = eps.length > 1;
      for (const e of eps) {
        if (!e.watched || !e.watchedAt) { all = false; continue; }
        if (!first || e.watchedAt < first) first = e.watchedAt;
        const k = dayKeyLocal(e.watchedAt); days.add(k);
        if (e.air_date && String(e.air_date).slice(0,10) === k) M.airDay++;
      }
      if (all && days.size === 1 && se.number > 0) M.seasonDay++;
    }
    if (y && first && new Date(first).getFullYear() === y) M.sameYear++;
  }
  M.mov3h = movies.filter(m=>m.duration >= 180).length;
  M.movShort = movies.filter(m=>m.duration > 0 && m.duration <= 90).length;

  // gatunki, dekady, języki
  M.genre = {}; M.decade = {}; M.lang = {};
  for (const it of titles) {
    for (const g of it.genres||[]) M.genre[g] = (M.genre[g]||0) + 1;
    const y = parseInt(String(it.premiere_date||"").slice(0,4), 10);
    if (y) { const d = Math.floor(y/10)*10; M.decade[d] = (M.decade[d]||0) + 1; }
    if (it.original_language) M.lang[it.original_language] = (M.lang[it.original_language]||0) + 1;
  }
  // kraje i regiony
  M.flags = 0; M.region = {}; M.regionFlags = {};
  try {
    const fd = computeFlagData();
    M.flags = FLAG_CODES.filter(c=>fd[c]).length;
    for (const [r, codes] of Object.entries(FLAG_REGION)) {
      const ids = new Set();
      let fl = 0;
      for (const c of codes) if (fd[c]) { fl++; for (const it of fd[c].items) ids.add(it.id); }
      M.region[r] = ids.size; M.regionFlags[r] = fl;
    }
  } catch(e) {}
  // ludzie i wytwórnie
  const dirs = {}, actors = {}, comps = new Set();
  for (const it of titles) {
    for (const c of it.creators||[]) { const n = String(c).replace(/\s*\(.*\)\s*$/, "").trim(); if (n) dirs[n] = (dirs[n]||0) + 1; }
    for (const a of (it.cast||[]).slice(0, 15)) { const n = String(a).replace(/\s*\(.*\)\s*$/, "").trim(); if (n) actors[n] = (actors[n]||0) + 1; }
    for (const p of it.production_companies||[]) comps.add(p);
  }
  M.dirMax = Math.max(0, ...Object.values(dirs)); M.dirs = Object.keys(dirs).length;
  M.actMax = Math.max(0, ...Object.values(actors)); M.actors = Object.keys(actors).length;
  M.comps = comps.size;
  // oceny i komentarze
  const rated = items.filter(i=>Number(i.rating) > 0);
  M.rated = rated.length;
  M.rated10 = rated.filter(i=>Number(i.rating) >= 10).length;
  M.ratedLow = rated.filter(i=>Number(i.rating) <= 3).length;
  M.comments = items.filter(i=>i.comment).length;
  // kalendarz, maratony, serie (z dat obejrzenia)
  M.wdEp = Array(7).fill(0); M.wdMov = Array(7).fill(0); M.monEp = Array(12).fill(0); M.monMov = Array(12).fill(0);
  M.part = Array(4).fill(0); M.yearEp = {}; M.yearMov = {};
  const perDayEp = new Map(), perDayMov = new Map(), allDays = new Set();
  try {
    for (const e of sxEntriesDetailed()) {
      const d = new Date(e.ts), wd = (d.getDay()+6)%7, mo = d.getMonth(), y = d.getFullYear(), h = d.getHours();
      const k = dayKeyLocal(e.ts); allDays.add(k);
      if (e.kind === "mov") { M.wdMov[wd]++; M.monMov[mo]++; M.yearMov[y] = (M.yearMov[y]||0) + 1; perDayMov.set(k, (perDayMov.get(k)||0) + 1); }
      else { M.wdEp[wd]++; M.monEp[mo]++; M.yearEp[y] = (M.yearEp[y]||0) + 1; perDayEp.set(k, (perDayEp.get(k)||0) + 1); }
      const pi = ACH_PART.findIndex(p=>h >= p[1] && h < p[2]); if (pi >= 0) M.part[pi]++;
    }
  } catch(e) {}
  M.dayEps = Math.max(0, ...perDayEp.values());
  M.dayMov = Math.max(0, ...perDayMov.values());
  M.activeDays = allDays.size;
  M.streak = 0;
  { let run = 0, prev = null; for (const k of [...allDays].sort()) { const d = new Date(k + "T00:00:00"); run = (prev && Math.round((d - prev)/86400000) === 1) ? run + 1 : 1; if (run > M.streak) M.streak = run; prev = d; } }
  // książki
  const bk = (typeof Books !== "undefined" && Books.readItems) ? Books.readItems() : [];
  M.books = bk.length;
  M.pages = (typeof Books !== "undefined" && Books.totals) ? (Books.totals().pages || 0) : 0;
  M.bkGenre = {}; M.bkFormat = {}; const auth = {};
  for (const b of bk) {
    for (const g of b.genres||[]) M.bkGenre[g] = (M.bkGenre[g]||0) + 1;
    M.bkFormat[b.format||"paper"] = (M.bkFormat[b.format||"paper"]||0) + 1;
    for (const a of b.authors||[]) auth[a] = (auth[a]||0) + 1;
  }
  M.authMax = Math.max(0, ...Object.values(auth)); M.authors = Object.keys(auth).length;
  return M;
}

// ---- Definicje (generowane) ----
function achDefs(M){
  const out = [];
  const add = (cat, key, group, steps, val, label)=>{ for (const n of steps) out.push({id:`${key}-${n}`, cat, group, need:n, have: val || 0, label: label(n)}); };
  // Filmy i seriale
  add("count","movies","Filmy",[10,25,50,75,100,150,200,250,300,400,500,600,700,800,900,1000,1250,1500,1750,2000,2500,3000,4000,5000], M.movies, n=>achPl(n,"film","filmy","filmów"));
  add("count","eps","Odcinki",[10,50,100,250,500,750,1000,1500,2000,2500,3000,3500,4000,5000,6000,7000,8000,9000,10000,12500,15000,20000,25000,30000], M.episodes, n=>achPl(n,"odcinek","odcinki","odcinków"));
  add("count","sdone","Seriale",[5,10,15,20,25,35,50,75,100,125,150,175,200,250,300,350,400,450,500,600,700,800,900,1000], M.seriesDone, n=>"zakończonych seriali");
  add("count","sstart","Seriale",[1,5,10,25,50,75,100,150,200,250,300,400,500,750,1000], M.seriesStarted, n=>"rozpoczętych seriali");
  add("count","seasons","Sezony",[10,25,50,75,100,150,200,250,300,400,500,600,700,800,900,1000,1250,1500,2000,2500,3000,4000,5000,7500], M.seasons, n=>"pełnych sezonów");
  add("count","long","Długi serial",[50,100,200,300,500,1000], M.longSeries, n=>"odc. w jednym serialu");
  add("count","m3h","Długie filmy",[1,5,10,25,50], M.mov3h, n=>"filmów ponad 3 h");
  add("count","mshort","Krótkie filmy",[10,25,50,100,250,500], M.movShort, n=>"filmów do 90 min");
  add("count","coll","Kolekcje",[1,3,5,10,25], M.collDone, n=>"ukończonych serii filmów");
  add("count","collmov","Kolekcje",[10,25,50,100,200], M.collMov, n=>"filmów z serii");
  add("count","longrun","Długie seriale",[1,3,5,10,25], M.longRun, n=>"zakończonych z 5+ sezonami");
  add("count","classic","Klasyka",[1,5,10,25,50,100], M.classic, n=>"filmów sprzed 1980");
  add("count","fresh","Na świeżo",[1,5,10,25,50], M.sameYear, n=>"tytułów w roku premiery");
  // Czas
  add("time","days","Czas",[1,3,7,10,14,21,30,45,60,75,100,125,150,200,250,300,365,400,500,600,730,800,900,1000], M.days, n=>achPl(n,"dzień przed ekranem","dni przed ekranem","dni przed ekranem"));
  add("time","hser","Seriale",[10,25,50,75,100,150,200,300,400,500,750,1000,1250,1500,1750,2000,2500,3000,3500,4000,5000,6000,8000,10000], M.hSer, n=>"godzin seriali");
  add("time","hmov","Filmy",[10,25,50,75,100,150,200,300,400,500,750,1000,1250,1500,1750,2000,2500,3000,3500,4000,5000,6000,8000,10000], M.hMov, n=>"godzin filmów");
  // Maratony i serie
  add("marathon","dayeps","Maraton",[3,5,8,10,12,15,20,25,30], M.dayEps, n=>"odc. jednego dnia");
  add("marathon","daymov","Filmy w dzień",[2,3,4,5,6,8,10], M.dayMov, n=>"filmy jednego dnia");
  add("marathon","streak","Seria",[3,7,14,21,30,45,60,90,120,180,365], M.streak, n=>"dni z rzędu");
  add("marathon","active","Aktywne dni",[10,25,50,100,200,365,500,730,1000], M.activeDays, n=>"dni z oglądaniem");
  // Gatunki
  const genres = [...new Set([...ACH_GENRES, ...Object.keys(M.genre)])];
  for (const g of genres) add("genre", `g:${g}`, g, [1,5,10,25,50,100,250], M.genre[g], n=>achPl(n,"tytuł","tytuły","tytułów"));
  add("genre","gdist","Różnorodność",[5,10,15,20], Object.keys(M.genre).length, n=>"różnych gatunków");
  // Kraje i regiony
  add("region","flags","Flagi",[1,5,10,15,20,25,30,40,50,60,75,100,125,150,175,FLAG_CODES.length], M.flags, n=>achPl(n,"kraj","kraje","krajów"));
  for (const [r, codes] of Object.entries(FLAG_REGION)) {
    const nm = FLAG_REGION_NAMES[r] || r;
    add("region", `r:${r}`, nm, [1,5,10,25,50,100,250,500], M.region[r], n=>achPl(n,"tytuł","tytuły","tytułów"));
    add("region", `rf:${r}`, nm, [Math.ceil(codes.length/2), codes.length], M.regionFlags[r], n=>`flag regionu (z ${codes.length})`);
  }
  // Dekady
  for (let d = 1920; d <= 2020; d += 10) add("decade", `d:${d}`, `Lata ${String(d).slice(2)}.`, [1,5,10,25,50,100,250], M.decade[d], n=>achPl(n,"tytuł","tytuły","tytułów"));
  add("decade","ddist","Podróż w czasie",[3,5,8,10], Object.keys(M.decade).length, n=>"różnych dekad");
  // Języki
  add("lang","ldist","Poliglota",[2,3,5,8,10,15], Object.keys(M.lang).length, n=>"różnych języków");
  for (const l of ACH_LANGS) add("lang", `l:${l}`, l.charAt(0).toUpperCase() + l.slice(1), [1,5,10,25,100], M.lang[l], n=>achPl(n,"tytuł","tytuły","tytułów"));
  // Kalendarz
  ACH_WD.forEach((w,i)=>add("cal", `wde:${i}`, `W ${w}`, [25,50,100,250,500,1000], M.wdEp[i], n=>"odcinków"));
  ACH_WD.forEach((w,i)=>add("cal", `wdm:${i}`, `W ${w}`, [5,10,25,50], M.wdMov[i], n=>"filmów"));
  ACH_MON.forEach((m,i)=>add("cal", `moe:${i}`, `W ${m}`, [25,50,100,250,500], M.monEp[i], n=>"odcinków"));
  ACH_MON.forEach((m,i)=>add("cal", `mom:${i}`, `W ${m}`, [5,10,25], M.monMov[i], n=>"filmów"));
  ACH_PART.forEach((p,i)=>add("cal", `part:${i}`, p[0].charAt(0).toUpperCase() + p[0].slice(1), [50,100,250,500,1000,2500], M.part[i], n=>"obejrzanych"));
  add("cal","airday","W dniu premiery",[1,5,10,25,50,100], M.airDay, n=>"odc. obejrzanych w dniu emisji");
  add("cal","seasonday","Sezon w jeden dzień",[1,3,5,10], M.seasonDay, n=>achPl(n,"sezon","sezony","sezonów"));
  // Ludzie i wytwórnie
  add("people","dirmax","Ulubiony twórca",[2,3,5,8,10,15], M.dirMax, n=>"tytułów jednego twórcy");
  add("people","dirs","Twórcy",[10,50,100,250,500,1000], M.dirs, n=>"różnych twórców");
  add("people","actmax","Ulubiony aktor",[5,10,15,20,30,50], M.actMax, n=>"tytułów z jednym aktorem");
  add("people","actors","Aktorzy",[100,500,1000,2500,5000,10000], M.actors, n=>"różnych aktorów");
  add("people","comps","Wytwórnie",[10,50,100,250,500,1000], M.comps, n=>"różnych wytwórni");
  // Oceny i komentarze
  add("rate","rated","Oceny",[1,10,25,50,100,250,500,750,1000,1500,2000], M.rated, n=>"ocenionych tytułów");
  add("rate","r10","Arcydzieła",[1,5,10,25,50,100], M.rated10, n=>"ocen 10");
  add("rate","rlow","Krytyk",[1,5,10,25], M.ratedLow, n=>"ocen 3 lub niżej");
  add("rate","comm","Komentarze",[1,5,10,25,50,100], M.comments, n=>"komentarzy");
  // Książki
  add("books","books","Książki",[1,5,10,25,50,75,100,150,200,300,500], M.books, n=>achPl(n,"przeczytana","przeczytane","przeczytanych"));
  add("books","pages","Strony",[500,1000,2500,5000,10000,25000,50000,100000,250000], M.pages, n=>"przeczytanych stron");
  const bg = [...new Set([...ACH_BOOK_GENRES, ...Object.keys(M.bkGenre)])];
  for (const g of bg) add("books", `bg:${g}`, g, [1,5,10,25,50], M.bkGenre[g], n=>achPl(n,"książka","książki","książek"));
  for (const [f, nm] of [["paper","Papier"],["ebook","E-booki"],["audio","Audiobooki"]]) add("books", `bf:${f}`, nm, [1,10,25,50,100], M.bkFormat[f], n=>achPl(n,"książka","książki","książek"));
  add("books","authmax","Ulubiony autor",[2,3,5,10], M.authMax, n=>"książek jednego autora");
  add("books","authors","Autorzy",[5,10,25,50,100], M.authors, n=>"różnych autorów");
  for (const a of out) a.done = a.have >= a.need;
  return out;
}

// Na razie tylko liczba i czas filmów oraz seriali
const ACH_KEEP = /^(movies|eps|sdone|seasons|days|hser|hmov)-/;
const ACH_SHOW_CATS = ["mov","ser","time"];
const ACH_CAT_OF = {movies:"mov", hmov:"mov", eps:"ser", sdone:"ser", seasons:"ser", hser:"ser", days:"time"};
function computeAchievements(){
  return achDefs(achMetrics()).filter(a=>ACH_KEEP.test(a.id)).map(a=>({...a, cat: ACH_CAT_OF[a.id.replace(/-\d+$/, "")] || a.cat}));
}

function achTile(a){
  const pct = Math.min(100, Math.round(a.have / a.need * 100));
  return `<div class="ach${a.done ? " on" : ""}">
    <div class="ach-g">${escapeHtml(a.group)}</div>
    <b>${fmtNum(a.need)}</b><small>${escapeHtml(a.label)}</small>
    ${a.done ? "" : `<div class="ach-p"><i style="width:${pct}%"></i></div><div class="ach-h">${fmtNum(a.have)} / ${fmtNum(a.need)}</div>`}
  </div>`;
}

// ---- Zakładka „Osiągnięcia” ----
function renderAchievementsTab(){
  const box = document.getElementById("ach-content");
  if (!box) return;
  const list = computeAchievements();
  const done = list.filter(a=>a.done).length;
  const opts = [{k:"all", l:"Wszystkie"}, {k:"next", l:"Najbliższe do zdobycia"}, {k:"done", l:"Zdobyte"}, ...ACH_CATS.map(([k,l])=>({k, l}))]
    .filter(o=>!ACH_CATS.some(([k])=>k===o.k) || ACH_SHOW_CATS.includes(o.k))
    .map(o=>{ const sub = o.k==="all"||o.k==="next" ? list : o.k==="done" ? list.filter(a=>a.done) : list.filter(a=>a.cat===o.k); return {...o, n: sub.filter(a=>a.done).length, t: sub.length}; });
  const cur = opts.find(o=>o.k===activeAchCat) || opts[0];
  let body = "";
  const section = (title, arr)=>arr.length ? `<div class="ach-sec">${escapeHtml(title)} <span>${arr.filter(a=>a.done).length} / ${arr.length}</span></div><div class="ach-grid ach-grid3">${arr.map(achTile).join("")}</div>` : "";
  // kategoria podzielona na osobne ramki (np. „Obejrzane filmy”, „Godziny filmów”)
  const ACH_BOX = {movies:"Obejrzane filmy", hmov:"Godziny filmów", eps:"Obejrzane odcinki", sdone:"Zakończone seriale", seasons:"Pełne sezony", hser:"Godziny seriali", days:"Dni przed ekranem"};
  const boxed = (title, arr)=>{
    if (!arr.length) return "";
    const keys = [...new Set(arr.map(a=>a.id.replace(/-\d+$/, "")))];
    return `<div class="ach-sec">${escapeHtml(title)} <span>${arr.filter(a=>a.done).length} / ${arr.length}</span></div>` + keys.map(k=>{
      const g = arr.filter(a=>a.id.replace(/-\d+$/, "") === k);
      return `<div class="ach-box"><div class="ach-box-h">${escapeHtml(ACH_BOX[k] || g[0].group)}<span>${g.filter(a=>a.done).length} / ${g.length}</span></div><div class="ach-grid ach-grid3">${g.map(achTile).join("")}</div></div>`;
    }).join("");
  };
  if (activeAchCat === "next") {
    const next = [];
    const seen = new Set();
    for (const a of list) { const key = a.id.replace(/-\d+$/, ""); if (!a.done && !seen.has(key)) { seen.add(key); if (a.have > 0) next.push(a); } }
    next.sort((a,b)=>b.have/b.need - a.have/a.need);
    body = section("Najbliższe do zdobycia", next.slice(0, 30));
  } else if (activeAchCat === "done") {
    body = ACH_CATS.map(([k,l])=>boxed(l, list.filter(a=>a.cat===k && a.done))).join("");
    if (!done) body = `<div class="fl-note">Jeszcze nic nie zdobyto.</div>`;
  } else {
    const cats = activeAchCat === "all" ? ACH_CATS : ACH_CATS.filter(([k])=>k===activeAchCat);
    body = cats.map(([k,l])=>boxed(l, list.filter(a=>a.cat===k))).join("");
  }
  box.innerHTML = `
    <div class="fl-sum"><div class="fl-big">${fmtNum(done)}<span> / ${fmtNum(list.length)}</span></div><div class="fl-sub">zdobytych osiągnięć</div><div class="fl-bar"><i style="width:${(done/list.length*100).toFixed(1)}%"></i></div></div>
    <div class="fl-regs"><div class="fl-dd" id="ach-dd">
      <button type="button" class="fl-dd-btn" id="ach-dd-btn"><span>${escapeHtml(cur.l)}</span><small>${cur.k==="next" ? "" : `${cur.n}/${cur.t}`}</small><span class="fl-dd-chev">⌄</span></button>
      <div class="fl-dd-list" id="ach-dd-list" hidden>${opts.map(o=>`<button type="button" class="fl-dd-opt${o.k===activeAchCat?" on":""}" data-k="${o.k}"><span>${escapeHtml(o.l)}</span><small>${o.k==="next" ? "" : `${o.n}/${o.t}`}</small>${o.k===activeAchCat?'<span class="fl-dd-ok">✓</span>':''}</button>`).join("")}</div>
    </div></div>
    ${body}
    <div class="fl-note">Osiągnięcia zdobywasz automatycznie – liczą się z Twojej bazy (obejrzane tytuły, daty obejrzenia, oceny, książki).</div>`;
  const ddBtn = box.querySelector("#ach-dd-btn"), ddList = box.querySelector("#ach-dd-list");
  const closeDd = ()=>{ ddList.hidden = true; ddBtn.classList.remove("open"); document.removeEventListener("click", outside, true); };
  const outside = (e)=>{ if (!box.querySelector("#ach-dd").contains(e.target)) closeDd(); };
  ddBtn.addEventListener("click", ()=>{
    if (ddList.hidden) { ddList.hidden = false; ddBtn.classList.add("open"); setTimeout(()=>document.addEventListener("click", outside, true), 0); }
    else closeDd();
  });
  ddList.querySelectorAll(".fl-dd-opt").forEach(o=>o.addEventListener("click", ()=>{
    closeDd(); activeAchCat = o.dataset.k; renderAchievementsTab();
    const sc = document.querySelector("#tab-achievements .fl-scroll"); if (sc) sc.scrollTop = 0;
  }));
}

// ---- Nowe osiągnięcie: okienko ----
const ACH_VERSION = 9;
let _achT = null;
function checkNewAchievements(){
  clearTimeout(_achT);
  _achT = setTimeout(()=>{
    try {
      if (typeof db === "undefined" || !db || !Array.isArray(db.items)) return;
      const list = computeAchievements();
      const now = list.filter(a=>a.done).map(a=>a.id);
      // pierwsze uruchomienie (lub nowy zestaw odznak) – tylko zapamiętaj, bez okienka
      if (!Array.isArray(db.ach_known) || db.ach_v !== ACH_VERSION) { db.ach_known = now; db.ach_v = ACH_VERSION; setDirty(true); return; }
      const known = new Set(db.ach_known);
      const fresh = list.filter(a=>a.done && !known.has(a.id));
      if (fresh.length || now.length !== db.ach_known.length) { db.ach_known = now; setDirty(true); }
      if (fresh.length && fresh.length <= 4) showNewAchievementDialog(fresh, now.length, list.length);
      if (typeof activeMain !== "undefined" && activeMain === "achievements") renderAchievementsTab();
    } catch(e) { console.error(e); }
  }, 900);   // po okienku flagi
}
function showNewAchievementDialog(items, done, total){
  const ov = openOverlay(`<div class="modal-body nf-body">
      <div class="nf-top">${items.length === 1 ? "Nowe osiągnięcie!" : "Nowe osiągnięcia!"}</div>
      <div class="ach-grid ach-pop">${items.map(achTile).join("")}</div>
      <div class="nf-count"><b>${fmtNum(done)}</b> / ${fmtNum(total)} zdobytych</div>
      <div class="fl-bar nf-bar"><i style="width:${(done/total*100).toFixed(1)}%"></i></div>
    </div>
    <div class="modal-footer nf-foot"><button class="btn secondary" id="ach-show">Zobacz wszystkie</button><button class="btn" id="ach-ok">Super!</button></div>`);
  ov.classList.add("nf-overlay");
  const close = ()=>closeOverlay(ov);
  ov.querySelector("#ach-ok").addEventListener("click", close);
  ov.querySelector("#ach-show").addEventListener("click", ()=>{ close(); activeAchCat = "done"; if (typeof switchMainTab === "function") switchMainTab("achievements"); });
  ov.addEventListener("click", (e)=>{ if (e.target === ov) close(); });
}
