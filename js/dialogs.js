// ============================================================
// dialogs.js — generyczne okna modalne (alert/confirm/prompt)
// ============================================================

function openOverlay(innerHtml, {wide=false}={}){
  const root = document.getElementById("modal-root");
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.innerHTML = `<div class="modal${wide?' wide':''}">${innerHtml}</div>`;
  root.appendChild(overlay);
  return overlay;
}
function closeOverlay(overlay){
  overlay.remove();
}
function isTopOverlay(overlay){
  const root = document.getElementById("modal-root");
  return root.lastElementChild === overlay;
}

// Powiększony podgląd okładki (klik zamyka).
function openPosterLightbox(url){
  if (!url) return;
  const root = document.getElementById("modal-root");
  const overlay = document.createElement("div");
  overlay.className = "overlay poster-lightbox-overlay";
  overlay.innerHTML = `<img class="poster-lightbox-img" src="${url}" alt="Okładka">`;
  root.appendChild(overlay);
  function finish(){ overlay.remove(); document.removeEventListener("keydown", onKey); }
  function onKey(e){ if (e.key==="Escape") finish(); }
  overlay.addEventListener("click", finish);
  document.addEventListener("keydown", onKey);
}

function showAlert(title, message, kind="info"){
  return new Promise(resolve=>{
    const icon = kind==="error" ? "⚠" : "ℹ";
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title)}</div>
      <div class="modal-body">
        <div class="msg-box">
          <div class="msg-icon ${kind==="error"?"error":"info"}">${icon}</div>
          <div class="msg-text">${escapeHtml(message)}</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="ok-btn">OK</button>
      </div>
    `);
    const ok = overlay.querySelector("#ok-btn");
    ok.focus();
    function finish(){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Enter"||e.key==="Escape") finish(); }
    ok.addEventListener("click", finish);
    document.addEventListener("keydown", onKey);
  });
}

function showConfirm(title, message){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title)}</div>
      <div class="modal-body">
        <div class="msg-box">
          <div class="msg-icon info">?</div>
          <div class="msg-text">${escapeHtml(message)}</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="no-btn">Nie</button>
        <button class="btn" id="yes-btn">Tak</button>
      </div>
    `);
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(false); if (e.key==="Enter") finish(true); }
    overlay.querySelector("#yes-btn").addEventListener("click", ()=>finish(true));
    overlay.querySelector("#no-btn").addEventListener("click", ()=>finish(false));
    overlay.querySelector("#yes-btn").focus();
    document.addEventListener("keydown", onKey);
  });
}

