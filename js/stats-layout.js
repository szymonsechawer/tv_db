// ============================================================
// stats-layout.js — uporządkowany układ statystyk:
// przełączniki (Tydzień/Rok, Miesiąc/Rok, Produkcji/Pochodzenia),
// listy „top 3” z linkiem „wszystkie ›” oraz zwijane „Więcej” na dole.
// Układ budowany jest po każdym odświeżeniu statystyk (przenosi gotowe
// elementy, nie zmienia sposobu liczenia).
// ============================================================

const stSegState = { "chart-series": 1, "chart-movies": 1, "chart-books": 1 };
const stOpenGroups = new Set();

function stSegHtml(key, labels){
  const cur = stSegState[key] || 0;
  return `<div class="st-seg" data-seg="${key}">${labels.map((l,i)=>`<button type="button" data-i="${i}" class="${i===cur?"on":""}">${escapeHtml(l)}</button>`).join("")}</div>`;
}
function stApplySegs(root){
  (root || document).querySelectorAll(".st-segb[data-seg]").forEach(b=>{
    b.hidden = Number(b.dataset.i) !== (stSegState[b.dataset.seg] || 0);
  });
  (root || document).querySelectorAll(".st-seg[data-seg]").forEach(s=>{
    const cur = stSegState[s.dataset.seg] || 0;
    s.querySelectorAll("button").forEach(btn=>btn.classList.toggle("on", Number(btn.dataset.i) === cur));
  });
  stUpdateAllLinks(root);
  // tytuł karty taki sam jak nazwa grupy „Więcej” – chowamy (zostaje link „wszystkie ›”)
  (root || document).querySelectorAll(".st-grp").forEach(g=>{
    const name = (g.querySelector(".st-grp-btn b")?.textContent || "").trim();
    g.querySelectorAll(".st-grp-body h3").forEach(h=>{
      const t = [...h.childNodes].filter(n=>n.nodeType === 3).map(n=>n.textContent).join("").trim();
      h.classList.toggle("st-h-dup", t.toLowerCase() === name.toLowerCase());
    });
  });
}
// Dawniej zwijana grupa „Więcej” – teraz karty stoją po prostu jedna pod drugą
function stGroupHtml(id, title, sub, inner){ return inner || ""; }

// Kliknięcia: przełączniki, grupy „Więcej”, linki „wszystkie ›”
document.addEventListener("click", (e)=>{
  const segBtn = e.target.closest(".st-seg button");
  if (segBtn) {
    const key = segBtn.closest(".st-seg").dataset.seg;
    stSegState[key] = Number(segBtn.dataset.i);
    stApplySegs();
    return;
  }
  const g = e.target.closest(".st-grp-btn");
  if (g) {
    const grp = g.closest(".st-grp");
    grp.classList.toggle("open");
    if (grp.classList.contains("open")) stOpenGroups.add(grp.dataset.g); else stOpenGroups.delete(grp.dataset.g);
    return;
  }
  const all = e.target.closest(".st-all");
  if (all) {
    const t = stAllTarget(all);
    if (!t) return;
    const more = t.querySelector(".person-more");
    if (more) { more.click(); return; }
    t.classList.toggle("st-exp");
    stUpdateAllLinks();
  }
});

// Element, którego dotyczy link „wszystkie ›” (aktywna zakładka przełącznika albo cała karta)
function stAllTarget(link){
  const card = link.closest(".st-top3-card");
  if (!card) return null;
  const bodies = [...card.querySelectorAll(":scope > .st-segb")];
  return bodies.length ? bodies.find(b=>!b.hidden) : card;
}
function stUpdateAllLinks(root){
  (root || document).querySelectorAll(".st-top3-card").forEach(card=>{
    const link = card.querySelector(".st-all");
    if (!link) return;
    const t = stAllTarget(link);
    if (!t) { link.hidden = true; return; }
    const more = t.querySelector(".person-more");
    let n = 0;
    if (more) { const m = more.textContent.match(/\(([\d\s\u00a0]+)\)/); n = m ? Number(m[1].replace(/\D/g,"")) : 0; }
    else n = t.querySelectorAll(".genre-stats-list > .genre-stat-row").length;
    link.hidden = n <= 3;
    const exp = t.classList.contains("st-exp");
    link.textContent = exp ? "zwiń ‹" : `wszystkie${n ? ` (${fmtNum(n)})` : ""} ›`;
  });
}
function stAllLinkInto(h3){
  if (!h3 || h3.querySelector(".st-all")) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "st-all";
  h3.appendChild(b);
}

