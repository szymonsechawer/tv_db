// ============================================================
// books.js — moduł KSIĄŻKI w tv_db (lista czytanych/przeczytanych książek,
// statystyki). Wszystko w jednym bloku, żeby nazwy nie kolidowały z kodem
// filmów i seriali. Dane: db.books (+ db.books_settings) w tej samej bazie.
// Źródło: projekt book_db.
// ============================================================
function __tvDb(){ return db; }
const Books = (function(){
"use strict";

// Widok bazy tv_db z perspektywy modułu książek.
const db = {
  get items(){ const d = __tvDb(); if (!Array.isArray(d.books)) d.books = []; return d.books; },
  set items(v){ __tvDb().books = v; },
  get settings(){ const d = __tvDb(); if (!d.books_settings || typeof d.books_settings !== "object") d.books_settings = {view:"list", goal:{}}; if (!d.books_settings.goal) d.books_settings.goal = {}; return d.books_settings; },
};

const STATUS_READING   = "reading";
const STATUS_READ      = "read";
const STATUS_PAUSED    = "paused";
const STATUS_PLANNED   = "planned";
const STATUS_ABANDONED = "abandoned";
const STATUS_LABELS = {
  [STATUS_READING]: "Czytane", [STATUS_READ]: "Przeczytane", [STATUS_PAUSED]: "Wstrzymane",
  [STATUS_PLANNED]: "Do przeczytania", [STATUS_ABANDONED]: "Porzucone",
};
const STATUS_SHORT = {
  [STATUS_READING]: "Czytam", [STATUS_READ]: "Przeczytana", [STATUS_PAUSED]: "Wstrzymana",
  [STATUS_PLANNED]: "Planowana", [STATUS_ABANDONED]: "Porzucona",
};
const STATUS_INFO = {
  [STATUS_READING]:   {color:"#3b8fd9", sub:"Zaczynasz czytać teraz"},
  [STATUS_READ]:      {color:"#3ba55d", sub:"Już przeczytana"},
  [STATUS_PLANNED]:   {color:"#e0a43c", sub:"Na później"},
  [STATUS_PAUSED]:    {color:"#9aa5b1", sub:"Odłożona na chwilę"},
  [STATUS_ABANDONED]: {color:"#d9534f", sub:"Nie skończysz jej"},
};
const STATUS_ORDER = [STATUS_READING, STATUS_READ, STATUS_PLANNED, STATUS_PAUSED, STATUS_ABANDONED];
const FORMATS = {paper:"Papierowa", ebook:"E-book", audio:"Audiobook"};
const COL_LABELS = {title:"Tytuł", progress:"Postęp", rating:"Ocena", pages:"Strony", del:""};

let activeStatus = STATUS_READING;
const sortState = {};
const filterState = {};
for (const s of STATUS_ORDER) sortState[s] = s === STATUS_READ ? ["finished", true] : ["added", true];
const searchQuery = "";   // wyszukiwanie obsługuje wspólna wyszukiwarka tv_db

// Przejście do listy książek (wspólne menu tv_db)
function goBooks(status){
  if (activeMain !== "books") switchMainTab("books");
  switchStatus(status || activeStatus);
}

// ===== utils =====
// ============================================================
// utils.js — funkcje pomocnicze (formatowanie, daty, notatki)
// ============================================================

function escapeHtml(s){
  return String(s ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
}

function uuidv4(){
  if (crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c=>{
    const r = Math.random()*16|0, v = c==="x"?r:(r&0x3|0x8);
    return v.toString(16);
  });
}

function polishPlural(n, singular, few, many){
  if (n === 1) return singular;
  const mod100 = n % 100, mod10 = n % 10;
  if ((mod10===2||mod10===3||mod10===4) && !(mod100>=12 && mod100<=14)) return few;
  return many;
}
const pluralBooks = n => polishPlural(n, "książka", "książki", "książek");
const pluralPages = n => polishPlural(n, "strona", "strony", "stron");

// Ocena 0–10 z dokładnością do 0,1 (0 = brak oceny).
function normalizeRating(value){
  const n = parseFloat(String(value).replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(Math.min(n, 10) * 10) / 10;
}
function formatRating(value){
  const r = normalizeRating(value);
  return r ? r.toFixed(1) : "";
}
function formatRatingPl(value){ return formatRating(value).replace(".", ","); }

function fmtNum(n){ return Math.round(Number(n)||0).toLocaleString("pl-PL").replace(/ /g, " "); }

function compareKeys(a, b){
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, "pl", {sensitivity:"base"});
  return (a<b) ? -1 : (a>b ? 1 : 0);
}

function isoOf(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function todayISODate(){ return isoOf(new Date()); }
function parseISO(iso){
  const m = String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2]-1, +m[3]) : null;
}
function formatDateDMY(dateStr){
  if (!dateStr) return "—";
  const p = String(dateStr).split("-");
  return (p.length === 3 && p[0].length === 4) ? `${p[2]}.${p[1]}.${p[0]}` : dateStr;
}
const MONTHS_GEN = ["stycznia","lutego","marca","kwietnia","maja","czerwca","lipca","sierpnia","września","października","listopada","grudnia"];
const MONTHS_SHORT = ["sty","lut","mar","kwi","maj","cze","lip","sie","wrz","paź","lis","gru"];
function formatDateLong(iso){
  const d = parseISO(iso); if (!d) return "—";
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
}
function daysBetween(aIso, bIso){
  const a = parseISO(aIso), b = parseISO(bIso);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
}

// Pojedyncze dotknięcie = zaznaczenie, podwójne = otwarcie (jak w tv_db).
function addDoubleActivation(element, handler){
  element.addEventListener("dblclick", handler);
  let lastTap = 0, touchMoved = false;
  element.addEventListener("touchstart", ()=>{ touchMoved = false; }, {passive:true});
  element.addEventListener("touchmove", ()=>{ touchMoved = true; }, {passive:true});
  element.addEventListener("touchend", (event)=>{
    if (touchMoved) { lastTap = 0; return; }
    const now = Date.now();
    if (now - lastTap < 400) { event.preventDefault(); lastTap = 0; handler(); }
    else lastTap = now;
  }, {passive:false});
}

// ---- Książki: pomocnicze ----
function authorsText(item){ return (item.authors||[]).join(", "); }
function bookPct(item){
  if (item.status === STATUS_READ) return 100;
  const p = Number(item.pages)||0, c = Number(item.current_page)||0;
  return p ? Math.max(0, Math.min(100, Math.round(c / p * 100))) : 0;
}
// Strony zaliczone do statystyk: przeczytane = całość, pozostałe = bieżąca strona.
function pagesReadOf(item){
  if (item.status === STATUS_READ) return (Number(item.pages)||0) * (1 + (Number(item.rereads)||0));
  return Number(item.current_page)||0;
}
function finishedYear(item){ return item.finished_date ? +item.finished_date.slice(0,4) : null; }

// Krótki komunikat na dole ekranu.
let toastTimer = null;
function showToast(text){
  let el = document.getElementById("bk-toast");
  if (!el) { el = document.createElement("div"); el.id = "bk-toast"; document.body.appendChild(el); }
  el.textContent = text;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove("on"), 2200);
}

const LANG_NAMES = {pl:"polski", pol:"polski", en:"angielski", eng:"angielski", de:"niemiecki", fr:"francuski", es:"hiszpański",
  it:"włoski", ru:"rosyjski", uk:"ukraiński", cs:"czeski", ja:"japoński", sv:"szwedzki", nl:"niderlandzki", pt:"portugalski"};
function langName(code){ return LANG_NAMES[String(code||"").toLowerCase()] || String(code||""); }

// ===== dane =====
// ============================================================
// storage.js — zapis/odczyt bazy (IndexedDB + localStorage + plik JSON)
// ============================================================

function strList(v){ return Array.isArray(v) ? v.map(x=>String(x||"").trim()).filter(Boolean) : []; }
function isoOrNull(v){ return (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : ""; }

function migrateItems(items){
  const out = [];
  let fallback = 0;
  for (const it of (Array.isArray(items) ? items : [])) {
    if (!it || typeof it !== "object") continue;
    if (!it.id) it.id = uuidv4();
    it.title = String(it.title || "").trim();
    it.subtitle = String(it.subtitle || "").trim();
    if (typeof it.authors === "string") it.authors = it.authors.split(",");
    it.authors = strList(it.authors);
    if (!(it.status in STATUS_LABELS)) it.status = STATUS_PLANNED;
    it.rating = normalizeRating(it.rating);
    it.pages = Math.max(0, parseInt(it.pages, 10) || 0);
    it.current_page = Math.max(0, parseInt(it.current_page, 10) || 0);
    if (it.pages && it.current_page > it.pages) it.current_page = it.pages;
    if (!(it.format in FORMATS)) it.format = "paper";
    it.started_date = isoOrNull(it.started_date);
    it.finished_date = isoOrNull(it.finished_date);
    for (const k of ["published","publisher","isbn","language","description","cover","review","series","gb_id","ol_key","translator","original_title","edition","publish_place"]) {
      it[k] = (it[k] == null) ? "" : String(it[k]);
    }
    it.series_no = String(it.series_no || "");
    it.genres = strList(it.genres);
    it.tags = strList(it.tags);
    it.rereads = Math.max(0, parseInt(it.rereads, 10) || 0);
    if (typeof it.addedAt !== "number") it.addedAt = fallback++;
    it.log = Array.isArray(it.log) ? it.log.filter(e=>e && isoOrNull(e.d) && Number(e.p)).map(e=>({d:e.d, p:Math.round(Number(e.p))})) : [];
    out.push(it);
  }
  return out;
}

// Dopisuje do dziennika czytania przyrost stron z danego dnia (do statystyk).
function logPages(item, delta, day){
  delta = Math.round(Number(delta)||0);
  if (!delta) return;
  const d = day || todayISODate();
  if (!Array.isArray(item.log)) item.log = [];
  const last = item.log.find(e=>e.d === d);
  if (last) { last.p += delta; if (!last.p) item.log = item.log.filter(e=>e !== last); }
  else item.log.push({d, p: delta});
}


// ===== listy =====
// ============================================================
// tables.js — listy książek (tabela z okładkami / same okładki),
// sortowanie, filtrowanie i szybka zmiana strony
// ============================================================

function columnsFor(status){
  if (status === STATUS_READ) return ["title", "rating"];
  if (status === STATUS_PLANNED) return ["title", "pages"];
  return ["title", "progress"];
}

function coverEl(item, cls){
  if (item.cover) {
    const img = document.createElement("img");
    img.className = cls || "row-poster";
    img.src = item.cover; img.alt = "Okładka"; img.loading = "lazy";
    img.addEventListener("error", ()=>{ const ph = document.createElement("div"); ph.className = "row-poster-placeholder"; img.replaceWith(ph); });
    img.addEventListener("click", (e)=>{ e.stopPropagation(); openPosterLightbox(item.cover); });
    return img;
  }
  const ph = document.createElement("div");
  ph.className = "row-poster-placeholder bk-ph";
  ph.textContent = (item.title || "?").slice(0, 1).toUpperCase();
  return ph;
}

// ---------- Sortowanie ----------
const SORT_OPTIONS = [
  {col:"added",    label:"Dodano (najnowsze)", rev:true},
  {col:"added",    label:"Dodano (najstarsze)", rev:false},
  {col:"title",    label:"Tytuł (A → Z)", rev:false},
  {col:"author",   label:"Autor (A → Z)", rev:false},
  {col:"rating",   label:"Ocena ↓", rev:true},
  {col:"rating",   label:"Ocena ↑", rev:false},
  {col:"finished", label:"Data przeczytania ↓", rev:true},
  {col:"finished", label:"Data przeczytania ↑", rev:false},
  {col:"progress", label:"Postęp ↓", rev:true},
  {col:"pages",    label:"Liczba stron ↓", rev:true},
  {col:"pages",    label:"Liczba stron ↑", rev:false},
  {col:"year",     label:"Rok wydania ↓", rev:true},
];
function sortKey(item, col){
  switch(col){
    case "title": return (item.title||"").toLowerCase();
    case "author": { const a = (item.authors||[])[0] || ""; const p = a.trim().split(/\s+/); return (p[p.length-1] + " " + a).toLowerCase(); }
    case "rating": return normalizeRating(item.rating);
    case "finished": return item.finished_date || item.started_date || "";
    case "progress": return bookPct(item);
    case "pages": return Number(item.pages)||0;
    case "year": return String(item.published||"").slice(0,4);
    default: return item.addedAt || 0;
  }
}

// ---------- Filtrowanie ----------
function filterIsActive(f){ return !!(f && (f.genre || f.tag || f.format || f.author || f.minRating || f.year)); }
function itemMatchesFilter(i, f){
  if (f.genre && !(i.genres||[]).includes(f.genre)) return false;
  if (f.tag && !(i.tags||[]).includes(f.tag)) return false;
  if (f.author && !(i.authors||[]).includes(f.author)) return false;
  if (f.format && i.format !== f.format) return false;
  if (f.minRating && normalizeRating(i.rating) < f.minRating) return false;
  if (f.year && finishedYear(i) !== +f.year) return false;
  return true;
}
function filterSummary(f){
  const p = [];
  if (f.author) p.push(f.author);
  if (f.genre) p.push(f.genre);
  if (f.tag) p.push("#" + f.tag);
  if (f.format) p.push(FORMATS[f.format]);
  if (f.minRating) p.push(`ocena ≥ ${f.minRating}`);
  if (f.year) p.push(`przeczytane w ${f.year}`);
  return p.join(" · ");
}

function itemsForStatus(status){
  let items = db.items.filter(i => i.status === status);
  const q = searchQuery.trim().toLowerCase();
  if (q) items = items.filter(i => matchesSearch(i, q));
  return items;
}

// ---------- Renderowanie listy ----------
function renderTable(status){
  const pane = document.getElementById(`pane-${status}`);
  if (!pane) return;
  const table = pane.querySelector("table.data");
  const thead = pane.querySelector("thead");
  const tbody = pane.querySelector("tbody");
  const grid = pane.querySelector(".poster-grid");
  const columns = columnsFor(status);

  let items = itemsForStatus(status);
  const total = items.length;
  const f = filterState[status];
  if (filterIsActive(f)) items = items.filter(i => itemMatchesFilter(i, f));
  renderFilterBar(pane, status, items.length, total);

  const [col, rev] = sortState[status] || ["added", true];
  items.sort((a,b)=>{ const r = compareKeys(sortKey(a,col), sortKey(b,col)); return rev ? -r : r; });

  const view = "covers";
  if (view === "grid") {
    table.style.display = "none"; grid.style.display = "";
    renderPosterGrid(grid, items, status);
    return;
  }
  grid.style.display = "none"; grid.innerHTML = ""; table.style.display = "";

  thead.innerHTML = "";
  const trH = document.createElement("tr");
  for (const c of columns) {
    const th = document.createElement("th");
    th.className = `col-${c}`;
    th.textContent = c === "title" ? `${COL_LABELS[c]} (${items.length})` : COL_LABELS[c];
    trH.appendChild(th);
  }
  thead.appendChild(trH);

  tbody.innerHTML = "";
  if (!items.length) {
    const tr = document.createElement("tr");
    tr.className = "empty-row";
    tr.innerHTML = `<td colspan="${columns.length}">${total ? "Brak pozycji spełniających filtr." : emptyTextFor(status)}</td>`;
    tbody.appendChild(tr);
    return;
  }
  for (const item of items) {
    const tr = document.createElement("tr");
    tr.dataset.id = item.id;
    for (const c of columns) {
      const td = document.createElement("td");
      td.className = `col-${c}`;
      if (c === "title") td.appendChild(titleCell(item, view));
      else if (c === "progress") td.appendChild(progressCell(item));
      else if (c === "rating") {
        const r = formatRating(item.rating);
        td.innerHTML = `<div class="bk-rcell"><b>${r || "—"}</b>${item.finished_date ? `<small>${escapeHtml(shortDate(item.finished_date))}</small>` : ""}</div>`;
      } else if (c === "pages") td.textContent = item.pages ? String(item.pages) : "—";
      tr.appendChild(td);
    }
    tr.addEventListener("click", ()=>{
      pane.querySelectorAll("tbody tr").forEach(r=>r.classList.remove("selected"));
      tr.classList.add("selected");
    });
    addDoubleActivation(tr, ()=>openViewDialog(item.id));
    tbody.appendChild(tr);
  }
}
function emptyTextFor(status){
  return ({
    [STATUS_READING]: "Nic teraz nie czytasz. Dodaj książkę przyciskiem „Dodaj”.",
    [STATUS_READ]: "Brak przeczytanych książek.",
    [STATUS_PLANNED]: "Lista do przeczytania jest pusta.",
  })[status] || "Brak pozycji.";
}
function shortDate(iso){
  const d = parseISO(iso); if (!d) return "";
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

function titleCell(item, view){
  const wrap = document.createElement("div");
  wrap.className = "title-row-wrap";
  const col = document.createElement("div");
  col.className = "title-text-col";
  const t = document.createElement("div");
  t.className = "title-main"; t.textContent = item.title || "(bez tytułu)";
  col.appendChild(t);
  const a = authorsText(item);
  if (a) { const s = document.createElement("div"); s.className = "bk-author"; s.textContent = a; col.appendChild(s); }
  if (item.series) {
    const s = document.createElement("div"); s.className = "bk-series";
    s.textContent = item.series + (item.series_no ? ` #${item.series_no}` : "");
    col.appendChild(s);
  }
  if (item.format && item.format !== "paper") {
    const b = document.createElement("span"); b.className = "bk-fmt"; b.textContent = FORMATS[item.format];
    col.appendChild(b);
  }
  wrap.appendChild(col);
  return wrap;
}

function progressCell(item){
  const wrap = document.createElement("div");
  wrap.className = "progress-cell prog-tappable bk-prog";
  const pct = bookPct(item);
  const pages = Number(item.pages)||0, cur = Number(item.current_page)||0;
  wrap.innerHTML = `<div class="prog-toprow"><span class="prog-next">${pct}%</span><span class="prog-counts">${pages ? `${cur}/${pages}` : (cur ? `str. ${cur}` : "—")}</span></div>
    <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%"></div></div>`;
  wrap.title = "Dotknij, aby wpisać aktualną stronę";
  wrap.addEventListener("click", (e)=>{ e.stopPropagation(); updateCurrentPage(item.id); });
  wrap.addEventListener("dblclick", (e)=>e.stopPropagation());
  wrap.addEventListener("touchend", (e)=>e.stopPropagation());
  return wrap;
}

function renderPosterGrid(grid, items, status){
  grid.innerHTML = "";
  if (!items.length) {
    grid.innerHTML = `<div class="poster-grid-empty">${escapeHtml(emptyTextFor(status))}</div>`;
    return;
  }
  for (const item of items) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "poster-tile";
    tile.title = item.title || "";
    if (item.cover) {
      const img = document.createElement("img");
      img.src = item.cover; img.alt = item.title || ""; img.loading = "lazy";
      img.addEventListener("error", ()=>{ img.remove(); tile.classList.add("no-poster"); tile.insertBefore(document.createTextNode(item.title || ""), tile.firstChild); });
      tile.appendChild(img);
    } else {
      tile.classList.add("no-poster");
      tile.appendChild(document.createTextNode(item.title || ""));
    }
    if (status === STATUS_READING || status === STATUS_PAUSED) {
      const b = document.createElement("span"); b.className = "poster-badge"; b.textContent = bookPct(item) + "%"; tile.appendChild(b);
    } else if (status === STATUS_READ && normalizeRating(item.rating)) {
      const b = document.createElement("span"); b.className = "poster-badge"; b.textContent = "★ " + formatRatingPl(item.rating); tile.appendChild(b);
    }
    tile.addEventListener("click", ()=>openViewDialog(item.id));
    grid.appendChild(tile);
  }
}

function renderFilterBar(pane, status, shown, total){
  const bar = pane.querySelector(".filter-bar");
  const f = filterState[status];
  if (!filterIsActive(f)) { bar.style.display = "none"; bar.innerHTML = ""; return; }
  bar.style.display = "";
  bar.innerHTML = `<span class="filter-bar-text"></span><button type="button" class="filter-bar-clear" aria-label="Wyczyść filtr">×</button>`;
  bar.querySelector(".filter-bar-text").textContent = `Filtr: ${filterSummary(f)} (${shown}/${total})`;
  bar.querySelector(".filter-bar-text").addEventListener("click", openFilterForCurrentTab);
  bar.querySelector(".filter-bar-clear").addEventListener("click", ()=>{ delete filterState[status]; renderTable(status); updateFilterButton(); });
}
function updateFilterButton(){
  const b = document.getElementById("btn-filter");
  if (b) b.classList.toggle("filter-on", filterIsActive(filterState[activeStatus]));
}

function countValues(items, getter){
  const m = new Map();
  for (const i of items) for (const v of getter(i)) if (v) m.set(v, (m.get(v)||0) + 1);
  return [...m.entries()].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0], "pl"));
}

