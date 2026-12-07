// ============================================================
// cards.js — listy seriali i filmów jako kafelki (jak na stronie Start).
// Pojedyncze dotknięcie zaznacza, podwójne otwiera okno informacji;
// odhaczanie odcinka: podwójne dotknięcie przycisku, chwilowo zielony.
// ============================================================
function lcSeriesInfo(item){
  let total = 0, watched = 0, next = null, last = null;
  const seasons = [...(item.seasons||[])].sort((a,b)=>(a.number||0)-(b.number||0));
  for (const s of seasons) {
    for (const e of [...(s.episodes||[])].sort((a,b)=>(a.number||0)-(b.number||0))) {
      total++;
      if (e.watched) { watched++; if (!last || (e.watchedAt||0) >= (last.ts||0)) last = {s: s.number, e: e.number, ts: e.watchedAt||0}; }
      else if (!next) next = {s: s.number, e: e.number, unaired: typeof isEpisodeUnaired === "function" && isEpisodeUnaired(e)};
    }
  }
  return {total, watched, next, last, seasons: seasons.filter(s=>(s.number||0) > 0).length, pct: total ? Math.round(watched/total*100) : 0};
}

function lcPoster(path){
  const url = path && typeof tmdbPosterUrl === "function" ? tmdbPosterUrl(path, "w185") : "";
  return `<div class="hm-po hm-po-s">${url ? `<img src="${escapeHtml(url)}" alt="" loading="lazy">` : ""}</div>`;
}

function lcCardHtml(item, type, status, selected){
  const isSer = type === TYPE_SERIES;
  const year = String(item.premiere_date||"").slice(0,4);
  const sub = [], right = [];
  let bar = "", btn = "";
  const r = normalizeRating(item.rating);
  const ratingHtml = r ? `<div class="lc-rate">${escapeHtml(formatRating(r))}</div>` : "";
  if (isSer) {
    const P = lcSeriesInfo(item);
    if (status === STATUS_PLANNED) {
      if (year) sub.push(year);
      if (P.seasons) sub.push(`${P.seasons} ${P.seasons === 1 ? "sezon" : (P.seasons % 10 >= 2 && P.seasons % 10 <= 4 && (P.seasons % 100 < 10 || P.seasons % 100 >= 20) ? "sezony" : "sezonów")}`);
    } else {
      if (P.last) sub.push(`S${P.last.s} · O${P.last.e}`);
      else if (year) sub.push(year);
      if (P.total) bar = `<div class="hm-bar"><i style="width:${P.pct}%"></i></div>`;
      if (status !== STATUS_WATCHED && P.next && !P.next.unaired) btn = `<button type="button" class="hm-act hm-next lc-next">✓ S${P.next.s} · O${P.next.e}</button>`;
      else if (status === STATUS_WATCHED) { if (P.total) sub.push(`${P.watched}/${P.total} odc.`); }
      else if (P.next && P.next.unaired) right.push(`<div class="hm-m">Czeka na premierę</div>`);
    }
  } else {
    if (year) sub.push(year);
    if (item.duration && typeof hmDur === "function") sub.push(hmDur(item.duration));
  }
  if (status === STATUS_PLANNED) {
    const since = plannedSinceShort(item.addedAt);
    const pr = Math.min(3, Math.max(0, Number(item.priority)||0));
    right.push(`<div class="lc-side">${pr ? `<span class="priority-mark">${"!".repeat(pr)}</span>` : ""}${since ? `<div class="title-since">${escapeHtml(since)}</div>` : ""}</div>`);
  } else if (!btn) right.push(ratingHtml);
  return `<div class="hm-card hm-mini lc-card ${isSer ? "hm-ser" : "hm-mov"}${selected ? " selected" : ""}" data-id="${escapeHtml(item.id)}">
    ${lcPoster(item.poster_path)}
    <div class="hm-in"><div class="hm-t">${escapeHtml(item.title||"")}</div>${sub.length ? `<div class="hm-s">${escapeHtml(sub.join(" · "))}</div>` : ""}${bar}</div>
    ${btn}${right.join("")}</div>`;
}

