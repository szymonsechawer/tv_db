// ============================================================
// home.js — strona Start: przywitanie oraz ostatnio oglądany serial,
// ostatni film i ostatnio czytana książka (z szybkimi akcjami).
// ============================================================
const HM_MONTHS = ["stycznia","lutego","marca","kwietnia","maja","czerwca","lipca","sierpnia","września","października","listopada","grudnia"];
const HM_DAYS = ["Niedziela","Poniedziałek","Wtorek","Środa","Czwartek","Piątek","Sobota"];

function hmAgo(ts, withTime){
  if (!ts) return "";
  const d = new Date(ts), now = new Date();
  const day0 = (x)=>new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day0(now) - day0(d)) / 86400000);
  const hm = withTime ? `, ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}` : "";
  if (diff <= 0) return "dziś" + hm;
  if (diff === 1) return "wczoraj" + hm;
  if (diff < 7) return `${diff} dni temu`;
  if (diff < 14) return "tydzień temu";
  if (diff < 31) return `${Math.floor(diff/7)} tyg. temu`;
  return `${d.getDate()} ${HM_MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? " " + d.getFullYear() : ""}`;
}
function hmDayTs(iso){ if (!iso) return 0; const [y,m,d] = String(iso).split("-").map(Number); return y ? new Date(y, (m||1)-1, d||1, 12).getTime() : 0; }

// Ostatnio oglądane seriale (wg czasu odhaczenia ostatniego odcinka), najnowszy pierwszy.
function hmSeriesInfo(it, season, ep, ts){
  let total = 0, watched = 0, next = null;
  const seasons = [...(it.seasons||[])].sort((a,b)=>(a.number||0)-(b.number||0));
  for (const s of seasons) {
    for (const e of [...(s.episodes||[])].sort((a,b)=>(a.number||0)-(b.number||0))) {
      total++; if (e.watched) watched++;
      else if (!next) next = {s: s.number, e: e.number, unaired: typeof isEpisodeUnaired === "function" && isEpisodeUnaired(e)};
    }
  }
  return {item: it, season, ep, ts, total, watched, next, pct: total ? Math.round(watched / total * 100) : 0};
}
// Seriale ze strony Start: tylko Oglądane, które mają jeszcze coś do obejrzenia.
// Najpierw wg ostatnio odhaczonego odcinka; brakujące miejsca uzupełniają
// kolejne seriale z Oglądanych (zakończony serial znika, reszta przesuwa się w górę).
function hmRecentSeries(n){
  const list = [];
  db.items.forEach((it, idx)=>{
    if (it.type !== TYPE_SERIES || it.status !== STATUS_WATCHING) return;
    let best = null, left = 0, any = false;
    for (const s of it.seasons||[]) for (const e of s.episodes||[]) {
      any = true;
      if (!e.watched) left++;
      else if (!best || (e.watchedAt||0) > (best.ts||0) || (!best.ts && !e.watchedAt && (s.number > best.season.number || (s.number === best.season.number && e.number > best.ep.number)))) best = {season: s, ep: e, ts: e.watchedAt||0};
    }
    if (!any || !left || !best) return;
    list.push({it, idx, ...best});
  });
  list.sort((a,b)=>(b.ts||0)-(a.ts||0) || a.idx-b.idx);
  return list.slice(0, n).map(x=>hmSeriesInfo(x.it, x.season, x.ep, x.ts));
}
function hmSeriesById(id){
  const it = db.items.find(x=>x.id === id);
  if (!it) return null;
  let best = null;
  for (const s of it.seasons||[]) for (const e of s.episodes||[]) if (e.watched && (!best || (e.watchedAt||0) >= (best.ts||0))) best = {season: s, ep: e, ts: e.watchedAt||0};
  return best ? hmSeriesInfo(it, best.season, best.ep, best.ts) : null;
}

function hmLastMovie(){
  let best = null, bestTs = 0;
  for (const it of db.items) {
    if (it.type !== TYPE_MOVIE || it.status !== STATUS_WATCHED) continue;
    let ts = it.watchedAt || 0;
    if (it.finished_date && (!ts || (typeof dayKeyLocal === "function" && dayKeyLocal(ts) !== it.finished_date))) ts = hmDayTs(it.finished_date);
    if (ts > bestTs) { bestTs = ts; best = it; }
  }
  return best ? {item: best, ts: bestTs, exact: !!best.watchedAt && (!best.finished_date || dayKeyLocal(best.watchedAt) === best.finished_date)} : null;
}