function openFilterForCurrentTab(){
  const status = activeStatus;
  const items = db.items.filter(i=>i.status === status);
  const f = {...(filterState[status] || {})};
  const chips = (key, entries, label)=> entries.length ? `<div class="aw-lbl">${label}</div><div class="aw-tags" data-key="${key}">${entries.slice(0,24).map(([v,n])=>`<button type="button" class="aw-tag${f[key]===v?" on":""}" data-v="${escapeHtml(v)}">${escapeHtml(key==="format" ? FORMATS[v] : v)} <small class="muted">${n}</small></button>`).join("")}</div>` : "";
  const years = countValues(items, i=>[finishedYear(i)].filter(Boolean).map(String)).sort((a,b)=>b[0]-a[0]);
  const overlay = openOverlay(`
    <div class="modal-header">Filtruj: ${escapeHtml(STATUS_LABELS[status])}</div>
    <div class="modal-body bk-filter">
      ${chips("author", countValues(items, i=>i.authors||[]), "Autor")}
      ${chips("genre", countValues(items, i=>i.genres||[]), "Gatunek")}
      ${chips("tag", countValues(items, i=>i.tags||[]), "Tag")}
      ${chips("format", countValues(items, i=>[i.format]), "Forma")}
      ${status === STATUS_READ ? chips("year", years, "Rok przeczytania") : ""}
      <div class="aw-lbl">Minimalna ocena</div>
      <div class="aw-tags" data-key="minRating">${[0,5,6,7,8,9].map(v=>`<button type="button" class="aw-tag${(f.minRating||0)===v?" on":""}" data-v="${v}">${v ? v + "+" : "Dowolna"}</button>`).join("")}</div>
    </div>
    <div class="modal-footer">
      <button class="btn secondary" id="flt-reset">Wyczyść</button>
      <button class="btn secondary" id="flt-cancel">Anuluj</button>
      <button class="btn" id="flt-apply">Pokaż</button>
    </div>`);
  overlay.querySelectorAll(".aw-tags").forEach(box=>{
    const key = box.dataset.key;
    box.querySelectorAll(".aw-tag").forEach(b=>b.addEventListener("click", ()=>{
      let v = b.dataset.v;
      if (key === "minRating") v = +v;
      f[key] = (f[key] === v && key !== "minRating") ? "" : v;
      box.querySelectorAll(".aw-tag").forEach(x=>x.classList.toggle("on", x === b && !!f[key] || (key==="minRating" && +x.dataset.v === f[key])));
    }));
  });
  function finish(v){ closeOverlay(overlay); if (v !== undefined) { if (v) filterState[status] = v; else delete filterState[status]; renderTable(status); updateFilterButton(); } }
  overlay.querySelector("#flt-cancel").addEventListener("click", ()=>finish());
  overlay.querySelector("#flt-reset").addEventListener("click", ()=>finish(null));
  overlay.querySelector("#flt-apply").addEventListener("click", ()=>finish(filterIsActive(f) ? f : null));
}

function openSortForCurrentTab(){
  const status = activeStatus;
  const cur = sortState[status];
  const overlay = openOverlay(`
    <div class="modal-header">Sortuj</div>
    <div class="modal-body"><div class="sort-menu" id="sort-menu-list"></div></div>
    <div class="modal-footer"><button class="btn secondary" id="sort-menu-cancel">Anuluj</button></div>`);
  const list = overlay.querySelector("#sort-menu-list");
  for (const o of SORT_OPTIONS) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn secondary sort-menu-item";
    if (cur && cur[0] === o.col && cur[1] === o.rev) b.classList.add("active");
    b.textContent = o.label;
    b.addEventListener("click", ()=>{ sortState[status] = [o.col, o.rev]; closeOverlay(overlay); renderTable(status); });
    list.appendChild(b);
  }
  overlay.querySelector("#sort-menu-cancel").addEventListener("click", ()=>closeOverlay(overlay));
}

const VIEW_MODES = [
  {v:"list", label:"Lista z okładkami"},
  {v:"covers", label:"Lista bez okładek"},
  {v:"grid", label:"Same okładki w kolumnach"},
];
function openViewMenu(){
  const overlay = openOverlay(`
    <div class="modal-header">Widok</div>
    <div class="modal-body"><div class="sort-menu" id="view-menu-list"></div></div>
    <div class="modal-footer"><button class="btn secondary" id="view-menu-cancel">Anuluj</button></div>`);
  const list = overlay.querySelector("#view-menu-list");
  for (const o of VIEW_MODES) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn secondary sort-menu-item";
    if ((db.settings.view||"list") === o.v) b.classList.add("active");
    b.textContent = o.label;
    b.addEventListener("click", ()=>{ db.settings.view = o.v; setDirty(true); closeOverlay(overlay); renderAll(); });
    list.appendChild(b);
  }
  overlay.querySelector("#view-menu-cancel").addEventListener("click", ()=>closeOverlay(overlay));
}

function renderAll(){
  for (const s of STATUS_ORDER) renderTable(s);
  renderStats();
  if (typeof refreshMenuTitle === "function") refreshMenuTitle();
  updateFilterButton();
}

function findItem(id){ return db.items.find(i=>i.id===id) || null; }


// ===== zdjęcia okładek =====
// ============================================================
// images.js — okładki z własnych zdjęć: wczytanie, przycięcie
// (np. zrzut ekranu ze sklepu) i zmniejszenie do JPEG (data URL)
// ============================================================

function loadImageFile(file){
  return new Promise((resolve, reject)=>{
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = ()=>resolve(img);
    img.onerror = ()=>{ URL.revokeObjectURL(url); reject(new Error("Nie udało się wczytać obrazu")); };
    img.src = url;
  });
}

// Zwraca data URL przyciętej okładki albo null (anulowano).
async function imageFileToDataUrl(file, maxW = 480){
  const img = await loadImageFile(file);
  const rect = await openCropDialog(img);
  URL.revokeObjectURL(img.src);
  if (!rect) return null;
  const scale = Math.min(1, maxW / rect.w);
  const c = document.createElement("canvas");
  c.width = Math.round(rect.w * scale); c.height = Math.round(rect.h * scale);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

// Zgaduje, gdzie na zrzucie ekranu jest okładka: najdłuższy pas wierszy, w których
// środek wyraźnie różni się od jednolitego tła po bokach.
function guessCoverRect(img){
  const W = 160, H = Math.max(1, Math.round(img.naturalHeight / img.naturalWidth * W));
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const px = (x,y)=>{ const i = (y*W+x)*4; return [d[i],d[i+1],d[i+2]]; };
  const diff = (a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])+Math.abs(a[2]-b[2]);
  const isImgRow = y=>{
    const l = px(1,y), r = px(W-2,y);
    if (diff(l, r) > 40) return false;
    let n = 0;
    for (let x = Math.round(W*.25); x < W*.75; x += 2) if (diff(l, px(x,y)) > 60) n++;
    return n > W*.1;
  };
  let best = null, start = -1;
  for (let y = 0; y <= H; y++) {
    const ok = y < H && isImgRow(y);
    if (ok && start < 0) start = y;
    if (!ok && start >= 0) { if (!best || y - start > best[1] - best[0]) best = [start, y]; start = -1; }
  }
  const sc = img.naturalWidth / W;
  if (!best || best[1] - best[0] < H * 0.12) return {x:0, y:0, w:img.naturalWidth, h:img.naturalHeight};
  const ym = Math.round((best[0]+best[1])/2), bg = px(1, ym);
  let x0 = 0, x1 = W-1;
  while (x0 < W/2 && diff(bg, px(x0, ym)) < 50) x0++;
  while (x1 > W/2 && diff(bg, px(x1, ym)) < 50) x1--;
  return {x: x0*sc, y: best[0]*sc, w: (x1-x0+1)*sc, h: (best[1]-best[0])*sc};
}

function openCropDialog(img){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">Przytnij okładkę</div>
      <div class="modal-body crop-body">
        <div class="crop-stage" id="crop-stage"><img id="crop-img" alt=""><div class="crop-box" id="crop-box"><i class="ch tl" data-h="tl"></i><i class="ch tr" data-h="tr"></i><i class="ch bl" data-h="bl"></i><i class="ch br" data-h="br"></i></div></div>
        <div class="crop-tools"><button type="button" class="aw-tag" id="crop-auto">Wykryj okładkę</button><button type="button" class="aw-tag" id="crop-23">Proporcje 2:3</button><button type="button" class="aw-tag" id="crop-all">Całe zdjęcie</button></div>
        <div class="aw-note">Przesuń ramkę palcem, rogami zmienisz jej rozmiar.</div>
      </div>
      <div class="modal-footer"><button class="btn secondary" id="crop-cancel">Anuluj</button><button class="btn" id="crop-ok">Użyj</button></div>`, {wide:true});
    overlay.classList.add("crop-overlay");
    const stage = overlay.querySelector("#crop-stage"), box = overlay.querySelector("#crop-box"), im = overlay.querySelector("#crop-img");
    im.src = img.src;
    const IW = img.naturalWidth, IH = img.naturalHeight;
    let r = guessCoverRect(img), k = 1, drag = null;
    function layout(){
      const maxW = stage.parentElement.clientWidth, maxH = Math.max(240, window.innerHeight * 0.55);
      k = Math.min(maxW / IW, maxH / IH);
      im.style.width = IW*k + "px"; im.style.height = IH*k + "px";
      stage.style.width = IW*k + "px"; stage.style.height = IH*k + "px";
      paint();
    }
    function clamp(){
      r.w = Math.max(Math.min(IW, 20), Math.min(r.w, IW)); r.h = Math.max(Math.min(IH, 20), Math.min(r.h, IH));
      r.x = Math.max(0, Math.min(r.x, IW - r.w)); r.y = Math.max(0, Math.min(r.y, IH - r.h));
    }
    function paint(){ clamp(); Object.assign(box.style, {left: r.x*k+"px", top: r.y*k+"px", width: r.w*k+"px", height: r.h*k+"px"}); }
    box.addEventListener("pointerdown", (e)=>{
      e.preventDefault();
      box.setPointerCapture(e.pointerId);
      drag = {h: e.target.dataset.h || "move", sx: e.clientX, sy: e.clientY, r: {...r}};
    });
    box.addEventListener("pointermove", (e)=>{
      if (!drag) return;
      const dx = (e.clientX - drag.sx)/k, dy = (e.clientY - drag.sy)/k, o = drag.r;
      if (drag.h === "move") { r.x = o.x + dx; r.y = o.y + dy; }
      else {
        let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
        if (drag.h.includes("l")) x0 = Math.min(x1 - 20, Math.max(0, x0 + dx));
        if (drag.h.includes("r")) x1 = Math.max(x0 + 20, Math.min(IW, x1 + dx));
        if (drag.h.includes("t")) y0 = Math.min(y1 - 20, Math.max(0, y0 + dy));
        if (drag.h.includes("b")) y1 = Math.max(y0 + 20, Math.min(IH, y1 + dy));
        r = {x:x0, y:y0, w:x1-x0, h:y1-y0};
      }
      paint();
    });
    const end = ()=>{ drag = null; };
    box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
    overlay.querySelector("#crop-auto").addEventListener("click", ()=>{ r = guessCoverRect(img); paint(); });
    overlay.querySelector("#crop-all").addEventListener("click", ()=>{ r = {x:0, y:0, w:IW, h:IH}; paint(); });
    overlay.querySelector("#crop-23").addEventListener("click", ()=>{
      const cx = r.x + r.w/2, cy = r.y + r.h/2;
      let h = r.h, w = h/1.5;
      if (w > IW) { w = IW; h = w*1.5; }
      if (h > IH) { h = IH; w = h/1.5; }
      r = {x:cx-w/2, y:cy-h/2, w, h}; paint();
    });
    function finish(v){ closeOverlay(overlay); window.removeEventListener("resize", layout); resolve(v); }
    overlay.querySelector("#crop-cancel").addEventListener("click", ()=>finish(null));
    overlay.querySelector("#crop-ok").addEventListener("click", ()=>{ clamp(); finish({x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.w), h:Math.round(r.h)}); });
    window.addEventListener("resize", layout);
    requestAnimationFrame(layout);
  });
}

// ============================================================
// cover-picker.js — okładka z własnego zdjęcia / zrzutu ekranu
// (z przycinaniem) albo z adresu URL.
// Zwraca: nowy obraz/adres, "" (usuń okładkę) lub null (anuluj).
// ============================================================

function openCoverPicker(book){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">Okładka</div>
      <div class="modal-body">
        ${book.cover ? `<div class="cp-cur"><img src="${escapeHtml(book.cover)}" alt=""></div>` : ""}
        <div class="cp-list">
          <label class="btn secondary cp-act"><input type="file" accept="image/*" id="cp-file" hidden>📷 Zdjęcie lub zrzut ekranu</label>
          <button type="button" class="btn secondary cp-act" id="cp-url">🔗 Adres obrazka (URL)</button>
        </div>
        <div class="aw-note">Zrzut ekranu ze sklepu możesz przyciąć do samej okładki.</div>
        <div class="aw-note err" id="cp-err" hidden></div>
      </div>
      <div class="modal-footer">
        ${book.cover ? '<button class="btn danger-outline" id="cp-remove" style="margin-right:auto">Usuń okładkę</button>' : ""}
        <button class="btn secondary" id="cp-cancel">Anuluj</button>
      </div>`);
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (isTopOverlay(overlay) && e.key === "Escape") finish(null); }
    document.addEventListener("keydown", onKey);
    overlay.querySelector("#cp-cancel").addEventListener("click", ()=>finish(null));
    const rm = overlay.querySelector("#cp-remove");
    if (rm) rm.addEventListener("click", ()=>finish(""));
    overlay.querySelector("#cp-file").addEventListener("change", async (e)=>{
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      try { const v = await imageFileToDataUrl(f); if (v) finish(v); }
      catch(err) { const el = overlay.querySelector("#cp-err"); el.hidden = false; el.textContent = err.message; }
    });
    overlay.querySelector("#cp-url").addEventListener("click", async ()=>{
      const v = await askText({title:"Adres okładki", prompt:"Wklej link do obrazka (https://…):", initial:""});
      if (v && /^https?:\/\//i.test(v.trim())) finish(v.trim());
    });
  });
}

