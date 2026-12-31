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
}
function stGroupHtml(id, title, sub, inner){
  if (!inner) return "";
  const open = stOpenGroups.has(id);
  return `<div class="st-grp${open?" open":""}" data-g="${id}"><button type="button" class="st-grp-btn"><span><b>${escapeHtml(title)}</b><small>${escapeHtml(sub||"")}</small></span><i>›</i></button><div class="st-grp-body">${inner}</div></div>`;
}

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
  box.innerHTML = `<div class="st-more-h">Więcej</div>`;
  for (const g of groups) {
    const nodes = g.nodes.filter(Boolean);
    if (!nodes.length) continue;
    const wrap = document.createElement("div");
    wrap.innerHTML = stGroupHtml(g.id, g.title, g.sub, " ");
    const grp = wrap.firstElementChild;
    const body = grp.querySelector(".st-grp-body");
    body.textContent = "";
    nodes.forEach(n=>body.appendChild(n));
    box.appendChild(grp);
  }
  return box;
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
  const rate = cards.filter(c=>["Rozkład ocen","Grupy wiekowe"].includes(title(c)));
  const rest = cards.filter(c=>!visible.includes(c) && !rate.includes(c));
  const prog = document.getElementById("stat-watch-progress");
  const people = kind === "series" ? ["creators","cast","companies"] : ["creators","cast","companies"];
  const more = stBuildMore(pane, [
    {id:`${kind}-rate`, title:"Oceny i wiek", sub:"rozkład ocen · grupy wiekowe", nodes: rate},
    {id:`${kind}-items`, title: kind === "series" ? "Seriale" : "Filmy",
      sub: kind === "series" ? "dekady · sezony · odcinki · porzucone" : "dekady premiery · długość filmów",
      nodes: kind === "series" && prog && prog.innerHTML.trim() ? [prog, ...rest] : rest},
    {id:`${kind}-people`, title:"Ludzie", sub: kind === "series" ? "twórcy · obsada · wytwórnie" : "reżyserzy · obsada · wytwórnie",
      nodes: people.map(f=>stSecOf(`stat-${f}-${kind}-list`))},
  ]);
  pane.append(tiles, chart, ...visible, genres, ctry, more);
  stApplySegs(pane);
}

// ---------- Ogólne ----------
function stLayoutGeneral(){
  const pane = document.getElementById("pane-stats-general");
  if (!pane) return;
  const src = pane.querySelector(".st-src[data-grp='habits']");
  const habits = src ? [...src.children] : [];
  const cast = stSecOf("stat-cast-all-list"), genres = stSecOf("stat-genres-all-list");
  [cast, genres].forEach(s=>{ if (s) { s.classList.add("st-top3-card"); stAllLinkInto(s.querySelector(":scope > h3")); } });
  const more = stBuildMore(pane, [
    {id:"gen-cast", title:"Ulubieni aktorzy", sub: stTopNames("stat-cast-all-list"), nodes:[cast]},
    {id:"gen-genres", title:"Gatunki", sub: stTopNames("stat-genres-all-list"), nodes:[genres]},
    {id:"gen-habits", title:"Wykresy nawyków", sub:"dni tygodnia · seria dni · pory dnia", nodes: habits},
  ]);
  more.querySelectorAll(".st-grp-body").forEach(b=>b.classList.add("sx-all"));
  if (src) src.remove();
  pane.append(document.getElementById("stat-tiles"), document.getElementById("sx-general"), more);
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
