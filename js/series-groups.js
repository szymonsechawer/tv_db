// ============================================================
// series-groups.js — zakładka "Serie" (Więcej):
// serie z Twoich tagów + kolekcje filmów z TMDb.
// Każda seria pokazuje całość: obejrzane, planowane i te, których nie masz.
// ============================================================
let sgFilter = 0;   // 0 = Do obejrzenia, 1 = Ukończone, 2 = Wszystkie

function sgCap(t){ t = String(t||"").trim(); if (/^[a-z]{1,3}$/i.test(t)) return t.toUpperCase(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
function sgColName(t){ return String(t||"").replace(/\s*[-–:]?\s*kolekcja\s*[-–:]?\s*/i, " ").trim() || t; }
function sgYear(d){ const m = String(d||"").match(/\d{4}/); return m ? m[0] : ""; }
function sgItemDate(i){ return String(i.premiere_date || i.release_date || i.first_air_date || ""); }
function sgIsSeen(i){ return i.status === STATUS_WATCHED; }

// Buduje wszystkie serie
function sgBuildGroups(){
  const groups = [];
  const usedCols = new Set();          // kolekcje już wchłonięte przez tag
  const colParts = (i)=>Array.isArray(i.collection) && i.collection.length >= 2 ? i.collection : null;

  const makeGroup = (name, kind, items, extraParts)=>{
    const rows = [], seenIds = new Set(), seenTmdb = new Set();
    for (const it of items) {
      if (seenIds.has(it.id)) continue;
      seenIds.add(it.id);
      if (it.tmdb_id != null) seenTmdb.add(it.type + ":" + Number(it.tmdb_id));
      rows.push({item: it, type: it.type, title: it.title, date: sgItemDate(it)});
    }
    for (const p of extraParts) {
      const key = TYPE_MOVIE + ":" + Number(p.id);
      if (seenTmdb.has(key)) continue;
      seenTmdb.add(key);
      const it = findItemByTmdbId(TYPE_MOVIE, p.id);
      if (it) { if (!seenIds.has(it.id)) { seenIds.add(it.id); rows.push({item: it, type: TYPE_MOVIE, title: it.title, date: sgItemDate(it) || p.release_date}); } }
      else if (p.release_date) rows.push({hit: p, type: TYPE_MOVIE, title: p.title || p.original_title || "(bez tytułu)", date: p.release_date || ""});
    }
    rows.sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999") || a.title.localeCompare(b.title, "pl"));
    const seen = rows.filter(r=>r.item && sgIsSeen(r.item)).length;
    const missing = rows.filter(r=>!r.item).length;
    const planned = rows.length - seen - missing;
    return {name, kind, rows, seen, missing, planned, total: rows.length};
  };

  // 1) tagi
  const byTag = new Map();
  for (const it of db.items) for (const t of it.tags || []) {
    const k = String(t).trim().toLowerCase(); if (!k) continue;
    if (!byTag.has(k)) byTag.set(k, []);
    byTag.get(k).push(it);
  }
  for (const [tag, items] of byTag) {
    const extra = [];
    for (const it of items) {
      const parts = it.type === TYPE_MOVIE ? colParts(it) : null;
      if (parts) { extra.push(...parts); if (it.collection_title) usedCols.add(it.collection_title); }
    }
    const g = makeGroup(sgCap(tag), "tag", items, extra);
    if (g.total >= 2) groups.push(g);
  }
  // 2) kolekcje filmów, których nie obejmuje żaden tag
  const cols = new Map();
  for (const it of db.items) {
    if (it.type !== TYPE_MOVIE || !colParts(it)) continue;
    const key = it.collection_title || ("col:" + it.collection.map(p=>p.id).sort().join(","));
    if (usedCols.has(key)) continue;
    if (!cols.has(key)) cols.set(key, {parts: it.collection, items: []});
    cols.get(key).items.push(it);
  }
  for (const [key, c] of cols) {
    const g = makeGroup(sgColName(key.startsWith("col:") ? c.items[0].title : key), "col", c.items, c.parts);
    if (g.total >= 2) groups.push(g);
  }
  return groups;
}

function renderSeriesGroupsTab(){
  const root = document.getElementById("sg-content");
  if (!root) return;
  const all = sgBuildGroups();
  const todo = all.filter(g=>g.seen < g.total), done = all.filter(g=>g.seen === g.total);
  // W trakcie najpierw (najbliżej końca), potem jeszcze nie zaczęte
  todo.sort((a,b)=>((b.seen > 0) - (a.seen > 0)) || (b.seen/b.total - a.seen/a.total) || b.total - a.total || a.name.localeCompare(b.name, "pl"));
  done.sort((a,b)=>b.total - a.total || a.name.localeCompare(b.name, "pl"));
  const lists = [todo, done, [...todo, ...done]];
  const list = lists[sgFilter];
  const labels = [`Do obejrzenia (${todo.length})`, `Ukończone (${done.length})`, `Wszystkie (${all.length})`];
  const cards = list.map((g, i)=>{
    const bits = [`${g.seen} obejrz.`];
    if (g.planned) bits.push(`${g.planned} w planach`);
    if (g.missing) bits.push(`${g.missing} brak`);
    return `<button type="button" class="sg-card" data-i="${i}">
      <div class="sg-top"><span class="sg-name">${escapeHtml(g.name)}</span><span class="sg-cnt">${g.seen} / ${g.total}</span></div>
      <div class="sg-bar"><i style="width:${g.seen/g.total*100}%"></i></div>
      <div class="sg-sub">${g.kind === "tag" ? "Tag" : "Kolekcja filmów"} · ${bits.join(" · ")}</div></button>`;
  }).join("") || `<div class="lc-empty">${sgFilter === 1 ? "Żadna seria nie jest jeszcze ukończona." : "Brak serii. Dodaj tagi do tytułów albo dodaj filmy z kolekcji."}</div>`;
  root.innerHTML = `<div class="st-seg sg-seg">${labels.map((l, i)=>`<button type="button" data-f="${i}" class="${i === sgFilter ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="sg-list">${cards}</div>`;
  root.querySelectorAll(".sg-seg button").forEach(b=>b.addEventListener("click", ()=>{ sgFilter = Number(b.dataset.f); renderSeriesGroupsTab(); }));
  root.querySelectorAll(".sg-card").forEach(c=>c.addEventListener("click", ()=>sgOpenGroup(list[Number(c.dataset.i)])));
}

function sgStatusHtml(r){
  if (!r.item) return `<em class="sg-st miss">Nie masz</em>`;
  const s = r.item.status;
  if (s === STATUS_WATCHED) return `<em class="sg-st seen">✓ Obejrzany</em>`;
  if (s === STATUS_WATCHING) return `<em class="sg-st">Oglądasz</em>`;
  return `<em class="sg-st">${escapeHtml(STATUS_LABELS[s] || "W bazie")}</em>`;
}

function sgOpenGroup(g){
  const ov = openOverlay(`<div class="modal-header sg-mh"><span>${escapeHtml(g.name)}</span><small>${g.seen} / ${g.total}</small></div>
    <div class="modal-body sg-body">${g.rows.map((r, i)=>`<button type="button" class="dz-row sg-row${r.item ? "" : " sg-missing"}" data-i="${i}">
      <span class="t"><b>${escapeHtml(r.title)}</b><small>${r.type === TYPE_MOVIE ? "Film" : "Serial"}${sgYear(r.date) ? " · " + sgYear(r.date) : ""}</small></span>${sgStatusHtml(r)}</button>`).join("")}</div>
    <div class="modal-footer"><button class="btn" id="sg-close">Zamknij</button></div>`);
  const close = ()=>closeOverlay(ov);
  ov.querySelector("#sg-close").addEventListener("click", close);
  ov.addEventListener("click", (e)=>{ if (e.target === ov) close(); });
  ov.querySelectorAll(".sg-row").forEach(b=>b.addEventListener("click", async ()=>{
    const r = g.rows[Number(b.dataset.i)];
    if (r.item) { close(); setTimeout(()=>openViewDialog(r.item.id), 120); return; }
    // brak w bazie: podgląd z TMDb z przyciskiem Dodaj
    close();
    const hit = {id: r.hit.id, title: r.hit.title, original_title: r.hit.original_title, release_date: r.hit.release_date, poster_path: r.hit.poster_path, overview: r.hit.overview || ""};
    if (typeof recOpenPreview === "function") await recOpenPreview(TYPE_MOVIE, hit);
    else await addItemFromTmdb(TYPE_MOVIE, hit);
    renderSeriesGroupsTab();
  }));
}