// ===== okno książki =====
// ============================================================
// item-dialog.js — okno informacji o książce (przewijane strony jak
// w tv_db), edycja, zmiana statusu, aktualna strona, ocena
// ============================================================

function statusBadge(status){
  const c = (STATUS_INFO[status]||{}).color || "#9aa5b1";
  return `<span class="vd-status bk-st" style="--c:${c}">${escapeHtml(STATUS_LABELS[status]||"")}</span>`;
}
function vlRow(k, v){ return v ? `<div class="vl-row"><span class="vl-k">${escapeHtml(k)}</span><span class="vl-v">${v}</span></div>` : ""; }

// Tempo czytania (strony/dzień) od rozpoczęcia i przewidywana data końca.
function readingPace(item){
  const cur = Number(item.current_page)||0, pages = Number(item.pages)||0;
  if (!item.started_date || !cur) return null;
  const days = Math.max(1, (daysBetween(item.started_date, todayISODate()) || 0) + 1);
  const perDay = cur / days;
  let eta = "";
  if (pages > cur && perDay > 0) {
    const d = new Date(); d.setDate(d.getDate() + Math.ceil((pages - cur) / perDay));
    eta = isoOf(d);
  }
  return {perDay, eta, days};
}

function openViewDialog(id){
  const item = findItem(id);
  if (!item) return;
  const st = item.status;
  const pct = bookPct(item);
  const pages = Number(item.pages)||0, cur = Number(item.current_page)||0;
  const pace = readingPace(item);
  const inProgress = st === STATUS_READING || st === STATUS_PAUSED || st === STATUS_ABANDONED;

  let prog = "";
  if (inProgress) {
    prog = `<div class="vd-prog"><div class="vd-prog-row"><b>${pages ? `Strona ${cur} z ${pages}` : `Strona ${cur}`}</b><span>${pages ? `${pct}% · zostało ${Math.max(0,pages-cur)} ${pluralPages(Math.max(0,pages-cur))}` : ""}</span></div>
      <div class="vd-bar"><i style="width:${pct}%"></i></div>
      <div class="vd-pace"><div><small>Twoje tempo</small><b>${pace ? `${pace.perDay >= 10 ? Math.round(pace.perDay) : pace.perDay.toFixed(1).replace(".",",")} str./dzień` : "brak"}</b></div><div><small>${st === STATUS_READING ? "Skończysz około" : "Czytasz od"}</small><b>${st === STATUS_READING ? (pace && pace.eta ? escapeHtml(shortDate(pace.eta)) : "—") : escapeHtml(item.started_date ? shortDate(item.started_date) : "—")}</b></div></div></div>`;
  } else if (st === STATUS_READ && item.finished_date) {
    const d = item.started_date ? daysBetween(item.started_date, item.finished_date) : null;
    prog = `<div class="vd-prog"><div class="vd-prog-row"><b>Przeczytana ${escapeHtml(shortDate(item.finished_date))}</b><span>${d != null && d >= 0 ? `w ${d+1} ${polishPlural(d+1,"dzień","dni","dni")}` : ""}</span></div><div class="vd-bar"><i style="width:100%;background:#3ba55d"></i></div></div>`;
  }
  let acts = "";
  if (st === STATUS_READING) acts = `<button type="button" class="vd-act" data-act="page">Aktualna strona</button><button type="button" class="vd-act primary" data-act="finish">✓ Przeczytana</button>`;
  else if (st === STATUS_PLANNED) acts = `<button type="button" class="vd-act primary" data-act="start">▶ Zacznij czytać</button>`;
  else if (st === STATUS_PAUSED || st === STATUS_ABANDONED) acts = `<button type="button" class="vd-act" data-act="page">Aktualna strona</button><button type="button" class="vd-act primary" data-act="resume">▶ Wróć do czytania</button>`;
  else if (st === STATUS_READ) acts = `<button type="button" class="vd-act" data-act="rate">${normalizeRating(item.rating) ? "Zmień ocenę" : "Oceń"}</button><button type="button" class="vd-act" data-act="reread">↻ Czytam ponownie</button>`;

  const meta = [String(item.published||"").slice(0,4), pages ? `${pages} str.` : "", item.format !== "paper" ? FORMATS[item.format] : ""].filter(Boolean);
  const info = [
    vlRow("Autor", escapeHtml(authorsText(item))),
    vlRow("Tytuł oryginału", escapeHtml(item.original_title)),
    vlRow("Tłumacz", escapeHtml(item.translator)),
    vlRow("Seria", escapeHtml(item.series ? item.series + (item.series_no ? ` (tom ${item.series_no})` : "") : "")),
    vlRow("Wydawnictwo", escapeHtml(item.publisher)),
    vlRow("Wydanie", escapeHtml(item.edition)),
    vlRow("Data wydania", escapeHtml(item.published ? formatDateDMY(item.published) : "")),
    vlRow("Miejsce wydania", escapeHtml(item.publish_place)),
    vlRow("Strony", pages ? String(pages) : ""),
    vlRow("Forma", item.format && item.format !== "paper" ? escapeHtml(FORMATS[item.format]) : ""),
    vlRow("Język", escapeHtml(langName(item.language))),
    vlRow("ISBN", escapeHtml(item.isbn)),
  ].join("");
  const mine = [
    vlRow("Lista", escapeHtml(STATUS_LABELS[st])),
    vlRow("Ocena", normalizeRating(item.rating) ? `★ ${escapeHtml(formatRatingPl(item.rating))}` : ""),
    vlRow("Rozpoczęto", escapeHtml(item.started_date ? formatDateLong(item.started_date) : "")),
    vlRow("Przeczytano", escapeHtml(item.finished_date ? formatDateLong(item.finished_date) : "")),
    vlRow("Czytana razy", item.rereads ? String(item.rereads + 1) : ""),
    vlRow("Tagi", (item.tags||[]).map(t=>`<span class="view-tag">${escapeHtml(t)}</span>`).join("")),
  ].join("");

  const overlay = openOverlay(`
    <div class="modal-body has-tabs">
      <div class="tab-scroll vd-paged"><div class="vd-pages">
        <div class="vd-page vd-page-hero"><div class="vd-hero">
          <div class="vd-top bk-top${item.cover ? " has-bg" : ""}">
            ${item.cover ? `<div class="vd-bg" style="background-image:url('${escapeHtml(item.cover)}')"></div>` : ""}
            <div class="vd-top-in">
              ${item.cover ? `<div class="vd-poster"><img src="${escapeHtml(item.cover)}" alt="Okładka"></div>` : ""}
              <div class="vd-info">
                <div class="vd-title"></div>
                ${item.subtitle ? `<div class="vd-orig"></div>` : ""}
                <div class="vd-meta bk-authors"></div>
                ${meta.length ? `<div class="vd-meta">${escapeHtml(meta.join(" · "))}</div>` : ""}
                ${(item.genres||[]).length ? `<div class="vd-genres">${item.genres.slice(0,4).map(g=>`<span>${escapeHtml(g)}</span>`).join("")}</div>` : ""}
                ${normalizeRating(item.rating) ? `<div class="vd-rate">Ocena: <b>${escapeHtml(formatRatingPl(item.rating))}</b></div>` : statusBadge(st)}
              </div>
            </div>
          </div>
          ${prog}
          ${acts ? `<div class="vd-actions">${acts}</div>` : ""}
        </div></div>
        <div class="vd-page vd-page-rest"><div class="vd-page-title">Informacje</div>
          <div class="vd-list">
            ${info ? `<div class="vl-gh">Książka</div><div class="vl-grp">${info}</div>` : ""}
            <div class="vl-gh">Moje czytanie</div><div class="vl-grp">${mine}</div>
            ${item.description ? `<div class="vl-gh">Opis</div><div class="vl-grp"><div class="vl-desc"></div></div>` : ""}
            <div class="tmdb-status" id="bk-refresh-status"></div>
            <div style="margin-top:6px;"><button class="btn small secondary" id="bk-refresh-btn" type="button">Odśwież dane</button></div>
          </div>
        </div>
        ${item.review ? `<div class="vd-page vd-page-rest"><div class="vd-page-title">Moja recenzja</div>
          <div class="vd-list"><div class="vl-grp"><div class="vl-desc bk-review${item.review ? "" : " muted"}"></div></div>
          <div style="margin-top:10px"><button type="button" class="btn small secondary" id="bk-edit-review">Edytuj recenzję</button></div></div>
        </div>` : ""}
      </div></div>
    </div>
    <div class="modal-footer"><div class="vd-page-dots"><button type="button" class="on" aria-label="Strona 1"></button><button type="button" aria-label="Strona 2"></button>${item.review ? `<button type="button" aria-label="Strona 3"></button>` : ""}</div>
      <button class="btn secondary" id="close-view-btn">Zamknij</button>
      <button class="btn" id="edit-from-view-btn">Edytuj</button>
      <button class="btn danger" id="delete-from-view-btn">Usuń</button>
    </div>`, {wide:true});
  overlay.classList.add("vd-new", "bk-view");
  overlay.querySelector(".vd-title").textContent = item.title || "(bez tytułu)";
  // Strona 1 zawsze mieści się bez przewijania (jak w filmach i serialach):
  // okładka zmniejsza się do miejsca, które zostaje po tekście i przyciskach.
  const page1 = overlay.querySelector(".vd-page-hero");
  function fitHero(){
    const poster = page1 && page1.querySelector(".vd-poster");
    if (!poster || !page1.clientHeight) return;
    const wide = window.matchMedia("(min-width:700px)").matches;
    const maxW = wide ? Math.min(page1.clientWidth * 0.5, 440) : Math.min(page1.clientWidth * 0.62, 260);
    let h = maxW * 1.5;
    const apply = ()=>{ poster.style.height = Math.floor(h) + "px"; poster.style.width = Math.floor(h / 1.5) + "px"; };
    const fits = ()=> page1.scrollHeight <= page1.clientHeight + 1;
    apply();
    let guard = 120;
    while (!fits() && h > 80 && guard--) { h -= 6; apply(); }
  }
  if (typeof ResizeObserver !== "undefined" && page1) new ResizeObserver(()=>fitHero()).observe(page1);
  requestAnimationFrame(()=>requestAnimationFrame(fitHero));
  const orig = overlay.querySelector(".vd-orig"); if (orig) orig.textContent = item.subtitle;
  overlay.querySelector(".bk-authors").textContent = authorsText(item);
  const desc = overlay.querySelector(".vl-desc:not(.bk-review)"); if (desc) desc.textContent = item.description;
  const rv = overlay.querySelector(".bk-review"); if (rv) rv.textContent = item.review;

  // „Odśwież dane” (jak w filmach i serialach): pobiera dane książki z Google
  // Books / Open Library (po ISBN, a bez niego po tytule i autorze) i uzupełnia
  // tylko puste pola – niczego, co wpisałeś sam, nie nadpisuje.
  const refreshBtn = overlay.querySelector("#bk-refresh-btn");
  const refreshSt = overlay.querySelector("#bk-refresh-status");
  refreshBtn.addEventListener("click", async ()=>{
    refreshBtn.disabled = true; refreshBtn.textContent = "Pobieram…"; refreshSt.textContent = "";
    try {
      const isbn = cleanIsbn(item.isbn);
      const q = isbn || [item.title, (item.authors||[])[0]].filter(Boolean).join(" ");
      const list = q ? await searchBooks(q) : [];
      const key = normTitleKey(item.title);
      const hit = isbn ? list[0] : (list.find(h=>normTitleKey(h.title) === key) || list.find(h=>normTitleKey(h.title).startsWith(key)));
      if (!hit) { refreshSt.textContent = "Nie znaleziono tej książki w Google Books ani Open Library."; return; }
      const d = await bookDetails(hit);
      const before = JSON.stringify(item);
      const labels = {pages:"strony", published:"rok wydania", publisher:"wydawnictwo", isbn:"ISBN", language:"język", genres:"gatunki", description:"opis", cover:"okładkę",
        translator:"tłumacza", original_title:"tytuł oryginału", edition:"wydanie", publish_place:"miejsce wydania", series:"serię", subtitle:"podtytuł", authors:"autora"};
      const was = {}; for (const k of Object.keys(labels)) was[k] = JSON.stringify(item[k] || "");
      mergeHitInto(item, d, true);
      const added = Object.keys(labels).filter(k=>JSON.stringify(item[k] || "") !== was[k]).map(k=>labels[k]);
      if (JSON.stringify(item) !== before) {
        setDirty(true); renderAll();
        reopen();
        showToast(`Uzupełniono: ${added.join(", ")}` + (bnLastError ? " · Biblioteka Narodowa nie odpowiedziała" : ""));
        return;
      }
      refreshSt.textContent = "Wszystkie dostępne dane już są uzupełnione." + (bnLastError ? ` (Biblioteka Narodowa nie odpowiedziała: ${bnLastError})` : "");
    } catch(err) {
      refreshSt.textContent = "Nie udało się pobrać danych: " + (err.message || err);
    } finally {
      if (refreshBtn.isConnected) { refreshBtn.disabled = false; refreshBtn.textContent = "Odśwież dane"; }
    }
  });

  const pagesEl = overlay.querySelector(".vd-pages");
  const dots = overlay.querySelectorAll(".vd-page-dots button");
  dots.forEach((b,i)=>b.addEventListener("click", ()=>pagesEl.scrollTo({left: i * pagesEl.clientWidth, behavior:"smooth"})));
  pagesEl.addEventListener("scroll", ()=>{
    const i = Math.round(pagesEl.scrollLeft / Math.max(1, pagesEl.clientWidth));
    dots.forEach((b,j)=>b.classList.toggle("on", i===j));
  }, {passive:true});

  function close(){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); }
  function onKey(e){
    if (!isTopOverlay(overlay)) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight") pagesEl.scrollBy({left: pagesEl.clientWidth, behavior:"smooth"});
    if (e.key === "ArrowLeft") pagesEl.scrollBy({left: -pagesEl.clientWidth, behavior:"smooth"});
  }
  document.addEventListener("keydown", onKey);
  const reopen = ()=>{ close(); openViewDialog(id); };

  overlay.addEventListener("click", (e)=>{ if (e.target === overlay) close(); });
  overlay.querySelector("#close-view-btn").addEventListener("click", close);
  overlay.querySelector("#edit-from-view-btn").addEventListener("click", async ()=>{ close(); await openEditDialog(id); if (findItem(id)) openViewDialog(id); });
  overlay.querySelector("#delete-from-view-btn").addEventListener("click", async ()=>{ if (await deleteItem(id)) close(); });
  const rvb = overlay.querySelector("#bk-edit-review"); if (rvb) rvb.addEventListener("click", async ()=>{
    const v = await askLongText("Recenzja / notatki", item.review || "");
    if (v === null) return;
    item.review = v; setDirty(true); reopen();
    setTimeout(()=>{ const p = document.querySelector(".bk-view .vd-pages"); if (p) p.scrollTo({left: 2 * p.clientWidth}); }, 30);
  });
  overlay.querySelectorAll(".vd-act").forEach(b=>b.addEventListener("click", async ()=>{
    const act = b.dataset.act;
    if (act === "page") { if (await updateCurrentPage(id)) reopen(); return; }
    if (act === "finish") { if (await markFinished(id)) reopen(); return; }
    if (act === "start" || act === "resume") { changeStatus(item, STATUS_READING); setDirty(true); renderAll(); showToast(`Czytasz: ${item.title}`); reopen(); return; }
    if (act === "rate") { const r = await askRating(item); if (r !== null) { item.rating = r; setDirty(true); renderAll(); reopen(); } return; }
    if (act === "reread") {
      if (!await showConfirm("Czytam ponownie", `Przenieść „${item.title}” do Czytanych? Poprzednie przeczytanie zostanie zaliczone w statystykach.`)) return;
      item.rereads = (item.rereads||0) + 1;
      item.prev_reads = [...(item.prev_reads||[]), {started: item.started_date, finished: item.finished_date}];
      item.started_date = todayISODate(); item.finished_date = ""; item.current_page = 0; item.status = STATUS_READING;
      setDirty(true); renderAll(); reopen();
    }
  }));
}

// Zmiana listy + automatyczne daty (rozpoczęcia/zakończenia).
function changeStatus(item, status){
  const prev = item.status;
  item.status = status;
  if (status === STATUS_READING && !item.started_date) item.started_date = todayISODate();
  if (status === STATUS_READ) {
    if (!item.finished_date) item.finished_date = todayISODate();
    if (!item.started_date) item.started_date = item.finished_date;
    if (item.pages && item.current_page < item.pages) { logPages(item, item.pages - item.current_page, item.finished_date); item.current_page = item.pages; }
  } else if (prev === STATUS_READ) {
    item.finished_date = "";
  }
  if (status === STATUS_PLANNED && prev !== STATUS_PLANNED) { item.started_date = ""; item.current_page = 0; }
}

async function markFinished(id){
  const item = findItem(id);
  if (!item) return false;
  const r = await askRating(item, true);
  if (r === null) return false;
  changeStatus(item, STATUS_READ);
  if (r) item.rating = r;
  setDirty(true); renderAll();
  const y = new Date().getFullYear(), goal = Number((db.settings.goal||{})[y])||0;
  const n = db.items.filter(i=>i.status===STATUS_READ && finishedYear(i)===y).length;
  showToast(goal ? `Przeczytana! ${n}/${goal} w ${y} r. 🎉` : `Przeczytana: ${item.title} 🎉`);
  return true;
}

