// ============================================================
// platforms.js — "Moje platformy": które serwisy streamingowe masz.
// Planowane i Polecane: tytuł dostępny tylko na platformach, których nie masz,
// jest lekko wyszarzony.
// ============================================================
const PLATFORMS = [
  {k:"apple",       l:"Apple TV",      re:/apple tv|itunes/i},
  {k:"canal",       l:"Canal+",        re:/canal\+/i},
  {k:"cda",         l:"CDA Premium",   re:/\bcda\b/i},
  {k:"crunchyroll", l:"Crunchyroll",   re:/crunchyroll/i},
  {k:"disney",      l:"Disney+",       re:/disney/i},
  {k:"hbo",         l:"HBO Max",       re:/\bhbo\b|^max$/i},
  {k:"netflix",     l:"Netflix",       re:/netflix/i},
  {k:"player",      l:"Player",        re:/^player$/i},
  {k:"prime",       l:"Prime Video",   re:/^amazon prime video$|^prime video$|^amazon video$/i},
  {k:"skyshowtime", l:"SkyShowtime",   re:/sky ?showtime/i},
  {k:"tvpvod",      l:"TVP VOD",       re:/\btvp\b/i},
];

function myPlatforms(){ return Array.isArray(db.settings && db.settings.my_platforms) ? db.settings.my_platforms : []; }

// "ok" – jest na którejś z Twoich platform; "off" – w każdym innym przypadku
// (tylko na innych platformach albo brak informacji); null – nie zaznaczono żadnej platformy
function platAvailability(providerNames){
  const mine = myPlatforms();
  if (!mine.length) return null;
  const names = (providerNames || []).filter(Boolean);
  if (!names.length) return "off";
  const mineDefs = PLATFORMS.filter(p=>mine.includes(p.k));
  return names.some(n=>mineDefs.some(p=>p.re.test(n))) ? "ok" : "off";
}
// abonament, wypożyczenie i zakup – każda forma liczy się jako dostępność na danej platformie.
// Dla seriali dodatkowo stacja/platforma produkująca (np. HBO, Netflix) – działa też
// dla seriali jeszcze bez informacji o streamingu (np. przed premierą).
function itemPlatNames(item){
  const wp = item && item.watch_providers;
  const names = wp ? [...(wp.flatrate || []), ...(wp.rent || []), ...(wp.buy || []), ...(wp.ads || []), ...(wp.free || [])] : [];
  if (item && item.type === TYPE_SERIES) names.push(...(item.networks || []), ...(item.production_companies || []));
  return names.map(n=>typeof n === "string" ? n : (n && (n.provider_name || n.name)) || "").filter(Boolean);
}
function itemPlatAvailability(item){ return platAvailability(itemPlatNames(item)); }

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