// Pyta o ocenę przy przenoszeniu do Zakończonych. Zwraca liczbę 1-10,
// 0 gdy wybrano "Bez oceny" albo null gdy anulowano.
function showRatingPrompt(title, allowCancel, current, opts){
  return new Promise(resolve=>{
    const values = [];
    for (let v = 1; v <= 10; v += 0.5) values.push(v);
    const cur = Number(current) || 0;
    const buttons = values.map(v=>`<button class="btn secondary rating-pick${Number.isInteger(v) ? "" : " half"}${cur && Math.abs(cur - v) < 0.01 ? " current" : ""}" data-r="${v}">${Number.isInteger(v) ? v : String(v).replace(".", ",")}</button>`).join("");
    const overlay = openOverlay(`
      <div class="modal-header">${opts && opts.season ? "Oceń sezon" : (cur ? "Oceń ponownie" : "Oceń przed dodaniem")}</div>
      <div class="modal-body">
        <div class="msg-text" style="margin-bottom:12px;">Jak oceniasz „${escapeHtml(title||"")}”?${cur ? `<br><small class="muted">Obecna ocena: ${String(cur).replace(".", ",")}</small>` : ""}</div>
        <div class="rating-grid">${buttons}</div>
      </div>
      <div class="modal-footer">
        ${allowCancel ? '<button class="btn secondary" id="rate-cancel">Anuluj</button>' : ''}
        <button class="btn secondary" id="rate-skip">Bez oceny</button>
      </div>
    `);
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(allowCancel ? null : 0); }
    overlay.querySelectorAll(".rating-pick").forEach(b=>b.addEventListener("click", ()=>finish(parseFloat(b.dataset.r))));
    overlay.querySelector("#rate-skip").addEventListener("click", ()=>finish(0));
    if (allowCancel) overlay.querySelector("#rate-cancel").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

function showAddSeasonPrompt(suggestedNumber){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">Dodaj sezon</div>
      <div class="modal-body">
        <div class="form-row"><label style="min-width:150px;">Numer sezonu:</label>
          <input class="entry" id="add-season-number" type="number" min="1" value="${suggestedNumber}" style="flex:1;">
        </div>
        <div class="form-row"><label style="min-width:150px;">Liczba odcinków:</label>
          <input class="entry" id="add-season-count" type="number" min="0" value="1" style="flex:1;">
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="cancel-add-season-btn">Anuluj</button>
        <button class="btn" id="confirm-add-season-btn">Dodaj</button>
      </div>
    `);
    const numInput = overlay.querySelector("#add-season-number");
    const countInput = overlay.querySelector("#add-season-count");
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function submit(){
      const number = parseInt(numInput.value, 10);
      const count = parseInt(countInput.value, 10);
      if (!Number.isFinite(number) || number < 1) { numInput.focus(); return; }
      if (!Number.isFinite(count) || count < 0) { countInput.focus(); return; }
      finish({number, count});
    }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); if (e.key==="Enter") submit(); }
    overlay.querySelector("#confirm-add-season-btn").addEventListener("click", submit);
    overlay.querySelector("#cancel-add-season-btn").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
    numInput.focus();
  });
}

// Wybór odcinków specjalnych (TMDb, sezon 0) i sezonu, do którego trafią.
function specialDefaultSeason(te, seasons){
  const sorted = [...seasons].sort((a,b)=>(a.number||0)-(b.number||0));
  let best = sorted[sorted.length-1];
  if (te.air_date) {
    const withDate = sorted.filter(s=>s.air_date);
    if (withDate.length) {
      best = withDate[0];
      for (const s of withDate) if (String(s.air_date) <= String(te.air_date)) best = s;
    }
  }
  return best ? best.number : null;
}
function showSpecialsPicker(list, seasons){
  return new Promise(resolve=>{
    const have = new Set();
    for (const s of seasons) for (const e of (s.episodes||[])) if (e.special_id) have.add(String(e.special_id));
    const rows = list.map(te=>({te, sid: String(te.id || `0:${te.episode_number}`), season: specialDefaultSeason(te, seasons)}));
    const nums = [...seasons].map(s=>s.number).sort((a,b)=>a-b);
    const overlay = openOverlay(`
      <div class="modal-header">Odcinki specjalne</div>
      <div class="modal-body sp-body">
        <div class="muted sp-hint">Zaznacz odcinki do dodania. Trafią na koniec wybranego sezonu.</div>
        <div class="sp-list"></div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="sp-cancel">Anuluj</button>
        <button class="btn" id="sp-ok">Dodaj</button>
      </div>`);
    const box = overlay.querySelector(".sp-list");
    for (const r of rows) {
      const already = have.has(r.sid);
      const el = document.createElement("div");
      el.className = "sp-row" + (already ? " sp-have" : "");
      const date = r.te.air_date ? formatDateDMY(r.te.air_date) : "";
      el.innerHTML = `<label class="sp-top"><input type="checkbox" ${already ? "disabled" : ""}><span class="sp-t"><b></b><small></small></span></label>
        <div class="sp-seasons">${already ? `<span class="muted">Już dodany</span>` : nums.map(n=>`<button type="button" class="sp-s${n===r.season?" on":""}" data-n="${n}">S${n}</button>`).join("")}</div>`;
      el.querySelector("b").textContent = r.te.name || `Odcinek specjalny ${r.te.episode_number}`;
      el.querySelector("small").textContent = [date, r.te.runtime ? `${r.te.runtime} min` : ""].filter(Boolean).join(" · ");
      const cb = el.querySelector("input");
      r.cb = cb;
      el.querySelectorAll(".sp-s").forEach(b=>b.addEventListener("click", ()=>{
        r.season = Number(b.dataset.n);
        el.querySelectorAll(".sp-s").forEach(x=>x.classList.toggle("on", x===b));
        cb.checked = true;
      }));
      box.appendChild(el);
    }
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); }
    overlay.querySelector("#sp-cancel").addEventListener("click", ()=>finish(null));
    overlay.querySelector("#sp-ok").addEventListener("click", ()=>{
      const picked = rows.filter(r=>r.cb.checked && r.season != null)
        .sort((a,b)=>String(a.te.air_date||"").localeCompare(String(b.te.air_date||"")) || a.te.episode_number-b.te.episode_number)
        .map(r=>({te:r.te, seasonNumber:r.season}));
      finish(picked);
    });
    document.addEventListener("keydown", onKey);
  });
}

function askAddType(){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">Co chcesz dodać?</div>
      <div class="modal-body">
        <div class="form-row" style="gap:10px;">
          <button class="btn" id="add-type-movie" style="flex:1;padding:16px;font-size:15px;">Film</button>
          <button class="btn" id="add-type-series" style="flex:1;padding:16px;font-size:15px;">Serial</button>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="add-type-cancel">Anuluj</button>
      </div>
    `);
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); }
    overlay.querySelector("#add-type-movie").addEventListener("click", ()=>finish({type:TYPE_MOVIE}));
    overlay.querySelector("#add-type-series").addEventListener("click", ()=>finish({type:TYPE_SERIES}));
    overlay.querySelector("#add-type-cancel").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