function askRating(item, finishing){
  return new Promise(resolve=>{
    const cur = normalizeRating(item.rating);
    const values = []; for (let v = 1; v <= 10; v += 0.5) values.push(v);
    const overlay = openOverlay(`
      <div class="modal-header">${finishing ? "Skończona! Jak oceniasz?" : "Oceń książkę"}</div>
      <div class="modal-body">
        <div class="msg-text" style="margin-bottom:12px;">„${escapeHtml(item.title)}”${cur ? `<br><small class="muted">Obecna ocena: ${escapeHtml(formatRatingPl(cur))}</small>` : ""}</div>
        <div class="rating-grid">${values.map(v=>`<button class="btn secondary rating-pick${Number.isInteger(v) ? "" : " half"}${cur && Math.abs(cur - v) < 0.01 ? " current" : ""}" data-r="${v}">${String(v).replace(".", ",")}</button>`).join("")}</div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="rate-cancel">Anuluj</button>
        <button class="btn secondary" id="rate-skip">${finishing ? "Bez oceny" : "Usuń ocenę"}</button>
      </div>`);
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (isTopOverlay(overlay) && e.key==="Escape") finish(null); }
    overlay.querySelectorAll(".rating-pick").forEach(b=>b.addEventListener("click", ()=>finish(parseFloat(b.dataset.r))));
    overlay.querySelector("#rate-skip").addEventListener("click", ()=>finish(finishing ? (cur || 0) : 0));
    overlay.querySelector("#rate-cancel").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

// Okno "Aktualna strona" (z listy i z okna informacji).
function updateCurrentPage(id){
  const item = findItem(id);
  if (!item) return Promise.resolve(false);
  return new Promise(resolve=>{
    const pages = Number(item.pages)||0;
    const overlay = openOverlay(`
      <div class="modal-header">Na której jesteś stronie?</div>
      <div class="modal-body">
        <div class="msg-text" style="margin-bottom:10px;">„${escapeHtml(item.title)}”${pages ? ` · ${pages} str.` : ""}</div>
        <div class="bk-page-in">
          <button type="button" class="btn secondary" data-d="-10">−10</button>
          <input class="entry" id="pg-input" type="number" inputmode="numeric" min="0" ${pages ? `max="${pages}"` : ""} value="${Number(item.current_page)||0}">
          <button type="button" class="btn secondary" data-d="10">+10</button>
        </div>
        <div class="bk-page-quick">${[5,20,50].map(n=>`<button type="button" class="aw-tag" data-d="${n}">+${n}</button>`).join("")}${pages ? `<button type="button" class="aw-tag" data-pct="1">%</button>` : ""}</div>
        ${pages ? `<div class="vd-bar" style="margin-top:12px"><i id="pg-bar" style="width:${bookPct(item)}%"></i></div><div class="muted bk-page-pct" id="pg-pct"></div>` : ""}
        <div class="error-text" id="pg-err"></div>
      </div>
      <div class="modal-footer">
        ${item.status === STATUS_READING ? '<button class="btn secondary" id="pg-done" style="margin-right:auto">✓ Skończona</button>' : ""}
        <button class="btn secondary" id="pg-cancel">Anuluj</button>
        <button class="btn" id="pg-ok">Zapisz</button>
      </div>`);
    const input = overlay.querySelector("#pg-input");
    const err = overlay.querySelector("#pg-err");
    const upd = ()=>{
      const v = parseInt(input.value, 10) || 0;
      const bar = overlay.querySelector("#pg-bar"), pct = overlay.querySelector("#pg-pct");
      if (bar && pages) { const p = Math.max(0, Math.min(100, Math.round(v/pages*100))); bar.style.width = p + "%"; pct.textContent = `${p}% · zostało ${Math.max(0, pages - v)} str.`; }
    };
    upd();
    setTimeout(()=>{ input.focus(); input.select(); }, 50);
    input.addEventListener("input", upd);
    overlay.querySelectorAll("[data-d]").forEach(b=>b.addEventListener("click", ()=>{
      let v = (parseInt(input.value, 10) || 0) + Number(b.dataset.d);
      v = Math.max(0, pages ? Math.min(pages, v) : v);
      input.value = v; upd();
    }));
    const pctBtn = overlay.querySelector("[data-pct]");
    if (pctBtn) pctBtn.addEventListener("click", async ()=>{
      const p = await askInt({title:"Procent", prompt:"Ile procent przeczytano (np. z czytnika)?", min:0, max:100});
      if (p !== null) { input.value = Math.round(pages * p / 100); upd(); }
    });
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(false); if (e.key==="Enter") ok(); }
    function ok(){
      const v = parseInt(input.value, 10);
      if (!Number.isFinite(v) || v < 0) { err.textContent = "Wpisz numer strony."; return; }
      if (pages && v > pages) { err.textContent = `Książka ma ${pages} stron.`; return; }
      const delta = v - (Number(item.current_page)||0);
      item.current_page = v;
      logPages(item, delta);
      if (item.status === STATUS_PLANNED) changeStatus(item, STATUS_READING);
      setDirty(true); renderAll();
      if (pages && v >= pages && item.status === STATUS_READING) { finish(true); markFinished(id); return; }
      finish(true);
    }
    document.addEventListener("keydown", onKey);
    overlay.querySelector("#pg-ok").addEventListener("click", ok);
    overlay.querySelector("#pg-cancel").addEventListener("click", ()=>finish(false));
    const done = overlay.querySelector("#pg-done");
    if (done) done.addEventListener("click", async ()=>{ finish(false); await markFinished(id); });
  });
}

function askLongText(title, initial){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title)}</div>
      <div class="modal-body"><textarea class="entry bk-ta" id="lt-input" rows="10" placeholder="Twoje wrażenia, ulubione cytaty…"></textarea></div>
      <div class="modal-footer"><button class="btn secondary" id="lt-cancel">Anuluj</button><button class="btn" id="lt-ok">Zapisz</button></div>`, {wide:true});
    const ta = overlay.querySelector("#lt-input");
    ta.value = initial || ""; setTimeout(()=>ta.focus(), 50);
    function finish(v){ closeOverlay(overlay); resolve(v); }
    overlay.querySelector("#lt-cancel").addEventListener("click", ()=>finish(null));
    overlay.querySelector("#lt-ok").addEventListener("click", ()=>finish(ta.value.trim()));
  });
}

async function deleteItem(id){
  const item = findItem(id);
  if (!item) return false;
  const ok = await showConfirm("Usuń książkę", `Czy na pewno usunąć „${item.title||""}”?`);
  if (!ok) return false;
  db.items = db.items.filter(i=>i.id!==id);
  setDirty(true); renderAll();
  return true;
}

// ------------------------------------------------------------
// Edycja / ręczne dodawanie
// ------------------------------------------------------------
async function openEditDialog(id){
  const item = findItem(id);
  if (!item) return;
  const res = await openItemDialog({item});
  if (res) { Object.assign(item, res); setDirty(true); renderAll(); }
}

function openItemDialog({item, preset}){
  return new Promise(resolve=>{
    const isNew = !item;
    const b = migrateItems([JSON.parse(JSON.stringify(item || {...(preset||{}), id: uuidv4(), addedAt: Date.now()}))])[0];
    if (isNew && preset && preset.status) b.status = preset.status;
    const ratingOpts = [`<option value="0">—</option>`]; for (let v = 10; v >= 1; v -= 0.5) ratingOpts.push(`<option value="${v}">${String(v).replace(".",",")}</option>`);
    const overlay = openOverlay(`
      <div class="modal-header">${isNew ? "Nowa książka" : "Edytuj książkę"}</div>
      <div class="modal-body bk-form">
        <div class="bk-form-top">
          <button type="button" class="bk-ecover bk-edit-only" id="ed-cover"></button>
          <div class="bk-form-tt">
            <input class="entry" id="ed-title" type="text" placeholder="Tytuł">
            <input class="entry" id="ed-subtitle" type="text" placeholder="Podtytuł (opcjonalnie)">
            <input class="entry" id="ed-authors" type="text" placeholder="Autor (kilku — po przecinku)">
            <div class="bk-form-btns bk-edit-only"><button type="button" class="btn small secondary" id="ed-cover-btn">Okładka…</button></div>
          </div>
        </div>
                <div class="bk-grid">
          <label>Lista<select class="entry" id="ed-status-sel">${STATUS_ORDER.map(s=>`<option value="${s}">${escapeHtml(STATUS_LABELS[s])}</option>`).join("")}</select></label>
          <label>Ocena<select class="entry" id="ed-rating">${ratingOpts.join("")}</select></label>
          <label>Liczba stron<input class="entry" id="ed-pages" type="number" inputmode="numeric" min="0"></label>
          <label id="ed-cur-wrap">Aktualna strona<input class="entry" id="ed-cur" type="number" inputmode="numeric" min="0"></label>
          <label>Rozpoczęto<input class="entry" id="ed-start" type="date"></label>
          <label id="ed-fin-wrap">Przeczytano<input class="entry" id="ed-fin" type="date"></label>
          <label class="bk-edit-only">Forma<select class="entry" id="ed-format">${Object.entries(FORMATS).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label>
          <label>Data / rok wydania<input class="entry" id="ed-published" type="text" placeholder="np. 2019"></label>
          <label>Wydawnictwo<input class="entry" id="ed-publisher" type="text"></label>
          <label>Tłumacz<input class="entry" id="ed-translator" type="text"></label>
          <label>Tytuł oryginału<input class="entry" id="ed-orig" type="text"></label>
          <label>Wydanie<input class="entry" id="ed-edition" type="text" placeholder="np. II"></label>
          <label>Miejsce wydania<input class="entry" id="ed-place" type="text"></label>
          <label>ISBN<input class="entry" id="ed-isbn" type="text" inputmode="numeric"></label>
          <label>Seria / cykl<input class="entry" id="ed-series" type="text"></label>
          <label>Tom<input class="entry" id="ed-series-no" type="text" inputmode="numeric"></label>
          <label>Język<input class="entry" id="ed-lang" type="text" placeholder="pl"></label>
          <label>Czytana razy<input class="entry" id="ed-rereads" type="number" min="1"></label>
        </div>
        <label class="bk-full">Gatunki (po przecinku)<input class="entry" id="ed-genres" type="text"></label>
        <label class="bk-full bk-edit-only">Tagi (po przecinku)<input class="entry" id="ed-tags" type="text" list="ed-tag-list" placeholder="np. prezent, biblioteka, klub książki"></label>
        <datalist id="ed-tag-list">${[...new Set(db.items.flatMap(i=>i.tags||[]))].map(t=>`<option value="${escapeHtml(t)}">`).join("")}</datalist>
        <label class="bk-full">Opis<textarea class="entry bk-ta" id="ed-desc" rows="4"></textarea></label>
        <label class="bk-full bk-edit-only">Moja recenzja / notatki<textarea class="entry bk-ta" id="ed-review" rows="4"></textarea></label>
        <div class="error-text" id="ed-err"></div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="ed-cancel">Anuluj</button>
        <button class="btn" id="ed-ok">${isNew ? "Dodaj" : "Zapisz"}</button>
      </div>`, {wide:true});
    overlay.classList.add("bk-edit");
    // Przy dodawaniu nowej książki: bez okładki, formy, tagów i recenzji (można je uzupełnić później w Edycji).
    if (isNew) overlay.classList.add("bk-adding");
    const $ = s=>overlay.querySelector(s);
    const set = (s, v)=>{ $(s).value = v ?? ""; };
    function fill(){
      set("#ed-title", b.title); set("#ed-subtitle", b.subtitle); set("#ed-authors", (b.authors||[]).join(", "));
      set("#ed-status-sel", b.status); set("#ed-rating", String(normalizeRating(b.rating) ? Math.round(normalizeRating(b.rating)*2)/2 : 0));
      set("#ed-pages", b.pages || ""); set("#ed-cur", b.current_page || ""); set("#ed-start", b.started_date); set("#ed-fin", b.finished_date);
      set("#ed-format", b.format); set("#ed-published", b.published); set("#ed-publisher", b.publisher); set("#ed-isbn", b.isbn);
      set("#ed-translator", b.translator); set("#ed-orig", b.original_title); set("#ed-edition", b.edition); set("#ed-place", b.publish_place);
      set("#ed-series", b.series); set("#ed-series-no", b.series_no); set("#ed-lang", b.language); set("#ed-rereads", (b.rereads||0) + 1);
      set("#ed-genres", (b.genres||[]).join(", ")); set("#ed-tags", (b.tags||[]).join(", ")); set("#ed-desc", b.description); set("#ed-review", b.review);
      paintCover(); syncVis();
    }
    function paintCover(){
      const c = $("#ed-cover");
      c.innerHTML = b.cover ? `<img src="${escapeHtml(b.cover)}" alt="">` : `<span>+ okładka</span>`;
    }
    function syncVis(){
      const s = $("#ed-status-sel").value;
      $("#ed-cur-wrap").style.display = (s === STATUS_READ || s === STATUS_PLANNED) ? "none" : "";
      $("#ed-fin-wrap").style.display = s === STATUS_READ ? "" : "none";
      if (s === STATUS_READ && !$("#ed-fin").value) $("#ed-fin").value = todayISODate();
      if (s === STATUS_READING && !$("#ed-start").value) $("#ed-start").value = todayISODate();
    }
    fill();
    $("#ed-status-sel").addEventListener("change", syncVis);
    const pickCover = async ()=>{
      b.title = $("#ed-title").value.trim() || b.title; b.authors = $("#ed-authors").value.split(",").map(s=>s.trim()).filter(Boolean); b.isbn = $("#ed-isbn").value.trim();
      const c = await openCoverPicker(b);
      if (c !== null) { b.cover = c; paintCover(); }
    };
    $("#ed-cover").addEventListener("click", pickCover);
    $("#ed-cover-btn").addEventListener("click", pickCover);
    function readForm(){
      b.title = $("#ed-title").value.trim(); b.subtitle = $("#ed-subtitle").value.trim();
      b.authors = $("#ed-authors").value.split(",").map(s=>s.trim()).filter(Boolean);
      b.rating = normalizeRating($("#ed-rating").value);
      b.pages = parseInt($("#ed-pages").value, 10) || 0;
      b.current_page = parseInt($("#ed-cur").value, 10) || 0;
      b.started_date = $("#ed-start").value; b.finished_date = $("#ed-fin").value;
      b.format = $("#ed-format").value; b.published = $("#ed-published").value.trim(); b.publisher = $("#ed-publisher").value.trim();
      b.isbn = $("#ed-isbn").value.trim(); b.series = $("#ed-series").value.trim(); b.series_no = $("#ed-series-no").value.trim();
      b.translator = $("#ed-translator").value.trim(); b.original_title = $("#ed-orig").value.trim(); b.edition = $("#ed-edition").value.trim(); b.publish_place = $("#ed-place").value.trim();
      b.language = $("#ed-lang").value.trim(); b.rereads = Math.max(0, (parseInt($("#ed-rereads").value, 10) || 1) - 1);
      b.genres = $("#ed-genres").value.split(",").map(s=>s.trim()).filter(Boolean);
      b.tags = $("#ed-tags").value.split(",").map(s=>s.trim()).filter(Boolean);
      b.description = $("#ed-desc").value.trim(); b.review = $("#ed-review").value.trim();
    }
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (isTopOverlay(overlay) && e.key==="Escape") finish(null); }
    document.addEventListener("keydown", onKey);
    $("#ed-cancel").addEventListener("click", ()=>finish(null));
    $("#ed-ok").addEventListener("click", ()=>{
      const prevPage = item ? Number(item.current_page)||0 : 0;
      readForm();
      if (!b.title) { $("#ed-err").textContent = "Podaj tytuł."; $("#ed-title").focus(); return; }
      if (isNew && !overlay.dataset.dupOk) {
        const same = findSameBook(b);
        if (same) { overlay.dataset.dupOk = "1"; $("#ed-err").textContent = `„${same.title}” jest już w bazie (${STATUS_LABELS[same.status]}). Kliknij „Dodaj” jeszcze raz, żeby dodać mimo to.`; return; }
      }
      if (b.pages && b.current_page > b.pages) { $("#ed-err").textContent = "Aktualna strona jest większa niż liczba stron."; return; }
      const newStatus = $("#ed-status-sel").value;
      if (b.current_page !== prevPage && newStatus !== STATUS_READ) logPages(b, b.current_page - prevPage);
      b.status = item ? item.status : b.status;
      if (newStatus !== b.status || isNew) {
        const fin = b.finished_date;
        if (isNew) b.status = STATUS_PLANNED;
        changeStatus(b, newStatus);
        if (fin) b.finished_date = fin;
      }
      if (b.status === STATUS_READ && b.pages && b.current_page < b.pages) b.current_page = b.pages;
      finish(b);
    });
  });
}

// ===== dodawanie =====
// ============================================================
// add-wizard.js — dodawanie książki (jak kreator w tv_db):
// 1) na którą listę, 2) formularz z danymi wpisywanymi ręcznie
// ============================================================

function normTitleKey(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/ł/g,"l").replace(/[^a-z0-9]+/g,""); }
function cleanIsbn(s){ return String(s||"").replace(/[^0-9Xx]/g, "").toUpperCase(); }

// Ta sama książka już w bazie (ISBN albo tytuł + pierwszy autor).
function findSameBook(b, excludeId){
  const isbn = cleanIsbn(b.isbn);
  const k = normTitleKey(b.title) + "|" + normTitleKey((b.authors||[])[0]);
  return db.items.find(i=>i.id !== excludeId && ((isbn && cleanIsbn(i.isbn) === isbn) || (normTitleKey(i.title) + "|" + normTitleKey((i.authors||[])[0])) === k)) || null;
}

// ============================================================
// books-api.js — wyszukiwanie książek i okładek:
// Google Books (bez klucza, opcjonalnie z kluczem) + Open Library.
// Oba serwisy są darmowe i działają bezpośrednio z przeglądarki (CORS).
// ============================================================

const GB_API = "https://www.googleapis.com/books/v1/volumes";
const OL_API = "https://openlibrary.org";
const OL_COVERS = "https://covers.openlibrary.org/b";

async function fetchJson(url, {timeout=15000}={}){
  const ctl = new AbortController();
  const t = setTimeout(()=>ctl.abort(), timeout);
  try {
    const r = await fetch(url, {signal: ctl.signal});
    if (!r.ok) {
      let msg = "";
      try { const j = await r.json(); msg = (j && j.error && (j.error.message || j.error)) || ""; } catch(_) {}
      const e = new Error(`Błąd serwera (${r.status})${msg ? ": " + String(msg).slice(0, 200) : ""}`); e.status = r.status; e.detail = String(msg || ""); throw e;
    }
    return await r.json();
  } catch(e) {
    if (e.name === "AbortError") { const x = new Error("Serwer nie odpowiada (przekroczono czas)"); x.timeout = true; throw x; }
    if (e instanceof TypeError) throw new Error("Brak połączenia z serwerem");
    throw e;
  } finally { clearTimeout(t); }
}
// Jedno ponowienie przy przekroczeniu czasu lub błędzie 5xx (Open Library bywa wolne).
async function fetchJsonRetry(url, opts){
  try { return await fetchJson(url, opts); }
  catch(e) {
    if (!(e.timeout || (e.status >= 500))) throw e;
    await new Promise(r=>setTimeout(r, 600));
    return fetchJson(url, opts);
  }
}

function looksLikeIsbn(s){ const c = cleanIsbn(s); return (c.length === 10 || c.length === 13) && /^\d{9,12}[\dX]$/.test(c) && !/\s[a-z]/i.test(s); }
function stripHtml(s){ const d = document.createElement("div"); d.innerHTML = String(s||"").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n"); return (d.textContent || "").replace(/\n{3,}/g, "\n\n").trim(); }

// ---------- Google Books ----------
function gbCover(links, big){
  if (!links) return "";
  let u = links.thumbnail || links.smallThumbnail || "";
  if (!u) return "";
  u = u.replace(/^http:/, "https:").replace("&edge=curl", "");
  if (big) u = u.replace(/&zoom=\d/, "&zoom=1") + "&fife=w600-h900";
  return u;
}
function gbNormalize(v){
  const i = v.volumeInfo || {};
  const ids = i.industryIdentifiers || [];
  const isbn = (ids.find(x=>x.type==="ISBN_13") || ids.find(x=>x.type==="ISBN_10") || {}).identifier || "";
  const cats = [];
  for (const c of (i.categories||[])) for (const p of String(c).split("/")) { const t = p.trim(); if (t && t !== "General" && !cats.includes(t)) cats.push(t); }
  return {
    src:"google", gb_id: v.id, ol_key:"",
    title: i.title || "", subtitle: i.subtitle || "", authors: i.authors || [],
    published: String(i.publishedDate||"").slice(0,10), year: String(i.publishedDate||"").slice(0,4),
    publisher: i.publisher || "", pages: i.pageCount || 0, isbn,
    language: i.language || "", genres: cats.slice(0,5), description: stripHtml(i.description || ""),
    cover: gbCover(i.imageLinks, false), coverLarge: gbCover(i.imageLinks, true),
  };
}
// Google Books bez klucza ma wspólny, zwykle wyczerpany limit (błąd 429/403).
// Wtedy pomijamy Google do końca sesji i podpowiadamy dodanie darmowego klucza.
let gbBlocked = false;
function gbKey(){ return (db.settings && db.settings.gb_key) || ""; }
function gbQuotaError(){ const e = new Error("Google Books chwilowo niedostępne (limit zapytań) – wyniki z pozostałych źródeł"); e.quota = true; return e; }
async function gbSearch(q, opts){
  if (gbBlocked && !gbKey()) throw gbQuotaError();
  const key = gbKey() ? `&key=${encodeURIComponent(gbKey())}` : "";
  const extra = (opts && opts.lang) ? `&langRestrict=${opts.lang}` : "";
  try {
    const d = await fetchJson(`${GB_API}?q=${encodeURIComponent(q)}&maxResults=20&printType=books${extra}${key}`, {timeout: 9000});
    return (d.items || []).map(gbNormalize).filter(h=>h.title);
  } catch(e) {
    if (e.status === 429 || e.status === 403) {
      if (!gbKey()) { gbBlocked = true; throw gbQuotaError(); }
      const x = new Error(e.status === 429 ? "Google Books: limit zapytań klucza wyczerpany" : `Google Books: klucz odrzucony – ${gbKeyHint(e.detail)}`); x.quota = true; x.detail = e.detail; throw x;
    }
    if (e.status === 400 && /key/i.test(e.detail||"")) { const x = new Error("Google Books: nieprawidłowy klucz API"); x.quota = true; x.detail = e.detail; throw x; }
    throw e;
  }
}
// Tłumaczy typowe komunikaty Google na wskazówki po polsku.
function gbKeyHint(detail){
  const d = String(detail||"");
  if (/has not been used|is disabled|SERVICE_DISABLED|not been enabled/i.test(d)) return "w projekcie Google Cloud nie jest włączone Books API (Biblioteka → Books API → Włącz; po włączeniu odczekaj kilka minut)";
  if (/referer|referrer/i.test(d)) return "ograniczenie „Strony internetowe” nie obejmuje tego adresu (dodaj https://szymonsechawer.github.io/*)";
  if (/blocked|API_KEY_SERVICE_BLOCKED/i.test(d)) return "ograniczenia klucza nie obejmują Books API";
  return d || "sprawdź klucz w Google Cloud";
}
async function gbDetails(id){
  const key = gbKey() ? `?key=${encodeURIComponent(gbKey())}` : "";
  return gbNormalize(await fetchJson(`${GB_API}/${encodeURIComponent(id)}${key}`));
}

// ---------- Open Library ----------
const OL_FIELDS = "key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median,isbn,subject,publisher,language,cover_edition_key";
function olCover(id, size){ return id ? `${OL_COVERS}/id/${id}-${size||"M"}.jpg` : ""; }
function olNormalize(d){
  const lang = (d.language||[]).includes("pol") ? "pl" : ((d.language||[])[0] || "");
  return {
    src:"openlibrary", gb_id:"", ol_key: d.key || "",
    title: d.title || "", subtitle: d.subtitle || "", authors: (d.author_name||[]).slice(0,4),
    published: d.first_publish_year ? String(d.first_publish_year) : "", year: d.first_publish_year ? String(d.first_publish_year) : "",
    publisher: (d.publisher||[])[0] || "", pages: d.number_of_pages_median || 0,
    isbn: ((d.isbn||[]).find(x=>x.length===13) || (d.isbn||[])[0] || ""),
    language: lang, genres: (d.subject||[]).filter(s=>s.length < 30).slice(0,5), description: "",
    cover: olCover(d.cover_i, "M"), coverLarge: olCover(d.cover_i, "L"),
  };
}
// Wyszukiwanie po ISBN: dokładne wydanie (rok, wydawca, strony, okładka
// tego wydania), a nie dane całego dzieła z pierwszego wydania.
async function olEditionByIsbn(isbn){
  const e = await fetchJsonRetry(`${OL_API}/isbn/${encodeURIComponent(isbn)}.json`, {timeout: 15000});
  let authors = [];
  try {
    const keys = (e.authors||[]).map(a=>a.key).filter(Boolean).slice(0, 4);
    if (!keys.length && e.works && e.works[0]) {
      const w = await fetchJson(`${OL_API}${e.works[0].key}.json`);
      keys.push(...(w.authors||[]).map(a=>a.author && a.author.key).filter(Boolean).slice(0, 4));
    }
    authors = (await Promise.all(keys.map(k=>fetchJson(`${OL_API}${k}.json`).then(a=>a.name||"").catch(()=>"")))).filter(Boolean);
  } catch(_) {}
  const year = (String(e.publish_date||"").match(/\d{4}/)||[""])[0];
  const cov = (e.covers||[]).find(c=>c > 0);
  const lang = ((e.languages||[])[0]||{}).key ? String(e.languages[0].key).split("/").pop() : "";
  const ex = olEditionExtras(e);
  return {
    src:"openlibrary", gb_id:"", ol_key: (e.works && e.works[0] && e.works[0].key) || "",
    title: e.title || "", subtitle: e.subtitle || "", authors,
    published: year, year, publisher: (e.publishers||[])[0] || "", pages: e.number_of_pages || 0, isbn,
    language: lang === "pol" ? "pl" : lang, genres: (e.subjects||[]).filter(x=>typeof x === "string" && x.length < 30).slice(0,5), description: "",
    cover: cov ? olCover(cov, "M") : "", coverLarge: cov ? olCover(cov, "L") : "",
    ...ex,
  };
}
// Tłumacz, tytuł oryginału, wydanie, miejsce i seria z rekordu wydania Open Library.
function olEditionExtras(e){
  let tr = (e.contributors||[]).filter(c=>/t[łl]umacz|transl|przek/i.test(c.role||"")).map(c=>c.name).filter(Boolean);
  if (!tr.length) {
    const bs = String(e.by_statement||"") + " " + (e.contributions||[]).join(" ; ");
    const m = bs.match(/(?:prze[łl](?:o[żz]y[łl](?:a)?|\.)?|t[łl]um(?:\.|aczenie|aczy[łl](?:a)?)?|translated by)\s*:?\s*([^;\[\]\/(]+?)(?:\s*[;\[\/(]|\.?\s*$)/i);
    if (m) tr = [m[1].trim().replace(/[.,]$/, "")];
  }
  const ser = String((e.series||[])[0]||"").replace(/\s*;\s*(t\.|tom)?\s*\d+.*$/i, "").trim();
  const serNo = (String((e.series||[])[0]||"").match(/;\s*(?:t\.|tom)?\s*(\d+)/i)||[])[1] || "";
  return {
    translator: tr.join(", "),
    original_title: String(e.translation_of||"").trim(),
    edition: String(e.edition_name||"").trim(),
    publish_place: String((e.publish_places||[])[0]||"").replace(/[:;,.\s]+$/, ""),
    series: ser, series_no: serNo,
  };
}
async function olSearch(q, isIsbn){
  if (isIsbn) {
    try { const h = await olEditionByIsbn(cleanIsbn(q)); return h.title ? [h] : []; }
    catch(e) { if (e.status === 404) return []; throw e; }
  }
  const param = isIsbn ? `isbn=${encodeURIComponent(cleanIsbn(q))}` : `q=${encodeURIComponent(q)}`;
  const d = await fetchJsonRetry(`${OL_API}/search.json?${param}&limit=20&lang=pl&fields=${OL_FIELDS}`, {timeout: 20000});
  return (d.docs || []).map(olNormalize).filter(h=>h.title);
}
async function olWorkDescription(key){
  if (!key) return "";
  try {
    const w = await fetchJson(`${OL_API}${key}.json`);
    const d = w.description;
    return stripHtml(typeof d === "string" ? d : (d && d.value) || "");
  } catch(e) { return ""; }
}

// ---------- Biblioteka Narodowa (data.bn.org.pl) ----------
// Polskie wydania opisane w pełni: tłumacz, tytuł oryginału, wydanie, seria,
// miejsce wydania. Szukamy po ISBN (rekord MARC 21).
const BN_API = "https://data.bn.org.pl/api/institutions/bibs.json";
function bnSub(rec, tag){
  const out = [];
  for (const f of ((rec.marc && rec.marc.fields) || [])) {
    if (!f[tag] || typeof f[tag] !== "object") continue;
    const m = {}; for (const sf of (f[tag].subfields || [])) for (const [k, v] of Object.entries(sf)) (m[k] = m[k] || []).push(String(v));
    m._ind2 = f[tag].ind2; out.push(m);
  }
  return out;
}
const bnClean = s=>String(s||"").replace(/\s*[\/:;,.=]\s*$/, "").replace(/^\[|\]$/g, "").trim();
const bnName = s=>{ const t = String(s||"").replace(/\(\d{3,4}-?\d{0,4}\)/g, "").replace(/\s*[\/:;,=]\s*$/, "").replace(/([a-ząćęłńóśźż]{2,})\.\s*$/i, "$1").trim(); const m = t.match(/^([^,]+),\s*(.+)$/); return m ? `${m[2].trim()} ${m[1].trim()}` : t; };
function bnNormalize(rec, isbn){
  const f245 = bnSub(rec, "245")[0] || {};
  const title = bnClean((f245.a||[]).join(" ")), subtitle = bnClean((f245.b||[]).join(" "));
  const resp = (f245.c||[]).join(" ");
  // tłumacz: pola 700 z rolą tłumacza, a w zapasie opis odpowiedzialności z 245 $c
  let tr = bnSub(rec, "700").filter(m=>/t[łl]umacz|przek|trl/i.test([...(m.e||[]), ...(m["4"]||[])].join(" "))).map(m=>bnName((m.a||[])[0]));
  if (!tr.length) { const mm = resp.match(/(?:prze[łl]o[żz]y[łl]a?|prze[łl]\.|przek[łl]ad|t[łl]umaczy[łl]a?|t[łl]umaczenie|t[łl]\.)\s*(?:z\s+\S+\s+)?:?\s*([^;\[\]]+)/i); if (mm) tr = [bnClean(mm[1])]; }
  let orig = "";
  for (const m of bnSub(rec, "246")) if (/oryg/i.test((m.i||[]).join(" ")) || m._ind2 === "1") { orig = bnClean((m.a||[]).join(" ")); break; }
  if (!orig) { const m = bnSub(rec, "765")[0]; if (m && m.t) orig = bnClean(m.t[0]); }
  if (!orig) { const m = bnSub(rec, "240")[0]; if (m && m.a) orig = bnClean(m.a[0]); }
  if (!orig && rec.title && rec.title.includes(" / ")) orig = bnClean(rec.title.split(" / ").slice(1).join(" / "));
  const pub = bnSub(rec, "264")[0] || bnSub(rec, "260")[0] || {};
  const year = (String((pub.c||[])[0] || rec.publicationYear || "").match(/\d{4}/)||[""])[0];
  const pagesTxt = ((bnSub(rec, "300")[0]||{}).a||[""])[0];
  const pageNums = (pagesTxt.match(/\d+/g)||[]).map(Number);
  const ser = bnSub(rec, "490")[0] || {};
  const authors = bnSub(rec, "100").map(m=>bnName((m.a||[])[0])).filter(Boolean);
  return {
    src:"bn", gb_id:"", ol_key:"",
    title, subtitle, authors,
    published: year, year, publisher: bnClean((pub.b||[])[0]), pages: pageNums.length ? Math.max(...pageNums.slice(0,2)) : 0, isbn,
    language: rec.language === "polski" ? "pl" : "", genres: String(rec.genre||"").split(/\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ])/).map(x=>x.trim()).filter(Boolean).slice(0,4),
    description: "", cover: "", coverLarge: "",
    translator: tr.filter(Boolean).join(", "), original_title: orig, edition: bnClean(((bnSub(rec, "250")[0]||{}).a||[""])[0]),
    publish_place: bnClean((pub.a||[])[0]), series: bnClean((ser.a||[])[0]), series_no: ((String((ser.v||[])[0]||"").match(/\d+/))||[""])[0],
  };
}
// Przeglądarka może blokować bezpośrednie zapytania do BN z innej strony (CORS).
// Wtedy próbujemy przez publiczne pośredniki – wysyłany jest tylko numer ISBN.
const BN_PROXIES = [
  u=>u,
  u=>"https://api.allorigins.win/raw?url=" + encodeURIComponent(u),
  u=>"https://corsproxy.io/?url=" + encodeURIComponent(u),
];
let bnWorking = 0;   // zapamiętany sposób, który ostatnio zadziałał
let bnLastError = "";
async function bnFetch(url){
  const order = [bnWorking, ...BN_PROXIES.keys()].filter((v,i,a)=>a.indexOf(v) === i);
  let last;
  for (const i of order) {
    try { const d = await fetchJson(BN_PROXIES[i](url), {timeout: 12000}); bnWorking = i; bnLastError = ""; return d; }
    catch(e) { last = e; }
  }
  bnLastError = (last && last.message) || "brak połączenia";
  throw last || new Error("Biblioteka Narodowa: brak połączenia");
}
async function bnByIsbn(isbn){
  const d = await bnFetch(`${BN_API}?isbnIssn=${encodeURIComponent(isbn)}&limit=5`);
  const rec = (d.bibs || []).find(b=>!b.deleted) || null;
  return rec ? bnNormalize(rec, isbn) : null;
}
const BN_EXTRA_KEYS = ["translator","original_title","edition","publish_place","series","series_no"];

// ---------- Wspólne wyszukiwanie ----------
function hitKey(h){
  const norm = s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"");
  return norm(h.title) + "|" + norm((h.authors||[])[0]).slice(0,12);
}
// Szuka w wybranych źródłach (Ustawienia → Wyszukiwanie) równolegle.
// onUpdate({list, pending, errors}) jest wołane po odpowiedzi każdego źródła,
// więc wyniki pokazują się od razu, bez czekania na wolniejszy serwis.
// Duplikaty są łączone (brakujące okładki/strony uzupełniane z drugiego źródła).
async function searchBooks(q, onUpdate){
  const query = String(q||"").trim();
  if (!query) return [];
  const isIsbn = looksLikeIsbn(query);
  const src = (db.settings && db.settings.source) || "both";
  const sources = [];
  const want = isIsbn ? cleanIsbn(query) : "";
  const isbnMatch = (h)=>{ const c = cleanIsbn(h.isbn); return !want || !c || c === want || (want.length === 13 && want.slice(3,12) === c.slice(0,9)) || (c.length === 13 && c.slice(3,12) === want.slice(0,9)); };
  if (src !== "openlibrary") sources.push({name:"Google Books", run: async ()=>(await gbSearch(isIsbn ? `isbn:${cleanIsbn(query)}` : query)).filter(isbnMatch).map(h=>isIsbn ? {...h, isbn: want} : h)});
  if (src !== "google") { const ol = {name:"Open Library", run: ()=>olSearch(query, isIsbn)}; if (isIsbn) sources.unshift(ol); else sources.push(ol); }
  if (isIsbn) sources.unshift({name:"Biblioteka Narodowa", run: async ()=>{ const h = await bnByIsbn(want); return h && h.title ? [h] : []; }});
  const lists = {}, errors = {};
  const pending = new Set(sources.map(s=>s.name));
  const merged = ()=>{
    const ls = sources.map(s=>lists[s.name]).filter(Boolean);
    const out = [], byKey = new Map();
    const maxLen = ls.length ? Math.max(...ls.map(l=>l.length)) : 0;
    for (let i = 0; i < maxLen; i++) for (const l of ls) {
      const h0 = l[i]; if (!h0) continue;
      const h = {...h0};
      const k = hitKey(h), prev = byKey.get(k);
      if (prev) {
        if (!prev.cover && h.cover) { prev.cover = h.cover; prev.coverLarge = h.coverLarge; }
        if (!prev.pages && h.pages) prev.pages = h.pages;
        if (!prev.ol_key && h.ol_key) prev.ol_key = h.ol_key;
        if (!prev.isbn && h.isbn) prev.isbn = h.isbn;
        if (!prev.genres.length && h.genres.length) prev.genres = h.genres;
        if (!prev.publisher && h.publisher) prev.publisher = h.publisher;
        if (!prev.description && h.description) prev.description = h.description;
        for (const k of BN_EXTRA_KEYS) if (!prev[k] && h[k]) prev[k] = h[k];
        continue;
      }
      byKey.set(k, h); out.push(h);
    }
    // po ISBN to zawsze jedno wydanie - łączymy wyniki wszystkich źródeł w jeden
    if (isIsbn && out.length > 1) {
      const base = {...out[0]};
      for (const h of out.slice(1)) for (const k of Object.keys(h)) if ((!base[k] || (Array.isArray(base[k]) && !base[k].length)) && h[k] && (!Array.isArray(h[k]) || h[k].length)) base[k] = h[k];
      return [base];
    }
    return out;
  };
  await Promise.all(sources.map(async s=>{
    try { lists[s.name] = await s.run(); }
    catch(e) { errors[s.name] = e; }
    pending.delete(s.name);
    if (onUpdate) onUpdate({list: merged(), pending: [...pending], errors});
  }));
  const out = merged();
  if (isIsbn) for (const h of out) if (!h.cover) { h.cover = `${OL_COVERS}/isbn/${want}-M.jpg?default=false`; h.coverLarge = `${OL_COVERS}/isbn/${want}-L.jpg?default=false`; }
  if (!out.length && Object.keys(errors).length === sources.length) throw Object.values(errors).find(e=>!e.quota) || Object.values(errors)[0];
  return out;
}

// Pełniejsze dane po wybraniu wyniku (opis z Open Library, gdy brak).
async function bookDetails(hit){
  const h = {...hit};
  try {
    if (h.src === "google" && h.gb_id) {
      const d = await gbDetails(h.gb_id);
      for (const k of Object.keys(d)) if (d[k] && (!h[k] || (Array.isArray(h[k]) && !h[k].length) || k === "description" || k === "coverLarge")) h[k] = d[k];
    }
  } catch(e) {}
  const isbn = cleanIsbn(h.isbn);
  if (isbn && h.src !== "bn" && !h.translator) {
    try { const b = await bnByIsbn(isbn); if (b) for (const k of [...BN_EXTRA_KEYS, "publisher", "pages"]) if (b[k] && !h[k]) h[k] = b[k]; } catch(_) {}
  }
  if (isbn && !(h.translator || h.original_title || h.edition)) {
    try {
      const e = await fetchJson(`${OL_API}/isbn/${encodeURIComponent(isbn)}.json`, {timeout: 12000});
      const ex = olEditionExtras(e);
      for (const k of Object.keys(ex)) if (ex[k] && !h[k]) h[k] = ex[k];
      if (!h.ol_key && e.works && e.works[0]) h.ol_key = e.works[0].key;
    } catch(_) {}
  }
  if (!h.description && h.ol_key) h.description = await olWorkDescription(h.ol_key);
  return h;
}

// Kandydaci na okładkę: różne wydania z obu serwisów + okładka po ISBN.
async function findCovers(book){
  const out = [], seen = new Set();
  const add = (thumb, full, label)=>{ if (!thumb || seen.has(thumb)) return; seen.add(thumb); out.push({thumb, full: full || thumb, label: label || ""}); };
  const title = book.title || "", author = (book.authors||[])[0] || "";
  if (book.cover && !book.cover.startsWith("data:")) add(book.cover, book.cover, "Obecna");
  const isbn = cleanIsbn(book.isbn);
  const jobs = [];
  if (isbn) jobs.push(fetchJson(`${OL_API}/search.json?isbn=${isbn}&fields=cover_i`).then(d=>{ for (const x of d.docs||[]) if (x.cover_i) add(olCover(x.cover_i,"M"), olCover(x.cover_i,"L"), "ISBN · Open Library"); }).catch(()=>{}));
  const gq = [title, author].filter(Boolean).join(" ");
  jobs.push(gbSearch(gq).then(list=>{ for (const h of list) add(h.cover, h.coverLarge, [h.publisher, h.year].filter(Boolean).join(" · ") || "Google Books"); }).catch(()=>{}));
  jobs.push((async ()=>{
    let key = book.ol_key;
    if (!key) {
      const d = await fetchJsonRetry(`${OL_API}/search.json?title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ""}&limit=5&fields=key,cover_i`);
      for (const x of d.docs||[]) if (x.cover_i) add(olCover(x.cover_i,"M"), olCover(x.cover_i,"L"), "Open Library");
      key = d.docs && d.docs[0] && d.docs[0].key;
    }
    if (!key) return;
    const e = await fetchJson(`${OL_API}${key}/editions.json?limit=60`);
    for (const ed of e.entries||[]) for (const c of (ed.covers||[]).filter(c=>c > 0).slice(0,1)) {
      add(olCover(c,"M"), olCover(c,"L"), [(ed.publishers||[])[0], String(ed.publish_date||"").slice(-4)].filter(Boolean).join(" · ") || "Open Library");
    }
  })().catch(()=>{}));
  await Promise.all(jobs);
  return out;
}


// ---- Wyszukiwanie książek w internecie (przywrócone z book_db 1.x):
// Google Books + Open Library, kreator: lista → wyszukaj → potwierdź ----
const AW_ICON_SCAN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 7V4h3M21 7V4h-3M3 17v3h3M21 17v3h-3M7 8v8M10 8v8M13 8v8M16 8v8"/></svg>`;
const canScanBarcodes = typeof window !== "undefined" && "BarcodeDetector" in window && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
function findSameHit(h){
  const same = findSameBook(h);
  if (same) return same;
  return h.gb_id ? (db.items.find(i=>i.gb_id === h.gb_id) || null) : null;
}
function mergeHitInto(b, h, onlyEmpty){
  const put = (k, v)=>{ if (v == null || v === "" || (Array.isArray(v) && !v.length)) return; if (onlyEmpty && b[k] && !(Array.isArray(b[k]) && !b[k].length)) return; b[k] = v; };
  put("title", h.title); put("subtitle", h.subtitle); put("authors", h.authors);
  put("pages", h.pages); put("published", h.published || h.year); put("publisher", h.publisher);
  put("isbn", h.isbn); put("language", h.language); put("genres", h.genres); put("description", h.description);
  put("cover", h.coverLarge || h.cover); put("gb_id", h.gb_id); put("ol_key", h.ol_key);
  put("translator", h.translator); put("original_title", h.original_title); put("edition", h.edition); put("publish_place", h.publish_place);
  put("series", h.series); put("series_no", h.series_no);
}
function hitRow(h, onPick, have){
  const row = document.createElement("button");
  row.type = "button"; row.className = "aw-r";
  row.innerHTML = `${h.cover ? `<img src="${escapeHtml(h.cover)}" alt="" loading="lazy">` : `<span class="aw-ph"></span>`}<span class="aw-rt"><b></b><small class="bk-hit-a"></small><small></small></span>${have ? `<span class="aw-have gs-st gs-${escapeHtml(have.status)}">${escapeHtml(STATUS_SHORT[have.status]||"")}</span>` : ""}`;
  const img = row.querySelector("img");
  if (img) img.addEventListener("error", ()=>{ const s = document.createElement("span"); s.className = "aw-ph"; img.replaceWith(s); });
  row.querySelector("b").textContent = h.title + (h.subtitle ? `. ${h.subtitle}` : "");
  row.querySelector(".bk-hit-a").textContent = (h.authors||[]).join(", ");
  row.querySelectorAll("small")[1].textContent = [h.year, h.publisher, h.pages ? `${h.pages} str.` : "", h.language && h.language !== "pl" ? langName(h.language) : ""].filter(Boolean).join(" · ");
  row.addEventListener("click", onPick);
  return row;
}

