// ============================================================
// settings.js — zakładka ustawień, aktualizacje
// ============================================================

function renderSettingsTab(){
  const input = document.getElementById("set-tmdb-key");
  if (!input) return;
  input.value = (db.settings && db.settings.tmdb_key) || "";
  const auto = document.getElementById("set-tmdb-auto");
  if (auto) auto.checked = !!(db.settings && db.settings.tmdb_auto);
  if (typeof renderThemePicker === "function") renderThemePicker();
  renderSettingsSummary();
}

// Wartości po prawej stronie wierszy listy ustawień
function renderSettingsSummary(){
  const key = (db.settings && db.settings.tmdb_key) || "";
  const kv = document.getElementById("set-key-val");
  if (kv) { kv.textContent = key ? "● Zapisany" : "Brak"; kv.classList.toggle("ok", !!key); }
  const ver = document.getElementById("set-ver-val");
  if (ver && typeof APP_BUILD !== "undefined") ver.textContent = APP_BUILD;
  const sel = document.getElementById("theme-select"), tv = document.getElementById("set-theme-val");
  if (sel && tv) tv.textContent = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : "";
}
// Etykieta przycisku-wiersza (nie niszczy ikony i strzałki)
function setBtnLabel(btn, txt){ const n = btn && btn.querySelector(".set-n"); if (n) n.textContent = txt; else if (btn) btn.textContent = txt; }
function getBtnLabel(btn){ const n = btn && btn.querySelector(".set-n"); return n ? n.textContent : (btn ? btn.textContent : ""); }
function toggleSetPanel(rowId, panelId){
  const row = document.getElementById(rowId), panel = document.getElementById(panelId);
  if (!row || !panel) return;
  row.addEventListener("click", ()=>{ panel.hidden = !panel.hidden; row.classList.toggle("open", !panel.hidden); });
}


function setSettingsStatus(msg, isErr){
  const el = document.getElementById("set-tmdb-status");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("err", !!isErr);
}

function initSettingsTab(){
  const input = document.getElementById("set-tmdb-key");
  document.getElementById("set-tmdb-save").addEventListener("click", ()=>{
    setStoredTmdbKey(input.value.trim());
    setSettingsStatus(input.value.trim() ? "Klucz API zapisany (baza JSON + przeglądarka)." : "Klucz API wyczyszczony.");
    setDirty(true);
    renderSettingsSummary();
  });
  document.getElementById("set-tmdb-clear").addEventListener("click", ()=>{
    setStoredTmdbKey("");
    setSettingsStatus("Klucz API wyczyszczony.");
    input.value = "";
    setDirty(true);
    renderSettingsSummary();
  });
  document.getElementById("set-tmdb-test").addEventListener("click", async ()=>{
    setStoredTmdbKey(input.value.trim());
    setSettingsStatus("Sprawdzanie połączenia z TMDb…");
    try {
      const res = await tmdbFetch("/configuration", {});
      setSettingsStatus(res ? "Połączenie z TMDb działa — klucz jest poprawny." : "Brak klucza API.", !res);
      const kv = document.getElementById("set-key-val");
      if (kv && res) { kv.textContent = "● Połączono"; kv.classList.add("ok"); }
    } catch(err) {
      setSettingsStatus(err.message || String(err), true);
    }
  });
  document.getElementById("set-tmdb-auto").addEventListener("change", (e)=>{
    if (!db.settings) db.settings = {...DEFAULT_SETTINGS};
    db.settings.tmdb_auto = e.target.checked;
    saveToLocalStorage();
    setDirty(true);
  });
  document.getElementById("set-refresh-titles").addEventListener("click", refreshAllEpisodeTitles);
  document.getElementById("set-update-app").addEventListener("click", openAppUpdateDialog);
  toggleSetPanel("set-key-row", "set-key-panel");
  toggleSetPanel("set-mem-row", "set-mem-panel");
  renderSettingsTab();
  const ts2 = document.getElementById("theme-select");
  if (ts2) ts2.addEventListener("change", renderSettingsSummary);
}