function hmPoster(path, title, cls){
  const url = path && typeof tmdbPosterUrl === "function" ? tmdbPosterUrl(path, "w342") : "";
  return `<div class="hm-po ${cls}">${url ? `<img src="${escapeHtml(url)}" alt="" loading="lazy">` : `<span>${escapeHtml(title||"")}</span>`}</div>`;
}
function hmDur(m){ m = Math.round(Number(m)||0); const h = Math.floor(m/60), r = m%60; return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`; }

function renderHome(){
  const root = document.getElementById("home-content");
  if (!root) return;
  const now = new Date();
  const greet = now.getHours() >= 18 || now.getHours() < 4 ? "Dobry wieczór" : "Dzień dobry";
  const cards = [];

  const SR = hmRecentSeries(3);
  // Przycisk jak w Oglądanych: następny odcinek + obejrzane/wszystkie (pozostałe) + pasek.
  const nextBtn = (S)=> S.next && !S.next.unaired
    ? `<button type="button" class="hm-act hm-next hm-pbtn" title="Dotknij dwa razy, aby odhaczyć"><span class="hm-pr"><b class="hm-pn">S${S.next.s}E${S.next.e}</b> <span class="hm-pc">${S.watched}/${S.total} (${S.total - S.watched})</span></span><span class="hm-bar"><i style="width:${S.pct}%"></i></span></button>` : "";
  const yearOf = (it)=>String(it.premiere_date||"").slice(0,4);
  if (SR.length) {
    const S = SR[0], it = S.item;
    const epT = S.ep.title ? ` „${escapeHtml(S.ep.title)}”` : "";
    cards.push(`<div class="hm-card hm-ser" data-kind="series" data-id="${escapeHtml(it.id)}">
      ${hmPoster(it.poster_path, it.title, "")}
      <div class="hm-in"><div class="hm-lbl">Serial</div><div class="hm-t">${escapeHtml(it.title)}</div>
      ${yearOf(it) ? `<div class="hm-s">${yearOf(it)}</div>` : ""}${nextBtn(S)}</div></div>`);
    for (const S of SR.slice(1)) {
      const it = S.item;
      cards.push(`<div class="hm-card hm-ser hm-mini" data-kind="series" data-id="${escapeHtml(it.id)}">
        ${hmPoster(it.poster_path, "", "hm-po-s")}
        <div class="hm-in"><div class="hm-lbl">Serial</div><div class="hm-t">${escapeHtml(it.title)}</div>
        ${yearOf(it) ? `<div class="hm-s">${yearOf(it)}</div>` : ""}</div>
        ${nextBtn(S) || (S.next ? `<div class="hm-m hm-mini-st">Czeka na premierę</div>` : "")}</div>`);
    }
  } else cards.push(`<div class="hm-card hm-ser hm-empty"><div class="hm-in"><div class="hm-lbl">Serial</div><div class="hm-s">Nie odhaczyłeś jeszcze żadnego odcinka.</div></div></div>`);

  const M = hmLastMovie();
  if (M) {
    const it = M.item;
    const year = String(it.premiere_date||"").slice(0,4);
    const sub = [year, it.duration ? hmDur(it.duration) : ""].filter(Boolean).join(" - ");
    cards.push(`<div class="hm-card hm-mov" data-kind="movie" data-id="${escapeHtml(it.id)}">
      ${hmPoster(it.poster_path, it.title, "")}
      <div class="hm-in"><div class="hm-lbl">Film</div><div class="hm-t">${escapeHtml(it.title)}</div>
      ${sub ? `<div class="hm-s">${escapeHtml(sub)}</div>` : ""}</div></div>`);
  } else cards.push(`<div class="hm-card hm-mov hm-empty"><div class="hm-in"><div class="hm-lbl">Film</div><div class="hm-s">Brak obejrzanych filmów.</div></div></div>`);

  const K = (typeof Books !== "undefined" && Books.lastBook) ? Books.lastBook() : null;
  if (K) {
    const b = K.item, pages = Number(b.pages)||0, cur = Number(b.current_page)||0;
    const pct = pages ? Math.min(100, Math.round(cur / pages * 100)) : 0;
    const authors = Array.isArray(b.authors) ? b.authors.join(", ") : (b.authors || b.author || "");
    const prog = K.reading
      ? `<div class="hm-bar"><i style="width:${pct}%"></i></div><div class="hm-row"><div class="hm-m">${pages ? `${cur} / ${pages} str. - ${pct}%` : `str. ${cur}`}</div><button type="button" class="hm-act" data-act="page">Aktualizuj stronę</button></div>`
      : `<div class="hm-m">Przeczytana${pages ? ` - ${pages} str.` : ""}</div>`;
    cards.push(`<div class="hm-card hm-book" data-kind="book" data-id="${escapeHtml(b.id)}">
      <div class="hm-in"><div class="hm-lbl">Książka</div><div class="hm-t">${escapeHtml(b.title||"")}</div>
      ${authors ? `<div class="hm-s">${escapeHtml(authors)}</div>` : ""}${prog}</div></div>`);
  } else cards.push(`<div class="hm-card hm-book hm-empty"><div class="hm-in"><div class="hm-lbl">Książka</div><div class="hm-s">Brak czytanych książek.</div></div></div>`);

  root.innerHTML = `<div class="hm-head"><div class="hm-date">${HM_DAYS[now.getDay()]}, ${now.getDate()} ${HM_MONTHS[now.getMonth()]}</div><div class="hm-hi">${greet}</div></div>
    <div class="hm-cards">${cards.join("")}</div>`;

  root.querySelectorAll(".hm-po img").forEach(img=>img.addEventListener("error", ()=>{
    const po = img.parentElement, t = po.closest(".hm-card").querySelector(".hm-t");
    po.innerHTML = po.classList.contains("hm-po-s") ? "" : `<span>${t ? t.innerHTML : ""}</span>`;
  }));
  // Odhaczanie jak w Oglądanych: podwójne dotknięcie, potem krótka zmiana koloru.
  hmEqualizeButtons(root);
  root.querySelectorAll(".hm-next").forEach(nb=>{
    const card = nb.closest(".hm-card"), id = card.dataset.id, small = card.classList.contains("hm-mini");
    nb.addEventListener("click", (e)=>e.stopPropagation());
    nb.addEventListener("touchend", (e)=>e.stopPropagation());
    addDoubleActivation(nb, async ()=>{
      if (nb.classList.contains("hm-busy")) return;
      const before = hmSeriesById(id), was = before && before.next;
      nb.classList.add("hm-busy");
      try {
        const res = await markNextEpisodeWatched(id, {beforeRender: async ()=>{
          const L = hmSeriesById(id);
          const fill = nb.querySelector(".hm-bar i");
          if (L && fill) fill.style.width = L.pct + "%";
          const pc = nb.querySelector(".hm-pc"); if (L && pc) pc.textContent = `${L.watched}/${L.total} (${L.total - L.watched})`;
          const pn = nb.querySelector(".hm-pn"); if (pn) pn.textContent = was ? `✓ S${was.s}E${was.e}` : "✓";
          card.classList.remove("hm-flash"); void card.offsetWidth; card.classList.add("hm-flash");
          await new Promise(r=>setTimeout(r, 1100));
        }});
        if (res && res.notAiredYet) {
          const dateInfo = res.air_date ? ` Premiera: ${formatDateDMY(res.air_date)} (${formatDaysLabel(daysUntil(res.air_date))}).` : "";
          await showAlert("Odcinek jeszcze nie miał premiery", `Odcinek ${res.episode} (sezon ${res.season}) nie został jeszcze wyemitowany, więc nie można go oznaczyć jako obejrzany.${dateInfo}`);
        }
      } finally { nb.classList.remove("hm-busy"); if (activeMain === "home") renderHome(); }
    });
  });
  root.querySelectorAll(".hm-card[data-id]").forEach(card=>{
    const open = async ()=>{
      const id = card.dataset.id, kind = card.dataset.kind;
      if (kind === "book") Books.openViewDialog(id);
      else { await openViewDialog(id); if (activeMain === "home") renderHome(); }
    };
    // Przyciski w kafelku nie otwierają okna informacji.
    card.querySelectorAll("button").forEach(btn=>{
      btn.addEventListener("dblclick", (e)=>e.stopPropagation());
      btn.addEventListener("touchend", (e)=>e.stopPropagation());
    });
    card.addEventListener("click", async (e)=>{
      const act = e.target.closest("[data-act]");
      if (!act) return;   // pojedyncze dotknięcie kafelka nic nie robi
      e.stopPropagation();
      act.disabled = true;
      try {
        if (act.dataset.act === "page") await Books.updatePage(card.dataset.id);
      } finally { if (activeMain === "home") renderHome(); }
    });
    // Okno informacji otwiera się po dwukrotnym dotknięciu kafelka.
    addDoubleActivation(card, open);
  });
}

// Wszystkie przyciski odhaczania tej samej szerokości – tyle, ile potrzebuje najszerszy.
function hmEqualizeButtons(root){
  const btns = [...root.querySelectorAll(".hm-pbtn")];
  if (!btns.length) return;
  btns.forEach(b=>{ b.style.width = "max-content"; });
  const w = Math.ceil(Math.max(...btns.map(b=>b.getBoundingClientRect().width)));
  if (w > 0) btns.forEach(b=>{ b.style.width = w + "px"; });
}