function openBookWizard(opts){
  let status = (activeMain === "books" && activeStatus) ? activeStatus : STATUS_READING;
  let hit = null, step = 1, searchSeq = 0, lastQuery = (opts && opts.query) || "";

  const overlay = openOverlay(`<div class="aw" id="aw">
    <div class="aw-hd"><button type="button" class="aw-back" id="aw-back">‹ Wstecz</button><span class="aw-sp"></span><button type="button" class="aw-cancel" id="aw-cancel">Anuluj</button></div>
    <div class="aw-steps"><i></i><i></i><i></i></div>
    <div class="aw-body" id="aw-body"></div>
    <div class="aw-foot" id="aw-foot"></div>
  </div>`);
  const modal = overlay.querySelector(".modal");
  modal.classList.add("aw-modal");
  const body = overlay.querySelector("#aw-body");
  const foot = overlay.querySelector("#aw-foot");
  const backBtn = overlay.querySelector("#aw-back");

  function close(){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); }
  function onKey(e){ if (isTopOverlay(overlay) && e.key === "Escape") close(); }
  document.addEventListener("keydown", onKey);
  overlay.querySelector("#aw-cancel").addEventListener("click", close);
  backBtn.addEventListener("click", ()=>{ if (step > 1) { step--; render(); } });

  function render(){
    body.classList.remove("aw-hero-mode");
    overlay.querySelectorAll(".aw-steps i").forEach((el, i)=>el.classList.toggle("on", i < step));
    backBtn.style.visibility = step > 1 ? "visible" : "hidden";
    if (step === 1) renderStep1(); else if (step === 2) renderStep2(); else renderStep3();
  }

  function renderStep1(){
    body.innerHTML = `<div class="aw-q">Na którą listę?</div>
      <div class="aw-stl">${STATUS_ORDER.slice(0,3).concat(STATUS_ORDER.slice(3)).map(s=>`<button type="button" class="aw-st${s===status?" on":""}" data-s="${s}"><span class="aw-dot" style="background:${STATUS_INFO[s].color}"></span><span class="aw-stt">${escapeHtml(STATUS_LABELS[s])}<small>${escapeHtml(STATUS_INFO[s].sub)}</small></span><span class="aw-radio"></span></button>`).join("")}</div>`;
    body.querySelectorAll(".aw-st").forEach(b=>b.addEventListener("click", ()=>{ status = b.dataset.s; renderStep1(); }));
    foot.innerHTML = `<button type="button" class="btn aw-main" id="aw-next">Dalej: wyszukaj książkę ›</button>`;
    foot.querySelector("#aw-next").addEventListener("click", ()=>{ step = 2; render(); });
  }

  function renderStep2(){
    body.innerHTML = `<div class="aw-q">Jaka książka?</div>
      <div class="aw-sb"><span class="aw-sbi">⌕</span><input type="search" id="aw-q" placeholder="Tytuł, autor lub ISBN" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">${canScanBarcodes ? `<button type="button" class="aw-scan" id="aw-scan" aria-label="Skanuj kod kreskowy">${AW_ICON_SCAN}</button>` : ""}</div>
      <div class="aw-res" id="aw-res"></div>`;
    foot.innerHTML = `<button type="button" class="btn secondary aw-main" id="aw-manual">Wpisz ręcznie</button>`;
    foot.querySelector("#aw-manual").addEventListener("click", ()=>{ close(); openManual(null); });
    const q = body.querySelector("#aw-q");
    const res = body.querySelector("#aw-res");
    let t = null;
    q.addEventListener("input", ()=>{ clearTimeout(t); t = setTimeout(()=>runSearch(q.value, res), 450); });
    q.addEventListener("keydown", (e)=>{ if (e.key === "Enter") { clearTimeout(t); runSearch(q.value, res); q.blur(); } });
    const scan = body.querySelector("#aw-scan");
    if (scan) scan.addEventListener("click", async ()=>{
      const code = await scanBarcode();
      if (code) { q.value = code; runSearch(code, res); }
    });
    if (lastQuery) { q.value = lastQuery; runSearch(lastQuery, res); }
    else setTimeout(()=>q.focus(), 60);
    if (!lastQuery) res.innerHTML = `<div class="aw-note">Wyszukiwanie w Google Books i Open Library.${canScanBarcodes ? " Możesz też zeskanować kod kreskowy z tyłu książki." : ""}</div>`;
  }

  async function runSearch(text, res){
    const seq = ++searchSeq;
    const query = String(text||"").trim();
    lastQuery = query;
    if (!query) { res.innerHTML = ""; return; }
    res.innerHTML = `<div class="aw-note">Szukam…</div>`;
    const draw = ({list, pending, errors})=>{
      if (seq !== searchSeq) return;
      res.innerHTML = "";
      const notes = [];
      if (pending.length) notes.push(`Szukam jeszcze w: ${pending.join(", ")}…`);
      for (const [name, e] of Object.entries(errors)) notes.push(e.quota ? e.message : `${name}: ${e.message}`);
      if (!list.length && !pending.length) notes.push(Object.keys(errors).length ? "Nie udało się wyszukać. Spróbuj za chwilę albo dodaj ręcznie." : "Nic nie znaleziono. Spróbuj innej pisowni (np. bez polskich znaków) albo dodaj ręcznie.");
      for (const r of list) {
        const have = findSameHit(r);
        res.appendChild(hitRow(r, async ()=>{
          if (have) {
            const ok = await showConfirm("Już masz tę książkę", `„${have.title}” jest już w bazie (${STATUS_LABELS[have.status]}). Dodać mimo to?`);
            if (!ok) return;
          }
          hit = r; step = 3; render();
        }, have));
      }
      if (notes.length) {
        const n = document.createElement("div");
        n.className = "aw-note" + (!list.length && !pending.length && Object.keys(errors).length ? " err" : "");
        n.textContent = notes.join(" · ");
        if (list.length) res.appendChild(n); else res.prepend(n);
      }
    };
    try { await searchBooks(query, draw); }
    catch(err) { /* komunikat już pokazany przez draw() */ }
  }

  function renderStep3(){
    body.classList.add("aw-hero-mode");
    const paint = (h)=>{
      const cover = h.coverLarge || h.cover;
      body.innerHTML = `<div class="vd-pages aw-pages"><div class="vd-page vd-page-hero aw-hero"><div class="vd-hero"><div class="vd-top${cover ? " has-bg" : ""}">
          ${cover ? `<div class="vd-bg" style="background-image:url('${escapeHtml(h.cover)}')"></div>` : ""}
          <div class="vd-top-in">
            <button type="button" class="vd-poster bk-cover-btn" id="aw-cover" title="Zmień okładkę">${cover ? `<img src="${escapeHtml(cover)}" alt="Okładka">` : `<span>+ okładka</span>`}</button>
            <div class="vd-info"><div class="vd-title"></div><div class="vd-meta bk-authors"></div><div class="vd-meta" id="aw-fi"></div>
              <button type="button" class="btn small secondary" id="aw-chg-cover">Zmień okładkę</button></div>
          </div></div></div></div>
        <div class="vd-page vd-page-rest aw-rest"><div class="vd-page-title">Informacje</div><div class="aw-vl"></div></div></div>`;
      body.querySelector(".vd-title").textContent = h.title + (h.subtitle ? `. ${h.subtitle}` : "");
      body.querySelector(".bk-authors").textContent = (h.authors||[]).join(", ");
      body.querySelector("#aw-fi").textContent = [h.year, h.pages ? `${h.pages} str.` : ""].filter(Boolean).join(" · ");
      const rows = [vlRow("Tytuł oryginału", escapeHtml(h.original_title)), vlRow("Tłumacz", escapeHtml(h.translator)),
        vlRow("Seria", escapeHtml(h.series ? h.series + (h.series_no ? ` (tom ${h.series_no})` : "") : "")),
        vlRow("Wydawnictwo", escapeHtml(h.publisher)), vlRow("Wydanie", escapeHtml(h.edition)), vlRow("Rok wydania", escapeHtml(h.published)), vlRow("Miejsce wydania", escapeHtml(h.publish_place)), vlRow("Strony", h.pages ? String(h.pages) : ""),
        vlRow("Język", escapeHtml(langName(h.language))), vlRow("ISBN", escapeHtml(h.isbn)), vlRow("Gatunki", escapeHtml((h.genres||[]).join(", "))),
        vlRow("Źródło", h.src === "google" ? "Google Books" : h.src === "bn" ? "Biblioteka Narodowa" : "Open Library")].join("");
      const vl = body.querySelector(".aw-vl");
      vl.innerHTML = `<div class="vl-gh">Szczegóły</div><div class="vl-grp">${rows}</div>${h.description ? `<div class="vl-gh">Opis</div><div class="vl-grp"><div class="vl-desc"></div></div>` : ""}`;
      const d = vl.querySelector(".vl-desc"); if (d) d.textContent = h.description;
      const change = async ()=>{
        const c = await openCoverPicker({...h, cover: h.coverLarge || h.cover});
        if (c !== null) { h.cover = c; h.coverLarge = c; paint(h); }
      };
      body.querySelector("#aw-cover").addEventListener("click", change);
      body.querySelector("#aw-chg-cover").addEventListener("click", change);
      const pagesEl = body.querySelector(".aw-pages");
      const dots = foot.querySelectorAll(".aw-dots button");
      dots.forEach((b,i)=>b.addEventListener("click", ()=>pagesEl.scrollTo({left: i * pagesEl.clientWidth, behavior:"smooth"})));
      pagesEl.addEventListener("scroll", ()=>{ const i = Math.round(pagesEl.scrollLeft / Math.max(1, pagesEl.clientWidth)); dots.forEach((b,j)=>b.classList.toggle("on", i===j)); }, {passive:true});
    };
    foot.innerHTML = `<div class="vd-page-dots aw-dots"><button type="button" class="on" aria-label="Strona 1"></button><button type="button" aria-label="Strona 2"></button></div><div class="aw-two"><button type="button" class="btn secondary aw-main" id="aw-edit">Edytuj…</button><button type="button" class="btn aw-main" id="aw-add">✓ Dodaj</button></div>`;
    paint(hit);
    const want = hit;
    bookDetails(hit).then(d=>{ if (hit === want && step === 3 && body.isConnected) { Object.assign(hit, d, {cover: hit.cover, coverLarge: hit.coverLarge || d.coverLarge}); paint(hit); } }).catch(()=>{});
    foot.querySelector("#aw-edit").addEventListener("click", ()=>{ close(); openManual(hit); });
    foot.querySelector("#aw-add").addEventListener("click", ()=>quickAdd(hit));
  }

  async function quickAdd(h){
    const b = migrateItems([{id: uuidv4(), addedAt: Date.now(), status: STATUS_PLANNED}])[0];
    mergeHitInto(b, h, false);
    if (h.cover && h.cover.startsWith("data:")) b.cover = h.cover;
    if (status === STATUS_READ) {
      const r = await askRating(b, true);
      if (r === null) return;
      b.rating = r;
    }
    changeStatus(b, status);
    db.items.push(b);
    setDirty(true);
    close();
    if (activeMain !== "books" || activeStatus !== status) goBooks(status);
    renderAll();
    showToast(`Dodano: ${b.title}`);
  }

  async function openManual(h){
    const preset = {status};
    if (h) { const tmp = migrateItems([{}])[0]; mergeHitInto(tmp, h, false); Object.assign(preset, tmp); delete preset.id; }
    const result = await openItemDialog({item:null, preset});
    if (result) {
      db.items.push(result);
      setDirty(true);
      if (activeMain !== "books" || activeStatus !== result.status) goBooks(result.status);
      renderAll();
      showToast(`Dodano: ${result.title}`);
    }
  }

  if (opts && opts.query) { step = 2; }
  render();
}

