// ============================================================
// add-wizard.js — dodawanie filmów i seriali krok po kroku
// 1) rodzaj + lista, 2) wyszukanie tytułu w TMDb, 3) podsumowanie
// ============================================================

const AW_ICON_FILM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>';
const AW_ICON_TV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 21h8M9 2l3 4 3-4"/></svg>';
const AW_STATUS_INFO = {
  [STATUS_WATCHING]: {color:"#3b8fd9", sub:"Zaczynasz oglądać teraz"},
  [STATUS_WATCHED]:  {color:"#3ba55d", sub:"Już obejrzane"},
  [STATUS_PLANNED]:  {color:"#e0a43c", sub:"Na później"},
};

function awStatusChoices(type){
  return TYPE_STATUS_ORDER[type].filter(s=>s!==STATUS_UPCOMING && s!==STATUS_AVAILABLE);
}

const AW_ICON_BOOK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/></svg>`;
function openAddWizard(){
  if (activeMain === "books" && typeof Books !== "undefined") { Books.openAdd(); return; }
  let type = (activeMain === TYPE_MOVIE || activeMain === TYPE_SERIES) ? activeMain : TYPE_SERIES;
  let status = null;
  let hit = null;
  let rating = 0;
  let tags = [];
  let step = 1;
  let searchSeq = 0;

  const overlay = openOverlay(`<div class="aw" id="aw">
    <div class="aw-hd"><button type="button" class="aw-back" id="aw-back">‹ Wstecz</button><span class="aw-sp"></span><button type="button" class="aw-cancel" id="aw-cancel">Anuluj</button></div>
    <div class="aw-steps"><i></i><i></i><i></i></div>
    <div class="aw-body" id="aw-body"></div>
    <div class="aw-foot" id="aw-foot"></div>
  </div>`);
  const modal = overlay.querySelector(".modal") || overlay.firstElementChild;
  if (modal) modal.classList.add("aw-modal");
  const body = overlay.querySelector("#aw-body");
  const foot = overlay.querySelector("#aw-foot");
  const backBtn = overlay.querySelector("#aw-back");

  function close(){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); }
  function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key === "Escape") close(); }
  document.addEventListener("keydown", onKey);
  overlay.querySelector("#aw-cancel").addEventListener("click", close);
  backBtn.addEventListener("click", ()=>{ if (step > 1) { step--; render(); } });

  function defaultStatusFor(t){
    const ch = awStatusChoices(t);
    const cur = activeMain === t ? activeStatus[t] : null;
    return ch.includes(cur) ? cur : ch[0];
  }
  status = defaultStatusFor(type);

  function render(){
    body.classList.remove("aw-hero-mode");
    overlay.querySelectorAll(".aw-steps i").forEach((el, i)=>el.classList.toggle("on", i < step));
    backBtn.style.visibility = step > 1 ? "visible" : "hidden";
    if (step === 1) renderStep1();
    else if (step === 2) renderStep2();
    else renderStep3();
  }

  function renderStep1(){
    const ch = awStatusChoices(type);
    if (!ch.includes(status)) status = defaultStatusFor(type);
    body.innerHTML = `<div class="aw-q">Co dodajesz?</div>
      <div class="aw-big">
        <button type="button" class="aw-bt${type===TYPE_MOVIE?" on":""}" data-t="${TYPE_MOVIE}">${AW_ICON_FILM}<span>Film</span></button>
        <button type="button" class="aw-bt${type===TYPE_SERIES?" on":""}" data-t="${TYPE_SERIES}">${AW_ICON_TV}<span>Serial</span></button>
        <button type="button" class="aw-bt" data-t="book">${AW_ICON_BOOK}<span>Książka</span></button>
      </div>
      <div class="aw-q aw-q2">Na którą listę?</div>
      <div class="aw-stl">${ch.map(s=>`<button type="button" class="aw-st${s===status?" on":""}" data-s="${s}"><span class="aw-dot" style="background:${(AW_STATUS_INFO[s]||{}).color||"#9aa5b1"}"></span><span class="aw-stt">${escapeHtml(STATUS_LABELS[s])}<small>${escapeHtml((AW_STATUS_INFO[s]||{}).sub||"")}</small></span><span class="aw-radio"></span></button>`).join("")}</div>`;
    body.querySelectorAll(".aw-bt").forEach(b=>b.addEventListener("click", ()=>{ if (b.dataset.t === "book") { close(); Books.openAdd(); return; } if (type !== b.dataset.t) { type = b.dataset.t; hit = null; } renderStep1(); }));
    body.querySelectorAll(".aw-st").forEach(b=>b.addEventListener("click", ()=>{ status = b.dataset.s; renderStep1(); }));
    foot.innerHTML = `<button type="button" class="btn aw-main" id="aw-next">Dalej: wyszukaj tytuł ›</button>
      <button type="button" class="btn secondary aw-main" id="aw-manual1">Dodaj ręcznie (bez TMDb)</button>`;
    foot.querySelector("#aw-next").addEventListener("click", ()=>{ step = 2; render(); });
    foot.querySelector("#aw-manual1").addEventListener("click", ()=>{ close(); openManual(null); });
  }

  function renderStep2(){
    body.innerHTML = `<div class="aw-q">${type===TYPE_MOVIE ? "Jaki film?" : "Jaki serial?"}</div>
      <div class="aw-sb"><span class="aw-sbi">⌕</span><input type="text" id="aw-q" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="aw-res" id="aw-res"></div>`;
    foot.innerHTML = `<button type="button" class="btn secondary aw-main" id="aw-manual">Dodaj ręcznie (bez TMDb)</button>`;
    foot.querySelector("#aw-manual").addEventListener("click", ()=>{ close(); openManual(null); });
    const q = body.querySelector("#aw-q");
    const res = body.querySelector("#aw-res");
    let t = null;
    q.addEventListener("input", ()=>{ clearTimeout(t); t = setTimeout(()=>runSearch(q.value, res), 300); });
    if (hit) { q.value = awHitTitle(hit); runSearch(q.value, res); }
    setTimeout(()=>q.focus(), 60);
  }

  async function runSearch(text, res){
    const seq = ++searchSeq;
    const query = String(text||"").trim();
    if (!query) { res.innerHTML = ""; return; }
    if (!getStoredTmdbKey()) {
      res.innerHTML = `<div class="aw-note">Brak klucza TMDb — dodaj go w Ustawieniach albo wpisz ręcznie.</div>`; return;
    }
    res.innerHTML = `<div class="aw-note">Szukam…</div>`;
    let list = [];
    try { list = await tmdbSearchList(type, query); }
    catch(err) { if (seq === searchSeq) res.innerHTML = `<div class="aw-note err">${escapeHtml(err.message || String(err))}</div>`; return; }
    if (seq !== searchSeq) return;
    if (!list.length) { res.innerHTML = `<div class="aw-note">Nic nie znaleziono w TMDb.</div>`; return; }
    res.innerHTML = "";
    for (const r of list) {
      const have = findItemByTmdbId(type, r.id);
      const year = String(r.release_date || r.first_air_date || "").slice(0,4);
      const row = document.createElement("button");
      row.type = "button"; row.className = "aw-r";
      const img = r.poster_path ? `<img src="${tmdbPosterUrl(r.poster_path, "w92")}" alt="" loading="lazy">` : `<span class="aw-ph"></span>`;
      row.innerHTML = `${img}<span class="aw-rt"><b></b><small></small></span>${have ? `<span class="aw-have gs-st gs-${escapeHtml(have.status||STATUS_WATCHING)}">${escapeHtml((typeof GS_STATUS !== "undefined" && GS_STATUS[have.status||STATUS_WATCHING]) || STATUS_LABELS[have.status||STATUS_WATCHING] || "")}</span>` : ""}`;
      row.querySelector("b").textContent = awHitTitle(r);
      const orig = r.original_title || r.original_name || "";
      row.querySelector("small").textContent = [year, orig && orig !== awHitTitle(r) ? orig : ""].filter(Boolean).join(" · ");
      addDoubleActivation(row, async ()=>{
        if (have) {
          const ok = await showConfirm("Już masz ten tytuł", `„${have.title}” jest już w bazie (${STATUS_LABELS[have.status||STATUS_WATCHING]}). Dodać mimo to?`);
          if (!ok) return;
        }
        hit = r; step = 3; render();
      });
      res.appendChild(row);
    }
  }

  function renderStep3(){
    const year = String(hit.release_date || hit.first_air_date || "").slice(0,4);
    const poster = hit.poster_path ? tmdbPosterUrl(hit.poster_path, "w342") : "";
    const bg = hit.poster_path ? tmdbPosterUrl(hit.poster_path, "w185") : "";
    body.classList.add("aw-hero-mode");
    body.innerHTML = `<div class="vd-pages aw-pages"><div class="vd-page vd-page-hero aw-hero"><div class="vd-hero"><div class="vd-top${bg ? " has-bg" : ""}">
        ${bg ? `<div class="vd-bg" style="background-image:url('${bg}')"></div>` : ""}
        <div class="vd-top-in">
          <div class="vd-poster">${poster ? `<img src="${poster}" alt="Okładka">` : `<span></span>`}</div>
          <div class="vd-info"><div class="vd-title"></div><div class="vd-meta"><span>${escapeHtml(year)}</span><span id="aw-fi"></span></div>${hit.vote_average > 0 && hit.vote_count > 0 ? `<div class="vd-rate"><span class="vd-tmdb">TMDb <b>${formatTmdbRating(hit.vote_average)}</b></span></div>` : ""}</div>
        </div></div></div></div>
      <div class="vd-page vd-page-rest aw-rest"><div class="vd-page-title">Informacje</div><div class="aw-vl"><div class="aw-note">Wczytywanie…</div></div></div>
      ${type === TYPE_SERIES ? `<div class="vd-page vd-page-rest aw-rest"><div class="vd-page-title">Sezony i odcinki</div><div class="aw-seasons"><div class="aw-note">Wczytywanie…</div></div></div>` : ""}</div>`;
    body.querySelector(".vd-title").textContent = awHitTitle(hit);
    const fi = body.querySelector("#aw-fi");
    const vl = body.querySelector(".aw-vl");
    const pagesEl = body.querySelector(".aw-pages");
    const want = hit.id;
    (async ()=>{
      try {
        const d = await tmdbFetch((type === TYPE_MOVIE ? "/movie/" : "/tv/") + hit.id, {append_to_response: type === TYPE_MOVIE ? "credits,release_dates" : "credits,content_ratings"});
        if (hit.id !== want || !fi.isConnected) return;
        if (type === TYPE_MOVIE) {
          const m = d && d.runtime ? d.runtime : 0;
          fi.textContent = m ? (year ? " · " : "") + (m >= 60 ? `${Math.floor(m/60)} h ${m%60} min` : `${m} min`) : "";
        } else {
          const ns = d && d.number_of_seasons, ne = d && d.number_of_episodes;
          fi.textContent = ns ? (year ? " · " : "") + `${ns} ${polishPlural(ns,"sezon","sezony","sezonów")}${ne ? ` · ${ne} odc.` : ""}` : "";
        }
        vl.innerHTML = awInfoList(type, d || {}, hit);
        const sb = body.querySelector(".aw-seasons");
        if (sb) awRenderSeasons(sb, hit.id, d || {});
        tmdbFetchWatchProviders(type, hit.id).then(wp=>{
          if (!wp || hit.id !== want || !vl.isConnected) return;
          const parts = [["Streaming", wp.flatrate], ["Wypożyczenie", wp.rent], ["Zakup", wp.buy]].filter(([,l])=>l && l.length);
          if (!parts.length) return;
          vl.insertAdjacentHTML("afterbegin", `<div class="vl-gh">Gdzie obejrzeć</div><div class="vl-grp">${parts.map(([k,l])=>awRow(k, escapeHtml(l.join(", ")))).join("")}</div>`);
        }).catch(()=>{});
      } catch(e) {
        if (fi.isConnected) fi.textContent = "";
        if (vl.isConnected) vl.innerHTML = hit.overview ? `<div class="vl-gh">Opis</div><div class="vl-grp"><div class="vl-desc">${escapeHtml(hit.overview)}</div></div>` : `<div class="aw-note">Brak informacji.</div>`;
      }
    })();
    foot.innerHTML = `<div class="vd-page-dots aw-dots">${Array.from({length: type === TYPE_SERIES ? 3 : 2}, (_, i)=>`<button type="button"${i===0 ? ' class="on"' : ""} aria-label="Strona ${i+1}"></button>`).join("")}</div><div class="aw-two"><button type="button" class="btn secondary aw-main" id="aw-undo">‹ Cofnij</button><button type="button" class="btn aw-main" id="aw-add">✓ Potwierdź</button></div>`;
    const dots = foot.querySelectorAll(".aw-dots button");
    dots.forEach((b,i)=>b.addEventListener("click", ()=>pagesEl.scrollTo({left: i * pagesEl.clientWidth, behavior: "smooth"})));
    pagesEl.addEventListener("scroll", ()=>{
      const i = Math.round(pagesEl.scrollLeft / Math.max(1, pagesEl.clientWidth));
      dots.forEach((b,j)=>b.classList.toggle("on", i===j));
    }, {passive:true});
    foot.querySelector("#aw-undo").addEventListener("click", ()=>{ step = 2; render(); });
    foot.querySelector("#aw-add").addEventListener("click", ()=>{ close(); openManual(hit, true); });
  }

  async function openManual(h, autoSave){
    const result = await openItemDialog({item:null, itemType:type, prefillTmdb:h || undefined, preset:{status, rating, tags, autoSave: !!(h && autoSave)}});
    if (result) {
      db.items.push(result);
      setDirty(true);
      renderAll();
      if (typeof showToast === "function") showToast(`Dodano: ${result.title}`);
    }
  }

  render();
}

// Druga strona kroku 3 ("Informacje"), jak w oknie informacji
function awRow(k, v){ return v ? `<div class="vl-row"><span class="vl-k">${escapeHtml(k)}</span><span class="vl-v">${v}</span></div>` : ""; }
function awInfoList(type, d, hit){
  const esc = (t)=>escapeHtml(String(t));
  const groups = [];
  let det = "";
  if (type === TYPE_MOVIE) {
    const dirs = ((d.credits && d.credits.crew) || []).filter(c=>c.job === "Director").map(c=>c.name);
    if (dirs.length) det += awRow(dirs.length > 1 ? "Reżyseria" : "Reżyser", esc(dirs.join(", ")));
    if (d.runtime) det += awRow("Czas trwania", esc(d.runtime >= 60 ? `${Math.floor(d.runtime/60)} h ${d.runtime%60} min` : `${d.runtime} min`));
    if (d.release_date) det += awRow("Premiera", esc(formatDateDMY(d.release_date)));
  } else {
    const cr = (d.created_by || []).map(c=>c.name).filter(Boolean);
    if (cr.length) det += awRow(cr.length > 1 ? "Twórcy" : "Twórca", esc(cr.join(", ")));
    if (d.number_of_seasons) det += awRow("Sezony", esc(d.number_of_seasons));
    if (d.number_of_episodes) det += awRow("Odcinki", esc(d.number_of_episodes));
    const st = {"Returning Series":"Wciąż emitowany", "Ended":"Zakończony", "Canceled":"Anulowany", "In Production":"W produkcji", "Planned":"Zapowiedziany"}[d.status];
    if (st) det += awRow("Status", esc(st));
    if (d.first_air_date) det += awRow("Premiera", esc(formatDateDMY(d.first_air_date)));
    const nets = (d.networks || []).map(n=>n.name).filter(Boolean);
    if (nets.length) det += awRow(nets.length > 1 ? "Stacje" : "Stacja", esc(nets.join(", ")));
  }
  if (d.vote_average > 0 && d.vote_count > 0) det += awRow("Ocena TMDb", esc(`${formatTmdbRating(d.vote_average)} (${d.vote_count.toLocaleString("pl-PL")} ${polishPlural(d.vote_count, "głos", "głosy", "głosów")})`));
  let dn = null; try { dn = new Intl.DisplayNames(["pl"], {type:"region"}); } catch(e) {}
  const pc = (d.production_countries || []).map(c=>(dn && c.iso_3166_1 ? dn.of(c.iso_3166_1) : c.name)).filter(Boolean);
  if (pc.length) det += awRow(pc.length > 1 ? "Kraje produkcji" : "Kraj produkcji", esc(pc.join(", ")));
  if (d.original_language) {
    let ln = d.original_language;
    try { ln = new Intl.DisplayNames(["pl"], {type:"language"}).of(d.original_language) || ln; } catch(e) {}
    det += awRow("Język", esc(ln));
  }
  const cert = type === TYPE_MOVIE
    ? (pickMovieCertification(d.release_dates, TMDB_WATCH_REGION) || pickMovieCertification(d.release_dates, "US"))
    : (pickTvCertification(d.content_ratings, TMDB_WATCH_REGION) || pickTvCertification(d.content_ratings, "US"));
  if (cert) det += awRow("Wiek", esc(formatAgeCertification(cert)));
  const gen = (d.genres || []).map(g=>g.name).filter(Boolean);
  if (gen.length) det += awRow("Gatunki", esc(gen.join(", ")));
  if (type === TYPE_MOVIE) {
    const comp = (d.production_companies || []).map(c=>c.name).filter(Boolean);
    if (comp.length) det += awRow(comp.length > 1 ? "Wytwórnie" : "Wytwórnia", esc(comp.slice(0, 4).join(", ")));
  }
  if (det) groups.push(["Szczegóły", det]);
  const cast = ((d.credits && d.credits.cast) || []).slice(0, 10);
  if (cast.length) groups.push(["Obsada", cast.map(c=>`<div class="vl-row"><span class="vl-k vl-name">${esc(c.name||"")}</span><span class="vl-v vl-role">${esc(c.character||"")}</span></div>`).join("")]);
  const ov = String(d.overview || hit.overview || "").trim();
  if (ov) groups.push(["Opis", `<div class="vl-desc">${esc(ov)}</div>`]);
  return groups.length ? groups.map(([t, h])=>`<div class="vl-gh">${esc(t)}</div><div class="vl-grp">${h}</div>`).join("") : `<div class="aw-note">Brak informacji.</div>`;
}

// Trzecia strona kroku 3 (seriale): "Sezony i odcinki" - odcinki sezonu
// pobierane z TMDb dopiero po rozwinięciu sezonu (pierwszy rozwinięty od razu)
function awRenderSeasons(box, tvId, d){
  const seasons = (d.seasons || []).filter(se=>(se.season_number||0) > 0).sort((a,b)=>a.season_number-b.season_number);
  if (!seasons.length) { box.innerHTML = `<div class="aw-note">Brak sezonów.</div>`; return; }
  box.innerHTML = "";
  seasons.forEach((se, idx)=>{
    const sb = document.createElement("div");
    sb.className = "season-box";
    sb.style.marginBottom = "8px";
    const yr = se.air_date ? String(se.air_date).slice(0,4) : "";
    sb.innerHTML = `<div class="season-title season-title-toggle"><span class="season-toggle-arrow">▶</span><span>Sezon ${se.season_number} (${se.episode_count || 0} odc.)</span></div>
      ${yr ? `<div class="title-date season-sub" style="margin:0 0 6px 20px;"><span>${escapeHtml(yr)}</span></div>` : ""}
      <div class="episodes-list" style="display:none;"></div>`;
    const list = sb.querySelector(".episodes-list"), arrow = sb.querySelector(".season-toggle-arrow");
    let loaded = false;
    const toggle = async ()=>{
      const open = list.style.display === "none";
      list.style.display = open ? "" : "none";
      arrow.textContent = open ? "▼" : "▶";
      if (!open || loaded) return;
      loaded = true;
      list.innerHTML = `<div class="muted">Wczytywanie…</div>`;
      try {
        const eps = await tmdbSeasonEpisodes(tvId, se.season_number);
        const typical = tvTypicalRuntime(d);
        list.innerHTML = eps.length ? "" : `<div class="muted">Brak odcinków w tym sezonie.</div>`;
        for (const ep of eps) {
          const row = document.createElement("div");
          const unaired = ep.air_date && ep.air_date > new Date().toISOString().slice(0,10);
          row.className = "episode-row ep-static" + (unaired ? " ep-unaired" : "");
          const mins = ep.runtime || typical || 0;
          const right = unaired
            ? `<span class="ep-air-info">${escapeHtml(formatDateDMY(ep.air_date))} · ${escapeHtml(formatDaysLabel(daysUntil(ep.air_date)))}</span>`
            : (mins ? `<span class="ep-duration-static">${mins} min</span>` : "");
          row.innerHTML = `<label><span class="ep-num">${ep.episode_number}.</span><span class="ep-title-static"></span></label>${right}`;
          row.querySelector(".ep-title-static").textContent = ep.name || ("Odcinek " + ep.episode_number);
          list.appendChild(row);
        }
      } catch(e) { loaded = false; list.innerHTML = `<div class="muted">Nie udało się wczytać odcinków.</div>`; }
    };
    sb.querySelector(".season-title-toggle").addEventListener("click", toggle);
    box.appendChild(sb);
    if (idx === 0) toggle();
  });
}

function awHitTitle(r){ return (r && (r.title || r.name)) || ""; }
