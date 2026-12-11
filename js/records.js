/* =====================================================================
   records.js — the Records page (records.html)
   - patient list + blood-pressure trend line chart (drawn as SVG)
   - searchable / filterable assessment log
   ===================================================================== */

initPage("records");

let query = "";
let filter = "all";
let selectedPatient = state.input.patientId || "";

$("#search-icon").innerHTML = icon("search", 16);
$("#filter").innerHTML =
  `<option value="all">All classifications</option>` +
  Object.keys(CLASS_META)
    .map((k) => `<option value="${k}">${esc(CLASS_META[k].label)}</option>`)
    .join("");

/* ---------- data helpers ---------- */
function getPatients() {
  const map = new Map();
  for (const r of state.records) {
    const key = r.input.patientId || "UNREG";
    const cur = map.get(key);
    if (cur) cur.count++;
    else map.set(key, { id: key, name: r.input.fullName || "Unregistered", count: 1 });
  }
  return Array.from(map.values());
}

function getActivePatient(patients) {
  return patients.find((p) => p.id === selectedPatient) || patients[0];
}

function getSeries(patient) {
  return state.records
    .filter((r) => (r.input.patientId || "UNREG") === (patient && patient.id))
    .sort((a, b) => (a.input.encounterAt < b.input.encounterAt ? -1 : 1))
    .map((r) => ({
      date: formatDate(r.input.encounterAt),
      systolic: r.input.systolic,
      diastolic: r.input.diastolic,
      cls: CLASS_META[r.classification].short,
    }));
}

/* ---------- the 4 small stat boxes ---------- */
function renderStats(patients) {
  const records = state.records;
  const crisisCount = records.filter((r) => r.classification === "urgency" || r.classification === "emergency").length;
  const avgRisk = records.length ? records.reduce((s, r) => s + r.riskScore, 0) / records.length : 0;

  const boxes = [
    ["Assessments logged", String(records.length), ""],
    ["Unique patients", String(patients.length), ""],
    ["Crisis-range episodes", String(crisisCount), "text-crisis"],
    ["Mean episode risk", `${pct(avgRisk)}%`, ""],
  ];

  $("#stats").innerHTML = boxes
    .map(
      ([label, value, cls]) =>
        `<div class="card stat-box"><p class="eyebrow">${label}</p><p class="stat-box-val mono tabular ${cls}">${value}</p></div>`,
    )
    .join("");
}

/* ---------- left list of patients ---------- */
function renderPatients(patients, active) {
  $("#patient-list").innerHTML = patients
    .map(
      (p) => `
      <li>
        <button type="button" class="patient-btn ${active && active.id === p.id ? "active" : ""}" data-patient="${esc(p.id)}">
          <span>
            <span class="patient-name">${esc(p.name)}</span>
            <span class="patient-id mono">${esc(p.id)}</span>
          </span>
          <span class="visits mono">${p.count} visits</span>
        </button>
      </li>`,
    )
    .join("");
}

/* ---------- BP trend line chart ---------- */
function renderLineChart(series) {
  const box = $("#line-chart");
  const W = Math.max(300, box.clientWidth - 16); // minus the box's left/right padding
  const H = 340;
  const m = { top: 14, right: 28, bottom: 34, left: 44 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;
  const yMin = 50;
  const yMax = 220;
  const y = (v) => m.top + (1 - (v - yMin) / (yMax - yMin)) * plotH;
  const n = series.length;
  const band = plotW / Math.max(n, 1);
  const x = (i) => m.left + (i + 0.5) * band;

  if (!n) {
    box.innerHTML = `<p class="muted small chart-empty">No visits recorded for this patient.</p>`;
    return;
  }

  // horizontal grid lines + y-axis numbers
  let svg = "";
  for (let v = 60; v <= 220; v += 20) {
    svg += `<line x1="${m.left}" x2="${W - m.right}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--border)" />`;
    svg += `<text x="${m.left - 8}" y="${y(v) + 4}" text-anchor="end" class="axis-text mono">${v}</text>`;
  }

  // guideline threshold lines
  const refs = [
    { v: 180, label: "Crisis 180", tone: "crisis", dash: "4 4", above: true },
    { v: 140, label: "Stage 2 · 140", tone: "urgent", dash: "4 4", above: true },
    { v: 130, label: "Stage 1 · 130", tone: "caution", dash: "4 4", above: true },
    { v: 90, label: "DBP 90", tone: "urgent", dash: "2 4", above: false },
    { v: 80, label: "DBP 80", tone: "caution", dash: "2 4", above: false },
  ];
  refs.forEach((r) => {
    svg += `<line x1="${m.left}" x2="${W - m.right}" y1="${y(r.v)}" y2="${y(r.v)}" style="stroke:var(--${r.tone})" stroke-dasharray="${r.dash}" />`;
    svg += `<text x="${W - m.right - 4}" y="${y(r.v) + (r.above ? -4 : 12)}" text-anchor="end" class="ref-text" style="fill:var(--${r.tone})">${r.label}</text>`;
  });

  // x-axis dates (skip some if there are many visits)
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 90)))); // avoid overlapping dates
  series.forEach((p, i) => {
    if (i % every === 0)
      svg += `<text x="${x(i)}" y="${H - 12}" text-anchor="middle" class="axis-text">${esc(p.date)}</text>`;
  });

  // the two lines and their dots
  const line = (key, color) => {
    const pts = series.map((p, i) => `${x(i)},${y(p[key])}`).join(" ");
    let out = n > 1 ? `<polyline points="${pts}" fill="none" style="stroke:${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />` : "";
    series.forEach((p, i) => {
      out += `<circle cx="${x(i)}" cy="${y(p[key])}" r="4.5" style="stroke:${color};fill:var(--card)" stroke-width="2" pointer-events="none" />`;
    });
    return out;
  };
  svg += line("systolic", "var(--primary)");
  svg += line("diastolic", "var(--chart-5)");

  // hover zones (one invisible column per visit) - drawn last so they sit on top
  series.forEach((p, i) => {
    svg += `<rect class="hover-zone" data-idx="${i}" x="${x(i) - band / 2}" y="${m.top}" width="${band}" height="${plotH}" />`;
  });

  box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Blood pressure trend">${svg}</svg>`;

  box.onmousemove = (e) => {
    const zone = e.target.closest(".hover-zone");
    if (!zone) return hideTip();
    const p = series[Number(zone.dataset.idx)];
    showTip(
      `<p class="tip-title">${esc(p.date)}</p>
       <p class="tip-muted">${esc(p.cls)}</p>
       <p class="tip-row"><span class="swatch" style="background:var(--primary)"></span> Systolic <strong class="mono">${p.systolic} mmHg</strong></p>
       <p class="tip-row"><span class="swatch" style="background:var(--chart-5)"></span> Diastolic <strong class="mono">${p.diastolic} mmHg</strong></p>`,
      e,
    );
  };
  box.onmouseleave = hideTip;
}

