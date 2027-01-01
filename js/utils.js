// ============================================================
// utils.js — funkcje pomocnicze (formatowanie, daty, notatki, id)
// ============================================================

function splitOriginalTitle(title){
  const m = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(String(title||""));
  return m ? {title: m[1], original_title: m[2]} : {title: String(title||""), original_title: null};
}

function normalizeUpcoming(u){
  if (!Array.isArray(u)) return [];
  return u.filter(e=>e && typeof e==="object" && e.title).map(e=>{
    const split = e.original_title ? {title: String(e.title), original_title: String(e.original_title)} : splitOriginalTitle(e.title);
    return {
      item_id: e.item_id || null,
      title: split.title,
      original_title: split.original_title || null,
      season_number: Number(e.season_number) || 0,
      air_date: e.air_date || null,
      episode_count: Number(e.episode_count) || 0,
    };
  });
}

function normalizeSettings(s){
  const out = {...DEFAULT_SETTINGS};
  if (s && typeof s === "object") {
    if (typeof s.tmdb_key === "string") out.tmdb_key = s.tmdb_key;
    if (typeof s.tmdb_auto === "boolean") out.tmdb_auto = s.tmdb_auto;
    if (["v1","v2","v3","v4","v5"].includes(s.ui_version)) out.ui_version = s.ui_version;
    if (typeof s.theme === "string") out.theme = s.theme;
    if (Array.isArray(s.my_platforms)) out.my_platforms = s.my_platforms.filter(x=>typeof x === "string");
  }
  return out;
}

// Seriale i filmy: zawsze „Lista z paskiem postępu” (widok 1) – bez wyboru innego.
function getUiVersion(){
  return "v1";
}

// Widok 4: same okładki w kolumnach (siatka) zamiast tabeli.
function isGridView(){
  return getUiVersion() === "v4";
}

// Czy przycisk "odhacz kolejny odcinek" ma być w oknie informacji - gdy
// lista go nie ma (widok 1 z paskiem postępu i widok 4 z samymi okładkami).
function markNextInDialog(){
  const v = getUiVersion();
  return v === "v1" || v === "v4";
}

// Czy okładka ma być pokazywana na liście, po lewej stronie tytułu -
// dotyczy tylko wersji 2 (v1 i v3 pokazują okładkę w oknie informacji).
// Widok 5 („Nowy”): kafelki jak na stronie Start.
function useCardList(){
  return getUiVersion() === "v5";
}

function showPosterInList(){
  return getUiVersion() === "v2";
}

// Czy lista ma używać klasycznego, nieinteraktywnego paska postępu zamiast
// przycisku do odhaczania kolejnego odcinka - dotyczy tylko wersji 1
// (wersje 2 i 3 mają przycisk odhaczania na liście).
function useProgressBarOnly(){
  return getUiVersion() === "v1";
}

// Waliduje/porzadkuje archiwum rekordow rocznych ({movies:{rok:{...}}, episodes:{rok:{...}}}),
// tak zeby nieprawidlowe/uszkodzone dane z pliku JSON nie wywalily aplikacji.
function normalizeYearStats(ys){
  const out = {movies: {}, episodes: {}};
  if (ys && typeof ys === "object") {
    for (const kind of ["movies","episodes"]) {
      const src = ys[kind];
      if (src && typeof src === "object") {
        for (const [year, s] of Object.entries(src)) {
          const y = parseInt(year, 10);
          if (!Number.isInteger(y) || !s || typeof s !== "object") continue;
          out[kind][y] = {
            year: y,
            count: Number(s.count) || 0,
            minutes: Number(s.minutes) || 0,
            perDay: Number(s.perDay) || 0,
          };
        }
      }
    }
  }
  return out;
}

function makeNote(title, content){
  return {id: uuidv4(), title: title || "Nowa notatka", content: content || "", updated: Date.now()};
}

function normalizeNotes(n){
  const out = [];
  if (Array.isArray(n)) {
    for (const raw of n) {
      if (!raw || typeof raw !== "object") continue;
      out.push({
        id: raw.id || uuidv4(),
        title: String(raw.title || "Bez nazwy"),
        content: typeof raw.content === "string" ? raw.content : "",
        updated: Number(raw.updated) || Date.now(),
      });
    }
    return out;
  }
  if (n && typeof n === "object") {
    if (typeof n[TYPE_MOVIE] === "string" && n[TYPE_MOVIE].trim()) out.push(makeNote("Planowane filmy", n[TYPE_MOVIE]));
    if (typeof n[TYPE_SERIES] === "string" && n[TYPE_SERIES].trim()) out.push(makeNote("Planowane seriale", n[TYPE_SERIES]));
  }
  return out;
}

