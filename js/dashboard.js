/* =====================================================================
   dashboard.js — the Dashboard page (dashboard.html)
   Everything here is calculated from state.records (the saved assessments).
   The charts are drawn by hand with plain HTML/SVG — no chart library needed.
   ===================================================================== */

initPage("dashboard");

const TRIAGE_META = {
  immediate: { label: "Immediate emergency", tone: "crisis" },
  urgent: { label: "Urgent attention", tone: "urgent" },
  routine: { label: "Routine follow-up", tone: "safe" },
};

$("#btn-trends").innerHTML = `${icon("trending-up", 16)} BP trends`;
$("#btn-new").innerHTML = `${icon("activity", 16)} New assessment`;
$("#queue-title").innerHTML = `${icon("alert-triangle", 16, "text-crisis")} High-priority queue`;
$("#recent-title").innerHTML = `${icon("users", 16, "text-primary")} Recent activity`;

/* ---------- work out the numbers ---------- */
function computeStats() {
  const records = state.records;
  const total = records.length;
  const sum = (fn) => records.reduce((s, r) => s + fn(r), 0);
  const avg = (fn) => (total ? sum(fn) / total : 0);

  const patients = new Set(records.map((r) => r.input.patientId || r.input.fullName)).size;

  const triage = { immediate: 0, urgent: 0, routine: 0 };
  const byClass = {};
  Object.keys(CLASS_META).forEach((k) => (byClass[k] = 0));
  records.forEach((r) => {
    triage[r.triage] += 1;
    byClass[r.classification] += 1;
  });

  const classData = Object.keys(CLASS_META)
    .sort((a, b) => CLASS_META[a].order - CLASS_META[b].order)
    .map((k) => ({ key: k, name: CLASS_META[k].short, count: byClass[k], tone: CLASS_META[k].tone }));

  const triageData = Object.keys(TRIAGE_META)
    .map((k) => ({ key: k, name: TRIAGE_META[k].label, value: triage[k], tone: TRIAGE_META[k].tone }))
    .filter((d) => d.value > 0);

  const queue = [...records]
    .filter((r) => r.triage !== "routine")
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 6);

  const recent = [...records].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1)).slice(0, 6);

  return {
    total,
    patients,
    triage,
    classData,
    triageData,
    queue,
    recent,
    avgRisk: avg((r) => r.riskScore),
    avgConfidence: avg((r) => r.confidence),
    avgSbp: avg((r) => r.input.systolic),
    avgDbp: avg((r) => r.input.diastolic),
  };
}

/* ---------- the 4 number cards ---------- */
function renderKpis(s) {
  const kpis = [
    { label: "Assessments logged", value: String(s.total), hint: `${s.patients} unique patients`, icon: "clipboard-list", tone: "safe" },
    { label: "Immediate + urgent", value: String(s.triage.immediate + s.triage.urgent), hint: `${s.triage.immediate} immediate emergency`, icon: "alert-triangle", tone: "crisis" },
    { label: "Mean episode risk", value: `${pct(s.avgRisk)}%`, hint: `Mean confidence ${pct(s.avgConfidence)}%`, icon: "gauge", tone: "urgent" },
    { label: "Mean blood pressure", value: `${Math.round(s.avgSbp)}/${Math.round(s.avgDbp)}`, hint: "mmHg across all encounters", icon: "heart-pulse", tone: "caution" },
  ];

  $("#kpis").innerHTML = kpis
    .map(
      (k) => `
      <div class="card kpi tone-${k.tone}">
        <span class="kpi-icon bg-tone-soft text-tone">${icon(k.icon, 20)}</span>
        <div class="kpi-text">
          <p class="eyebrow">${k.label}</p>
          <p class="kpi-value mono">${k.value}</p>
          <p class="muted xs ellipsis">${k.hint}</p>
        </div>
      </div>`,
    )
    .join("");
}

/* ---------- bar chart: how many encounters in each BP class ---------- */
function renderClassChart(s) {
  const max = Math.max(1, ...s.classData.map((d) => d.count));
  $("#class-chart").innerHTML = `
    <div class="vbars">
      ${s.classData
        .map(
          (d, idx) => `
        <div class="vbar-col" data-idx="${idx}">
          <span class="vbar-count mono">${d.count}</span>
          <div class="vbar-area">
            <div class="vbar tone-${d.tone} bg-tone" style="height:${(d.count / max) * 100}%;min-height:${d.count ? 2 : 0}px"></div>
          </div>
          <span class="vbar-label">${esc(d.name)}</span>
        </div>`,
        )
        .join("")}
    </div>`;

  const chart = $("#class-chart");
  chart.onmousemove = (e) => {
    const col = e.target.closest(".vbar-col");
    if (!col) return hideTip();
    const d = s.classData[Number(col.dataset.idx)];
    showTip(`<p class="tip-title">${esc(d.name)}</p><p class="tip-muted">Encounters: <strong>${d.count}</strong></p>`, e);
  };
  chart.onmouseleave = hideTip;
}

