/* ==========================================================================
   HabitFlow — application logic
   Sections: config · state · dates · analytics · actions · views · UI · init
   ========================================================================== */
"use strict";

/* ---------- Config ---------- */
const STORAGE_KEY = "habitflow_dark_v2";
const CATEGORIES = ["Health", "Fitness", "Learning", "Productivity", "Reading"];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STREAK_GOAL_DAYS = 30;

/* ---------- State ---------- */
const state = {
  habits: [],
  activeTab: "daily", // "daily" | "weekly" | "monthly"
  referenceDate: new Date(),
};

const $ = (selector, root = document) => root.querySelector(selector);
const pct = (done, total) => (total > 0 ? Math.round((done / total) * 100) : 0);

/* ---------- Date helpers ---------- */
function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

const formatDate = (date, options) => date.toLocaleDateString("en-US", options);

/** Monday → Sunday dates of the week containing `anchor`. */
function getWeekDates(anchor) {
  const offsetToMonday = anchor.getDay() === 0 ? -6 : 1 - anchor.getDay();
  const monday = addDays(anchor, offsetToMonday);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

function getMonthDates(anchor) {
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => new Date(year, month, i + 1));
}

/* ---------- Storage ---------- */
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedSampleHabits();
    const parsed = JSON.parse(raw);
    state.habits = Array.isArray(parsed.habits) ? parsed.habits : [];
  } catch (err) {
    console.error("Failed to read localStorage:", err);
    state.habits = [];
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ habits: state.habits }));
  } catch (err) {
    console.error("Failed to write localStorage:", err);
  }
}

function seedSampleHabits() {
  const today = new Date();
  const daysAgo = (n) => toDateKey(addDays(today, -n));
  const makeHabit = (id, name, category, doneDaysAgo) => ({
    id,
    name,
    category,
    createdAt: daysAgo(20),
    completions: Object.fromEntries(doneDaysAgo.map((n) => [daysAgo(n), true])),
  });

  state.habits = [
    makeHabit("h1", "Drink 2.5L of Water", "Health", [0, 1, 2, 3, 5]),
    makeHabit("h2", "45-Min Strength or Cardio Session", "Fitness", [0, 2, 4, 6]),
    makeHabit("h3", "Read 20 Pages Non-Fiction", "Reading", [1, 2, 3]),
    makeHabit("h4", "Deep Work Block (90 Mins No Phone)", "Productivity", [0, 1, 4]),
  ];
  saveData();
}

/* ---------- Analytics ---------- */
const isDone = (habit, dateKey) => Boolean(habit.completions[dateKey]);

function countCompletions(habits, dates) {
  const keys = dates.map(toDateKey);
  return habits.reduce((sum, h) => sum + keys.filter((k) => isDone(h, k)).length, 0);
}

