"use strict";
const data = JSON.parse(document.getElementById("olist-data").textContent);
const number = new Intl.NumberFormat("ru-RU");
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("ru-RU", { month: "short", year: "numeric", timeZone: "UTC" });
const stateNames = {
  AC: "Акри", AL: "Алагоас", AM: "Амазонас", AP: "Амапа", BA: "Баия", CE: "Сеара",
  DF: "Федеральный округ", ES: "Эспириту-Санту", GO: "Гояс", MA: "Мараньян",
  MG: "Минас-Жерайс", MS: "Мату-Гросу-ду-Сул", MT: "Мату-Гросу", PA: "Пара",
  PB: "Параиба", PE: "Пернамбуку", PI: "Пиауи", PR: "Парана", RJ: "Рио-де-Жанейро",
  RN: "Риу-Гранди-ду-Норти", RO: "Рондония", RR: "Рорайма", RS: "Риу-Гранди-ду-Сул",
  SC: "Санта-Катарина", SE: "Сержипи", SP: "Сан-Паулу", TO: "Токантинс"
};
const severityLabels = ["В срок или раньше", "1–2 дня", "3–7 дней", "8+ дней"];
const months = Array.from({ length: 20 }, (_, index) => new Date(Date.UTC(2017, index)).toISOString().slice(0, 7));
const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] ?? 0), 0);
const count = value => value == null ? "—" : number.format(value);
const pct = value => value == null ? "—" : percent.format(value);
const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null;
const stateName = code => stateNames[code] ? stateNames[code] + " · " + code : code;
const segmentName = row => row.segment_type === "state" ? stateName(row.state) : row.segment.replaceAll("_", " ");
const make = (tag, className, label) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (label != null) element.textContent = label;
  return element;
};

const stateControl = $("state");
const stateOptions = data.segments.filter(row => row.segment_type === "state" && row.state)
  .map(row => row.state).sort((a, b) => stateName(a).localeCompare(stateName(b), "ru"));
for (const code of stateOptions) stateControl.append(new Option(stateName(code), code));

let reviewMode = "all";
let segmentMode = "state";
let expanded = false;
let currentMonths = [];
let activeIndex = null;
let plot = null;

function renderMetrics(rows) {
  const delivered = sum(rows, "delivered");
  const rated = sum(rows, "rated");
  const late = sum(rows, "late");
  const lateRated = sum(rows, "late_rated");
  const lateLow = sum(rows, "late_low");
  const onTimeRated = rated - lateRated;
  const onTimeLow = sum(rows, "low") - lateLow;
  text("delivered", count(delivered));
  text("delivered-note", count(rated) + " с оценкой");
  text("late-share", pct(ratio(late, delivered)));
  text("late-note", count(late) + " после обещанной даты");
  text("low-late", pct(ratio(lateLow, lateRated)));
  text("low-late-note", count(lateLow) + " из " + count(lateRated) + " оценённых");
  text("low-on-time", pct(ratio(onTimeLow, onTimeRated)));
  text("low-on-time-note", count(onTimeLow) + " из " + count(onTimeRated) + " оценённых");
}

function renderSeverity(sourceRows) {
  const ratedField = reviewMode === "after" ? "rated_after_delivery" : "rated";
  const lowField = reviewMode === "after" ? "low_after_delivery" : "low";
  const rows = severityLabels.map((label, index) => {
    const source = sourceRows.find(row => row.bucket_order === index);
    return { label, rated: source?.[ratedField] ?? 0, low: source?.[lowField] ?? 0 };
  });
  const lateRows = rows.slice(1);
  const lateRate = ratio(sum(lateRows, "low"), sum(lateRows, "rated"));
  const onTime = ratio(rows[0].low, rows[0].rated);
  const gap = onTime == null || lateRate == null ? null : 100 * (lateRate - onTime);
  text("gap", gap == null ? "—" : (gap > 0 ? "+" : "") + decimal.format(gap) + " п. п.");

  text("review-compare", "Оценки 1–2 при опоздании — " + pct(lateRate) + ", в срок — " + pct(onTime) + ".");
  $("bars").replaceChildren(...rows.map((row, index) => {
    const share = ratio(row.low, row.rated);
    const item = make("li");
    const heading = make("div", "bar-head");
    heading.append(make("span", null, row.label), make("strong", null, pct(share)));
    const track = make("div", "bar-track");
    track.setAttribute("aria-hidden", "true");
    const fill = make("div", index === 0 ? "bar-fill baseline" : "bar-fill");
    fill.style.width = (share == null ? 0 : share * 100) + "%";
    track.append(fill);
    const detail = row.rated ? count(row.low) + " из " + count(row.rated) + " оценённых" : "Нет оценок";
    item.append(heading, track, make("span", "bar-count", detail));
    return item;
  }));
}

