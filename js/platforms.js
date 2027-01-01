// ============================================================
// platforms.js — "Moje platformy": które serwisy streamingowe masz.
// Planowane i Polecane: tytuł dostępny tylko na platformach, których nie masz,
// jest lekko wyszarzony.
// ============================================================
const PLATFORMS = [
  {k:"netflix",     l:"Netflix",       re:/netflix/i},
  {k:"disney",      l:"Disney+",       re:/disney/i},
  {k:"canal",       l:"Canal+",        re:/^canal\+|canal\+ (online|seriale|filmy)/i},
  {k:"tvpvod",      l:"TVP VOD",       re:/tvp/i},
  {k:"prime",       l:"Prime Video",   re:/^amazon prime video$|^prime video$/i},
  {k:"apple",       l:"Apple TV",      re:/apple tv(?! store)/i},
  {k:"player",      l:"Player",        re:/^player$/i},
  {k:"cda",         l:"CDA Premium",   re:/cda/i},
  {k:"crunchyroll", l:"Crunchyroll",   re:/crunchyroll/i},
  {k:"hbo",         l:"HBO Max",       re:/hbo|^max$/i},
  {k:"skyshowtime", l:"SkyShowtime",   re:/sky ?showtime/i},
  {k:"polsat",      l:"Polsat Box Go", re:/polsat/i},
  {k:"viaplay",     l:"Viaplay",       re:/viaplay/i},
  {k:"mubi",        l:"MUBI",          re:/mubi/i},
  {k:"paramount",   l:"Paramount+",    re:/paramount/i},
];

function myPlatforms(){ return Array.isArray(db.settings && db.settings.my_platforms) ? db.settings.my_platforms : []; }

// "ok" – jest na którejś z Twoich platform, "off" – jest tylko na innych, null – brak danych / nic nie zaznaczono
function platAvailability(providerNames){
  const mine = myPlatforms();
  if (!mine.length) return null;
  const names = (providerNames || []).filter(Boolean);
  if (!names.length) return null;
  const mineDefs = PLATFORMS.filter(p=>mine.includes(p.k));
  return names.some(n=>mineDefs.some(p=>p.re.test(n))) ? "ok" : "off";
}
function itemPlatAvailability(item){
  const wp = item && item.watch_providers;
  return platAvailability(wp ? (wp.flatrate || []) : []);
}

// Planowane: oznacz rekordy po każdym odświeżeniu tabeli
(function(){
  if (typeof renderTable !== "function") return;
  const orig = renderTable;
  renderTable = function(type, status){
    const r = orig.apply(this, arguments);
    try { if (status === STATUS_PLANNED) platMarkPane(type, status); } catch(e){}
    return r;
  };
})();
function platMarkPane(type, status){
  const pane = document.getElementById(`pane-${type}-${status}`);
  if (!pane) return;
  pane.querySelectorAll("[data-id]").forEach(el=>{
    const it = db.items.find(i=>i.id === el.dataset.id);
    el.classList.toggle("na-off", !!it && itemPlatAvailability(it) === "off");
  });
}

// Ustawienia: wybór platform
function renderPlatformsSetting(){
  const val = document.getElementById("set-plat-val");
  const panel = document.getElementById("set-plat-panel");
  if (!val || !panel) return;
  const mine = myPlatforms();
  val.textContent = mine.length ? `${mine.length} z ${PLATFORMS.length}` : "nie wybrano";
  panel.querySelector(".plat-chips").innerHTML = PLATFORMS.map(p=>`<button type="button" class="plat-chip${mine.includes(p.k) ? " on" : ""}" data-k="${p.k}">${escapeHtml(p.l)}</button>`).join("");
  panel.querySelectorAll(".plat-chip").forEach(b=>b.addEventListener("click", ()=>{
    const cur = new Set(myPlatforms());
    if (cur.has(b.dataset.k)) cur.delete(b.dataset.k); else cur.add(b.dataset.k);
    db.settings.my_platforms = PLATFORMS.map(p=>p.k).filter(k=>cur.has(k));
    setDirty(true);
    renderPlatformsSetting();
    try { ["movie","series"].forEach(t=>{ if (typeof TYPE_MOVIE !== "undefined") platMarkPane(t === "movie" ? TYPE_MOVIE : TYPE_SERIES, STATUS_PLANNED); }); } catch(e){}
    if (typeof renderRecommendedTab === "function" && activeMain === "recommended") renderRecommendedTab();
  }));
}
document.addEventListener("DOMContentLoaded", ()=>{
  const row = document.getElementById("set-plat-row"), panel = document.getElementById("set-plat-panel");
  if (row && panel) row.addEventListener("click", ()=>{ panel.hidden = !panel.hidden; row.classList.toggle("open", !panel.hidden); });
  setTimeout(renderPlatformsSetting, 0);
});

(function(){
  if (typeof renderSettingsTab !== "function") return;
  const orig = renderSettingsTab;
  renderSettingsTab = function(){ const r = orig.apply(this, arguments); try { renderPlatformsSetting(); } catch(e){} return r; };
})();
setTimeout(()=>{ try { platMarkPane(TYPE_MOVIE, STATUS_PLANNED); platMarkPane(TYPE_SERIES, STATUS_PLANNED); } catch(e){} }, 0);