function askInt({title, prompt, initial=null, min=null, max=null}){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title)}</div>
      <div class="modal-body">
        <div class="msg-text" style="margin-bottom:10px;">${escapeHtml(prompt)}</div>
        <input class="entry" id="int-input" type="number" inputmode="numeric" style="width:100%;text-align:center;" value="${initial===null?'':initial}">
        <div class="error-text" id="int-error"></div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="cancel-btn">Anuluj</button>
        <button class="btn" id="ok-btn">OK</button>
      </div>
    `);
    const input = overlay.querySelector("#int-input");
    const errorEl = overlay.querySelector("#int-error");
    input.focus();
    input.select();

    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onOk(){
      const raw = input.value.trim();
      if (raw === "") { finish(null); return; }
      const val = parseInt(raw,10);
      if (!Number.isFinite(val) || String(val)!==raw.replace(/^\+/,"")) {
        errorEl.textContent = "Wpisz liczbę całkowitą.";
        return;
      }
      if (min!==null && val < min) { errorEl.textContent = `Wartość musi być ≥ ${min}.`; return; }
      if (max!==null && val > max) { errorEl.textContent = `Wartość musi być ≤ ${max}.`; return; }
      finish(val);
    }
    function onKey(e){
      if (!isTopOverlay(overlay)) return;
      if (e.key==="Escape") finish(null);
    }
    input.addEventListener("keydown", e=>{ if (e.key==="Enter") onOk(); });
    overlay.querySelector("#ok-btn").addEventListener("click", onOk);
    overlay.querySelector("#cancel-btn").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

// Menu sortowania listy (Nazwa/Data/Ocena, rosnąco/malejąco) - używane we
// wszystkich zakładkach z tabelami filmów/seriali (w tym "Nowości").
function openSortMenu({title, current, includeRating=true, includeAdded=true, includePriority=false}){
  return new Promise(resolve=>{
    const options = [
      {col:"title", reverse:false, label:"Nazwa (A → Z)"},
      {col:"title", reverse:true,  label:"Nazwa (Z → A)"},
      {col:"date",  reverse:false, label:"Data ↑"},
      {col:"date",  reverse:true,  label:"Data ↓"},
    ];
    if (includeRating) {
      options.push({col:"rating", reverse:false, label:"Ocena ↑"});
      options.push({col:"rating", reverse:true,  label:"Ocena ↓"});
    }
    if (includePriority) {
      options.push({col:"priority", reverse:true,  label:"Priorytet (najwyższy → najniższy)"});
      options.push({col:"priority", reverse:false, label:"Priorytet (najniższy → najwyższy)"});
    }
    if (includeAdded) {
      options.push({col:"added", reverse:false, label:"Dodano ↑"});
      options.push({col:"added", reverse:true,  label:"Dodano ↓"});
    }
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title||"Sortuj")}</div>
      <div class="modal-body">
        <div class="sort-menu" id="sort-menu-list"></div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="sort-menu-reset">Wyczyść</button>
        <button class="btn secondary" id="sort-menu-cancel">Anuluj</button>
      </div>
    `);
    const list = overlay.querySelector("#sort-menu-list");
    options.forEach(opt=>{
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn secondary sort-menu-item";
      if (current && current[0]===opt.col && !!current[1]===opt.reverse) btn.classList.add("active");
      btn.textContent = opt.label;
      btn.addEventListener("click", ()=>finish([opt.col, opt.reverse]));
      list.appendChild(btn);
    });
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); }
    overlay.querySelector("#sort-menu-cancel").addEventListener("click", ()=>finish(null));
    // "Wyczyść" = domyślna kolejność listy (jak po otwarciu aplikacji)
    overlay.querySelector("#sort-menu-reset").addEventListener("click", ()=>finish("reset"));
    document.addEventListener("keydown", onKey);
  });
}