function renderCardList(pane, display, type, status, key){
  let list = pane.querySelector(".lc-list");
  if (!list) {
    list = document.createElement("div");
    list.className = "lc-list";
    const table = pane.querySelector("table.data");
    (table && table.parentElement ? table.parentElement : pane).appendChild(list);
  }
  list.style.display = "";
  const head = `<div class="lc-count">${display.length} ${display.length === 1 ? "pozycja" : (display.length % 10 >= 2 && display.length % 10 <= 4 && (display.length % 100 < 10 || display.length % 100 >= 20) ? "pozycje" : "pozycji")}</div>`;
  list.innerHTML = display.length ? head + display.map(it=>lcCardHtml(it, type, status, selectedId[key] === it.id)).join("") : `<div class="lc-empty">Brak pozycji.</div>`;
  list.querySelectorAll(".hm-po img").forEach(img=>img.addEventListener("error", ()=>{ img.remove(); }));
  list.querySelectorAll(".lc-card").forEach(card=>{
    const id = card.dataset.id;
    card.addEventListener("click", ()=>{
      selectedId[key] = id;
      list.querySelectorAll(".lc-card.selected").forEach(c=>c.classList.remove("selected"));
      card.classList.add("selected");
    });
    addDoubleActivation(card, ()=>openViewDialog(id));
    const nb = card.querySelector(".lc-next");
    if (!nb) return;
    nb.addEventListener("click", (e)=>e.stopPropagation());
    nb.addEventListener("dblclick", (e)=>e.stopPropagation());
    nb.addEventListener("touchend", (e)=>e.stopPropagation());
    addDoubleActivation(nb, async ()=>{
      if (nb.classList.contains("hm-busy")) return;
      const item = db.items.find(i=>i.id === id); if (!item) return;
      const was = lcSeriesInfo(item).next;
      nb.classList.add("hm-busy");
      try {
        const res = await markNextEpisodeWatched(id, {beforeRender: async (it)=>{
          const P = lcSeriesInfo(it);
          const fill = card.querySelector(".hm-bar i"); if (fill) fill.style.width = P.pct + "%";
          nb.textContent = was ? `✓ S${was.s} · O${was.e}` : "✓";
          card.classList.remove("hm-flash"); void card.offsetWidth; card.classList.add("hm-flash");
          await new Promise(r=>setTimeout(r, 1100));
        }});
        if (res && res.notAiredYet) {
          const dateInfo = res.air_date ? ` Premiera: ${formatDateDMY(res.air_date)} (${formatDaysLabel(daysUntil(res.air_date))}).` : "";
          await showAlert("Odcinek jeszcze nie miał premiery", `Odcinek ${res.episode} (sezon ${res.season}) nie został jeszcze wyemitowany, więc nie można go oznaczyć jako obejrzany.${dateInfo}`);
        }
      } finally { nb.classList.remove("hm-busy"); }
    });
  });
}

// Prosty kafelek (Nowości, Nadchodzące): okładka, tytuł, opis, coś po prawej.
function lcSimpleCardHtml({poster_path, title, sub, right, kind, selected, idx}){
  return `<div class="hm-card hm-mini lc-card ${kind === "movie" ? "hm-mov" : "hm-ser"}${selected ? " selected" : ""}" data-idx="${idx}">
    ${lcPoster(poster_path)}
    <div class="hm-in"><div class="hm-t">${escapeHtml(title||"")}</div>${sub ? `<div class="hm-s">${escapeHtml(sub)}</div>` : ""}</div>
    ${right ? `<div class="lc-when">${escapeHtml(right)}</div>` : ""}</div>`;
}
// entries: [{poster_path,title,sub,right,kind,selected,onOpen,onSelect, header?}]
function renderSimpleCards(container, entries, emptyText){
  container.innerHTML = entries.length
    ? entries.map((e,i)=> e.header !== undefined ? `<div class="lc-day${e.today ? " today" : ""}">${escapeHtml(e.header)}</div>` : lcSimpleCardHtml({...e, idx: i})).join("")
    : `<div class="lc-empty">${escapeHtml(emptyText || "Brak pozycji.")}</div>`;
  container.querySelectorAll(".hm-po img").forEach(img=>img.addEventListener("error", ()=>img.remove()));
  container.querySelectorAll(".lc-card").forEach(card=>{
    const e = entries[Number(card.dataset.idx)];
    card.addEventListener("click", ()=>{
      container.querySelectorAll(".lc-card.selected").forEach(c=>c.classList.remove("selected"));
      card.classList.add("selected");
      if (e.onSelect) e.onSelect();
    });
    if (e.onOpen) addDoubleActivation(card, e.onOpen);
  });
}
function lcEnsureList(host, after){
  let list = host.querySelector(":scope > .lc-list");
  if (!list) { list = document.createElement("div"); list.className = "lc-list"; if (after) after.after(list); else host.appendChild(list); }
  list.style.display = "";
  return list;
}