// Aktualizacja jak w aplikacji Budżet: okno z wersją w telefonie i na serwerze,
// potem zapis danych, wyczyszczenie pamięci podręcznej i pobranie nowych plików.
async function serverAppVersion(){
  try {
    const r = await fetch("service-worker.js?v=" + Date.now(), {cache: "reload"});
    const t = await r.text();
    const m = t.match(/tv-db-shell-v(\d+(?:\.\d+)*)/);
    return m ? m[1] : null;
  } catch(e) { return null; }
}
function appVersionNum(v){
  const p = String(v || "0").split(".").map(Number);
  while (p.length < 3) p.push(0);
  return p.slice(0, 3).reduce((a, x)=>a * 1000 + (x || 0), 0);
}
async function forceAppUpdate(setStatus){
  setStatus = setStatus || (()=>{});
  setStatus("Zapisuję dane i czyszczę pamięć podręczną…");
  try {
    if (typeof saveToLocalStorage === "function") saveToLocalStorage();
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
    // Wymuś pobranie świeżych plików z serwera (z pominięciem cache HTTP
    // przeglądarki), żeby po przeładowaniu nie wczytały się stare skrypty.
    const appFiles = ["./", "./index.html", "./service-worker.js", "./manifest.webmanifest",
      ...Array.from(document.querySelectorAll('script[src], link[rel="stylesheet"][href]'))
        .map(el => el.getAttribute("src") || el.getAttribute("href"))];
    await Promise.all(appFiles.map(u => fetch(u, {cache: "reload"}).catch(()=>{})));
    setStatus("Gotowe – uruchamiam ponownie…");
    setTimeout(()=>{
      const url = new URL(window.location.href);
      url.searchParams.set("upd", Date.now().toString());
      window.location.replace(url.toString());
    }, 400);
  } catch(err) {
    setStatus("Nie udało się: " + (err.message || String(err)), true);
    return false;
  }
  return true;
}
function openAppUpdateDialog(){
  const mine = typeof APP_BUILD !== "undefined" ? APP_BUILD : "";
  const overlay = openOverlay(`
    <div class="modal-header">Aktualizacja aplikacji</div>
    <div class="modal-body">
      <div class="set-grp">
        <div class="set-row"><span class="set-n">Twoja wersja</span><span class="set-v">${escapeHtml(mine)}</span></div>
        <div class="set-row"><span class="set-n">Wersja na serwerze</span><span class="set-v" id="upd-srv">sprawdzam…</span></div>
      </div>
      <p class="upd-hint" id="upd-st">Twoje dane (seriale, filmy, notatki, ustawienia) nie zostaną usunięte.</p>
    </div>
    <div class="modal-footer">
      <button class="btn secondary" id="upd-close">Zamknij</button>
      <button class="btn" id="upd-go">Aktualizuj teraz</button>
    </div>`);
  const st = (m, bad)=>{ const p = overlay.querySelector("#upd-st"); if (!p) return; p.textContent = m; p.classList.toggle("err", !!bad); };
  const go = overlay.querySelector("#upd-go");
  const finish = ()=>{ closeOverlay(overlay); document.removeEventListener("keydown", onKey); };
  function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key === "Escape") finish(); }
  document.addEventListener("keydown", onKey);
  overlay.querySelector("#upd-close").addEventListener("click", finish);
  go.addEventListener("click", async ()=>{
    go.disabled = true; go.textContent = "Aktualizowanie…";
    const ok = await forceAppUpdate(st);
    if (!ok) { go.disabled = false; go.textContent = "Aktualizuj teraz"; }
  });
  serverAppVersion().then(v=>{
    const s = overlay.querySelector("#upd-srv");
    if (!s) return;
    if (!v) { s.textContent = "brak połączenia"; st("Połącz się z internetem, żeby sprawdzić nową wersję. Możesz też wymusić ponowne pobranie."); go.textContent = "Pobierz ponownie"; return; }
    s.textContent = v;
    if (appVersionNum(v) > appVersionNum(mine)) { s.classList.add("upd-new"); st("Jest nowa wersja – dotknij „Aktualizuj teraz”."); }
    else { st("Masz najnowszą wersję. „Pobierz ponownie” i tak pobierze pliki od nowa."); go.textContent = "Pobierz ponownie"; }
  });
}