// „Więcej” na dole panelu: grupy z gotowymi elementami DOM
function stBuildMore(pane, groups){
  let box = pane.querySelector(":scope > .st-more");
  if (!box) { box = document.createElement("div"); box.className = "st-more"; }
  box.textContent = "";
  for (const g of groups) g.nodes.filter(Boolean).forEach(n=>box.appendChild(n));
  return box;
}
// Karta z przełącznikiem: tabs = [{label, nodes}] (puste zakładki pomijane)
function stSegCardEl(key, title, tabs, top3){
  tabs = tabs.map(t=>({label:t.label, nodes:(t.nodes||[]).filter(Boolean)})).filter(t=>t.nodes.length);
  if (!tabs.length) return null;
  if ((stSegState[key] || 0) >= tabs.length) stSegState[key] = 0;
  const card = document.createElement("div");
  card.className = "sx-card st-card" + (top3 ? " st-top3-card" : "");
  card.innerHTML = `<h3>${escapeHtml(title)}${top3 ? '<button type="button" class="st-all"></button>' : ""}</h3>` +
    (tabs.length > 1 ? stSegHtml(key, tabs.map(t=>t.label)) : "") +
    tabs.map((t,i)=>`<div class="st-segb" data-seg="${tabs.length > 1 ? key : key + "-1"}" data-i="${tabs.length > 1 ? i : 0}"></div>`).join("");
  const bodies = card.querySelectorAll(".st-segb");
  tabs.forEach((t,i)=>t.nodes.forEach(n=>bodies[i].appendChild(n)));
  return card;
}
function stCardEl(title, html){
  const d = document.createElement("div");
  d.className = "sx-card";
  d.innerHTML = `<h3>${escapeHtml(title)}</h3>${html}`;
  return d;
}
function stSecOf(id){ const el = document.getElementById(id); return el ? el.closest(".stats-section") : null; }