// Wybór sposobu wyświetlania list (widoki 1-5).
const VIEW_MODES = [
  {ver:"v1", label:"Lista z paskiem postępu"},
  {ver:"v2", label:"Lista z okładkami i odhaczaniem odcinków"},
  {ver:"v3", label:"Lista bez okładek, z odhaczaniem odcinków"},
  {ver:"v4", label:"Same okładki w kolumnach"},
  {ver:"v5", label:"Nowy – kafelki jak na stronie Start"},
];
function openViewModeMenu(current){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">Widok</div>
      <div class="modal-body">
        <div class="sort-menu" id="view-menu-list"></div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="view-menu-cancel">Anuluj</button>
      </div>
    `);
    const list = overlay.querySelector("#view-menu-list");
    VIEW_MODES.forEach(opt=>{
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn secondary sort-menu-item";
      if (current === opt.ver) btn.classList.add("active");
      btn.textContent = opt.label;
      btn.addEventListener("click", ()=>finish(opt.ver));
      list.appendChild(btn);
    });
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); }
    overlay.querySelector("#view-menu-cancel").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

// Generyczne okno wyboru jednej pozycji z listy (np. wyniki wyszukiwania
// TMDb przy ręcznym dodawaniu pozycji do kolekcji).
function openPickListDialog({title, items, renderLabel}){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title||"Wybierz")}</div>
      <div class="modal-body">
        <div class="sort-menu" id="pick-list-items"></div>
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="pick-list-cancel">Anuluj</button>
      </div>
    `);
    const list = overlay.querySelector("#pick-list-items");
    (items||[]).forEach(it=>{
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn secondary sort-menu-item";
      btn.textContent = renderLabel ? renderLabel(it) : String(it);
      btn.addEventListener("click", ()=>finish(it));
      list.appendChild(btn);
    });
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); }
    overlay.querySelector("#pick-list-cancel").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

function askText({title, prompt, initial="", password=false}){
  return new Promise(resolve=>{
    const overlay = openOverlay(`
      <div class="modal-header">${escapeHtml(title)}</div>
      <div class="modal-body">
        <div class="msg-text" style="margin-bottom:10px;">${escapeHtml(prompt)}</div>
        <input class="entry" id="txt-input" type="${password?"password":"text"}" style="width:100%;" value="${escapeHtml(initial)}">
      </div>
      <div class="modal-footer">
        <button class="btn secondary" id="cancel-btn">Anuluj</button>
        <button class="btn" id="ok-btn">OK</button>
      </div>
    `);
    const input = overlay.querySelector("#txt-input");
    input.focus(); input.select();
    function finish(v){ closeOverlay(overlay); document.removeEventListener("keydown", onKey); resolve(v); }
    function onOk(){ finish(input.value.trim() || null); }
    function onKey(e){ if (!isTopOverlay(overlay)) return; if (e.key==="Escape") finish(null); }
    input.addEventListener("keydown", e=>{ if (e.key==="Enter") onOk(); });
    overlay.querySelector("#ok-btn").addEventListener("click", onOk);
    overlay.querySelector("#cancel-btn").addEventListener("click", ()=>finish(null));
    document.addEventListener("keydown", onKey);
  });
}

