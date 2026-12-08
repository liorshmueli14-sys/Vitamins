// ============================================================
//  Vitamin Tracker
//  Everything is saved on this device only (in the browser's
//  "localStorage"). There are no accounts and no servers.
// ============================================================

const STORAGE_KEY = "vitaminTracker";
const HISTORY_DAYS = 60; // how many past days to show in History

// ---------- Saving and loading ----------

// The shape of our saved data:
// {
//   vitamins: [ { id, name, amount, schedule } ],     <- your list
//   days: { "2026-12-08": { items: [...], taken: [ids] } }  <- each day's checklist
// }
//
// A schedule is one of:
//   { type: "daily" }
//   { type: "interval", every: 2, start: "2026-12-08" }     every 2nd day
//   { type: "weekdays", days: [1, 3, 5] }                   0 = Sunday ... 6 = Saturday
//   { type: "cycle", on: 21, off: 7, start: "2026-12-08" }  21 days on, 7 off
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.vitamins) && saved.days) return saved;
  } catch (e) { /* broken data: start fresh */ }
  return { vitamins: [], days: {} };
}

let data = load();
let lastSaved = JSON.stringify(data);

// Saves on this device, and to your account if you're signed in (see cloud.js)
function save() {
  const json = JSON.stringify(data);
  if (json === lastSaved) return; // nothing changed
  lastSaved = json;
  localStorage.setItem(STORAGE_KEY, json);
  if (window.cloudSave) window.cloudSave(data);
}

// Used by cloud.js when your data arrives from your account
function replaceData(newData) {
  data = {
    vitamins: Array.isArray(newData.vitamins) ? newData.vitamins : [],
    days: newData.days || {}
  };
  lastSaved = JSON.stringify(data);
  localStorage.setItem(STORAGE_KEY, lastSaved);
  if (appStarted) renderAll();
}

// ---------- Dates ----------

// Turns a date into a key like "2026-12-08", using the phone's own time zone
function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function keyToDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function todayKey() {
  return dateKey(new Date());
}

function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