// ---------- Seriale / Filmy ----------
function stLayoutPane(kind){
  const pane = document.getElementById(`pane-stats-${kind}`);
  if (!pane) return;
  const ep = kind === "series" ? "episodes" : "movies";
  const tiles = document.getElementById(`stat-tiles-${kind}`);
  tiles.classList.add("st-tiles4");

  // Wykres z przełącznikiem Tydzień / Rok
  let chart = document.getElementById(`st-chart-${kind}`);
  if (!chart) {
    chart = document.createElement("div");
    chart.id = `st-chart-${kind}`;
    chart.className = "stats-section st-card";
    chart.innerHTML = `<h3>${kind === "series" ? "Odcinki" : "Filmy"}</h3>${stSegHtml(`chart-${kind}`, ["Tydzień","Rok"])}
      <div class="st-segb" data-seg="chart-${kind}" data-i="0"></div><div class="st-segb" data-seg="chart-${kind}" data-i="1"></div>
      <div class="st-rec" id="st-rec-${kind}"></div>`;
    const [b0, b1] = chart.querySelectorAll(".st-segb");
    b0.appendChild(stSecOf(`stat-${ep}-week-chart`));
    b1.appendChild(stSecOf(`stat-${ep}-month-chart`));
    pane.appendChild(chart);
    renderPaneTiles(ep);   // wpisuje linijkę rekordów
  }

  // Gatunki: top 3
  const genres = stSecOf(`stat-genres-${kind}-list`);
  if (genres) { genres.classList.add("st-top3-card"); stAllLinkInto(genres.querySelector(":scope > h3")); }

  // Kraje: produkcji / pochodzenia w jednej karcie
  let ctry = document.getElementById(`st-ctry-${kind}`);
  if (!ctry) {
    ctry = document.createElement("div");
    ctry.id = `st-ctry-${kind}`;
    ctry.className = "stats-section st-card st-top3-card";
    ctry.innerHTML = `<h3>Kraje</h3>${stSegHtml(`ctry-${kind}`, ["Produkcji","Pochodzenia"])}
      <div class="st-segb" data-seg="ctry-${kind}" data-i="0"></div><div class="st-segb" data-seg="ctry-${kind}" data-i="1"></div>`;
    const [b0, b1] = ctry.querySelectorAll(".st-segb");
    b0.appendChild(stSecOf(`stat-countries-${kind}-list`));
    b1.appendChild(stSecOf(`stat-origin-${kind}-list`));
    stAllLinkInto(ctry.querySelector("h3"));
  }

  // Karty dodatkowe (stats-extra) rozdzielone na widoczne i „Więcej”
  const sx = document.getElementById(`sx-${kind}`);
  const cards = sx ? [...sx.querySelectorAll(":scope > .sx-card")] : [];
  const title = (c)=>(c.querySelector("h3")?.textContent || "").trim();
  pane.querySelectorAll(":scope > .st-vis").forEach(n=>n.remove());   // z poprzedniego odświeżenia
  const visible = cards.filter(c=>title(c) === "Rekordy długości");
  visible.forEach(c=>c.classList.add("st-vis"));
  const byT = (t)=>cards.find(c=>title(c) === t) || null;
  const minis = (c)=>c ? [...c.querySelectorAll(".sx-mini")] : [];
  const rateCard = stSegCardEl(`rate-${kind}`, "Oceny i wiek", [
    {label:"Oceny", nodes:[byT("Rozkład ocen")]}, {label:"Wiek", nodes:[byT("Grupy wiekowe")]}]);
  const ppl = (f)=>stSecOf(`stat-${f}-${kind}-list`);
  const peopleCard = stSegCardEl(`ppl-${kind}`, "Ludzie i Wytwórnie", [
    {label: kind === "series" ? "Twórcy" : "Reżyserzy", nodes:[ppl("creators")]}, {label:"Obsada", nodes:[ppl("cast")]}, {label:"Wytwórnie", nodes:[ppl("companies")]}], true);
  let itemNodes;
  if (kind === "series") {
    // W liczbach: bez powtórek z Ogólnych (dokończone, najszybciej) i z kafelków (postęp)
    const m = [minis(byT("Odcinki"))[0], minis(byT("Odcinki"))[1]].filter(Boolean);
    const nums = m.length ? stCardEl("W liczbach", "") : null;
    if (nums) { const g = document.createElement("div"); g.className = "sx-two"; m.forEach(x=>g.appendChild(x)); nums.appendChild(g); }
    const decCard = stSegCardEl("dec-series", "Seriale", [{label:"Dekady", nodes:[byT("Seriale wg dekady premiery")]}, {label:"Sezony", nodes:[byT("Liczba sezonów")]}]);
    const fin = byT("Dokończone a porzucone");
    const recs = fin ? fin.querySelector(".sx-recs") : null;
    const stale = recs ? stCardEl("Bez ruchu ponad 2 miesiące", "") : null;
    if (stale) { stale.appendChild(recs); const f = fin.querySelector(".sx-foot"); if (f) stale.appendChild(f); }
    itemNodes = {dec: decCard, nums, stale};
  } else {
    // „W liczbach” dla filmów = rekordy długości
    visible.forEach(c=>{ const h = c.querySelector("h3"); if (h) h.textContent = "W liczbach"; });
    itemNodes = {dec: stSegCardEl("dec-movies", "Filmy", [{label:"Dekady", nodes:[byT("Filmy wg dekady premiery")]}, {label:"Długość", nodes:[byT("Długość filmów")]}]), nums: visible[0] || null, stale: null};
  }
  const prog = document.getElementById("stat-watch-progress");
  if (prog) prog.style.display = "none";   // powtarza kafelek „postęp”
  if (sx) sx.style.display = "none";       // potrzebne karty już przeniesione, reszta to powtórki
  // Ta sama kolejność w każdej zakładce: kafelki → wykresy słupkowe → liczby → listy z paskami → reszta
  // „Do obejrzenia” (liczone w Ogólnych) – w Serialach nad wykresem odcinków
  let todo = null;
  if (kind === "series") {
    pane.querySelectorAll(":scope > .st-todo").forEach(n=>n.remove());
    todo = document.querySelector("#stat-tiles .st-todo");
  }
  stPie(genres, kind, "gatunek");
  ctry.querySelectorAll(":scope > .st-segb").forEach(b=>stPie(b, kind, "kraj"));
  ctry.classList.add("st-pie-card"); if (genres) genres.classList.add("st-pie-card");
  const order = [tiles, todo, chart, rateCard, itemNodes.dec, itemNodes.nums, genres, ctry, peopleCard, itemNodes.stale].filter(Boolean);
  const old = pane.querySelector(":scope > .st-more"); if (old) old.remove();
  // karty tworzone przy każdym odświeżeniu – usuń te z poprzedniego razu
  const gen = [rateCard, itemNodes.dec, itemNodes.nums, peopleCard, itemNodes.stale].filter(Boolean);
  pane.querySelectorAll(":scope > .st-gen").forEach(n=>{ if (!gen.includes(n)) n.remove(); });
  gen.forEach(n=>n.classList.add("st-gen"));
  pane.append(...order);
  stApplySegs(pane);
}