/* ---------- donut chart: triage mix ---------- */
function renderTriageChart(s) {
  const box = $("#triage-chart");
  if (!s.triageData.length) {
    box.innerHTML = `<p class="muted small">No assessments yet.</p>`;
    return;
  }

  const total = s.triageData.reduce((a, d) => a + d.value, 0);
  const r = 71; // middle radius of the ring
  const C = 2 * Math.PI * r; // full circle length
  const gap = s.triageData.length > 1 ? 4 : 0;
  let offset = 0;

  const arcs = s.triageData
    .map((d, idx) => {
      const len = (d.value / total) * C;
      const arc = `<circle class="donut-arc" data-idx="${idx}" cx="100" cy="100" r="${r}" fill="none"
        stroke="var(--${d.tone})" stroke-width="34"
        stroke-dasharray="${Math.max(0, len - gap)} ${C - Math.max(0, len - gap)}"
        stroke-dashoffset="${-offset}" transform="rotate(-90 100 100)" />`;
      offset += len;
      return arc;
    })
    .join("");

  const legend = s.triageData
    .map(
      (d) => `<li><span class="swatch" style="background:var(--${d.tone})"></span>${esc(d.name)} <strong class="mono">${d.value}</strong></li>`,
    )
    .join("");

  box.innerHTML = `
    <div class="donut-wrap">
      <svg viewBox="0 0 200 200" class="donut">
        ${arcs}
        <text x="100" y="98" text-anchor="middle" class="donut-total mono">${total}</text>
        <text x="100" y="116" text-anchor="middle" class="donut-sub">assessments</text>
      </svg>
      <ul class="donut-legend">${legend}</ul>
    </div>`;

  box.onmousemove = (e) => {
    const arc = e.target.closest(".donut-arc");
    if (!arc) return hideTip();
    const d = s.triageData[Number(arc.dataset.idx)];
    showTip(`<p class="tip-title">${esc(d.name)}</p><p class="tip-muted">Assessments: <strong>${d.value}</strong></p>`, e);
  };
  box.onmouseleave = hideTip;
}

/* ---------- the two lists ---------- */
function renderQueue(s) {
  const box = $("#queue");
  if (!s.queue.length) {
    box.innerHTML = `<p class="muted small">No urgent or emergent cases in the log.</p>`;
    return;
  }
  box.innerHTML = s.queue
    .map((r) => {
      const meta = CLASS_META[r.classification];
      return `
        <button type="button" class="list-row list-row-btn tone-${meta.tone}" data-id="${esc(r.id)}">
          <div class="list-main">
            <p class="list-name">${esc(r.input.fullName || "Unregistered")}</p>
            <p class="list-sub mono">${esc(r.input.patientId || "—")} · ${esc(formatEncounter(r.input.encounterAt))}</p>
          </div>
          <span class="mono bold small">${r.input.systolic}/${r.input.diastolic}</span>
          <span class="badge tone-${meta.tone}">${meta.short}</span>
          <span class="mono bold small text-tone">${pct(r.riskScore)}%</span>
        </button>`;
    })
    .join("");
}

function renderRecent(s) {
  const box = $("#recent");
  if (!s.recent.length) {
    box.innerHTML = `<p class="muted small">Nothing logged yet.</p>`;
    return;
  }
  box.innerHTML = s.recent
    .map((r) => {
      const meta = CLASS_META[r.classification];
      return `
        <div class="list-row tone-${meta.tone}">
          <span class="list-stripe bg-tone"></span>
          <div class="list-main">
            <p class="list-name">${esc(r.input.fullName || "Unregistered")}</p>
            <p class="list-sub mono">${esc(r.clinician)} · ${esc(formatEncounter(r.savedAt))}</p>
          </div>
          <span class="badge tone-${meta.tone}">${meta.short}</span>
          <span class="mono xs muted">${pct(r.confidence)}% conf.</span>
        </div>`;
    })
    .join("");
}

// click on a queue row -> open that patient in the Assessment page
$("#queue").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-id]");
  if (!btn) return;
  const record = state.records.find((r) => r.id === btn.dataset.id);
  if (!record) return;
  loadRecord(record);
  queueToast(`Loaded ${record.input.fullName || record.input.patientId}`, { type: "success" });
  window.location.href = pageUrl("index.html");
});

/* ---------- start ---------- */
function renderDashboard() {
  const stats = computeStats();
  renderKpis(stats);
  renderClassChart(stats);
  renderTriageChart(stats);
  renderQueue(stats);
  renderRecent(stats);
}
renderDashboard();
window.refreshDashboardView = renderDashboard;