// Skaner kodu kreskowego (ISBN / EAN-13) — działa w Chrome na Androidzie.
async function scanBarcode(){
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}}); }
  catch(e) { await showAlert("Aparat niedostępny", "Nie udało się uruchomić aparatu: " + (e.message || e), "error"); return null; }
  return new Promise(resolve=>{
    const overlay = openOverlay(`<div class="modal-header">Skanuj kod kreskowy</div>
      <div class="modal-body"><div class="bk-scan"><video playsinline muted autoplay></video><i></i></div><div class="aw-note">Skieruj aparat na kod z tyłu książki (ISBN).</div></div>
      <div class="modal-footer"><button class="btn secondary" id="sc-cancel">Anuluj</button></div>`);
    const video = overlay.querySelector("video");
    video.srcObject = stream;
    let done = false;
    const det = new BarcodeDetector({formats:["ean_13","ean_8","upc_a","code_128"]});
    function finish(v){ if (done) return; done = true; stream.getTracks().forEach(t=>t.stop()); closeOverlay(overlay); resolve(v); }
    overlay.querySelector("#sc-cancel").addEventListener("click", ()=>finish(null));
    (async function loop(){
      while (!done) {
        try {
          if (video.readyState >= 2) {
            const codes = await det.detect(video);
            const c = codes.map(x=>x.rawValue).find(v=>/^97[89]\d{10}$/.test(v)) || codes.map(x=>x.rawValue).find(v=>/^\d{10,13}$/.test(v));
            if (c) { if (navigator.vibrate) navigator.vibrate(60); finish(c); return; }
          }
        } catch(e) {}
        await new Promise(r=>setTimeout(r, 250));
      }
    })();
  });
}