// ---------- Ogólne ----------
function stLayoutGeneral(){
  // Ogólne bez „Więcej”: gatunki i aktorzy są w zakładkach Seriale / Filmy
  const pane = document.getElementById("pane-stats-general");
  if (!pane) return;
  pane.querySelectorAll(":scope > .st-more").forEach(n=>n.remove());
  const src = pane.querySelector(".st-src");
  if (src) src.remove();
  stApplySegs(pane);
}
function stTopNames(listId){
  const l = document.getElementById(listId);
  if (!l) return "";
  return [...l.querySelectorAll(".genre-stat-name")].slice(0,3).map(n=>n.textContent.trim()).join(" · ");
}

function stLayoutAll(){
  stLayoutGeneral();
  stLayoutPane("series");
  stLayoutPane("movies");
}

// ---- Wykres kołowy (gatunki, kraje): top 5 + „Inne”; lista pozioma po „wszystkie ›” ----
const ST_PIE_COLORS = {
  series: ["#e0a43c","#3b8fd9","#6fb2ec","#2a6aa8","#a9d0f2"],
  movies: ["#e0a43c","#4cc06e","#85d99c","#2f8a4c","#bfe9c9"],
};
function stPie(host, kind, what){
  if (!host) return;
  host.querySelectorAll(":scope > .st-pie").forEach(n=>n.remove());
  const rows = [...host.querySelectorAll(".genre-stats-list > .genre-stat-row")];
  if (!rows.length) return;
  const all = rows.map(r=>({name:(r.querySelector(".genre-stat-name")?.textContent || "").trim(), pct: parseFloat(String(r.querySelector(".genre-stat-pct")?.textContent || "0").replace(",", ".").replace(/[^\d.]/g,"")) || 0}));
  const top = all.slice(0, 5);
  const sum = top.reduce((a,x)=>a + x.pct, 0);
  const rest = Math.max(0, 100 - sum);
  const parts = top.map((x,i)=>({...x, c: ST_PIE_COLORS[kind][i]}));
  if (rest >= 0.5 && all.length > 5) parts.push({name:"Inne", pct: rest, c:"rgba(127,127,127,.45)"});
  const total = parts.reduce((a,x)=>a + x.pct, 0) || 1;
  // liczba wszystkich pozycji (z przycisku „Pokaż wszystkie (N)” albo z listy)
  const more = host.querySelector(".person-more");
  const m = more ? more.textContent.match(/\(([\d\s\u00a0]+)\)/) : null;
  const n = m ? Number(m[1].replace(/\D/g,"")) : all.length;
  const word = what === "kraj" ? polishPlural(n, "kraj", "kraje", "krajów") : polishPlural(n, "gatunek", "gatunki", "gatunków");
  let off = 25;   // start na górze
  const R = 15.915;
  const segs = parts.map(x=>{
    const len = x.pct / total * 100;
    const seg = `<circle cx="21" cy="21" r="${R}" fill="none" stroke="${x.c}" stroke-width="6.5" stroke-dasharray="${Math.max(0, len - 0.6).toFixed(2)} ${(100 - Math.max(0, len - 0.6)).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/>`;
    off -= len;
    return seg;
  }).join("");
  const fmtP = (v)=> v < 1 ? v.toFixed(1).replace(".", ",") : String(Math.round(v));
  const el = document.createElement("div");
  el.className = "st-pie";
  el.innerHTML = `<svg viewBox="0 0 42 42" class="st-pie-svg"><circle cx="21" cy="21" r="${R}" fill="none" stroke="rgba(127,127,127,.18)" stroke-width="6.5"/>${segs}
      <text x="21" y="20.5" text-anchor="middle" class="st-pie-n">${fmtNum(n)}</text><text x="21" y="26" text-anchor="middle" class="st-pie-w">${word}</text></svg>
    <div class="st-pie-leg">${parts.map(x=>`<div><i style="background:${x.c}"></i><span>${escapeHtml(x.name)}</span><b>${fmtP(x.pct)}%</b></div>`).join("")}</div>`;
  const anchor = host.querySelector(":scope > .stats-section") || host.querySelector(":scope > .genre-stats-list");
  if (anchor) host.insertBefore(el, anchor); else host.appendChild(el);
}