/** Consecutive completed days ending today (or yesterday if today isn't done yet). */
function calculateStreak(habit) {
  let cursor = new Date();
  if (!isDone(habit, toDateKey(cursor))) cursor = addDays(cursor, -1);

  let streak = 0;
  while (isDone(habit, toDateKey(cursor))) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function setStat(name, { value, meta, percent }) {
  const card = $(`[data-stat="${name}"]`);
  $(".stat__value", card).textContent = value;
  $(".stat__meta", card).textContent = meta;
  $(".bar__fill", card).style.width = `${percent}%`;
}

function updateSummaryCards() {
  const { habits } = state;
  const total = habits.length;
  const today = new Date();

  const dailyDone = habits.filter((h) => isDone(h, toDateKey(today))).length;
  const dailyPct = pct(dailyDone, total);
  setStat("daily", { value: `${dailyPct}%`, meta: `${dailyDone}/${total}`, percent: dailyPct });

  const weekDone = countCompletions(habits, getWeekDates(today));
  const weekPct = pct(weekDone, total * 7);
  setStat("weekly", { value: `${weekPct}%`, meta: `${weekDone}/${total * 7}`, percent: weekPct });

  const monthDates = getMonthDates(today);
  const monthDone = countCompletions(habits, monthDates);
  const monthPct = pct(monthDone, total * monthDates.length);
  setStat("monthly", { value: `${monthPct}%`, meta: `${monthDone} logs`, percent: monthPct });

  const bestStreak = Math.max(0, ...habits.map(calculateStreak));
  setStat("streak", {
    value: `${bestStreak}d`,
    meta: `${total} active`,
    percent: Math.min(100, pct(bestStreak, STREAK_GOAL_DAYS)),
  });
}

/* ---------- Habit actions ---------- */
function addHabit(name, category) {
  const trimmed = name.trim();
  if (!trimmed) return;

  state.habits.unshift({
    id: `habit_${Date.now()}`,
    name: trimmed,
    category: category || CATEGORIES[0],
    createdAt: toDateKey(new Date()),
    completions: {},
  });
  saveData();
  render();
  showToast(`Added "${trimmed}"`);
}

function toggleCompletion(habitId, dateKey) {
  const habit = state.habits.find((h) => h.id === habitId);
  if (!habit) return;

  if (isDone(habit, dateKey)) delete habit.completions[dateKey];
  else habit.completions[dateKey] = true;

  saveData();
  render();
}

function deleteHabit(habitId) {
  const habit = state.habits.find((h) => h.id === habitId);
  if (!habit) return;

  confirmDialog({
    title: "Delete habit?",
    message: `Remove "${habit.name}" and all of its tracking records?`,
    confirmText: "Delete",
    confirmClass: "btn--danger",
    onConfirm: () => {
      state.habits = state.habits.filter((h) => h.id !== habitId);
      saveData();
      render();
      showToast("Habit removed");
    },
  });
}

function resetToDemo() {
  confirmDialog({
    title: "Reset to demo data?",
    message: "Replace your current habit list with sample starter habits?",
    confirmText: "Reset demo",
    confirmClass: "btn--warning",
    onConfirm: () => {
      seedSampleHabits();
      render();
      showToast("Demo habits restored");
    },
  });
}

function exportData() {
  const payload = { exportedAt: new Date().toISOString(), habits: state.habits };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `habitflow-backup-${toDateKey(new Date())}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("JSON backup downloaded");
}

/* ---------- Navigation ---------- */
function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".tabs__btn").forEach((btn) => {
    btn.setAttribute("aria-selected", String(btn.dataset.tab === tab));
  });
  render();
}

function navigatePeriod(direction) {
  const ref = state.referenceDate;
  if (state.activeTab === "daily") state.referenceDate = addDays(ref, direction);
  else if (state.activeTab === "weekly") state.referenceDate = addDays(ref, direction * 7);
  else state.referenceDate = new Date(ref.getFullYear(), ref.getMonth() + direction, 1);
  render();
}

function updatePeriodHeader() {
  const ref = state.referenceDate;
  const isToday = toDateKey(ref) === toDateKey(new Date());
  $("#todayBtn").hidden = isToday;

  const labels = {
    daily: () => (isToday ? "Today" : formatDate(ref, { weekday: "short", month: "short", day: "numeric" })),
    weekly: () => {
      const week = getWeekDates(ref);
      const short = { month: "short", day: "numeric" };
      return `${formatDate(week[0], short)} – ${formatDate(week[6], short)}`;
    },
    monthly: () => formatDate(ref, { month: "long", year: "numeric" }),
  };
  $("#periodLabel").textContent = labels[state.activeTab]();
}

/* ---------- View templates ---------- */
const escapeHtml = (str) =>
  String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const categoryBadge = (category) => `
  <span class="badge"><span class="dot dot--${escapeHtml(category.toLowerCase())}"></span>${escapeHtml(category)}</span>`;

const checkButton = (habit, dateKey, { size = "", today = false } = {}) => {
  const done = isDone(habit, dateKey);
  const classes = ["check", size, done && "is-done", !done && today && "is-today"].filter(Boolean).join(" ");
  return `
    <button class="${classes}" data-action="toggle" data-id="${habit.id}" data-date="${dateKey}"
            aria-pressed="${done}" aria-label="${escapeHtml(habit.name)} on ${dateKey}">
      <i data-lucide="check"></i>
    </button>`;
};

const deleteButton = (habit) => `
  <button class="icon-btn icon-btn--danger" data-action="delete" data-id="${habit.id}"
          aria-label="Delete ${escapeHtml(habit.name)}" title="Delete habit">
    <i data-lucide="trash-2"></i>
  </button>`;

function renderEmptyState() {
  return `
    <div class="empty">
      <div class="empty__icon"><i data-lucide="list-checks" class="text-emerald"></i></div>
      <h3 class="tracker__title">No habits tracked yet</h3>
      <p>Add a habit to start tracking daily check-ins, weekly consistency and monthly streaks.</p>
      <button class="btn btn--primary" data-action="focus-add">Create first habit</button>
    </div>`;
}

function renderDailyView() {
  const dateKey = toDateKey(state.referenceDate);
  const doneCount = state.habits.filter((h) => isDone(h, dateKey)).length;
  const total = state.habits.length;
  const percent = pct(doneCount, total);
  const fullDate = formatDate(state.referenceDate, { weekday: "long", month: "short", day: "numeric", year: "numeric" });

  const rows = state.habits.map((habit) => {
    const streak = calculateStreak(habit);
    return `
      <div class="habit-row">
        <div class="habit-row__main">
          ${checkButton(habit, dateKey, { size: "check--lg" })}
          <div class="habit-row__body" data-action="toggle" data-id="${habit.id}" data-date="${dateKey}">
            <p class="habit-row__name ${isDone(habit, dateKey) ? "is-done" : ""}">${escapeHtml(habit.name)}</p>
            <div class="habit-row__meta">
              ${categoryBadge(habit.category)}
              <span class="streak ${streak > 0 ? "is-active" : ""}"><i data-lucide="flame"></i>${streak}d streak</span>
            </div>
          </div>
        </div>
        ${deleteButton(habit)}
      </div>`;
  }).join("");

  return `
    <div class="tracker__head">
      <div><h2 class="tracker__title">Daily checklist</h2><p class="tracker__hint">${fullDate}</p></div>
      <span class="pill ${percent === 100 ? "pill--done" : ""}">${doneCount}/${total} done (${percent}%)</span>
    </div>
    ${rows}`;
}

/**
 * Shared table for the weekly and monthly views.
 * `dates` decides the columns; `mode` decides header and summary styling.
 */
function renderMatrix(dates, mode) {
  const todayKey = toDateKey(new Date());
  const isWeek = mode === "weekly";

  const headers = dates.map((date, i) => {
    const todayClass = toDateKey(date) === todayKey ? "is-today" : "";
    return isWeek
      ? `<th><div class="day-head ${todayClass}"><small>${DAY_NAMES[i]}</small><strong>${date.getDate()}</strong></div></th>`
      : `<th><span class="day-num ${todayClass}">${date.getDate()}</span></th>`;
  }).join("");

  const rows = state.habits.map((habit) => {
    const keys = dates.map(toDateKey);
    const doneCount = keys.filter((k) => isDone(habit, k)).length;

    const cells = keys.map((key) =>
      `<td>${checkButton(habit, key, { size: isWeek ? "" : "check--sm", today: key === todayKey })}</td>`
    ).join("");

    const summary = isWeek
      ? `<div class="matrix__total-wrap">
           <div class="bar bar--thin"><div class="bar__fill bar__fill--sky" style="width:${pct(doneCount, 7)}%"></div></div>
           <strong class="${doneCount === 7 ? "is-good" : ""}">${doneCount}/7</strong>
         </div>`
      : `<strong class="${pct(doneCount, dates.length) >= 70 ? "is-good" : ""}">${pct(doneCount, dates.length)}%</strong><small>(${doneCount})</small>`;

    return `
      <tr>
        <td class="matrix__sticky">
          <div class="matrix__habit">
            <div style="min-width:0">
              <p class="matrix__name">${escapeHtml(habit.name)}</p>
              ${categoryBadge(habit.category)}
            </div>
            ${deleteButton(habit)}
          </div>
        </td>
        ${cells}
        <td class="matrix__total">${summary}</td>
      </tr>`;
  }).join("");

  const heading = isWeek
    ? `<h2 class="tracker__title">Weekly matrix (Mon–Sun)</h2><p class="tracker__hint">Tap any cell to toggle completion</p>`
    : `<h2 class="tracker__title">Monthly consistency grid</h2><p class="tracker__hint">Scroll sideways to see all ${dates.length} days</p>`;

  const legend = isWeek ? "" : `
    <div class="legend">
      <span><i class="legend__swatch legend__swatch--done"></i>Done</span>
      <span><i class="legend__swatch"></i>Open</span>
    </div>`;

  return `
    <div class="tracker__head"><div>${heading}</div>${legend}</div>
    <div class="table-wrap">
      <table class="matrix">
        <thead>
          <tr>
            <th class="matrix__label matrix__sticky">Activity</th>
            ${headers}
            <th class="matrix__label matrix__total">${isWeek ? "Week" : "Rate"}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

/* ---------- Render ---------- */
function render() {
  updateSummaryCards();
  updatePeriodHeader();

  const views = {
    daily: renderDailyView,
    weekly: () => renderMatrix(getWeekDates(state.referenceDate), "weekly"),
    monthly: () => renderMatrix(getMonthDates(state.referenceDate), "monthly"),
  };

  $("#tracker").innerHTML = state.habits.length ? views[state.activeTab]() : renderEmptyState();
  lucide.createIcons();
}

/* ---------- UI helpers ---------- */
function focusAddInput() {
  const input = $("#habitName");
  input.scrollIntoView({ behavior: "smooth", block: "center" });
  input.focus();
}

let toastTimer;
function showToast(message) {
  const toast = $("#toast");
  $("#toastText").textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

/** Native <dialog> gives focus trapping and Escape-to-close for free. */
function confirmDialog({ title, message, confirmText, confirmClass, onConfirm }) {
  const dialog = $("#modal");
  $("#modalTitle").textContent = title;
  $("#modalText").textContent = message;

  const confirmBtn = $("#modalConfirm");
  confirmBtn.textContent = confirmText;
  confirmBtn.className = `btn ${confirmClass}`;

  dialog.returnValue = "";
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "confirm") onConfirm();
  }, { once: true });
  dialog.showModal();
}

/* ---------- Event wiring ---------- */
const actions = {
  toggle: ({ id, date }) => toggleCompletion(id, date),
  delete: ({ id }) => deleteHabit(id),
  tab: ({ tab }) => switchTab(tab),
  prev: () => navigatePeriod(-1),
  next: () => navigatePeriod(1),
  today: () => { state.referenceDate = new Date(); render(); },
  export: exportData,
  reset: resetToDemo,
  "focus-add": focusAddInput,
};

function init() {
  $("#currentDate").textContent = formatDate(new Date(), { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  $("#habitCategory").innerHTML = CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join("");

  // One delegated listener replaces all inline onclick handlers.
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (target) actions[target.dataset.action]?.(target.dataset);
  });

  $("#addHabitForm").addEventListener("submit", (event) => {
    event.preventDefault();
    addHabit($("#habitName").value, $("#habitCategory").value);
    $("#habitName").value = "";
  });

  // Close the dialog when the backdrop is clicked.
  $("#modal").addEventListener("click", (event) => {
    if (event.target.id === "modal") event.target.close("cancel");
  });

  loadData();
  render();
}

document.addEventListener("DOMContentLoaded", init);
