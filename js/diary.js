// ============================================================
// diary.js — Dziennik: kalendarz miesiąca z tym, co obejrzałeś
// danego dnia. Stuknięcie w dzień → okno z listą (bez okładek),
// stuknięcie w tytuł → standardowe okno informacji.
// ============================================================

const DZ_MONTHS = ["Styczeń","Luty","Marzec","Kwiecień","Maj","Czerwiec","Lipiec","Sierpień","Wrzesień","Październik","Listopad","Grudzień"];
const DZ_MONTHS_GEN = ["stycznia","lutego","marca","kwietnia","maja","czerwca","lipca","sierpnia","września","października","listopada","grudnia"];
const DZ_WD = ["niedziela","poniedziałek","wtorek","środa","czwartek","piątek","sobota"];
let dzYear = new Date().getFullYear(), dzMonth = new Date().getMonth();
let dzAnim = 0;   // kierunek animacji po przesunięciu palcem (1 = następny, -1 = poprzedni)

// Wszystkie obejrzenia z datą: {ts, kind:"ep"|"mov", item, code, min}
function dzEntries(){
  const out = [];
  for (const it of db.items) {
    if (it.type === TYPE_SERIES) {
      for (const se of it.seasons||[]) for (const e of se.episodes||[]) {
        if (e.watched && e.watchedAt) out.push({ts: e.watchedAt, kind: "ep", item: it, s: se.number, e: e.number, min: e.duration > 0 ? e.duration : 45});
      }
      for (const h of it.watch_history||[]) for (const x of h.eps||[]) if (x[0]) out.push({ts: x[0], kind: "ep", item: it, s: null, e: null, min: x[1] > 0 ? x[1] : 45});
    } else if (it.type === TYPE_MOVIE && it.status === STATUS_WATCHED) {
      let ts = it.watchedAt || null;
      if (it.finished_date && (!ts || dayKeyLocal(ts) !== it.finished_date)) ts = finishedDateTimestamp(it.finished_date);
      const min = it.duration > 0 ? it.duration : 110;
      if (ts) out.push({ts, kind: "mov", item: it, min});
      for (const r of it.rewatches||[]) out.push({ts: r, kind: "mov", item: it, min});
    }
  }
  return out;
}
// krótki czas do kratki kalendarza: "45 min", "1,5 h", "12 h"
function dzShort(min){ if (min < 60) return `${Math.round(min)} min`; const h = min/60; return `${h >= 10 ? Math.round(h) : (Math.round(h*10)/10).toString().replace(".", ",")} h`; }
function dzFmt(min){ const h = Math.floor(min/60), m = Math.round(min%60); return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`; }

// Grupy dnia: jeden wiersz na tytuł
function dzDayGroups(list){
  const map = new Map();
  for (const x of list) {
    const k = x.item.id + ":" + x.kind;
    if (!map.has(k)) map.set(k, {item: x.item, kind: x.kind, eps: [], n: 0, min: 0, first: x.ts});
    const g = map.get(k);
    g.n++; g.min += x.min; if (x.s != null) g.eps.push([x.s, x.e]); g.first = Math.min(g.first, x.ts);
  }
  return [...map.values()].sort((a,b)=>a.first - b.first);
}
function dzSub(g){
  if (g.kind === "mov") return `Film${g.item.premiere_date ? ` · ${String(g.item.premiere_date).slice(0,4)}` : ""}${g.n > 1 ? ` · ${g.n}×` : ""}`;
  const eps = g.eps.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  const odc = `${g.n} ${polishPlural(g.n, "odc.", "odc.", "odc.")}`;
  if (!eps.length) return odc;
  const a = eps[0], b = eps[eps.length-1];
  const code = (x)=>`S${x[0]} E${x[1]}`;
  if (g.n === 1) return code(a);
  return a[0] === b[0] ? `${code(a)} – E${b[1]} · ${odc}` : `${code(a)} – ${code(b)} · ${odc}`;
}

function renderDiaryTab(){
  const box = document.getElementById("diary-content");
  if (!box) return;
  const all = dzEntries();
  const now = new Date();
  const curY = now.getFullYear(), curM = now.getMonth();
  const minTs = all.length ? Math.min(...all.map(x=>x.ts)) : now.getTime();
  const minD = new Date(minTs);
  const ym = (y,m)=>y*12+m;
  if (ym(dzYear,dzMonth) > ym(curY,curM)) { dzYear = curY; dzMonth = curM; }
  if (ym(dzYear,dzMonth) < ym(minD.getFullYear(), minD.getMonth())) { dzYear = minD.getFullYear(); dzMonth = minD.getMonth(); }
  const canPrev = ym(dzYear,dzMonth) > ym(minD.getFullYear(), minD.getMonth());
  const canNext = ym(dzYear,dzMonth) < ym(curY,curM);
  const isCur = dzYear === curY && dzMonth === curM;

  const month = all.filter(x=>{ const d = new Date(x.ts); return d.getFullYear() === dzYear && d.getMonth() === dzMonth; });
  const byDay = {};
  for (const x of month) (byDay[new Date(x.ts).getDate()] ||= []).push(x);
  const counts = Object.values(byDay).map(l=>dzDayGroups(l).length);
  const max = counts.length ? Math.max(...counts) : 0;
  const daysIn = new Date(dzYear, dzMonth+1, 0).getDate();
  const first = (new Date(dzYear, dzMonth, 1).getDay() + 6) % 7;
  let cells = "";
  for (let i = 0; i < first; i++) cells += `<div></div>`;
  for (let d = 1; d <= daysIn; d++) {
    const l = byDay[d] || [];
    const n = l.length ? dzDayGroups(l).length : 0;
    const hasE = l.some(x=>x.kind === "ep"), hasM = l.some(x=>x.kind === "mov");
    const today = isCur && d === now.getDate();
    cells += `<button type="button" class="dz-d${n ? " on" : ""}${today ? " today" : ""}" ${n ? `data-d="${d}"` : "disabled"}>
      <span class="dz-n">${d}</span>${n ? `<span class="dz-dots">${hasE ? '<i class="e"></i>' : ""}${hasM ? '<i class="m"></i>' : ""}</span><span class="dz-hrs">${dzShort(l.reduce((a,x)=>a + x.min, 0))}</span>` : ""}</button>`;
  }
  const eps = month.filter(x=>x.kind === "ep").length, movs = month.filter(x=>x.kind === "mov").length;
  const mins = month.reduce((a,x)=>a + x.min, 0);
  const bestDay = Object.keys(byDay).sort((a,b)=>dzDayGroups(byDay[b]).length - dzDayGroups(byDay[a]).length)[0];

  box.innerHTML = `
    <div class="dz-nav">
      <button type="button" class="dz-arrow" id="dz-prev" ${canPrev ? "" : "disabled"} aria-label="Poprzedni miesiąc">‹</button>
      <button type="button" class="dz-title" id="dz-pick">${DZ_MONTHS[dzMonth]} ${dzYear} <span>⌄</span></button>
      <button type="button" class="dz-arrow" id="dz-next" ${canNext ? "" : "disabled"} aria-label="Następny miesiąc">›</button>
    </div>
    ${isCur ? "" : `<button type="button" class="dz-today" id="dz-today">Wróć do dziś</button>`}
    <div class="dz-card">
      <div class="dz-wd"><span>Pn</span><span>Wt</span><span>Śr</span><span>Cz</span><span>Pt</span><span>So</span><span>Nd</span></div>
      <div class="dz-cal">${cells}</div>
      <div class="dz-leg"><span><i class="e"></i>odcinki</span><span><i class="m"></i>filmy</span></div>
    </div>
    <div class="dz-card">
      <div class="dz-h">${DZ_MONTHS[dzMonth]} ${dzYear} w skrócie</div>
      <div class="dz-sum"><div><b class="e">${fmtNum(eps)}</b><small>${polishPlural(eps,"odcinek","odcinki","odcinków")}</small></div><div><b class="m">${fmtNum(movs)}</b><small>${polishPlural(movs,"film","filmy","filmów")}</small></div><div><b>${fmtNum(Math.round(mins/60))} h</b><small>łącznie</small></div></div>
      <div class="dz-foot">${counts.length ? `${counts.length} ${polishPlural(counts.length,"dzień","dni","dni")} z oglądaniem · najwięcej ${bestDay} ${DZ_MONTHS_GEN[dzMonth]}` : "W tym miesiącu nic nie obejrzałeś."}</div>
    </div>
    ${!all.length ? `<div class="fl-note">Dziennik wypełnia się z dat obejrzenia – odhaczaj odcinki i filmy, a pojawią się tutaj.</div>` : ""}`;

  const go = (dm)=>{ const t = ym(dzYear, dzMonth) + dm; dzYear = Math.floor(t/12); dzMonth = t % 12; dzAnim = dm; renderDiaryTab(); };
  // przesuwanie kalendarza palcem: w lewo → następny miesiąc, w prawo → poprzedni
  const cal = box.querySelector(".dz-card");
  if (dzAnim) { cal.classList.add(dzAnim > 0 ? "dz-in-r" : "dz-in-l"); dzAnim = 0; }
  let sx = null, sy = null;
  cal.addEventListener("touchstart", (e)=>{ const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, {passive:true});
  cal.addEventListener("touchend", (e)=>{
    if (sx == null) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    sx = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    if (dx < 0 && canNext) go(1);
    else if (dx > 0 && canPrev) go(-1);
  }, {passive:true});
  box.querySelector("#dz-prev").addEventListener("click", ()=>go(-1));
  box.querySelector("#dz-next").addEventListener("click", ()=>go(1));
  const tb = box.querySelector("#dz-today");
  if (tb) tb.addEventListener("click", ()=>{ dzYear = curY; dzMonth = curM; renderDiaryTab(); });
  box.querySelector("#dz-pick").addEventListener("click", ()=>dzPickMonth(all));
  box.querySelectorAll(".dz-d[data-d]").forEach(b=>b.addEventListener("click", ()=>dzOpenDay(+b.dataset.d)));
}

// Okno dnia: lista bez okładek; tytuł → okno informacji.
// Przesunięcie palcem w lewo/prawo → następny/poprzedni dzień z oglądaniem.
function dzOpenDay(d){
  const all = dzEntries();
  const byKey = {};
  for (const x of all) (byKey[dayKeyLocal(x.ts)] ||= []).push(x);
  const keys = Object.keys(byKey).sort();
  let key = `${dzYear}-${String(dzMonth+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  const ov = openOverlay(`<div class="modal-header dz-mh"></div><div class="modal-body dz-day"></div>
    <div class="modal-footer dz-mf"><button class="btn secondary dz-pd" aria-label="Poprzedni dzień">‹</button><button class="btn" id="dz-close">Zamknij</button><button class="btn secondary dz-nd" aria-label="Następny dzień">›</button></div>`);
  const head = ov.querySelector(".dz-mh"), body = ov.querySelector(".dz-day");
  const pb = ov.querySelector(".dz-pd"), nb = ov.querySelector(".dz-nd");
  const draw = (dir)=>{
    const list = byKey[key] || [];
    const [y, m, dd] = key.split("-").map(Number);
    const groups = dzDayGroups(list);
    const mins = list.reduce((a,x)=>a + x.min, 0);
    head.innerHTML = `<span>${dd} ${DZ_MONTHS_GEN[m-1]}${y !== new Date().getFullYear() ? ` ${y}` : ""} · ${DZ_WD[new Date(y, m-1, dd).getDay()]}</span><small>${dzFmt(mins)}</small>`;
    body.innerHTML = groups.map(g=>`<button type="button" class="dz-row" data-id="${escapeHtml(g.item.id)}"><span class="t"><b>${escapeHtml(g.item.title)}</b><small>${g.kind === "mov" ? "Film" : "Serial"}</small></span><em><span>${dzFmt(g.min)}</span>${g.kind === "ep" ? `<small>${g.n} odc.</small>` : ""}</em></button>`).join("");
    body.querySelectorAll(".dz-row").forEach(r=>r.addEventListener("click", ()=>{ close(); setTimeout(()=>openViewDialog(r.dataset.id), 120); }));
    const i = keys.indexOf(key);
    pb.disabled = i <= 0; nb.disabled = i < 0 || i >= keys.length - 1;
    if (dir) { body.classList.remove("dz-in-r", "dz-in-l"); void body.offsetWidth; body.classList.add(dir > 0 ? "dz-in-r" : "dz-in-l"); }
    // kalendarz pod spodem idzie za oknem, gdy zmieni się miesiąc
    if (y !== dzYear || m-1 !== dzMonth) { dzYear = y; dzMonth = m-1; renderDiaryTab(); }
  };
  const step = (dir)=>{ const i = keys.indexOf(key) + dir; if (i < 0 || i >= keys.length) return; key = keys[i]; draw(dir); };
  const close = ()=>closeOverlay(ov);
  ov.querySelector("#dz-close").addEventListener("click", close);
  pb.addEventListener("click", ()=>step(-1));
  nb.addEventListener("click", ()=>step(1));
  ov.addEventListener("click", (e)=>{ if (e.target === ov) close(); });
  const modal = ov.querySelector(".modal") || ov;
  let sx = null, sy = null;
  modal.addEventListener("touchstart", (e)=>{ const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, {passive:true});
  modal.addEventListener("touchend", (e)=>{
    if (sx == null) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    sx = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    step(dx < 0 ? 1 : -1);
  }, {passive:true});
  draw(0);
}

// Szybki wybór miesiąca i roku (z liczbą obejrzeń)
function dzPickMonth(all){
  const cnt = {};
  for (const x of all) { const d = new Date(x.ts); const k = d.getFullYear()*12 + d.getMonth(); cnt[k] = (cnt[k]||0) + 1; }
  const now = new Date();
  const keys = Object.keys(cnt).map(Number);
  keys.push(now.getFullYear()*12 + now.getMonth());
  const lo = Math.min(...keys), hi = Math.max(...keys);
  const years = [];
  for (let y = Math.floor(hi/12); y >= Math.floor(lo/12); y--) years.push(y);
  const ov = openOverlay(`<div class="modal-header">Wybierz miesiąc</div>
    <div class="modal-body dz-pick">${years.map(y=>`<div class="dz-py">${y}</div><div class="dz-pm">${DZ_MONTHS.map((m,i)=>{ const k = y*12+i; const ok = k >= lo && k <= hi; return `<button type="button" class="${y===dzYear && i===dzMonth ? "on" : ""}" data-k="${k}" ${ok ? "" : "disabled"}><span>${m.slice(0,3)}</span><small>${cnt[k] || (ok ? "–" : "")}</small></button>`; }).join("")}</div>`).join("")}</div>
    <div class="modal-footer"><button class="btn secondary" id="dz-pc">Anuluj</button></div>`);
  const close = ()=>closeOverlay(ov);
  ov.querySelector("#dz-pc").addEventListener("click", close);
  ov.addEventListener("click", (e)=>{ if (e.target === ov) close(); });
  ov.querySelectorAll(".dz-pm button[data-k]").forEach(b=>b.addEventListener("click", ()=>{ const k = +b.dataset.k; dzYear = Math.floor(k/12); dzMonth = k % 12; close(); renderDiaryTab(); }));
}