/* ---------- the searchable table ---------- */
function renderLog() {
  const q = query.trim().toLowerCase();
  const rows = state.records.filter((r) => {
    const matchQ = !q || r.input.fullName.toLowerCase().includes(q) || r.input.patientId.toLowerCase().includes(q);
    const matchF = filter === "all" || r.classification === filter;
    return matchQ && matchF;
  });

  $("#log-count").textContent = `${rows.length} of ${state.records.length} entries`;

  if (!rows.length) {
    $("#log-body").innerHTML = `<tr><td colspan="7" class="empty-row">No assessments match the current search.</td></tr>`;
    return;
  }

  $("#log-body").innerHTML = rows
    .map((r) => {
      const meta = CLASS_META[r.classification];
      return `
      <tr class="tone-${meta.tone}">
        <td class="mono xs nowrap">${esc(formatEncounter(r.input.encounterAt))}</td>
        <td>
          <span class="cell-name">${esc(r.input.fullName || "Unregistered")}</span>
          <span class="cell-sub mono">${esc(r.input.patientId || "—")} · ${r.input.age}${esc(r.input.sex[0])}</span>
        </td>
        <td class="mono bold tabular text-tone">${r.input.systolic}/${r.input.diastolic}</td>
        <td><span class="badge tone-${meta.tone}">${meta.short}</span></td>
        <td class="mono tabular">${pct(r.riskScore)}%</td>
        <td class="xs muted">${esc(r.clinician)}${r.source === "user" ? `<span class="saved-tag">saved</span>` : ""}</td>
        <td class="right nowrap">
          <button type="button" class="btn btn-ghost btn-sm" data-open="${esc(r.id)}">${icon("folder-open", 16)} Open</button>
          ${r.source === "user" ? `<button type="button" class="btn btn-ghost btn-sm text-crisis" data-delete="${esc(r.id)}" aria-label="Delete record">${icon("trash", 16)}</button>` : ""}
        </td>
      </tr>`;
    })
    .join("");
}

/* ---------- draw everything ---------- */
function renderAll() {
  const patients = getPatients();
  const active = getActivePatient(patients);
  renderStats(patients);
  renderPatients(patients, active);
  $("#trend-title").textContent = `Blood pressure trend — ${active ? active.name : "—"}`;
  renderLineChart(getSeries(active));
  renderLog();
}
window.refreshRecordsView = renderAll;

/* ---------- events ---------- */
$("#search").addEventListener("input", (e) => {
  query = e.target.value;
  renderLog();
});

$("#filter").addEventListener("change", (e) => {
  filter = e.target.value;
  renderLog();
});

$("#patient-list").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-patient]");
  if (!btn) return;
  selectedPatient = btn.dataset.patient;
  renderAll();
});

$("#log-body").addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open]");
  const delBtn = e.target.closest("[data-delete]");

  if (openBtn) {
    const record = state.records.find((r) => r.id === openBtn.dataset.open);
    if (!record) return;
    loadRecord(record);
    queueToast("Record loaded into assessment", { type: "success" });
    window.location.href = pageUrl("index.html");
  }

  if (delBtn) {
    deleteRecord(delBtn.dataset.delete);
    renderAll();
  }
});

// redraw the chart when the window size changes
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const active = getActivePatient(getPatients());
    renderLineChart(getSeries(active));
  }, 150);
});

renderAll();