function renderTrend(sourceRows) {
  const byMonth = new Map(sourceRows.map(row => [row.month, row]));
  currentMonths = months.map(value => {
    const source = byMonth.get(value);
    return {
      label: month.format(new Date(value + "-01")),
      late: ratio(source?.late, source?.delivered),
      low: ratio(source?.low, source?.rated)
    };
  });
  activeIndex = null;
  $("month-values").replaceChildren(...currentMonths.map(row => {
    const result = make("tr");
    const label = make("th", null, row.label);
    label.scope = "row";
    result.append(label, make("td", null, pct(row.late)), make("td", null, pct(row.low)));
    return result;
  }));
  renderSelection();
}

const canvas = $("chart");
function drawChart() {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  if (!width || !height || !currentMonths.length) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  const css = getComputedStyle(canvas);
  const lineColor = field => css.getPropertyValue(field).trim();
  const peaks = currentMonths.flatMap(row => [row.late, row.low]).filter(value => value != null);
  const peak = Math.max(0.16, ...peaks);
  const step = peak <= 0.2 ? 0.05 : peak <= 0.4 ? 0.1 : 0.2;
  const steps = Math.ceil(peak / step);
  const xStart = 41;
  const xEnd = width - 18;
  const yStart = 14;
  const yEnd = height - 25;
  const x = index => xStart + (xEnd - xStart) * index / (currentMonths.length - 1);
  const y = value => yEnd - (yEnd - yStart) * value / (steps * step);
  plot = { left: xStart, right: xEnd };
  context.font = '11px "Segoe UI", sans-serif';
  context.lineWidth = 1;
  context.textBaseline = "middle";
  context.textAlign = "right";
  context.fillStyle = lineColor("--axis");
  context.strokeStyle = lineColor("--grid");
  for (let tick = 0; tick <= steps; tick += 1) {
    const value = tick * step;
    const at = y(value);
    context.beginPath();
    context.moveTo(xStart, at);
    context.lineTo(xEnd, at);
    context.stroke();
    context.fillText(pct(value), xStart - 7, at);
  }
  context.textBaseline = "alphabetic";
  context.textAlign = "center";
  const stride = width < 420 ? 6 : width < 620 ? 4 : 3;
  for (let index = 0; index < currentMonths.length; index += stride) {
    const tickX = x(index);
    context.fillText(currentMonths[index].label.replace(" г.", ""), tickX, height - 6);
  }
  if (activeIndex != null) {
    context.strokeStyle = lineColor("--axis");
    context.beginPath();
    context.moveTo(x(activeIndex), yStart);
    context.lineTo(x(activeIndex), yEnd);
    context.stroke();
  }

  for (const [field, color, dash] of [["late", "--orange", []], ["low", "--teal", [5, 4]]]) {
    context.strokeStyle = context.fillStyle = lineColor(color);
    context.lineWidth = 2.1;
    context.lineJoin = "round";
    context.setLineDash(dash);
    context.beginPath();
    let previous = false;
    currentMonths.forEach((row, index) => {
      if (row[field] == null) {
        previous = false;
        return;
      }
      if (previous) context.lineTo(x(index), y(row[field]));
      else context.moveTo(x(index), y(row[field]));
      previous = true;
    });
    context.stroke();
    context.setLineDash([]);
    currentMonths.forEach((row, index) => {
      if (row[field] == null) return;
      context.beginPath();
      context.arc(x(index), y(row[field]), activeIndex === index ? 4 : 2.15, 0, Math.PI * 2);
      context.fill();
    });
  }
}