function normalizePlanned(p){
  const out = [];
  if (Array.isArray(p)) {
    for (const raw of p) {
      if (!raw || typeof raw !== "object") continue;
      const title = String(raw.title || "").trim();
      if (!title) continue;
      const type = (raw.type === TYPE_SERIES) ? TYPE_SERIES : TYPE_MOVIE;
      out.push({id: raw.id || uuidv4(), title, type});
    }
  }
  return out;
}


function findNote(id){ return db.notes.find(n=>n.id===id) || null; }
function noteByTitle(title){ return db.notes.find(n=>n.title===title) || null; }
function appendToNote(title, lines){
  let note = noteByTitle(title);
  if (!note) { note = makeNote(title, lines); db.notes.push(note); return note; }
  note.content = note.content ? `${note.content}\n${lines}` : lines;
  note.updated = Date.now();
  return note;
}
// Ustawia flagę "obejrzane" na odcinku i zapisuje/czyści datę obejrzenia
// (używaną do liczenia średniej liczby oglądanych odcinków/dzień-tydzień-miesiąc).
function markEpisodeWatched(ep, watched){
  ep.watched = !!watched;
  if (ep.watched) {
    if (!ep.watchedAt) ep.watchedAt = Date.now();
  } else {
    delete ep.watchedAt;
  }
}

function polishPlural(n, singular, few, many){
  if (n === 1) return singular;
  const mod100 = n % 100;
  const mod10 = n % 10;
  if ((mod10===2||mod10===3||mod10===4) && !(mod100>=12 && mod100<=14)) return few;
  return many;
}

// Sprowadza dowolną wartość oceny do liczby z zakresu 0-10, zaokrągloną do
// pełnej lub połówki (np. 8.8 -> 9, 8.7 -> 8.5). Nieprawidłowe/puste
// wartości dają 0 (brak oceny). Starsze oceny są zaokrąglane przy wczytaniu.
function normalizeRating(value){
  const n = parseFloat(String(value).replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return 0;
  const clamped = Math.min(n, 10);
  return Math.round(clamped * 10) / 10;
}

// Formatuje ocenę do wyświetlenia: zawsze z jedną cyfrą po przecinku
// (np. 7.0 zamiast 7, 7.2 pozostaje 7.2). Zwraca pusty string dla braku
// oceny (0).
function formatRating(value){
  const r = normalizeRating(value);
  if (!r) return "";
  return r.toFixed(1);
}

function formatDuration(totalMinutesRaw){
  let totalMinutes = Math.trunc(Number(totalMinutesRaw) || 0);
  if (totalMinutes <= 0) return "0 minut";
  let years = Math.floor(totalMinutes / MIN_PER_YEAR); totalMinutes -= years*MIN_PER_YEAR;
  let months = Math.floor(totalMinutes / MIN_PER_MONTH); totalMinutes -= months*MIN_PER_MONTH;
  let days = Math.floor(totalMinutes / MIN_PER_DAY); totalMinutes -= days*MIN_PER_DAY;
  let hours = Math.floor(totalMinutes / MIN_PER_HOUR); totalMinutes -= hours*MIN_PER_HOUR;
  let minutes = totalMinutes;

  const parts = [];
  if (years) parts.push(`${years} ${polishPlural(years,"rok","lata","lat")}`);
  if (months) parts.push(`${months} ${polishPlural(months,"miesiąc","miesiące","miesięcy")}`);
  if (days) parts.push(`${days} ${polishPlural(days,"dzień","dni","dni")}`);
  if (hours) parts.push(`${hours} ${polishPlural(hours,"godzina","godziny","godzin")}`);
  if (minutes || parts.length===0) parts.push(`${minutes} ${polishPlural(minutes,"minuta","minuty","minut")}`);
  return parts.join(", ");
}

// Formatuje budżet (liczba całkowita w dolarach) do czytelnej postaci,
// np. 200000000 -> "200 000 000 $".
function formatMoney(amount){
  const n = Math.trunc(Number(amount) || 0);
  if (n <= 0) return "";
  return n.toLocaleString("pl-PL").replace(/\u00a0/g, " ") + " $";
}

function uuidv4(){
  if (crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c=>{
    const r = Math.random()*16|0, v = c==="x"?r:(r&0x3|0x8);
    return v.toString(16);
  });
}

function compareKeys(a, b){
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a[0] !== b[0]) return a[0]<b[0] ? -1 : 1;
    return compareKeys(a[1], b[1]);
  }
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b);
  return (a<b) ? -1 : (a>b ? 1 : 0);
}

// Data dzisiejsza (czas lokalny) w formacie RRRR-MM-DD.
function todayISODate(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

// Timestamp dla daty zakończenia "RRRR-MM-DD": dziś = teraz, inny dzień =
// południe tego dnia (czas lokalny); brak daty = teraz.
function finishedDateTimestamp(iso){
  if (!iso || iso === todayISODate()) return Date.now();
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m-1, d, 12, 0, 0).getTime();
}

