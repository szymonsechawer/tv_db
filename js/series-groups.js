// ============================================================
// series-groups.js — zakładka "Serie" (Więcej):
// serie wyłącznie z Twoich tagów (nic nie pobiera z TMDb).
// ============================================================

function sgColName(t){ return String(t||"").replace(/\s*[-–:]?\s*kolekcja\s*[-–:]?\s*/i, " ").trim() || t; }
let sgOpenKey = null, sgOpenName = "";   // otwarta seria (lista tytułów w zakładce)
function sgYear(d){ const m = String(d||"").match(/\d{4}/); return m ? m[0] : ""; }
// Data do sortowania: pełna data premiery, jeśli da się ją ustalić z tego, co już jest w bazie
function sgItemDate(i){
  if (/^\d{4}-\d{2}-\d{2}/.test(i.release_full||"")) return i.release_full;
  if (i.type === TYPE_MOVIE && Array.isArray(i.collection) && i.tmdb_id != null) {
    const own = i.collection.find(p=>Number(p.id) === Number(i.tmdb_id));
    if (own && /^\d{4}-\d{2}-\d{2}/.test(own.release_date||"")) return own.release_date;
  }
  if (i.type === TYPE_SERIES && Array.isArray(i.seasons)) {
    let best = "";
    for (const s of i.seasons) {
      if (!(Number(s.number) > 0)) continue;
      for (const d of [s.air_date, ...(s.episodes||[]).map(e=>e.air_date)]) if (/^\d{4}-\d{2}-\d{2}/.test(d||"") && (!best || d < best)) best = d;
    }
    if (best) return best;
  }
  const y = String(i.premiere_date || "").match(/\d{4}/);
  return y ? y[0] + "-13" : "";   // sam rok: na końcu danego roku
}
function sgIsSeen(i){ return i.status === STATUS_WATCHED; }

// Buduje wszystkie serie
function sgBuildGroups(){
  const groups = [];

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

  // tagi
  const byTag = new Map();
  const tagName = new Map();   // nazwa dokładnie tak, jak wpisany tag
  for (const it of db.items) for (const t of it.tags || []) {
    const raw = String(t).trim(), k = raw.toLowerCase(); if (!k) continue;
    if (!byTag.has(k)) { byTag.set(k, []); tagName.set(k, raw); }
    byTag.get(k).push(it);
  }
  for (const [tag, items] of byTag) {
    const g = makeGroup(tagName.get(tag), "tag", items, []);
    g.key = tag;
    if (g.total >= 1) groups.push(g);
  }
  return groups;
}

function renderSeriesGroupsTab(){
  const root = document.getElementById("sg-content");
  if (!root) return;
  const all = sgBuildGroups().sort((a,b)=>a.name.localeCompare(b.name, "pl"));
  const open = sgOpenKey ? all.find(g=>g.key === sgOpenKey) : null;
  if (sgOpenKey && !open) sgOpenKey = null;
  if (open) {
    sgOpenName = open.name;
    root.innerHTML = `<div class="sg-backbar"><button type="button" class="sg-back">‹ Wszystkie serie</button></div><div class="lc-list sg-items"></div>`;
    root.querySelector(".sg-back").addEventListener("click", ()=>{ sgOpenKey = null; renderSeriesGroupsTab(); });
    const entries = open.rows.map(r=>({
      title: r.item.title,
      sub: sgYear(r.date), right: r.type === TYPE_MOVIE ? "Film" : "Serial", kind: r.type,
      onOpen: ()=>openViewDialog(r.item.id),
    }));
    renderSimpleCards(root.querySelector(".sg-items"), entries, "Brak tytułów.");
    root.querySelectorAll(".sg-items .hm-po").forEach(p=>p.remove());
  } else {
    const cards = all.map((g, i)=>`<button type="button" class="sg-card" data-i="${i}">
      <div class="sg-top"><span class="sg-name">${escapeHtml(g.name)}</span></div></button>`).join("")
      || `<div class="lc-empty">Brak serii. Dodaj tag do tytułów, a pojawią się tutaj.</div>`;
    root.innerHTML = `<div class="sg-list">${cards}</div>`;
    root.querySelectorAll(".sg-card").forEach(c=>c.addEventListener("click", ()=>{
      const g = all[Number(c.dataset.i)]; sgOpenKey = g.key; sgOpenName = g.name;
      renderSeriesGroupsTab();
      const sc = root.closest(".fl-scroll"); if (sc) sc.scrollTop = 0;
    }));
  }
  if (typeof refreshMenuTitle === "function") refreshMenuTitle();
}