function renderSelection() {
  const selection = currentMonths[activeIndex];
  if (selection) {
    $("active-month").replaceChildren(
      make("strong", null, selection.label + " · "),
      document.createTextNode("Опоздали " + pct(selection.late) + " · Оценка 1–2 " + pct(selection.low))
    );
  } else {
    text("active-month", "Выберите точку, чтобы увидеть значения за месяц.");
  }
  drawChart();
}

function renderPriorities() {
  const state = stateControl.value;
  const mode = state !== "all" && segmentMode === "category" ? "state_category" : segmentMode;
  updateButtons("segment-options", mode);
  $("segment-options").querySelector('[data-value="category"]').disabled = state !== "all";
  $("category-note").hidden = mode === "state";
  const eligible = data.segments.filter(row => row.segment_type === mode
    && (state === "all" || row.state === state) && row.delivered >= 100 && row.late_rated >= 20)
    .sort((a, b) => b.late_low - a.late_low || b.delivered - a.delivered || a.segment.localeCompare(b.segment));
  const tableRows = (expanded ? eligible : eligible.slice(0, 8)).map(row => {
    const tr = make("tr");
    const name = make("td", null, segmentName(row));
    if (mode === "state" && state === "all") {
      const button = make("button", "row-button", segmentName(row));
      button.type = "button";
      button.addEventListener("click", () => {
        stateControl.value = row.state;
        refresh();
        stateControl.focus();
      });
      name.replaceChildren(button);
    }
    const impact = make("td");
    impact.append(make("strong", "impact", count(row.late_low)));
    tr.append(name, impact, make("td", null, count(row.delivered)),
      make("td", null, pct(ratio(row.late, row.delivered))), make("td", null, count(row.late_rated)),
      make("td", null, pct(ratio(row.late_low, row.late_rated))));
    return tr;
  });

  if (!tableRows.length) {
    const tr = make("tr");
    const td = make("td", "empty", "В этом разрезе ни один сегмент не проходит оба порога.");
    td.colSpan = 6;
    tr.append(td);
    tableRows.push(tr);
  }
  $("priority-rows").replaceChildren(...tableRows);
  $("more").hidden = eligible.length <= 8;
  text("more", expanded ? "Свернуть" : "Показать все сегменты (" + count(eligible.length) + ")");
}

function updateButtons(id, value) {
  for (const button of $(id).querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.value === value));
  }
}

function scopedSeverity() {
  const state = stateControl.value;
  return state === "all" ? data.severity : data.severity_by_state.filter(row => row.state === state);
}

function refresh() {
  expanded = false;
  const state = stateControl.value;
  const severityRows = scopedSeverity();
  const monthRows = state === "all" ? data.monthly : data.monthly_by_state.filter(row => row.state === state);
  renderMetrics(state === "all" ? [data.summary] : severityRows);
  renderSeverity(severityRows);
  renderTrend(monthRows);
  renderPriorities();
}

const summary = data.summary;
text("period", date.format(new Date(summary.first_purchase_date.slice(0, 10))) + " — "
  + date.format(new Date(summary.last_purchase_date.slice(0, 10))));