// Zamienia "DD.MM.RRRR" (lub "RRRR-MM-DD") na "RRRR-MM-DD"; null gdy błędna.
function parseDMYToISO(str){
  const v = String(str||"").trim();
  let m = v.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
  let y, mo, d;
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else return null;
  const dt = new Date(y, mo-1, d);
  if (dt.getFullYear()!==y || dt.getMonth()!==mo-1 || dt.getDate()!==d) return null;
  return `${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}

function formatDateDMY(dateStr){
  if (!dateStr) return "—";
  const parts = String(dateStr).split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return dateStr;
}

function daysUntil(dateStr){
  if (!dateStr) return null;
  const d = new Date(String(dateStr) + "T00:00:00");
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0,0,0,0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

// Odcinek uznajemy za "jeszcze niewyemitowany", jeśli ma znaną datę premiery
// i data ta jeszcze nie nadeszła (dzień premiery liczy się już jako dostępny).
// Używane, by zablokować odznaczanie takich odcinków jako obejrzane oraz
// pokazać w oknie informacji, za ile dni odcinek się pojawi.
function isEpisodeUnaired(ep){
  if (!ep || !ep.air_date) return false;
  const d = daysUntil(ep.air_date);
  return d !== null && d > 0;
}

function formatDaysLabel(days){
  if (days === null) return "data nieznana";
  if (days < 0) return "Już jest!";
  if (days === 0) return "dziś";
  if (days === 1) return "za 1 dzień";
  return `za ${days} dni`;
}

function upcomingKeyOf(entry){
  return `${entry.item_id || entry.title}:${entry.season_number || 0}`;
}

function upcomingSortKey(row, column){
  if (column === "title") return (row.title||"").toLowerCase();
  if (column === "date") return String(row.air_date||"").toLowerCase();
  if (column === "days") return row.days === null ? Infinity : row.days;
  return 0;
}

function addDoubleActivation(element, handler){
  element.addEventListener("dblclick", handler);
  let lastTap = 0;
  let touchMoved = false;
  element.addEventListener("touchstart", ()=>{ touchMoved = false; }, {passive:true});
  element.addEventListener("touchmove", ()=>{ touchMoved = true; }, {passive:true});
  element.addEventListener("touchend", (event)=>{
    if (touchMoved) { lastTap = 0; return; }
    const now = Date.now();
    if (now - lastTap < 400) {
      event.preventDefault();
      lastTap = 0;
      handler();
    } else {
      lastTap = now;
    }
  }, {passive:false});
}

// Mapa skrótów kategorii wiekowej (amerykańskie MPAA dla filmów oraz
// TV Parental Guidelines dla seriali) na ich pełne polskie znaczenie.
// Klucze są znormalizowane (wielkie litery, bez spacji).
const AGE_CERT_MEANINGS = {
  // MPAA (filmy, USA)
  "G": "bez ograniczeń wiekowych",
  "PG": "zalecana opieka rodziców",
  "PG-13": "niewskazane dla dzieci poniżej 13 lat",
  "R": "tylko dla widzów od 17 lat (z opiekunem)",
  "NC-17": "tylko dla dorosłych, od 18 lat",
  "NR": "brak klasyfikacji wiekowej",
  "UR": "wersja nieocenzurowana, brak klasyfikacji wiekowej",
  // TV Parental Guidelines (seriale, USA)
  "TV-Y": "dla wszystkich dzieci",
  "TV-Y7": "dla dzieci od 7 lat",
  "TV-Y7-FV": "dla dzieci od 7 lat (zawiera fantastyczną przemoc)",
  "TV-G": "dla całej rodziny",
  "TV-PG": "zalecana opieka rodziców",
  "TV-14": "dla widzów od 14 lat",
  "TV-MA": "tylko dla dorosłych",
};

// Zamienia surowy kod kategorii wiekowej (np. z TMDb) na czytelny tekst
// po polsku. Gdy nie ma lepszego odpowiednika i jest to skrót, pokazuje
// skrót wraz z jego znaczeniem w nawiasie; dla liczbowych kategorii (np.
// polskie "12", "16", "18") zwraca "od X lat".
function formatAgeCertification(raw){
  const cert = String(raw||"").trim();
  if (!cert) return "";
  const normalized = cert.toUpperCase().replace(/\s+/g, "");
  if (AGE_CERT_MEANINGS[normalized]) {
    return `${cert} (${AGE_CERT_MEANINGS[normalized]})`;
  }
  const numMatch = /^(\d{1,2})\+?$/.exec(cert);
  if (numMatch) {
    const age = parseInt(numMatch[1], 10);
    return age > 0 ? `od ${age} lat` : "bez ograniczeń wiekowych";
  }
  if (/^0\+?$/.test(cert) || /bez\s*ogranicze/i.test(cert)) {
    return "bez ograniczeń wiekowych";
  }
  // brak dopasowania - zwróć tekst tak, jak przyszedł (nie ma lepszej możliwości)
  return cert;
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
}



// ---- Oceny sezonów ----
// Ocena serialu = średnia ocen sezonów (gdy jakikolwiek sezon ma ocenę).
// Seriale bez ocen sezonów zachowują jedną, główną ocenę.
function seasonRatingsAvg(seasons){
  const r = (seasons||[]).map(s=>normalizeRating(s.rating)).filter(v=>v>0);
  if (!r.length) return 0;
  return Math.round(r.reduce((a,b)=>a+b,0) / r.length * 10) / 10;
}
function hasSeasonRatings(item){ return (item && item.seasons || []).some(s=>normalizeRating(s.rating) > 0); }
// Pierwsza ocena sezonu w serialu z dotychczasową główną oceną: wcześniej
// ukończone sezony (bez własnej oceny) dziedziczą główną ocenę, żeby średnia
// jej nie zgubiła.
function inheritMainRatingToSeasons(item, exceptSeason){
  const main = normalizeRating(item.rating);
  if (!main || hasSeasonRatings(item)) return;
  for (const s of item.seasons||[]) {
    if (s === exceptSeason) continue;
    const eps = s.episodes||[];
    if (eps.length && eps.every(e=>e.watched)) s.rating = main;
  }
}
function applySeasonRatingsToItem(item){
  if (hasSeasonRatings(item)) item.rating = seasonRatingsAvg(item.seasons);
}

// Tempo oglądania serialu (odcinki dziennie) liczone tylko z TEGO serialu:
// odcinki odhaczone w ostatnich 30 dniach (min. 3). Odhaczenia hurtowe
// (kilka odcinków z identyczną godziną - cały sezon, przeniesienie do
// Obejrzanych) są pomijane, bo nie mówią nic o tempie oglądania.
const PACE_WINDOW_DAYS = 30, PACE_MIN_EPS = 3;
function paceTimestamps(item){
  const cnt = new Map(), ts = [];
  for (const se of item.seasons||[]) for (const e of se.episodes||[]) if (e.watched && e.watchedAt) { ts.push(e.watchedAt); cnt.set(e.watchedAt, (cnt.get(e.watchedAt)||0) + 1); }
  return ts.filter(t=>cnt.get(t) < 3);
}
function seriesPace(item){
  const now = Date.now();
  const ts = paceTimestamps(item);
  let last = 0;
  for (const se of item.seasons||[]) for (const e of se.episodes||[]) if (e.watched && (e.watchedAt||0) > last) last = e.watchedAt;
  const rec = ts.filter(t=>t >= now - PACE_WINDOW_DAYS * 864e5);
  if (rec.length < PACE_MIN_EPS) return {perDay: 0, last};
  const rate = (arr)=>arr.length / Math.max(7, (now - Math.min(...arr)) / 864e5);
  const all = rate(rec);
  // przedział: tempo z całości i z nowszej połowy odcinków
  const recent = rate(rec.slice().sort((a,b)=>b-a).slice(0, Math.ceil(rec.length / 2)));
  return {perDay: all, lo: Math.min(all, recent), hi: Math.max(all, recent), last};
}
function paceRoundDays(d){
  if (d < 30) return Math.max(1, Math.round(d));
  if (d < 100) return Math.round(d / 5) * 5;
  return Math.round(d / 10) * 10;
}
// Ocena widzów z TMDb (vote_average): zapisywana w tmdb_rating / tmdb_votes,
// odświeżana co 30 dni (oceny na TMDb się zmieniają).
const TMDB_RATING_MAX_AGE = 30 * 864e5;
function tmdbRatingStale(it){
  return !it || !it.tmdb_rating_at || (Date.now() - it.tmdb_rating_at) > TMDB_RATING_MAX_AGE;
}
function applyTmdbVote(it, vote){
  if (!it) return false;
  const prev = `${it.tmdb_rating||""}|${it.tmdb_votes||""}`;
  if (vote) { it.tmdb_rating = vote.avg; it.tmdb_votes = vote.count; }
  else { delete it.tmdb_rating; delete it.tmdb_votes; }
  it.tmdb_rating_at = Date.now();
  return prev !== `${it.tmdb_rating||""}|${it.tmdb_votes||""}`;
}
function formatTmdbRating(v){
  const n = Number(v);
  return n > 0 ? n.toFixed(1).replace(".", ",") : "";
}