// ===== szukanie =====
// ============================================================
// search.js — wyszukiwanie we własnej bazie (tytuł, autor, seria, #tag)
// ============================================================

function foldPl(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l"); }

function matchesSearch(i, q){
  const query = foldPl(q).trim();
  if (!query) return true;
  if (query.startsWith("#")) {
    const tokens = query.replace(/#/g, " ").split(/[,\s]+/).filter(Boolean);
    const hay = foldPl((i.tags||[]).join(" "));
    return tokens.every(t=>hay.includes(t));
  }
  const hay = foldPl([i.title, i.subtitle, authorsText(i), i.series, i.isbn, i.publisher, i.translator, i.original_title, (i.tags||[]).join(" ")].join(" "));
  return query.split(/[,\s]+/).filter(Boolean).every(t=>hay.includes(t));
}


// ===== statystyki =====
// ============================================================
// stats.js — statystyki: ogólne, wybrany rok, autorzy i gatunki
// ============================================================

let statsYear = new Date().getFullYear();

function readBooks(){ return db.items.filter(i=>i.status === STATUS_READ); }
// Wszystkie przeczytania (łącznie z ponownymi) jako {item, year}.
function readEvents(){
  const out = [];
  for (const i of db.items) {
    for (const p of (i.prev_reads||[])) if (p && p.finished) out.push({item:i, date:p.finished, year:+p.finished.slice(0,4)});
    if (i.status === STATUS_READ) out.push({item:i, date:i.finished_date, year: finishedYear(i)});
  }
  return out;
}
// Strony przeczytane danego dnia (z dziennika czytania).
function pagesByDay(){
  const m = new Map();
  for (const i of db.items) for (const e of (i.log||[])) m.set(e.d, (m.get(e.d)||0) + e.p);
  return m;
}

function tile(label, value, lines, cls){
  return `<div class="st-t ${cls||""}"><small>${escapeHtml(label)}</small><b>${value}</b>${lines && lines.length ? `<div class="st-l">${lines.map(l=>`<span>${l}</span>`).join("")}</div>` : ""}</div>`;
}
function section(title, inner){ return `<div class="stats-section"><h3>${escapeHtml(title)}</h3>${inner}</div>`; }
function barChart(cols, monthMode){
  const max = Math.max(1, ...cols.map(c=>c.v));
  return `<div class="week-chart${monthMode ? " months" : ""}">${cols.map(c=>`<div class="week-chart-col${c.v>0?" has-value":""}${c.cur?" today":""}"><div class="week-chart-value">${c.v ? fmtNum(c.v) : ""}</div><div class="week-chart-bar-wrap"><div class="week-chart-bar" style="height:${Math.round(c.v/max*100)}%"></div></div><div class="week-chart-label">${escapeHtml(c.l)}</div></div>`).join("")}</div>`;
}
function shareList(entries, total, limit){
  if (!entries.length) return `<div class="muted">Brak danych.</div>`;
  const max = entries[0][1];
  return `<div class="genre-stats-list">${entries.slice(0, limit||10).map(([name, n])=>`<div class="genre-stat-row"><div class="genre-stat-name">${escapeHtml(name)}</div><div class="genre-bar-track"><div class="genre-bar-fill" style="width:${(n/max*100).toFixed(1)}%"></div></div><div class="genre-stat-pct">${n}</div></div>`).join("")}</div>`;
}

function renderStats(){
  if (!document.getElementById("bk-st-general")) return;
  renderStatsGeneral();
  renderStatsMore();
}

function renderStatsGeneral(){
  const el = document.getElementById("bk-st-general");
  const now = new Date(), y = now.getFullYear(), today = todayISODate();
  const events = readEvents();
  const read = readBooks();
  const thisYear = events.filter(e=>e.year === y);
  const reading = db.items.filter(i=>i.status === STATUS_READING);
  const planned = db.items.filter(i=>i.status === STATUS_PLANNED);
  const totalPages = db.items.reduce((s,i)=>s + pagesReadOf(i), 0);
  const byDay = pagesByDay();
  const yearPages = [...byDay.entries()].filter(([d])=>d.startsWith(String(y))).reduce((s,[,p])=>s+p, 0);
  const dayOfYear = Math.floor((now - new Date(y,0,1)) / 86400000) + 1;
  const plannedPages = planned.reduce((s,i)=>s + (Number(i.pages)||0), 0);
  const leftReading = reading.reduce((s,i)=>s + Math.max(0, (Number(i.pages)||0) - (Number(i.current_page)||0)), 0);
  const rated = read.filter(i=>normalizeRating(i.rating));
  const avg = rated.length ? rated.reduce((s,i)=>s + normalizeRating(i.rating), 0) / rated.length : 0;

  // Wyzwanie
  const goal = Number((db.settings.goal||{})[y]) || 0;
  let goalHtml = "";
  if (goal) {
    const n = thisYear.length, pct = Math.min(100, Math.round(n/goal*100));
    const expected = goal * dayOfYear / (new Date(y,11,31) - new Date(y,0,1) + 86400000) * 86400000;
    const diff = Math.round(n - expected);
    const note = n >= goal ? "Cel osiągnięty! 🎉" : diff > 0 ? `${diff} ${pluralBooks(diff)} przed planem` : diff < 0 ? `${-diff} ${pluralBooks(-diff)} za planem` : "Dokładnie według planu";
    goalHtml = `<div class="st-t st-w bk-goal"><small>Wyzwanie ${y}</small><b>${n} <span class="muted bk-of">/ ${goal}</span></b><div class="st-bar"><span class="st-bs" style="width:${pct}%"></span></div><div class="st-l"><span>${escapeHtml(note)} · ${pct}%</span></div></div>`;
  } else {
    goalHtml = `<button type="button" class="st-t st-w bk-goal bk-goal-set" id="st-set-goal"><small>Wyzwanie ${y}</small><b class="bk-goal-cta">Ustaw cel na ten rok ›</b></button>`;
  }

  // Ten tydzień (strony dziennie)
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay()+6)%7));
  const DN = ["Pn","Wt","Śr","Cz","Pt","So","Nd"];
  const week = DN.map((l, k)=>{ const d = new Date(monday); d.setDate(monday.getDate()+k); const iso = isoOf(d); return {l, v: byDay.get(iso)||0, cur: iso === today}; });
  const weekSum = week.reduce((s,c)=>s+c.v, 0);

  // Ostatnie 12 miesięcy (książki)
  const months = [];
  for (let k = 11; k >= 0; k--) {
    const d = new Date(y, now.getMonth() - k, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
    months.push({l: MONTHS_SHORT[d.getMonth()], v: events.filter(e=>String(e.date||"").startsWith(key)).length, cur: k === 0});
  }

  const durations = read.map(i=>i.started_date && i.finished_date ? daysBetween(i.started_date, i.finished_date) + 1 : null).filter(d=>d != null && d > 0);
  const avgDays = durations.length ? durations.reduce((a,b)=>a+b,0)/durations.length : 0;
  const withPages = read.filter(i=>i.pages);
  const avgPages = withPages.length ? withPages.reduce((s,i)=>s+i.pages,0)/withPages.length : 0;

  el.innerHTML = `<div class="st-tiles">
      ${tile("Przeczytane", fmtNum(events.length), [`${thisYear.length} w ${y} r.`, `${new Set(read.flatMap(i=>i.authors)).size} autorów`], "st-ser")}
      ${tile("Strony", fmtNum(totalPages), [`${fmtNum(yearPages)} w ${y} r.`, `≈ ${yearPages/dayOfYear < 10 ? (yearPages/dayOfYear).toFixed(1).replace(".",",") : fmtNum(yearPages/dayOfYear)} dziennie`], "st-mov")}
      ${goalHtml}
      ${tile("Czytane teraz", reading.length, [leftReading ? `${fmtNum(leftReading)} str. do końca` : "—"], "st-ser")}
      ${tile("Do przeczytania", planned.length, [plannedPages ? `${fmtNum(plannedPages)} stron` : "—"], "st-mov")}
      ${tile("Średnia ocena", avg ? avg.toFixed(1).replace(".",",") : "—", [`${rated.length} ${polishPlural(rated.length,"ocena","oceny","ocen")}`])}
      ${tile("Średnio", avgPages ? `${fmtNum(avgPages)} <span class="bk-unit">str.</span>` : "—", [avgDays ? `czytasz ${avgDays.toFixed(0)} ${polishPlural(Math.round(avgDays),"dzień","dni","dni")}` : "brak dat"])}
    </div>
    ${section(`Strony w tym tygodniu · ${fmtNum(weekSum)}`, barChart(week))}
    ${section("Przeczytane książki · ostatnie 12 miesięcy", barChart(months, true))}
    ${weekSum === 0 && !byDay.size ? `<div class="st-note">Wykres stron wypełnia się, gdy aktualizujesz aktualną stronę w czytanych książkach.</div>` : ""}`;
  const sg = el.querySelector("#st-set-goal");
  if (sg) sg.addEventListener("click", ()=>setGoalDialog(y));
}

function renderStatsYear(){
  const el = document.getElementById("bk-st-year");
  if (!el) return;   // sekcja „Wybrany rok” usunięta ze statystyk
  const events = readEvents();
  const years = [...new Set(events.map(e=>e.year).filter(Boolean).concat([new Date().getFullYear()]))].sort((a,b)=>b-a);
  if (!years.includes(statsYear)) statsYear = years[0];
  const evs = events.filter(e=>e.year === statsYear);
  const books = evs.map(e=>e.item);
  const pages = books.reduce((s,i)=>s + (Number(i.pages)||0), 0);
  const rated = books.filter(i=>normalizeRating(i.rating));
  const avg = rated.length ? rated.reduce((s,i)=>s+normalizeRating(i.rating),0)/rated.length : 0;
  const longest = books.filter(i=>i.pages).sort((a,b)=>b.pages-a.pages)[0];
  const best = rated.slice().sort((a,b)=>normalizeRating(b.rating)-normalizeRating(a.rating)).slice(0, 3);
  const months = MONTHS_SHORT.map((l, m)=>({l, v: evs.filter(e=>+String(e.date).slice(5,7) === m+1).length, cur: statsYear === new Date().getFullYear() && m === new Date().getMonth()}));
  const goal = Number((db.settings.goal||{})[statsYear]) || 0;
  el.innerHTML = `<div class="bk-years">${years.map(yy=>`<button type="button" class="aw-tag${yy===statsYear?" on":""}" data-y="${yy}">${yy}</button>`).join("")}</div>
    <div class="st-tiles">
      ${tile("Książki", books.length, goal ? [`cel: ${goal} (${Math.min(100, Math.round(books.length/goal*100))}%)`] : [], "st-ser")}
      ${tile("Strony", fmtNum(pages), [books.length ? `≈ ${fmtNum(pages/books.length)} na książkę` : ""], "st-mov")}
      ${tile("Średnia ocena", avg ? avg.toFixed(1).replace(".",",") : "—", [])}
      ${tile("Najdłuższa", longest ? `${fmtNum(longest.pages)} <span class="bk-unit">str.</span>` : "—", longest ? [escapeHtml(longest.title)] : [])}
    </div>
    ${section(`Przeczytane w ${statsYear} r. (miesiące)`, barChart(months, true))}
    ${best.length ? section("Najwyżej ocenione", `<div class="bk-best">${best.map(i=>`<button type="button" class="bk-best-i" data-id="${escapeHtml(i.id)}"><span><b>${escapeHtml(i.title)}</b><small>${escapeHtml(authorsText(i))}</small></span><em>★ ${escapeHtml(formatRatingPl(i.rating))}</em></button>`).join("")}</div>`) : ""}
    ${books.length ? section(`Przeczytane w ${statsYear} r. (${books.length})`, `<div class="bk-best" id="st-shelf"></div>`) : `<div class="muted" style="padding:10px 4px">Brak przeczytanych książek w ${statsYear} r.</div>`}`;
  el.querySelectorAll("[data-y]").forEach(b=>b.addEventListener("click", ()=>{ statsYear = +b.dataset.y; renderStatsYear(); }));
  el.querySelectorAll(".bk-best-i").forEach(b=>b.addEventListener("click", ()=>openViewDialog(b.dataset.id)));
  const shelf = el.querySelector("#st-shelf");
  if (shelf) {
    shelf.innerHTML = evs.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(e=>`<button type="button" class="bk-best-i" data-id="${escapeHtml(e.item.id)}"><span><b>${escapeHtml(e.item.title)}</b><small>${escapeHtml(authorsText(e.item))}${e.date ? " · " + escapeHtml(shortDate(e.date)) : ""}</small></span>${normalizeRating(e.item.rating) ? `<em>★ ${escapeHtml(formatRatingPl(e.item.rating))}</em>` : ""}</button>`).join("");
    shelf.querySelectorAll(".bk-best-i").forEach(b=>b.addEventListener("click", ()=>openViewDialog(b.dataset.id)));
  }
}