stateControl.addEventListener("change", refresh);
$("review-options").addEventListener("click", event => {
  const button = event.target.closest("button[data-value]");
  if (!button) return;
  reviewMode = button.dataset.value;
  updateButtons("review-options", reviewMode);
  renderSeverity(scopedSeverity());
});
$("segment-options").addEventListener("click", event => {
  const button = event.target.closest("button[data-value]");
  if (!button) return;
  segmentMode = button.dataset.value;
  expanded = false;
  renderPriorities();
});
$("more").addEventListener("click", () => {
  expanded = !expanded;
  renderPriorities();
});
function selectPointer(event) {
  if (!plot) return;
  const position = event.clientX - canvas.getBoundingClientRect().left;
  const fraction = (position - plot.left) / (plot.right - plot.left);
  const index = Math.max(0, Math.min(currentMonths.length - 1, Math.round(fraction * (currentMonths.length - 1))));
  if (index === activeIndex) return;
  activeIndex = index;
  renderSelection();
}
canvas.addEventListener("pointermove", selectPointer);
canvas.addEventListener("click", selectPointer);
canvas.addEventListener("pointerleave", () => {
  activeIndex = null;
  renderSelection();
});
canvas.addEventListener("keydown", event => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const movement = event.key === "ArrowLeft" ? -1 : 1;
  activeIndex = Math.max(0, Math.min(currentMonths.length - 1, (activeIndex ?? 0) + movement));
  renderSelection();
});
new ResizeObserver(drawChart).observe($("chart-region"));
function renderCase() {
  const rows = data.route_stages;
  const early = rows.find(row => !row.late);
  const late = rows.find(row => row.late);
  const ready = Boolean(early?.valid && late?.valid);
  $("no-route").hidden = ready;
  $("route-grid").hidden = !ready;
  if (!ready) return;

  const total = sum(rows, "delivered");
  const precise = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:2});
  const fmt = value => precise.format(value);
  text("coverage", "Среднее по заказам с корректными датами. В срок — " + count(early.valid)
    + ", с опозданием — " + count(late.valid) + ". Исключено из сравнения — " + count(total - sum(rows, "valid")) + ".");
  const fields = [["approval_days", "Покупка → подтверждение оплаты"],
    ["handoff_days", "Подтверждение → передача перевозчику"],
    ["transit_days", "Передача перевозчику → вручение"]];
  const max = Math.max(1, ...fields.flatMap(([key]) => [early[key], late[key]]));
  for (const [key, title] of fields) {
    const stage = make("div", "stage");
    stage.append(make("strong", null, title));
    for (const group of [early, late]) {
      const row = make("div", "stage-line");
      const bar = make("i");
      bar.style.width = (100 * group[key] / max) + "%";
      row.append(make("span", null, group.late ? "Опоздали" : "В срок"), bar, make("b", null, fmt(group[key])));
      stage.append(row);
    }
    $("stages").append(stage);
  }
  text("transit-summary", "Медиана времени в пути у опоздавших — " + fmt(late.transit_p50)
    + " дня, у доставленных в срок — " + fmt(early.transit_p50) + ".");
  text("promise", "От покупки до обещанной даты у опоздавших было в среднем "
    + fmt(late.promised_calendar_days) + " календарного дня, у остальных — " + fmt(early.promised_calendar_days) + ".");
  const current = 100 * late.delivered / total;
  text("base", "Опоздали " + count(late.delivered) + " из " + count(total) + " заказов (" + fmt(current) + " %). В расчёт входят все доставки текстиля по этому направлению.");
  const target = $("target");
  target.max = current.toFixed(2);
  target.value = Math.min(12, current).toFixed(2);
  text("current-rate", fmt(current) + " %");
  function estimate() {
    const remaining = Math.round(total * target.valueAsNumber / 100);
    text("target-rate", fmt(target.valueAsNumber) + " %");
    text("avoided", count(late.delivered - remaining));
    text("remaining", "Число опозданий по сценарию — " + count(remaining) + " из " + count(total) + " заказов.");
  }
  target.addEventListener("input", estimate);
  estimate();
}

// Месячные итоги суммируем до расчёта процентов. Для квартала нужны три месяца.
function quarterGroup(rows, group) {
  const part = rows.filter(row => row.product_group === group);
  const delivered = sum(part, "delivered");
  const late = sum(part, "late");
  return { delivered, late, rate: ratio(late, delivered) };
}