async function refreshAllEpisodeTitles(){
  const btn = document.getElementById("set-refresh-titles");
  const statusEl = document.getElementById("set-refresh-titles-status");
  const setStatus = (msg, isErr)=>{
    if (!statusEl) return;
    statusEl.textContent = msg || "";
    statusEl.classList.toggle("err", !!isErr);
  };
  const key = await ensureTmdbKey(false);
  if (!key) { setStatus("Brak klucza API TMDb — podaj go powyżej.", true); return; }

  const allItems = db.items.filter(i=>i.type===TYPE_SERIES || i.type===TYPE_MOVIE);
  if (allItems.length===0) { setStatus("Brak pozycji w bazie."); return; }

  btn.disabled = true;
  const oldLabel = getBtnLabel(btn);
  let done = 0, updatedEpisodes = 0, updatedSeries = 0, updatedDesc = 0, updatedPosters = 0, updatedGenres = 0, updatedCast = 0, updatedCreators = 0, updatedOrigin = 0, updatedExtras = 0, updatedCollections = 0, updatedAge = 0, updatedDurations = 0, updatedTmdbRating = 0, errors = 0;
  const noMatchTitles = [];   // nie znaleziono powiązania z TMDb
  const noDescTitles = [];    // znaleziono powiązanie, ale brak opisu w TMDb
  const errorTitles = [];     // błąd podczas komunikacji z TMDb
  setBtnLabel(btn, `Sprawdzanie 0/${allItems.length}…`);

  for (const item of allItems) {
    done++;
    setBtnLabel(btn, `Sprawdzanie ${done}/${allItems.length}…`);
    setStatus(`Trwa: „${item.title}” (${done}/${allItems.length})…`);
    try {
      let tid = item.tmdb_id;
      if (!tid) {
        const hit = item.no_tmdb ? null : await tmdbSearch(item.type, item.title, item.premiere_date);
        if (hit) { tid = hit.id; item.tmdb_id = tid; }
      }
      if (!tid && item.no_tmdb) continue;
      if (!tid) { errors++; noMatchTitles.push(item.title || "(bez tytułu)"); continue; }

      if (!item.poster_path) {
        try {
          const posterPath = await tmdbFetchPoster(item.type, tid);
          if (posterPath) { item.poster_path = posterPath; updatedPosters++; }
        } catch(err) {
          // brak okładki nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if (!item.genres || !item.genres.length) {
        try {
          const genres = await tmdbFetchGenres(item.type, tid);
          if (genres && genres.length) { item.genres = genres; updatedGenres++; }
        } catch(err) {
          // brak gatunku nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if (!item.cast || !item.cast.length) {
        try {
          const cast = await tmdbFetchCast(item.type, tid);
          if (cast && cast.length) { item.cast = cast; updatedCast++; }
        } catch(err) {
          // brak obsady nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if (!item.creators || !item.creators.length) {
        try {
          const creators = await tmdbFetchCreators(item.type, tid);
          if (creators && creators.length) { item.creators = creators; updatedCreators++; }
        } catch(err) {
          // brak twórców nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if ((!item.production_countries || !item.production_countries.length) ||
          (!item.origin_country || !item.origin_country.length) ||
          !item.original_language) {
        try {
          const info = await tmdbFetchOriginInfo(item.type, tid);
          if (info) {
            let changed = false;
            if ((!item.production_countries || !item.production_countries.length) && info.productionCountries.length) { item.production_countries = info.productionCountries; changed = true; }
            if ((!item.origin_country || !item.origin_country.length) && info.originCountry.length) { item.origin_country = info.originCountry; changed = true; }
            if (!item.original_language && info.originalLanguage) { item.original_language = info.originalLanguage; changed = true; }
            if (changed) updatedOrigin++;
          }
        } catch(err) {
          // brak kraju/języka nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      {   // zawsze: ocena TMDb odświeżana przy każdym „Sprawdź ponownie”
        try {
          let extraChanged = false;
          {
            const extras = await tmdbFetchExtras(item.type, tid);
            if (extras && extras.companies.length && (!item.production_companies || !item.production_companies.length)) { item.production_companies = extras.companies; extraChanged = true; }
            if (extras && applyTmdbVote(item, extras.vote)) updatedTmdbRating++;
          }
          if (!item.trailer_key) {
            const trailerKey = await tmdbFetchTrailerKey(item.type, tid);
            if (trailerKey) { item.trailer_key = trailerKey; extraChanged = true; }
          }
          if (extraChanged) updatedExtras++;
        } catch(err) {
          // brak dodatkowych informacji nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if (!item.age_certification || !String(item.age_certification).trim()) {
        try {
          const cert = await tmdbFetchCertification(item.type, tid);
          if (cert) { item.age_certification = cert; updatedAge++; }
        } catch(err) {
          // brak kategorii wiekowej nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if (item.type===TYPE_MOVIE) {
        try {
          const added = await syncItemCollectionFromTmdb(item, tid);
          if (added > 0) updatedCollections++;
        } catch(err) {
          // brak/błąd kolekcji nie jest błędem krytycznym - kontynuuj resztę aktualizacji
        }
      }

      if (item.type===TYPE_SERIES && Array.isArray(item.seasons) && item.seasons.length>0) {
        let itemUpdated = 0;
        for (const season of item.seasons) {
          const eps = await tmdbSeasonEpisodes(tid, season.number, true);
          for (const ep of (season.episodes||[])) {
            const match = (eps||[]).find(e=>e.episode_number===ep.number);
            if (match && match.name && match.name !== ep.title) { ep.title = match.name; itemUpdated++; }
            if (match && match.runtime > 0 && (!(ep.duration > 0) || (ep.duration_est && ep.duration !== match.runtime))) {
              ep.duration = match.runtime; delete ep.duration_est; updatedDurations++;
            }
          }
          if (eps) {
            if (eps.season_air_date && eps.season_air_date !== (season.air_date||"")) season.air_date = eps.season_air_date;
          }
          // krótka przerwa między kolejnymi sezonami (limit zapytań TMDb)
          await new Promise(r => setTimeout(r, 400));
        }
        // odcinki, dla których TMDb nie podaje czasu — szacunek z sezonu/serialu
        if (item.seasons.some(s=>(s.episodes||[]).some(e=>!(e.duration > 0)))) {
          const typical = await tmdbTvTypicalRuntime(tid);
          updatedDurations += fillMissingEpisodeDurations(item.seasons, typical);
        }
        if (itemUpdated>0) { updatedEpisodes += itemUpdated; updatedSeries++; }
      }

      const overview = await tmdbOverview(item.type, tid);
      if (overview && overview !== (item.description||"")) {
        item.description = overview;
        updatedDesc++;
      } else if (!overview && !(item.description||"").trim()) {
        noDescTitles.push(item.title || "(bez tytułu)");
      }
    } catch(err) {
      errors++;
      errorTitles.push(`${item.title || "(bez tytułu)"} — ${err.message || err}`);
    }
  }

  btn.disabled = false;
  setBtnLabel(btn, oldLabel);
  const anyChange = updatedEpisodes>0 || updatedDesc>0 || updatedPosters>0 || updatedGenres>0 || updatedCast>0 || updatedCreators>0 || updatedOrigin>0 || updatedExtras>0 || updatedCollections>0 || updatedAge>0 || updatedDurations>0 || updatedTmdbRating>0;
  if (anyChange) { saveToLocalStorage(); setDirty(true); renderAll(); }

  if (anyChange) {
    const parts = [];
    if (updatedEpisodes>0) parts.push(`${updatedEpisodes} ${updatedEpisodes===1?"nazwę odcinka":"nazw odcinków"} w ${updatedSeries} ${updatedSeries===1?"serialu":"serialach"}`);
    if (updatedDesc>0) parts.push(`${updatedDesc} ${updatedDesc===1?"opis":"opisów"}`);
    if (updatedPosters>0) parts.push(`${updatedPosters} ${updatedPosters===1?"okładkę":"okładek"}`);
    if (updatedGenres>0) parts.push(`${updatedGenres} ${updatedGenres===1?"gatunek":"gatunków"}`);
    if (updatedCast>0) parts.push(`${updatedCast} ${updatedCast===1?"obsadę":"obsad"}`);
    if (updatedCreators>0) parts.push(`${updatedCreators} ${updatedCreators===1?"listę twórców":"list twórców"}`);
    if (updatedOrigin>0) parts.push(`${updatedOrigin} ${updatedOrigin===1?"kraj/język produkcji":"kraje/języki produkcji"}`);
    if (updatedExtras>0) parts.push(`${updatedExtras} ${updatedExtras===1?"komplet dodatkowych informacji":"kompletów dodatkowych informacji"} (wytwórnia, zwiastun)`);
    if (updatedDurations>0) parts.push(`${updatedDurations} ${updatedDurations===1?"czas odcinka":(updatedDurations%10>=2&&updatedDurations%10<=4&&!(updatedDurations%100>=12&&updatedDurations%100<=14)?"czasy odcinków":"czasów odcinków")}`);
    if (updatedAge>0) parts.push(`${updatedAge} ${updatedAge===1?"kategorię wiekową":(updatedAge%10>=2&&updatedAge%10<=4&&!(updatedAge%100>=12&&updatedAge%100<=14)?"kategorie wiekowe":"kategorii wiekowych")}`);
    if (updatedTmdbRating>0) parts.push(`${updatedTmdbRating} ${updatedTmdbRating===1?"ocenę TMDb":(updatedTmdbRating%10>=2&&updatedTmdbRating%10<=4&&!(updatedTmdbRating%100>=12&&updatedTmdbRating%100<=14)?"oceny TMDb":"ocen TMDb")}`);
    if (updatedCollections>0) parts.push(`${updatedCollections} ${updatedCollections===1?"kolekcję":"kolekcji"} (nowe części)`);
    setStatus(`Gotowe: zaktualizowano ${parts.join(" oraz ")}` + (errors>0 ? ` (${errors} pozycji pominięto).` : "."));
  } else {
    setStatus("Sprawdzono ponownie — nic nie wymagało aktualizacji." + (errors>0 ? ` (${errors} pozycji pominięto — brak dopasowania w TMDb.)` : ""), errors>0);
  }

  if (noMatchTitles.length || noDescTitles.length || errorTitles.length) {
    const sections = [];
    if (noMatchTitles.length) {
      sections.push(`Brak powiązania z TMDb (nie znaleziono pozycji):\n${noMatchTitles.map(t=>`• ${t}`).join("\n")}`);
    }
    if (noDescTitles.length) {
      sections.push(`Brak opisu w TMDb:\n${noDescTitles.map(t=>`• ${t}`).join("\n")}`);
    }
    if (errorTitles.length) {
      sections.push(`Błędy połączenia z TMDb:\n${errorTitles.map(t=>`• ${t}`).join("\n")}`);
    }
    await showAlert("Znaleziono problemy", sections.join("\n\n"), "error");
  }
}


// Uzupełnia odcinki bieżącego sezonu (nowe odcinki, daty emisji, tytuły,
// czas) na podstawie TMDb - żeby lista "Nowe odcinki" była aktualna.
// Dotyczy tylko sezonów, które już są w bazie (nowy sezon trafia do
// "Nowe sezony", jak dotąd).
async function refreshCurrentSeasonEpisodes(item, tid, details){
  const nums = new Set();
  for (const k of ["next_episode_to_air", "last_episode_to_air"]) {
    const e = details[k];
    if (e && e.season_number) nums.add(Number(e.season_number));
  }
  for (const num of nums) {
    const season = (item.seasons||[]).find(s=>Number(s.number)===num);
    if (!season) continue;
    let tmdbEps;
    try { tmdbEps = await tmdbSeasonEpisodes(tid, num, true); } catch(e) { continue; }
    if (!Array.isArray(tmdbEps)) continue;
    if (!Array.isArray(season.episodes)) season.episodes = [];
    for (const te of tmdbEps) {
      const n = Number(te.episode_number);
      if (!n) continue;
      let ep = season.episodes.find(e=>Number(e.number)===n);
      if (ep && (ep.special || ep.manual)) {
        // Numer zajęty przez odcinek dodany ręcznie/specjalny - przesuń go na koniec.
        ep.number = Math.max(...season.episodes.map(e=>Number(e.number)||0), ...tmdbEps.map(e=>Number(e.episode_number)||0)) + 1;
        ep = null;
      }
      if (!ep) {
        ep = {number: n, title: te.name || "", duration: te.runtime || 0, watched: false, air_date: te.air_date || ""};
        season.episodes.push(ep);
        continue;
      }
      if (te.air_date && ep.air_date !== te.air_date) ep.air_date = te.air_date;
      if (te.name && !ep.title) ep.title = te.name;
      if (te.runtime > 0 && (!(ep.duration > 0) || ep.duration_est)) { ep.duration = te.runtime; delete ep.duration_est; }
    }
    season.episodes.sort((a,b)=>(a.number||0)-(b.number||0));
  }
}

async function checkUpcomingSeasons(){
  const btn = document.getElementById("btn-check");
  const key = await ensureTmdbKey(false);
  if (!key) { await showAlert("Brak klucza API", "Aby sprawdzić nadchodzące sezony, podaj klucz API TMDb w zakładce Ustawienia.", "error"); return; }

  const seriesItems = db.items.filter(i => i.type===TYPE_SERIES && (i.status===STATUS_WATCHING || i.status===STATUS_WATCHED));
  const upcoming = [];
  const errors = [];
  const ignored = Array.isArray(db.upcoming_ignored) ? db.upcoming_ignored : [];
  const prevKeys = (db.upcoming || []).map(upcomingKeyOf);
  let done = 0;
  const oldLabel = btn.innerHTML;
  btn.disabled = true;
  const tick = ()=>{ done++; btn.textContent = `Sprawdzam ${done}/${seriesItems.length}…`; };
  btn.textContent = `Sprawdzam 0/${seriesItems.length}…`;

  async function processItem(item){
    try{
      let tid = item.tmdb_id;
      if (!tid) {
        const hit = item.no_tmdb ? null : await tmdbSearch(TYPE_SERIES, item.title, item.premiere_date);
        if (hit) { tid = hit.id; item.tmdb_id = tid; }
      }
      if (!tid) return;
      const details = await tmdbFetch("/tv/" + tid, {});
      if (!details || !Array.isArray(details.seasons)) return;
      if (item.status === STATUS_WATCHING) await refreshCurrentSeasonEpisodes(item, tid, details);
      const localMax = (item.seasons||[]).reduce((m,s)=>Math.max(m, Number(s.number)||0), 0);
      const nextNum = localMax + 1;
      const season = details.seasons.find(s=>Number(s.season_number)===nextNum);
      if (!season) return;
      const days = daysUntil(season.air_date);
      if (days === null) return;
      const entry = {
        item_id: item.id,
        title: item.title,
        original_title: item.original_title || null,
        season_number: nextNum,
        air_date: season.air_date,
        episode_count: Number(season.episode_count) || 0,
      };
      if (ignored.includes(upcomingKeyOf(entry))) return;
      upcoming.push(entry);
    }catch(err){
      errors.push(`${item.title}: ${err.message || err}`);
    }
  }

  try{
    const queue = seriesItems.slice();
    const workers = Array.from({length: Math.min(5, queue.length || 1)}, async ()=>{
      while (queue.length) {
        const item = queue.shift();
        await processItem(item);
        tick();
      }
    });
    await Promise.all(workers);
  } finally {
    btn.disabled = false;
    btn.innerHTML = oldLabel;
  }

  db.upcoming = upcoming;
  setDirty(true);
  renderAll();

  const fresh = upcoming.filter(e => !prevKeys.includes(upcomingKeyOf(e)));
  if (fresh.length) {
    await showAlert(
      "Nowe nadchodzące sezony",
      `Do zakładki „Nowości” dodano:\n\n${fresh
        .map(e => `• ${e.title} — sezon ${e.season_number}, ${formatDaysLabel(daysUntil(e.air_date))}`)
        .join("\n")}`,
      "info"
    );
  } else {
    await showAlert(
      "Nowości",
      upcoming.length
        ? `Brak nowych pozycji.\nNadchodzące seriale: ${upcoming.length} — sprawdź zakładkę „Nowości”.`
        : "Brak nadchodzących seriali ze znaną datą premiery.",
      "info"
    );
  }
  if (errors.length) {
    await showAlert("Ostrzeżenia", errors.slice(0,10).join("\n"), "error");
  }
}

document.getElementById("btn-check").addEventListener("click", async ()=>{
  if (activeMain === TYPE_MOVIE && activeStatus[TYPE_MOVIE] === STATUS_AVAILABLE) {
    const btn = document.getElementById("btn-check");
    const lbl = btn.querySelector(".btn-label");
    btn.disabled = true; if (lbl) lbl.textContent = "Sprawdzam…";
    try { await checkMovieNew({manual:true}); }
    finally { btn.disabled = false; if (lbl) lbl.textContent = "Sprawdź nowości"; }
    return;
  }
  checkUpcomingSeasons();
});