// Number of days from one date key to another (b - a)
function daysBetween(a, b) {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function shortDate(key) {
  return keyToDate(key).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function friendlyDate(key) {
  const diff = daysBetween(todayKey(), key);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return shortDate(key);
}

// ---------- Schedules ----------

// Is this vitamin due on the given day?
function isDue(vitamin, key) {
  const s = vitamin.schedule || { type: "daily" };
  if (s.type === "weekdays") return s.days.includes(keyToDate(key).getDay());
  if (s.type === "interval") {
    const d = daysBetween(s.start, key);
    return d >= 0 && d % s.every === 0;
  }
  if (s.type === "cycle") {
    const d = daysBetween(s.start, key);
    return d >= 0 && d % (s.on + s.off) < s.on;
  }
  return true; // every day
}

// The next day (after the given one) this vitamin is due
function nextDue(vitamin, fromKey) {
  for (let i = 1; i <= 400; i++) {
    const key = addDays(fromKey, i);
    if (isDue(vitamin, key)) return key;
  }
  return null;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// A short, friendly description, e.g. "Every other day"
function describeSchedule(s) {
  if (!s || s.type === "daily") return "Every day";
  if (s.type === "interval") return s.every === 2 ? "Every other day" : `Every ${s.every} days`;
  if (s.type === "weekdays") {
    if (s.days.length === 7) return "Every day";
    const order = [1, 2, 3, 4, 5, 6, 0]; // Monday first
    return order.filter(d => s.days.includes(d)).map(d => DAY_NAMES[d]).join(", ");
  }
  if (s.type === "cycle") return `${s.on} days on, ${s.off} off`;
  return "";
}

function plainItem(v) {
  return { id: v.id, name: v.name, amount: v.amount };
}

// ---------- Today's record ----------

// Gets today's checklist, creating a fresh unticked one on a new day.
// Today's list always follows your current vitamins and schedules.
// Past days are frozen, so editing your list never changes history.
function getToday() {
  const key = todayKey();
  const today = data.days[key] || { items: [], taken: [] };
  data.days[key] = today;
  today.items = data.vitamins.filter(v => isDue(v, key)).map(plainItem);
  today.listSize = data.vitamins.length;
  const ids = new Set(today.items.map(v => v.id));
  today.taken = today.taken.filter(id => ids.has(id));
  return today;
}

// ---------- Page 1: Today ----------

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function renderToday() {
  const today = getToday();
  save();

  const now = new Date();
  document.getElementById("greeting").textContent =
    greeting() + " · " + now.toLocaleDateString(undefined, { weekday: "long" });
  document.getElementById("today-date").textContent =
    now.toLocaleDateString(undefined, { day: "numeric", month: "long" });

  const list = document.getElementById("today-list");
  list.innerHTML = "";

  for (const item of today.items) {
    const done = today.taken.includes(item.id);
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "check" + (done ? " done" : "");
    btn.innerHTML = `<span class="box">${done ? "✓" : ""}</span>
      <span><span class="name"></span><span class="amount"></span></span>`;
    btn.querySelector(".name").textContent = item.name;
    btn.querySelector(".amount").textContent = item.amount;
    btn.addEventListener("click", () => toggleTaken(item.id));
    li.appendChild(btn);
    list.appendChild(li);
  }

  const total = today.items.length;
  const count = today.taken.length;
  const hasVitamins = data.vitamins.length > 0;
  document.getElementById("today-empty").hidden = hasVitamins;
  document.getElementById("rest-day").hidden = !(hasVitamins && total === 0);
  document.getElementById("all-done").hidden = !(total > 0 && count === total);
  document.getElementById("progress").hidden = total === 0;
  document.getElementById("today-progress").textContent = `${count} of ${total}`;
  document.getElementById("progress-fill").style.width = total ? `${(count / total) * 100}%` : "0";

  // The "Not today" list: what's not due today and when it's next due
  const notToday = data.vitamins.filter(v => !isDue(v, todayKey()));
  const ntList = document.getElementById("not-today-list");
  ntList.innerHTML = "";
  for (const v of notToday) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="what"></span><span class="next"></span>`;
    li.querySelector(".what").textContent = v.name;
    const next = nextDue(v, todayKey());
    li.querySelector(".next").textContent = next ? "Next: " + friendlyDate(next) : "";
    ntList.appendChild(li);
  }
  document.getElementById("not-today").hidden = notToday.length === 0;
}

function toggleTaken(id) {
  const today = getToday();
  if (today.taken.includes(id)) {
    today.taken = today.taken.filter(x => x !== id);
  } else {
    today.taken.push(id);
  }
  save();
  renderToday();
}

// ---------- Page 2: History ----------

function renderHistory() {
  const list = document.getElementById("history-list");
  list.innerHTML = "";

  // Find the first day the app was used with vitamins set up
  const keys = Object.keys(data.days).sort();
  const firstKey = keys.find(k => data.days[k].listSize > 0 || data.days[k].items.length > 0);
  const tKey = todayKey();

  let shown = 0;
  if (firstKey) {
    for (let i = 1; i <= HISTORY_DAYS; i++) {
      const key = addDays(tKey, -i);
      if (key < firstKey) break;
      list.appendChild(historyRow(key, data.days[key]));
      shown++;
    }
  }
  document.getElementById("history-empty").hidden = shown > 0;
}

function historyRow(key, record) {
  // If the app wasn't opened that day, work out what would have been due
  const opened = !!record;
  const items = opened ? record.items : data.vitamins.filter(v => isDue(v, key)).map(plainItem);
  const taken = opened ? record.taken : [];
  const missed = items.filter(v => !taken.includes(v.id));

  let status = "missed";
  if (items.length === 0) status = "rest";
  else if (missed.length === 0) status = "complete";

  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.className = "day " + status;
  const icon = { complete: "✓", missed: "!", rest: "☾" }[status];
  btn.innerHTML = `<span class="dot">${icon}</span><span class="label"></span><span class="score"></span>`;
  btn.querySelector(".label").textContent = shortDate(key);
  btn.querySelector(".score").textContent =
    status === "rest" ? "Day off" : `${items.length - missed.length} of ${items.length}`;

  const detail = document.createElement("div");
  detail.className = "day-detail" + (status === "complete" ? " ok" : status === "rest" ? " rest" : "");
  detail.hidden = true;
  if (status === "complete") {
    detail.textContent = "You took everything this day. Lovely!";
  } else if (status === "rest") {
    detail.textContent = "Nothing was due this day.";
  } else {
    const title = document.createElement("strong");
    title.textContent = opened ? "Missed:" : "The app wasn't opened this day. Due were:";
    detail.appendChild(title);
    for (const v of missed) {
      const line = document.createElement("div");
      line.textContent = "• " + v.name + (v.amount ? " – " + v.amount : "");
      detail.appendChild(line);
    }
  }

  btn.addEventListener("click", () => { detail.hidden = !detail.hidden; });
  li.appendChild(btn);
  li.appendChild(detail);
  return li;
}

// ---------- Page 3: My Vitamins ----------

let editingId = null;          // which vitamin is being edited (null = adding a new one)
let chosenType = "daily";      // which "How often?" button is picked
let chosenDays = new Set();    // which weekdays are picked

const form = document.getElementById("vitamin-form");
const nameInput = document.getElementById("input-name");
const amountInput = document.getElementById("input-amount");
const everyInput = document.getElementById("interval-every");
const onInput = document.getElementById("cycle-on");
const offInput = document.getElementById("cycle-off");
const startInput = document.getElementById("input-start");
const submitBtn = document.getElementById("form-submit");
const cancelBtn = document.getElementById("form-cancel");
const errorBox = document.getElementById("form-error");

// Show the right extra settings for the chosen "How often?" option
function showScheduleType(type) {
  chosenType = type;
  document.querySelectorAll(".choice").forEach(b => b.classList.toggle("selected", b.dataset.type === type));
  document.querySelectorAll(".schedule-extra").forEach(el => { el.hidden = el.dataset.for !== type; });
  document.getElementById("start-wrap").hidden = !(type === "interval" || type === "cycle");
  document.getElementById("start-label").textContent =
    type === "cycle" ? "First day of the cycle" : "Starting from";
}

function showWeekdays() {
  document.querySelectorAll(".day-chip").forEach(b =>
    b.classList.toggle("selected", chosenDays.has(Number(b.dataset.day))));
}

document.querySelectorAll(".choice").forEach(b =>
  b.addEventListener("click", () => showScheduleType(b.dataset.type)));

document.querySelectorAll(".day-chip").forEach(b =>
  b.addEventListener("click", () => {
    const d = Number(b.dataset.day);
    if (chosenDays.has(d)) chosenDays.delete(d); else chosenDays.add(d);
    showWeekdays();
  }));

// Reads the form and builds a schedule, or returns an error message
function readSchedule() {
  const start = startInput.value || todayKey();
  if (chosenType === "interval") {
    const every = parseInt(everyInput.value, 10);
    if (!(every >= 2)) return "Please enter a number of days (2 or more).";
    return { type: "interval", every, start };
  }
  if (chosenType === "weekdays") {
    if (chosenDays.size === 0) return "Please pick at least one day.";
    return { type: "weekdays", days: [...chosenDays].sort() };
  }
  if (chosenType === "cycle") {
    const on = parseInt(onInput.value, 10);
    const off = parseInt(offInput.value, 10);
    if (!(on >= 1) || !(off >= 1)) return "Please enter the days on and days off.";
    return { type: "cycle", on, off, start };
  }
  return { type: "daily" };
}

function renderVitamins() {
  const list = document.getElementById("vitamin-list");
  list.innerHTML = "";
  const tKey = todayKey();
  for (const v of data.vitamins) {
    const li = document.createElement("li");
    li.innerHTML = `<div class="info"><span class="name"></span><span class="amount"></span><span class="when"></span></div>
      <button class="small-btn edit">Edit</button>
      <button class="small-btn delete">Remove</button>`;
    li.querySelector(".name").textContent = v.name;
    li.querySelector(".amount").textContent = v.amount;
    let when = describeSchedule(v.schedule);
    if (!isDue(v, tKey)) {
      const next = nextDue(v, tKey);
      if (next) when += " · next: " + friendlyDate(next);
    }
    li.querySelector(".when").textContent = when;
    li.querySelector(".edit").addEventListener("click", () => startEdit(v.id));
    li.querySelector(".delete").addEventListener("click", () => removeVitamin(v.id));
    list.appendChild(li);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  const amount = amountInput.value.trim();
  const schedule = readSchedule();

  errorBox.hidden = true;
  let problem = !name ? "Please type a name." : typeof schedule === "string" ? schedule : null;
  if (problem) {
    errorBox.textContent = problem;
    errorBox.hidden = false;
    return;
  }

  if (editingId) {
    const v = data.vitamins.find(x => x.id === editingId);
    if (v) { v.name = name; v.amount = amount; v.schedule = schedule; }
  } else {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    data.vitamins.push({ id, name, amount, schedule });
  }
  getToday(); // keep today's checklist in step with the list
  save();
  resetForm();
  renderVitamins();
});

function startEdit(id) {
  const v = data.vitamins.find(x => x.id === id);
  if (!v) return;
  resetForm();
  editingId = id;
  const s = v.schedule || { type: "daily" };
  nameInput.value = v.name;
  amountInput.value = v.amount;
  if (s.type === "interval") everyInput.value = s.every;
  if (s.type === "cycle") { onInput.value = s.on; offInput.value = s.off; }
  if (s.type === "weekdays") chosenDays = new Set(s.days);
  if (s.start) startInput.value = s.start;
  showScheduleType(s.type);
  showWeekdays();
  document.getElementById("form-title").textContent = "Edit " + v.name;
  submitBtn.textContent = "Save changes";
  cancelBtn.hidden = false;
  form.scrollIntoView({ behavior: "smooth" });
}

function resetForm() {
  editingId = null;
  form.reset();
  everyInput.value = 2;
  onInput.value = 21;
  offInput.value = 7;
  startInput.value = todayKey();
  chosenDays = new Set();
  showScheduleType("daily");
  showWeekdays();
  errorBox.hidden = true;
  document.getElementById("form-title").textContent = "Add a vitamin";
  submitBtn.textContent = "Add vitamin";
  cancelBtn.hidden = true;
}
cancelBtn.addEventListener("click", resetForm);

function removeVitamin(id) {
  const v = data.vitamins.find(x => x.id === id);
  if (!v || !confirm(`Remove ${v.name} from your list?`)) return;
  data.vitamins = data.vitamins.filter(x => x.id !== id);
  if (editingId === id) resetForm();
  getToday();
  save();
  renderVitamins();
}

// ---------- Backup ----------

document.getElementById("backup-save").addEventListener("click", async () => {
  const fileName = `vitamins-backup-${todayKey()}.json`;
  const file = new File([JSON.stringify(data, null, 2)], fileName, { type: "application/json" });

  // On iPhone this opens the Share menu, where you can pick "Save to Files"
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { /* cancelled */ }
    return;
  }
  // On a computer it simply downloads the file
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

const fileInput = document.getElementById("backup-file");
document.getElementById("backup-restore").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  if (!file) return;
  try {
    const restored = JSON.parse(await file.text());
    if (!Array.isArray(restored.vitamins) || typeof restored.days !== "object") throw new Error();
    if (!confirm("Replace everything in the app with this backup?")) return;
    data = restored;
    save();
    resetForm();
    renderAll();
    alert("Backup restored.");
  } catch (e) {
    alert("Sorry, that file doesn't look like a vitamin backup.");
  }
});

// ---------- Switching pages ----------

function showPage(page) {
  for (const p of ["today", "history", "vitamins"]) {
    document.getElementById("page-" + p).hidden = p !== page;
  }
  for (const tab of document.querySelectorAll(".tab")) {
    tab.classList.toggle("active", tab.dataset.page === page);
  }
  renderAll();
  window.scrollTo(0, 0);
}

document.querySelectorAll(".tab").forEach(tab =>
  tab.addEventListener("click", () => showPage(tab.dataset.page))
);

function renderAll() {
  renderToday();
  renderHistory();
  renderVitamins();
}

// ---------- A new day starts while the app is open ----------

let lastSeenDay = todayKey();
function checkForNewDay() {
  if (todayKey() !== lastSeenDay) {
    lastSeenDay = todayKey();
    renderAll();
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkForNewDay(); });
setInterval(checkForNewDay, 60 * 1000);

// ---------- Start ----------

// cloud.js calls this once you're signed in (or straight away if accounts aren't set up)
let appStarted = false;
function startApp() {
  appStarted = true;
  document.body.classList.remove("loading");
  resetForm();
  // First time with an empty list: open on "My Vitamins" so you can set up
  showPage(data.vitamins.length === 0 ? "vitamins" : "today");
}

// Lets the app open instantly and work without internet
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