function renderStatsMore(){
  const el = document.getElementById("bk-st-more");
  const read = readBooks();
  const all = db.items;
  const authors = countValues(read, i=>i.authors||[]);
  const authorsAll = countValues(all, i=>i.authors||[]);
  const genres = countValues(read, i=>i.genres||[]);
  const publishers = countValues(read, i=>[i.publisher]);
  const langs = countValues(read, i=>[langName(i.language)]);
  const formats = countValues(read, i=>[FORMATS[i.format]]);
  const tags = countValues(all, i=>i.tags||[]);
  const decades = countValues(read, i=>{ const y = parseInt(String(i.published).slice(0,4), 10); return y ? [`${Math.floor(y/10)*10}s`] : []; }).sort((a,b)=>b[0].localeCompare(a[0]));
  // Ulubieni autorzy: średnia ocena (min. 2 oceny)
  const favMap = new Map();
  for (const i of read) if (normalizeRating(i.rating)) for (const a of i.authors||[]) { const e = favMap.get(a) || {s:0,n:0}; e.s += normalizeRating(i.rating); e.n++; favMap.set(a, e); }
  const fav = [...favMap.entries()].filter(([,e])=>e.n >= 2).map(([a,e])=>[a, e.s/e.n, e.n]).sort((a,b)=>b[1]-a[1]).slice(0, 8);
  el.innerHTML = `
    ${section("Najczęściej czytani autorzy", shareList(authors))}
    ${fav.length ? section("Najwyżej oceniani autorzy (min. 2 książki)", `<div class="genre-stats-list">${fav.map(([a,avg,n])=>`<div class="genre-stat-row"><div class="genre-stat-name">${escapeHtml(a)}</div><div class="genre-bar-track"><div class="genre-bar-fill" style="width:${avg*10}%"></div></div><div class="genre-stat-pct">${avg.toFixed(1).replace(".",",")}</div></div>`).join("")}</div>`) : ""}
    ${section("Gatunki", shareList(genres))}
    ${section("Wydawnictwa", shareList(publishers, 0, 8))}
    ${section("Forma", shareList(formats))}
    ${section("Język", shareList(langs, 0, 6))}
    ${decades.length ? section("Dekada wydania", shareList(decades, 0, 12)) : ""}
    ${tags.length ? section("Tagi (wszystkie listy)", shareList(tags, 0, 12)) : ""}
    ${section("Autorzy w całej bazie", `<div class="muted">${authorsAll.length} różnych autorów · ${all.length} ${pluralBooks(all.length)}</div>`)}`;
}

async function setGoalDialog(year){
  const cur = Number((db.settings.goal||{})[year]) || null;
  const v = await askInt({title:`Wyzwanie ${year}`, prompt:"Ile książek chcesz przeczytać w tym roku? (0 = bez celu)", initial: cur, min:0, max:1000});
  if (v === null) return;
  db.settings.goal = db.settings.goal || {};
  if (v) db.settings.goal[year] = v; else delete db.settings.goal[year];
  setDirty(true); renderAll();
}


// ===== CSV =====
// ============================================================
// csv.js — eksport do CSV (Excel) i import z Goodreads / Lubimy Czytać
// / dowolnego CSV z kolumnami tytuł, autor…
// ============================================================

function csvParse(text){
  text = text.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/)[0] || "";
  const sep = (firstLine.split(";").length > firstLine.split(",").length) ? ";" : (firstLine.includes("\t") ? "\t" : ",");
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i+1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i+1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r=>r.some(c=>c.trim()));
}

const CSV_ALIASES = {
  title: ["title","tytuł","tytul"],
  authors: ["author","autor","autorzy","authors","author l-f"],
  extra_authors: ["additional authors"],
  isbn: ["isbn13","isbn"],
  rating: ["my rating","ocena","moja ocena","rating"],
  publisher: ["publisher","wydawnictwo"],
  pages: ["number of pages","liczba stron","strony","pages"],
  published: ["original publication year","year published","rok wydania","data wydania"],
  finished: ["date read","data przeczytania","przeczytano"],
  started: ["date started","data rozpoczęcia","rozpoczęto"],
  added: ["date added","data dodania"],
  shelf: ["exclusive shelf","półka","polka","status","lista"],
  shelves: ["bookshelves","półki","polki","tagi","tags"],
  review: ["my review","recenzja","opinia"],
  series: ["seria","cykl","series"],
  format: ["binding","forma"],
};
function csvDate(v){
  const s = String(v||"").trim();
  let m = s.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;
  return "";
}
function csvStatus(v){
  const s = foldPl(v);
  if (/currently|czytam|teraz|reading/.test(s)) return STATUS_READING;
  if (/to-read|chce|planow|do przeczyt|want/.test(s)) return STATUS_PLANNED;
  if (/porzuc|dnf|abandon/.test(s)) return STATUS_ABANDONED;
  if (/wstrzym|pause/.test(s)) return STATUS_PAUSED;
  return STATUS_READ;
}

async function importCsvText(text){
  const rows = csvParse(text);
  if (rows.length < 2) { await showAlert("Import CSV", "Plik jest pusty albo nie ma nagłówka.", "error"); return; }
  const head = rows[0].map(h=>h.trim().toLowerCase());
  const col = {};
  for (const [k, al] of Object.entries(CSV_ALIASES)) { const i = head.findIndex(h=>al.includes(h)); if (i >= 0) col[k] = i; }
  if (col.title == null) { await showAlert("Import CSV", "Nie znaleziono kolumny z tytułem (Title / Tytuł).", "error"); return; }
  const goodreads = head.includes("exclusive shelf");
  const get = (r, k)=> col[k] != null ? String(r[col[k]] || "").trim() : "";
  const fresh = [];
  let dup = 0;
  for (const r of rows.slice(1)) {
    const title = get(r, "title");
    if (!title) continue;
    let authors = get(r, "authors").split(/[,;&]| i /).map(s=>s.trim()).filter(Boolean);
    if (get(r, "extra_authors")) authors = authors.concat(get(r, "extra_authors").split(",").map(s=>s.trim()).filter(Boolean));
    let rating = parseFloat(get(r, "rating").replace(",", ".")) || 0;
    if (goodreads) rating *= 2;
    const b = migrateItems([{
      title, authors, isbn: get(r, "isbn").replace(/[="]/g, ""), rating, publisher: get(r, "publisher"),
      pages: parseInt(get(r, "pages"), 10) || 0, published: get(r, "published"), review: get(r, "review"), series: get(r, "series"),
      finished_date: csvDate(get(r, "finished")), started_date: csvDate(get(r, "started")),
      tags: get(r, "shelves").split(/[,;]/).map(s=>s.trim()).filter(s=>s && !/^(read|to-read|currently-reading|przeczytane|chcę przeczytać|teraz czytam)$/i.test(s)),
      format: /ebook|kindle/i.test(get(r, "format")) ? "ebook" : /audio/i.test(get(r, "format")) ? "audio" : "paper",
      addedAt: Date.parse(csvDate(get(r, "added"))) || Date.now(),
    }])[0];
    b.status = col.shelf != null ? csvStatus(get(r, "shelf")) : (b.finished_date ? STATUS_READ : STATUS_PLANNED);
    if (b.status === STATUS_READ && b.pages) b.current_page = b.pages;
    if (b.status !== STATUS_READ) b.finished_date = "";
    if (findSameBook({title: b.title, authors: b.authors, isbn: b.isbn})) { dup++; continue; }
    fresh.push(b);
  }
  if (!fresh.length) { await showAlert("Import CSV", dup ? `Wszystkie ${dup} pozycje są już w bazie.` : "Nie znaleziono książek do zaimportowania."); return; }
  const counts = STATUS_ORDER.map(s=>[s, fresh.filter(b=>b.status===s).length]).filter(([,n])=>n).map(([s,n])=>`${STATUS_LABELS[s]}: ${n}`).join(", ");
  const ok = await showConfirm("Import CSV", `Zaimportować ${fresh.length} ${pluralBooks(fresh.length)}?\n${counts}${dup ? `\n(pominięto ${dup} już istniejących)` : ""}\n\nOkładki dodasz potem w Edycji książki (zdjęcie lub zrzut ekranu).`);
  if (!ok) return;
  db.items.push(...fresh);
  setDirty(true); renderAll();
  showToast(`Zaimportowano ${fresh.length} ${pluralBooks(fresh.length)}`);
}

function exportCsv(){
  const cols = [["Tytuł", i=>i.title], ["Podtytuł", i=>i.subtitle], ["Autor", i=>authorsText(i)], ["Lista", i=>STATUS_LABELS[i.status]],
    ["Ocena", i=>formatRatingPl(i.rating)], ["Strony", i=>i.pages||""], ["Aktualna strona", i=>i.current_page||""], ["Forma", i=>FORMATS[i.format]],
    ["Rozpoczęto", i=>i.started_date], ["Przeczytano", i=>i.finished_date], ["Wydanie", i=>i.published], ["Wydawnictwo", i=>i.publisher],
    ["ISBN", i=>i.isbn], ["Seria", i=>i.series], ["Tom", i=>i.series_no], ["Gatunki", i=>(i.genres||[]).join(", ")], ["Tagi", i=>(i.tags||[]).join(", ")], ["Recenzja", i=>i.review]];
  const esc = v=>{ const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [cols.map(c=>c[0]).join(";")].concat(db.items.map(i=>cols.map(c=>esc(c[1](i))).join(";")));
  const blob = new Blob(["﻿" + lines.join("\r\n")], {type:"text/csv;charset=utf-8"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "ksiazki.csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}


// ---------- Zakładka Książki w tv_db ----------
function switchStatus(status){
  activeStatus = status;
  document.querySelectorAll("#subtabs-books .tab-btn").forEach(b=>b.classList.toggle("active", b.dataset.status===status));
  document.querySelectorAll("#subcontent-books .status-pane").forEach(p=>p.classList.toggle("active", p.id === `pane-${status}`));
  renderTable(status);
  updateFilterButton();
  if (typeof refreshMenuTitle === "function") refreshMenuTitle();
}

function init(){
  const bar = document.getElementById("subtabs-books");
  const content = document.getElementById("subcontent-books");
  if (!bar || bar.dataset.built) return;
  bar.dataset.built = "1";
  for (const status of STATUS_ORDER) {
    const btn = document.createElement("button");
    btn.className = "tab-btn"; btn.textContent = STATUS_LABELS[status]; btn.dataset.status = status;
    btn.addEventListener("click", ()=>switchStatus(status));
    bar.appendChild(btn);
    const pane = document.createElement("div");
    pane.className = "status-pane"; pane.id = `pane-${status}`;
    pane.innerHTML = `<div class="filter-bar" style="display:none;"></div><div class="table-wrap"><table class="data"><thead></thead><tbody></tbody></table><div class="poster-grid" style="display:none;"></div></div>`;
    content.appendChild(pane);
  }
  activeStatus = STATUS_READING;
  // Przyciski Sortuj / Filtruj / Widok działają na książkach, gdy otwarta jest ta zakładka.
  document.addEventListener("click", (e)=>{
    if (activeMain !== "books") return;
    const b = e.target.closest && e.target.closest("#btn-sort, #btn-filter, #btn-view");
    if (!b) return;
    e.stopPropagation(); e.preventDefault();
    if (b.id === "btn-sort") openSortForCurrentTab();
    else if (b.id === "btn-filter") openFilterForCurrentTab();
    else openViewMenu();
  }, true);
  // Przesuwanie palcem między listami książek
  let x0 = 0, y0 = 0, t0 = 0, track = false;
  content.addEventListener("touchstart", (e)=>{
    track = false;
    if (e.touches.length !== 1) return;
    for (let el = e.target; el && el !== content; el = el.parentElement) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
    }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); track = true;
  }, {passive:true, capture:true});
  content.addEventListener("touchend", (e)=>{
    if (!track) return; track = false;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - t0 > 700) return;
    const i = STATUS_ORDER.indexOf(activeStatus), j = dx < 0 ? i + 1 : i - 1;
    if (j < 0 || j >= STATUS_ORDER.length) return;
    switchStatus(STATUS_ORDER[j]);
    const pane = content.querySelector(".status-pane.active");
    if (pane) { pane.classList.remove("swipe-in-l","swipe-in-r"); void pane.offsetWidth; pane.classList.add(dx < 0 ? "swipe-in-l" : "swipe-in-r"); }
  }, {passive:true, capture:true});
}

// Ustawienia → Książki: przeniesienie z aplikacji book_db (ta sama domena,
// więc jej baza w przeglądarce jest dostępna), eksport i import CSV.
function readBookDbApp(){
  return new Promise((resolve)=>{
    if (!("indexedDB" in window)) { resolve(null); return; }
    const req = indexedDB.open("book_db", 1);
    req.onupgradeneeded = ()=>{ req.result.createObjectStore("kv"); };
    req.onerror = ()=>resolve(null);
    req.onsuccess = ()=>{
      try {
        const r = req.result.transaction("kv", "readonly").objectStore("kv").get("data");
        r.onsuccess = ()=>{ try { const d = typeof r.result === "string" ? JSON.parse(r.result) : r.result; resolve(d && Array.isArray(d.items) ? d : null); } catch(e) { resolve(null); } };
        r.onerror = ()=>resolve(null);
      } catch(e) { resolve(null); }
    };
  });
}
async function importFromBookApp(){
  const st = (m, err)=>{ const el = document.getElementById("set-books-status"); if (el) { el.textContent = m; el.classList.toggle("err", !!err); } };
  st("Szukam danych aplikacji book_db…");
  const d = await readBookDbApp();
  if (!d || !d.items.length) { st("Nie znaleziono książek z aplikacji book_db w tej przeglądarce. Możesz w book_db użyć „Zapisz do pliku”, a tu „Importuj książki z CSV” albo eksportu CSV.", true); return; }
  const fresh = migrateItems(JSON.parse(JSON.stringify(d.items))).filter(b=>!db.items.some(i=>i.id === b.id) && !findSameBook(b));
  if (!fresh.length) { st("Wszystkie książki z book_db już tu są."); return; }
  if (!await showConfirm("Przenieś książki", `Dodać ${fresh.length} ${pluralBooks(fresh.length)} z aplikacji book_db?`)) { st(""); return; }
  db.items.push(...fresh);
  const g = d.settings && d.settings.goal;
  if (g && typeof g === "object") for (const [y, v] of Object.entries(g)) if (!db.settings.goal[y]) db.settings.goal[y] = v;
  setDirty(true); renderAll();
  st(`Przeniesiono ${fresh.length} ${pluralBooks(fresh.length)}.`);
}
function bindSettings(){
  const on = (id, fn)=>{ const el = document.getElementById(id); if (el) el.addEventListener("click", fn); };
  on("set-books-export", exportCsv);
  on("set-books-import", ()=>{ const i = document.getElementById("csv-input"); if (i) i.click(); });
  const ci = document.getElementById("csv-input");
  if (ci) ci.addEventListener("change", async (e)=>{ const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) await importCsvText(await f.text()); });
}

// Wiersze książek do wspólnej wyszukiwarki tv_db
function searchRows(q){
  return db.items.filter(i=>matchesSearch(i, q)).sort((a,b)=>STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || compareKeys(a.title, b.title));
}

init();
bindSettings();

return {
  init, renderAll, renderStats, switchStatus, goBooks, searchRows, openViewDialog,
  openAdd: (o)=>openBookWizard(o),
  migrate: (items)=>migrateItems(items),
  exportCsv, importCsvText,
  get status(){ return activeStatus; },
  STATUS_ORDER, STATUS_LABELS, STATUS_SHORT, STATUS_INFO,
  count: (s)=>db.items.filter(i=>i.status===s).length,
  totals: ()=>({read: db.items.filter(i=>i.status===STATUS_READ).length, pages: db.items.reduce((a,i)=>a + pagesReadOf(i), 0), reading: db.items.filter(i=>i.status===STATUS_READING).length, readPages: db.items.filter(i=>i.status===STATUS_READ).reduce((a,i)=>a + (Number(i.pages)||0), 0)}),
  title: ()=>`Książki · ${STATUS_LABELS[activeStatus]}`,
};
})();