function quarterLine(label, rows) {
  const tr = make("tr");
  const title = make("th", null, label);
  title.scope = "row";
  tr.append(title);
  for (const group of ["textile", "other"]) {
    const totals = quarterGroup(rows, group);
    const cell = make("td");
    cell.append(make("strong", null, pct(totals.rate)),
      make("small", null, count(totals.late) + " из " + count(totals.delivered)));
    tr.append(cell);
  }
  return tr;
}

function selectQuarter(quarter) {
  updateButtons("quarter-chart", quarter.name);
  text("quarter-title", quarter.name + " · опоздания");
  const rows = quarter.months.map(key => {
    const label = new Date(key + "-01").toLocaleString("ru-RU", {month:"long", timeZone:"UTC"});
    return quarterLine(label, quarter.rows.filter(row => row.month === key));
  });
  $("quarter-months").replaceChildren(...rows);
  $("quarter-total").replaceChildren(quarterLine("Итого", quarter.rows));

  const textile = quarter.rows.filter(row => row.product_group === "textile");
  const checked = sum(textile, "pending_3d");
  const delayed = sum(textile, "late_pending_3d");
  text("queue", "На проверку попало бы " + count(checked) + " из " + count(sum(textile, "delivered"))
    + " заказов текстиля. С опозданием доставили " + count(delayed)
    + ", в срок — " + count(checked - delayed) + ".");
}

function renderQuarters() {
  const quarters = [];
  // Январь 2017 — июнь 2018. Июль и август не образуют полный квартал.
  const completeMonths = months.filter(key => key <= "2018-06");
  for (let start = 0; start < completeMonths.length; start += 3) {
    const keys = completeMonths.slice(start, start + 3);
    const rows = data.route_monthly.filter(row => keys.includes(row.month));
    const year = keys[0].slice(0, 4);
    const quarter = Math.ceil(Number(keys[0].slice(5)) / 3);
    const name = quarter + " кв. " + year;
    const textile = quarterGroup(rows, "textile");
    const other = quarterGroup(rows, "other");
    quarters.push({name, months:keys, rows, textile, other});
  }
  const scale = Math.max(0.01, ...quarters.map(q => Math.max(q.textile.rate, q.other.rate)));
  for (const q of quarters) {
    const button = make("button", "quarter-row");
    button.type = "button";
    button.dataset.value = q.name;
    button.setAttribute("aria-label", q.name + ". Текстиль " + pct(q.textile.rate)
      + ", остальные категории " + pct(q.other.rate));
    const bars = make("span", "quarter-bars");
    for (const group of [q.textile, q.other]) {
      const bar = make("i");
      bar.style.width = 100 * group.rate / scale + "%";
      bars.append(bar, make("b", null, pct(group.rate)));
    }
    button.append(make("strong", null, q.name), bars);
    button.addEventListener("click", () => selectQuarter(q));
    $("quarter-chart").append(button);
  }
  // Открываем квартал с наибольшим числом опозданий текстиля.
  const peak = quarters.reduce((best, q) => q.textile.late > best.textile.late ? q : best);
  selectQuarter(peak);
}

const fullPeriod = $("period").textContent;
function showPage() {
  const titles = {
    "#overview": "Доставка и оценки покупателей",
    "#quarters": "Опоздания на направлении SP → RJ",
    "#route": "Доставка из Сан-Паулу в Рио‑де‑Жанейро"
  };
  const page = titles[location.hash] ? location.hash : "#overview";
  $("overview-panel").hidden = page !== "#overview";
  $("quarters-panel").hidden = page !== "#quarters";
  $("case-panel").hidden = page !== "#route";
  $("state-control").hidden = page !== "#overview";
  text("page-title", titles[page]);
  text("period", page === "#quarters" ? "Январь 2017 — июнь 2018" : fullPeriod);
  for (const link of document.querySelectorAll(".tabs a")) {
    if (link.hash === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (page === "#overview") refresh();
}
renderCase();
renderQuarters();
window.addEventListener("hashchange", showPage);
showPage();
