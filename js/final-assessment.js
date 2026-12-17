/* =====================================================================
   final-assessment.js — Final Clinical Assessment (final-assessment.html)
   - loads one authorized referral with its encoded diagnostic results
   - recomputes the XAI contributions from the saved initial assessment
   - presents the preliminary AI estimate without modifying it
   - gates the final assessment on encoded results + a current doctor review
   - saves findings/recommendations and renders a printable report
   ===================================================================== */

initPage("final");

const FINAL_ROLES = ["Physician", "Administrator"];
const TRIAGE_LABELS = {
  immediate: "Immediate emergency",
  urgent: "Urgent attention",
  routine: "Routine follow-up",
};

let currentUser = null;
let canFinalize = false;
let referral = null;
let finalRecord = null;
let computed = null;
let explanationState = null; // { text, model, source }
let explanationLoading = false;
let saving = false;

/* ------------------------------- helpers -------------------------------- */
function localNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function todayIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function toLocalInput(value) {
  if (!value) return localNow();
  const d = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return localNow();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtDate(value) {
  if (!value) return "—";
  const d = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
}

function fmtEncounter(value) {
  if (!value) return "—";
  const d = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function apiGet(url) {
  try {
    const res = await fetch(url, { credentials: "same-origin" });
    let data = {};
    try { data = await res.json(); } catch (e) { /* ignore non-JSON */ }
    return data;
  } catch (e) {
    return {};
  }
}

async function apiPost(url, body) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* ignore non-JSON */ }
    return data;
  } catch (e) {
    return {};
  }
}

function showAlert(message, type = "error") {
  const el = $("#page-alert");
  if (!el) return;
  el.className = `page-alert ${type}`;
  el.innerHTML = `${icon(type === "error" ? "alert-triangle" : "shield-alert", 16)} <span>${esc(message)}</span>`;
  el.hidden = false;
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function clearAlert() {
  const el = $("#page-alert");
  if (el) el.hidden = true;
}

function classMeta(key) {
  return CLASS_META[key] || { label: key || "—", short: key || "—", tone: "caution" };
}

function triageLabel(value) {
  if (!value) return "—";
  return TRIAGE_LABELS[value] || String(value);
}

function patientDob() {
  return (
    (referral && referral.dateOfBirth) ||
    (referral && referral.snapshot && referral.snapshot.input && referral.snapshot.input.dateOfBirth) ||
    ""
  );
}

function patientAge() {
  const dob = patientDob();
  const fromDob = dob ? ageFromDob(dob) : null;
  if (fromDob != null) return fromDob;
  return referral && referral.age != null ? referral.age : null;
}

function snapshotInput() {
  return (referral && referral.snapshot && referral.snapshot.input) || {};
}

function snapshotAssessment() {
  return (referral && referral.snapshot && referral.snapshot.assessment) || {};
}

function counts() {
  return (referral && referral.counts) || summarizeRequests((referral && referral.requests) || []);
}

function userDisplayName() {
  return (currentUser && (currentUser.full_name || currentUser.name)) || "Clinician";
}

function preliminary() {
  const a = snapshotAssessment();
  const meta = classMeta(a.classification);
  return {
    classification: a.classification || null,
    meta,
    risk: typeof a.riskScore === "number" ? a.riskScore : computed ? computed.riskScore : null,
    confidence: typeof a.confidence === "number" ? a.confidence : computed ? computed.confidence : null,
    triage: a.triage || (computed && computed.triage ? computed.triage.level : null),
    label: "Initial AI prediction — preliminary",
  };
}

/* ------------------------------ engine input ----------------------------- */
function normalizeInput(raw) {
  const base = {
    patientId: "",
    fullName: "",
    dateOfBirth: "",
    age: 45,
    sex: "Female",
    encounterAt: "",
    initialSystolic: 120,
    initialDiastolic: 80,
    systolic: 120,
    diastolic: 80,
    heartRate: 76,
    respiratoryRate: 16,
    spo2: 98,
    temperature: 36.6,
    symptoms: { ...noSymptoms },
    history: { ...noHistory },
    labs: { creatinine: null, glucose: null, cholesterol: null, egfr: null, potassium: null, sodium: null, acr: null },
  };
  const input = Object.assign({}, base, raw || {});
  input.symptoms = Object.assign({ ...noSymptoms }, (raw && raw.symptoms) || {});
  input.history = normalizeHistory(raw && raw.history);
  input.historyDetails = normalizeHistoryDetails(raw && raw.historyDetails);
  input.labs = Object.assign({ ...base.labs }, (raw && raw.labs) || {});

  ["initialSystolic", "initialDiastolic", "systolic", "diastolic", "heartRate", "respiratoryRate", "spo2", "temperature", "age"].forEach((key) => {
    const value = input[key];
    input[key] = value === null || value === undefined || value === "" ? base[key] : Number(value);
    if (!Number.isFinite(input[key])) input[key] = base[key];
  });

  if (!input.systolic) input.systolic = input.initialSystolic;
  if (!input.initialSystolic) input.initialSystolic = input.systolic;
  if (!input.diastolic) input.diastolic = input.initialDiastolic;
  if (!input.initialDiastolic) input.initialDiastolic = input.diastolic;

  if (input.dateOfBirth) {
    const age = ageFromDob(input.dateOfBirth);
    if (age != null) input.age = age;
  }
  return input;
}

function runEngine(input) {
  try {
    return assess(input);
  } catch (e) {
    return null;
  }
}

function sortedFactors() {
  if (computed && Array.isArray(computed.contributions) && computed.contributions.length) {
    return computed.contributions
      .slice()
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
      .slice(0, 8)
      .map((c) => ({
        label: c.label,
        display: c.display || "",
        value: Number(c.value) || 0,
        effect: c.value >= 0 ? "increases risk" : "decreases risk",
        strength: Math.abs(c.value) >= 1 ? "strong" : Math.abs(c.value) >= 0.4 ? "moderate" : "mild",
      }));
  }
  const stored = finalRecord && finalRecord.finalJson && finalRecord.finalJson.ai && finalRecord.finalJson.ai.topFactors;
  if (Array.isArray(stored) && stored.length) {
    return stored.map((f) => ({
      label: f.label || "",
      display: "",
      value: 0,
      effect: f.effect || "",
      strength: f.strength || "",
    }));
  }
  return [];
}

function xaiSummaryText() {
  const factors = sortedFactors();
  if (!factors.length) return "No explainability factors were recorded.";
  return factors
    .map((f) => `${f.label} (${f.effect || "contributes"}, ${f.strength || "mild"})`)
    .join("; ");
}

/* ------------------------------- results -------------------------------- */
function resultPairs(request) {
  const json = (request.result && request.result.resultJson) || {};
  const fields = resultFieldsFor(request.testCode);
  const pairs = [];
  fields.forEach((f) => {
    const value = json[f.key];
    if (value === undefined || value === null || value === "") return;
    pairs.push({
      label: f.label,
      value: String(value),
      unit: f.unit || "",
      ref: f.ref || "",
      extra: false,
    });
  });
  const known = new Set(fields.map((f) => f.key));
  Object.keys(json).forEach((key) => {
    if (known.has(key) || json[key] === "" || json[key] === null) return;
    pairs.push({
      label: key.replace(/_/g, " "),
      value: String(json[key]),
      unit: "",
      ref: "",
      extra: true,
    });
  });
  return pairs;
}

function resultSummaryHtml(request) {
  if (request.status === "cancelled" || request.status === "not_applicable") {
    const label = request.status === "cancelled" ? "Cancelled — test not performed" : "Not applicable — not clinically indicated";
    return `
      <div class="result-value" style="border-left-color:var(--caution);background:color-mix(in oklab,var(--caution) 7%,transparent)">
        <p class="bold">${esc(label)}</p>
        <p class="small">${esc(request.cancelReason || "No reason recorded.")}</p>
        <p class="xs muted">${request.cancelledByName ? `Authorized by ${esc(request.cancelledByName)}` : ""}${request.cancelledAt ? ` · ${esc(fmtEncounter(request.cancelledAt))}` : ""}</p>
      </div>`;
  }
  if (!request.result) {
    return `<p class="muted small">No actual result has been encoded for this test.</p>`;
  }
  const pairs = resultPairs(request);
  const rows = pairs
    .map((p) => `<dt>${esc(p.label)}</dt><dd><strong>${esc(p.value)}</strong>${p.unit ? ` <span class="muted">${esc(p.unit)}</span>` : ""}${p.ref ? ` <span class="muted xs">(ref ${esc(p.ref)})</span>` : ""}</dd>`)
    .join("");
  const attachment = request.result.attachmentPath
    ? `<div class="attachment">${icon("folder-open", 14)} <a class="text-primary" href="api/download_attachment.php?requestId=${encodeURIComponent(request.id)}&inline=1" target="_blank" rel="noopener">${esc(request.result.attachmentName || "View attached report")}</a></div>`
    : "";
  return `
    <div class="result-value">
      <dl>${rows || `<dt>Encoded</dt><dd>Report attached</dd>`}</dl>
      <div class="attachment">
        ${icon("timer", 14)} Test date <strong>${esc(fmtDate(request.result.testDate))}</strong>
        · Encoded by <strong>${esc(request.result.encodedByName || "—")}</strong>
      </div>
      ${attachment}
    </div>`;
}

function resultLinesForAI() {
  return ((referral && referral.requests) || [])
    .map((q) => {
      if (q.status === "cancelled") return `${q.testName}: cancelled by physician authorization.`;
      if (q.status === "not_applicable") return `${q.testName}: marked not applicable by physician authorization.`;
      if (!q.result) return "";
      const pairs = resultPairs(q).filter((p) => !p.extra);
      const values = pairs.map((p) => `${p.label} ${p.value}${p.unit ? " " + p.unit : ""}`).join(", ");
      return `${q.testName} (${fmtDate(q.result.testDate)}): ${values || "report attached"}.`;
    })
    .filter(Boolean);
}

/* ------------------------------ report render --------------------------- */
function gateState() {
  const c = counts();
  const authorized = !!referral.authorizedAt;
  const resolved = c.requested > 0 && c.pending === 0;
  const reviewed = !!referral.reviewValid;
  const savedFinal = !!referral.final && !referral.finalStale;
  return {
    c,
    authorized,
    resolved,
    reviewed,
    savedFinal,
    ready: authorized && resolved && reviewed && canFinalize,
  };
}

function gateItem(ok, label, blocked) {
  const cls = ok ? "gate-ok" : blocked ? "gate-block" : "gate-wait";
  const iconName = ok ? "check" : blocked ? "alert-triangle" : "timer";
  return `<div class="gate-item"><span class="${cls}">${icon(iconName, 15)}</span><span>${esc(label)}</span></div>`;
}

function renderGate() {
  const host = $("#gate-host");
  if (!host) return;
  const st = gateState();
  host.innerHTML = `
    <section class="card" style="margin-bottom:1.25rem">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <h2 class="card-title">Final assessment gates</h2>
          <p class="muted xs">The final assessment is available only after the referral is authorized, every test is resolved, and a current doctor review is signed.</p>
        </div>
        <span class="badge tone-${referral.status === "Assessment Completed" ? "safe" : statusTone(referral.status)}"><span class="dot bg-tone"></span> ${esc(referral.status || "—")}</span>
      </header>
      <div class="fu-body">
        <div class="gate-list">
          ${gateItem(st.authorized, st.authorized ? "Referral authorized by a physician" : "Referral awaiting physician authorization", !st.authorized)}
          ${gateItem(st.resolved, st.resolved ? "All requested tests completed or authorized as cancelled / not applicable" : `${st.c.pending} requested test${st.c.pending === 1 ? "" : "s"} still pending`, !st.resolved)}
          ${gateItem(st.reviewed, st.reviewed ? "Current doctor review signed" : "Doctor review pending or made stale by a result edit", !st.reviewed)}
          ${gateItem(!!referral.final && !referral.finalStale, referral.final ? (referral.finalStale ? "Final assessment needs re-review" : "Final assessment saved") : "Final assessment not yet completed", false)}
        </div>
        <div class="btn-row diag-actions">
          <a class="btn btn-outline" href="followup.html?id=${encodeURIComponent(referral.id)}">${icon("activity", 16)} Open follow-up</a>
          <a class="btn btn-ghost" href="diagnostics.html?assessment=${encodeURIComponent(referral.assessmentId)}">${icon("folder-open", 16)} View referral</a>
        </div>
        ${canFinalize ? "" : `<p class="page-alert info" style="margin:1rem 0 0">${icon("shield-alert", 16)} <span>Only a Physician or Administrator can complete the final clinical assessment.</span></p>`}
      </div>
    </section>`;
}

function patientCard() {
  const input = snapshotInput();
  const dob = patientDob();
  const age = patientAge();
  return `
    <section class="card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <p class="eyebrow text-primary">Patient information</p>
          <h2 class="card-title">${esc(referral.patientName || "Unregistered patient")}</h2>
          <p class="muted xs mono">${esc(referral.patientId || "—")} · Referral ${esc(referral.id)}</p>
        </div>
        <span class="badge tone-${statusTone(referral.status)}"><span class="dot bg-tone"></span> ${esc(referral.status)}</span>
      </header>
      <div class="fu-body">
        <div class="info-grid">
          <div class="info-cell"><span class="eyebrow">Patient ID</span><strong class="mono">${esc(referral.patientId || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Full name</span><strong>${esc(referral.patientName || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Date of birth</span><strong>${dob ? esc(fmtDate(dob)) : "Not recorded"}</strong></div>
          <div class="info-cell"><span class="eyebrow">Computed age</span><strong>${age != null ? age + " years old" : "—"}</strong></div>
          <div class="info-cell"><span class="eyebrow">Sex</span><strong>${esc(referral.sex || input.sex || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Initial visit</span><strong>${esc(fmtEncounter(referral.encounterAt))}</strong></div>
          <div class="info-cell"><span class="eyebrow">Referral date</span><strong>${esc(fmtEncounter(referral.referralDate))}</strong></div>
          <div class="info-cell"><span class="eyebrow">Referring doctor</span><strong>${esc(referral.referringDoctor || "—")}</strong></div>
        </div>
      </div>
    </section>`;
}

function initialAssessmentCard() {
  const input = snapshotInput();
  const symptoms = (typeof SYMPTOM_DEFS !== "undefined" ? SYMPTOM_DEFS : [])
    .filter((d) => input.symptoms && input.symptoms[d.key])
    .map((d) => d.label);
  const history = typeof historySummaryLines === "function"
    ? historySummaryLines(input)
    : (typeof HISTORY_DEFS !== "undefined" ? HISTORY_DEFS : [])
        .filter((d) => input.history && input.history[d.key])
        .map((d) => d.label);
  const initialBp = `${input.initialSystolic ?? input.systolic ?? "—"}/${input.initialDiastolic ?? input.diastolic ?? "—"}`;
  const repeatBp = input.systolic != null && input.diastolic != null ? `${input.systolic}/${input.diastolic}` : "—";
  return `
    <section class="card">
      <header class="card-head card-head-col">
        <h2 class="card-title">Initial assessment summary</h2>
        <p class="muted xs">Recorded at the first clinical encounter, before diagnostic testing.</p>
      </header>
      <div class="fu-body">
        <div class="info-grid">
          <div class="info-cell"><span class="eyebrow">Initial BP</span><strong class="mono">${esc(initialBp)} mmHg</strong></div>
          <div class="info-cell"><span class="eyebrow">Repeat BP</span><strong class="mono">${esc(repeatBp)} mmHg</strong></div>
          <div class="info-cell"><span class="eyebrow">Heart rate</span><strong class="mono">${input.heartRate ?? "—"} bpm</strong></div>
          <div class="info-cell"><span class="eyebrow">Respiratory rate</span><strong class="mono">${input.respiratoryRate ?? "—"} /min</strong></div>
          <div class="info-cell"><span class="eyebrow">Oxygen saturation</span><strong class="mono">${input.spo2 ?? "—"}%</strong></div>
          <div class="info-cell"><span class="eyebrow">Temperature</span><strong class="mono">${input.temperature ?? "—"} °C</strong></div>
          <div class="info-cell"><span class="eyebrow">Clinician</span><strong>${esc(input.clinician || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Encounter</span><strong>${esc(fmtEncounter(input.encounterAt || referral.encounterAt))}</strong></div>
        </div>
        <div class="chip-lines">
          <p><span class="eyebrow">Presenting symptoms</span> <span>${symptoms.length ? symptoms.map(esc).join(", ") : "None reported"}</span></p>
          <p><span class="eyebrow">Medical history / risk factors</span> <span>${history.length ? history.map(esc).join(", ") : "None reported"}</span></p>
        </div>
        <p class="small" style="margin-top:.75rem"><span class="eyebrow">Reason for referral</span><br/>${esc(referral.reason || "—")}</p>
      </div>
    </section>`;
}

function factorRowsHtml() {
  const factors = sortedFactors();
  if (!factors.length) {
    return `<p class="muted small">Explainability factors are not available for this record.</p>`;
  }
  const max = Math.max(0.25, ...factors.map((f) => Math.abs(f.value)));
  return factors
    .map((f) => {
      const width = f.value === 0 ? 0 : Math.max(4, Math.round((Math.abs(f.value) / max) * 100));
      const neg = f.value < 0;
      const valueText = f.value === 0 ? "" : `${f.value > 0 ? "+" : ""}${f.value.toFixed(2)}`;
      return `
        <div class="factor-row" title="${esc(f.effect || "contributes")}">
          <span>${esc(f.label)}${f.display ? ` <span class="muted xs mono">${esc(f.display)}</span>` : ""}${valueText ? ` <span class="muted xs mono">${esc(valueText)}</span>` : ""}</span>
          <div class="factor-bar ${neg ? "neg" : ""}"><span style="width:${width}%"></span></div>
        </div>`;
    })
    .join("");
}

function aiCard() {
  const p = preliminary();
  const risk = p.risk != null ? `${Math.round(p.risk * 100)}%` : "—";
  const confidence = p.confidence != null ? `${Math.round(p.confidence * 100)}%` : "—";
  return `
    <section class="card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <h2 class="card-title">${icon("cpu", 16)} Preliminary AI estimate</h2>
          <p class="muted xs">The original model output is preserved. Diagnostic results do not modify it.</p>
        </div>
        <span class="badge tone-${p.meta.tone}">${esc(p.meta.label)}</span>
      </header>
      <div class="fu-body">
        <div class="info-grid">
          <div class="info-cell"><span class="eyebrow">AI classification</span><strong>${esc(p.meta.label)}</strong></div>
          <div class="info-cell"><span class="eyebrow">Estimated episode risk</span><strong class="mono">${esc(risk)}</strong></div>
          <div class="info-cell"><span class="eyebrow">Model confidence</span><strong class="mono">${esc(confidence)}</strong></div>
          <div class="info-cell"><span class="eyebrow">Triage</span><strong>${esc(triageLabel(p.triage))}</strong></div>
        </div>
        <div class="ai-note">
          ${icon("cpu", 14)}
          <span><strong>Preliminary decision support.</strong> This classification, risk estimate, and triage were produced by the initial AI assessment. They are not changed by the diagnostic results and do not automatically establish or rule out heart disease.</span>
        </div>
        <div class="final-section">
          <h3 class="card-title-sm">Explainability — strongest contributing factors</h3>
          <p class="muted xs">Recomputed from the saved initial assessment inputs using the same explainable model (SHAP-style contributions).</p>
          <div class="final-list" style="margin-top:.5rem">${factorRowsHtml()}</div>
        </div>
      </div>
    </section>`;
}

function resultsCard() {
  const requests = (referral && referral.requests) || [];
  const c = counts();
  return `
    <section class="card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <h2 class="card-title">Encoded diagnostic results</h2>
          <p class="muted xs">${c.completed} of ${c.requested} requested tests completed, cancelled, or marked not applicable.</p>
        </div>
        <span class="selected-count">${c.percent}% resolved</span>
      </header>
      <div class="fu-body">
        ${requests.length
          ? `<div class="stack-sm">${requests.map((q) => `
              <article class="request-card">
                <header class="request-head">
                  <div>
                    <p class="eyebrow">${esc(q.testCategory)}</p>
                    <h4 class="card-title-sm">${esc(q.testName)}</h4>
                    <div class="request-meta"><span>Requested ${esc(fmtDate(q.requestedAt))}</span></div>
                  </div>
                  ${q.status === "cancelled" ? `<span class="badge tone-caution">Cancelled</span>` : q.status === "not_applicable" ? `<span class="badge tone-caution">Not applicable</span>` : q.result ? `<span class="badge tone-safe">Result encoded</span>` : `<span class="badge tone-crisis">Pending</span>`}
                </header>
                <div class="request-body">
                  ${q.clinicalNote ? `<p class="small"><span class="eyebrow">Clinical reason</span><br/>${esc(q.clinicalNote)}</p>` : ""}
                  ${resultSummaryHtml(q)}
                </div>
              </article>`).join("")}</div>`
          : `<p class="muted small">No diagnostic tests are attached to this referral.</p>`}
      </div>
    </section>`;
}

function savedFinalCard() {
  if (!finalRecord) return "";
  const stale = !!referral.finalStale || !referral.reviewValid;
  return `
    <section class="card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <h2 class="card-title">${icon("clipboard-check", 16)} Final clinical assessment</h2>
          <p class="muted xs">Signed by ${esc(finalRecord.reviewedByName || "—")} · ${esc(fmtEncounter(finalRecord.finalDate))}</p>
        </div>
        ${stale ? `<span class="badge tone-crisis">Needs re-review</span>` : `<span class="badge tone-safe">Current</span>`}
      </header>
      <div class="fu-body">
        ${stale ? `<p class="page-alert" style="margin-bottom:.75rem">${icon("alert-triangle", 16)} <span>A result changed after this final assessment was signed. A fresh doctor review and an updated final assessment are required.</span></p>` : ""}
        <div class="final-section">
          <h3 class="card-title-sm">Updated clinical findings</h3>
          <p class="small" style="white-space:pre-wrap">${esc(finalRecord.clinicalFindings || "—")}</p>
        </div>
        <div class="final-section">
          <h3 class="card-title-sm">Clinical recommendations</h3>
          <p class="small" style="white-space:pre-wrap">${esc(finalRecord.recommendations || "—")}</p>
        </div>
        <div class="final-section">
          <h3 class="card-title-sm">Reviewer</h3>
          <div class="final-list">
            <div class="final-row"><span class="k">Physician</span><span class="v">${esc(finalRecord.reviewedByName || "—")}</span></div>
            <div class="final-row"><span class="k">Date</span><span class="v">${esc(fmtEncounter(finalRecord.finalDate))}</span></div>
          </div>
        </div>
      </div>
    </section>`;
}

function renderReport() {
  const host = $("#report-host");
  if (!host) return;
  host.innerHTML = `
    ${patientCard()}
    ${initialAssessmentCard()}
    ${aiCard()}
    <div id="explanation-host"></div>
    ${resultsCard()}
    ${savedFinalCard()}`;
}

/* ---------------------------- AI explanation ---------------------------- */
function buildAIPayload() {
  const input = snapshotInput();
  const p = preliminary();
  return {
    // No patient name, ID, or free-text identifiers are sent.
    focus: "final",
    classification: p.meta.label,
    blood_pressure: `${input.systolic ?? input.initialSystolic ?? "—"}/${input.diastolic ?? input.initialDiastolic ?? "—"} mmHg`,
    heart_rate: `${input.heartRate ?? "—"} bpm`,
    risk_percent: p.risk != null ? Math.round(p.risk * 100) : undefined,
    confidence_percent: p.confidence != null ? Math.round(p.confidence * 100) : undefined,
    triage: triageLabel(p.triage),
    guideline: "2017 ACC/AHA hypertension guideline",
    top_factors: sortedFactors().slice(0, 6).map((f) => ({
      factor: f.label,
      effect: f.effect,
      strength: f.strength,
    })),
    diagnostic_summary: resultLinesForAI(),
    red_flags: (computed && computed.redFlags ? computed.redFlags : []).slice(0, 6),
    history_factors: typeof historySummaryLines === "function" ? historySummaryLines(input) : [],
  };
}

function fallbackExplanationText() {
  const p = preliminary();
  const c = counts();
  const factors = sortedFactors().slice(0, 3).map((f) => f.label).join(", ");
  const risk = p.risk != null ? Math.round(p.risk * 100) : "—";
  return [
    `The initial encounter was classified as ${p.meta.label} with an estimated ${risk}% risk and ${triageLabel(p.triage)} triage, described here as a preliminary AI estimate.`,
    `The strongest contributing factors were ${factors || "not available in this record"}.`,
    `${c.completed} of ${c.requested} requested diagnostic tests have been completed, cancelled, or marked not applicable; the encoded results add supporting clinical information.`,
    "The results do not automatically establish or rule out any heart disease.",
    "Decision support only - final clinical judgment rests with the attending clinician.",
  ].join(" ");
}

function explanationSourceLabel() {
  if (!explanationState) return "";
  if (explanationState.source === "ai") return `Local model ${explanationState.model || "Ollama"} · grounded on the initial assessment and encoded results`;
  if (explanationState.source === "saved") return "Narrative saved with the final clinical assessment";
  return "Rule-based fallback · local AI service is not running";
}

function renderExplanation() {
  const host = $("#explanation-host");
  if (!host) return;

  if (explanationLoading) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head card-head-col">
          <h2 class="card-title">${icon("sparkles", 16)} AI final narrative</h2>
          <p class="muted xs">Generating a plain-language explanation with the local model. This can take up to a minute on CPU.</p>
        </header>
      </section>`;
    return;
  }

  if (!explanationState) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head card-head-col">
          <h2 class="card-title">${icon("sparkles", 16)} AI final narrative</h2>
          <p class="muted xs">A grounded narrative can summarise the preliminary AI estimate and the encoded results for the final assessment.</p>
        </header>
        <div class="fu-body">
          <button type="button" class="btn btn-outline" id="generate-explanation">${icon("sparkles", 16)} Generate explanation</button>
        </div>
      </section>`;
    const btn = $("#generate-explanation");
    if (btn) btn.addEventListener("click", () => generateExplanation());
    return;
  }

  host.innerHTML = `
    <section class="card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <h2 class="card-title">${icon("sparkles", 16)} AI final narrative</h2>
          <p class="muted xs">${esc(explanationSourceLabel())}</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="regenerate-explanation">${icon("sparkles", 14)} Regenerate</button>
      </header>
      <div class="fu-body">
        <p class="small" style="white-space:pre-wrap">${esc(explanationState.text)}</p>
        <p class="muted xs">The model only rephrases the supplied findings. It never changes the classification, risk, or triage, and it does not issue treatment orders.</p>
      </div>
    </section>`;
  const btn = $("#regenerate-explanation");
  if (btn) btn.addEventListener("click", () => {
    explanationState = null;
    generateExplanation();
  });
}

async function generateExplanation() {
  if (!referral || explanationLoading) return;
  explanationLoading = true;
  renderExplanation();
  try {
    const res = await fetch("api/ai_explain.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(buildAIPayload()),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok || !data.explanation) {
      throw new Error((data && data.message) || "AI service unavailable");
    }
    explanationState = { text: data.explanation, model: data.model || "Ollama", source: "ai" };
  } catch (e) {
    explanationState = { text: fallbackExplanationText(), model: "", source: "fallback" };
  }
  explanationLoading = false;
  renderExplanation();
}

/* ------------------------------ final form ------------------------------ */
function renderForm() {
  const host = $("#form-host");
  if (!host) return;

  if (!canFinalize) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head card-head-col">
          <h2 class="card-title">Final assessment</h2>
          <p class="muted xs">This action is restricted.</p>
        </header>
        <div class="fu-body">
          <p class="page-alert info">${icon("shield-alert", 16)} <span>Only a Physician or Administrator can complete and sign the final clinical assessment.</span></p>
        </div>
      </section>`;
    return;
  }

  const st = gateState();
  if (!st.ready) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head card-head-col">
          <h2 class="card-title">Final assessment locked</h2>
          <p class="muted xs">Complete the gates below before this assessment can be signed.</p>
        </header>
        <div class="fu-body">
          <div class="gate-list">
            ${gateItem(st.authorized, st.authorized ? "Referral authorized" : "Referral waiting for authorization", !st.authorized)}
            ${gateItem(st.resolved, st.resolved ? "All tests resolved" : `${st.c.pending} test${st.c.pending === 1 ? "" : "s"} still pending`, !st.resolved)}
            ${gateItem(st.reviewed, st.reviewed ? "Current doctor review signed" : "Doctor review pending or stale", !st.reviewed)}
          </div>
          <div class="btn-row diag-actions">
            <a class="btn btn-outline" href="followup.html?id=${encodeURIComponent(referral.id)}">${icon("activity", 16)} Continue in follow-up</a>
          </div>
        </div>
      </section>`;
    return;
  }

  const saved = finalRecord;
  const heading = saved ? "Update final assessment" : "Complete final assessment";
  const buttonLabel = saved ? "Update final assessment" : "Save final assessment";
  host.innerHTML = `
    <section class="card">
      <header class="card-head card-head-col">
        <h2 class="card-title">${esc(heading)}</h2>
        <p class="muted xs">Document your updated clinical findings and recommendations. The preliminary AI output is shown for context and is not rewritten.</p>
      </header>
      <div class="fu-body">
        <form id="final-form" class="stack-sm">
          <label class="field">
            <span class="field-label">Updated clinical findings <span class="hint">required</span></span>
            <textarea class="input textarea" id="final-findings" rows="5" placeholder="Integrate the initial presentation, the encoded diagnostic results, and your clinical examination.">${esc((saved && saved.clinicalFindings) || "")}</textarea>
          </label>
          <label class="field">
            <span class="field-label">Clinical recommendations <span class="hint">required</span></span>
            <textarea class="input textarea" id="final-recommendations" rows="5" placeholder="Document the plan, follow-up interval, and any further referrals or monitoring.">${esc((saved && saved.recommendations) || "")}</textarea>
          </label>
          <div class="grid-2">
            <label class="field">
              <span class="field-label">Reviewing physician</span>
              <input class="input" type="text" readonly value="${esc(userDisplayName())}" />
            </label>
            <label class="field">
              <span class="field-label">Date of final assessment</span>
              <input class="input mono" type="datetime-local" id="final-date" max="${localNow()}" value="${esc(toLocalInput(saved && saved.finalDate))}" />
            </label>
          </div>
          <div class="btn-row final-actions">
            <button type="submit" class="btn btn-primary" id="save-final">${icon("save", 16)} ${esc(buttonLabel)}</button>
            <button type="button" class="btn btn-outline" id="preview-final">${icon("printer", 16)} Preview</button>
            <button type="button" class="btn btn-outline" id="print-final">${icon("printer", 16)} Print / PDF</button>
          </div>
          <p class="muted xs">The initial AI prediction remains preliminary. Diagnostic results provide supporting information and do not automatically establish or rule out disease. Your clinical judgement is authoritative.</p>
        </form>
      </div>
    </section>`;

  $("#final-form").addEventListener("submit", (event) => {
    event.preventDefault();
    saveFinal();
  });
  $("#preview-final").addEventListener("click", openPreview);
  $("#print-final").addEventListener("click", printDocument);
}

/* ------------------------------- saving --------------------------------- */
function currentFinalValues() {
  const saved = finalRecord;
  const findingsEl = $("#final-findings");
  const recsEl = $("#final-recommendations");
  const dateEl = $("#final-date");
  return {
    clinicalFindings: findingsEl ? findingsEl.value : (saved && saved.clinicalFindings) || "",
    recommendations: recsEl ? recsEl.value : (saved && saved.recommendations) || "",
    finalDate: dateEl ? dateEl.value : toLocalInput(saved && saved.finalDate),
    reviewer: saved && !findingsEl ? saved.reviewedByName || userDisplayName() : userDisplayName(),
  };
}

async function saveFinal() {
  if (saving || !referral) return;
  const values = currentFinalValues();
  if ((values.clinicalFindings || "").trim().length < 10) {
    showAlert("Enter the updated clinical findings (at least 10 characters).");
    return;
  }
  if ((values.recommendations || "").trim().length < 10) {
    showAlert("Enter the clinical recommendations (at least 10 characters).");
    return;
  }
  clearAlert();

  const p = preliminary();
  const ai = {
    preliminaryLabel: `${p.meta.label} — preliminary`,
    xaiSummary: xaiSummaryText(),
    topFactors: sortedFactors().map((f) => ({ label: f.label, effect: f.effect, strength: f.strength })),
  };
  if (explanationState && explanationState.text) ai.explanation = explanationState.text;

  saving = true;
  const btn = $("#save-final");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${icon("timer", 16)} Saving…`;
  }

  const data = await apiPost("api/final_assessments.php", {
    referralId: referral.id,
    clinicalFindings: values.clinicalFindings,
    recommendations: values.recommendations,
    finalDate: values.finalDate,
    ai,
  });

  saving = false;
  if (!data.ok) {
    showAlert(data.message || "Could not save the final assessment.");
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `${icon("save", 16)} Save final assessment`;
    }
    return;
  }

  toast(finalRecord ? "Final clinical assessment updated" : "Final clinical assessment completed", {
    type: "success",
    description: "The doctor-reviewed findings and recommendations are now part of the patient record.",
  });
  await reloadData();
}

async function reloadData() {
  const detail = await apiGet(`api/diagnostics.php?view=detail&id=${encodeURIComponent(referral.id)}`);
  if (detail.ok && detail.referral) referral = detail.referral;
  const finalData = await apiGet(`api/final_assessments.php?referralId=${encodeURIComponent(referral.id)}`);
  finalRecord = finalData.ok ? finalData.final : null;
  computed = runEngine(normalizeInput(snapshotInput()));
  renderAll();
}

function renderAll() {
  clearAlert();
  renderGate();
  renderReport();
  renderForm();
  renderExplanation();
}

/* --------------------------- printable document ------------------------- */
function buildDocumentHtml() {
  const values = currentFinalValues();
  const p = preliminary();
  const input = snapshotInput();
  const dob = patientDob();
  const age = patientAge();
  const factors = sortedFactors();
  const requests = (referral && referral.requests) || [];
  const risk = p.risk != null ? `${Math.round(p.risk * 100)}%` : "—";
  const confidence = p.confidence != null ? `${Math.round(p.confidence * 100)}%` : "—";

  const symptoms = (typeof SYMPTOM_DEFS !== "undefined" ? SYMPTOM_DEFS : [])
    .filter((d) => input.symptoms && input.symptoms[d.key])
    .map((d) => d.label);
  const history = typeof historySummaryLines === "function"
    ? historySummaryLines(input)
    : (typeof HISTORY_DEFS !== "undefined" ? HISTORY_DEFS : [])
        .filter((d) => input.history && input.history[d.key])
        .map((d) => d.label);
  const bp = `${input.systolic ?? input.initialSystolic ?? "—"}/${input.diastolic ?? input.initialDiastolic ?? "—"}`;

  const testRows = requests
    .map((q) => {
      let result = "Pending";
      if (q.status === "cancelled" || q.status === "not_applicable") {
        result = `${q.status === "cancelled" ? "Cancelled" : "Not applicable"} — ${q.cancelReason || "documented"}`;
      } else if (q.result) {
        const pairs = resultPairs(q);
        result = pairs.length ? pairs.map((x) => `${x.label}: ${x.value}${x.unit ? " " + x.unit : ""}`).join("; ") : "Report attached";
        result += ` (${fmtDate(q.result.testDate)} · ${q.result.encodedByName || "encoded"})`;
      }
      return `<tr><td><strong>${esc(q.testName)}</strong><div class="small muted">${esc(q.testCategory)}</div></td><td>${esc(result)}</td></tr>`;
    })
    .join("") || `<tr><td colspan="2" class="muted">No diagnostic tests were attached.</td></tr>`;

  const factorRows = factors.length
    ? factors.map((f) => `<li><strong>${esc(f.label)}</strong> — ${esc(f.effect || "contributes")} (${esc(f.strength || "mild")})${f.display ? ` · ${esc(f.display)}` : ""}</li>`).join("")
    : `<li class="muted">No explainability factors recorded.</li>`;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Final Clinical Assessment — ${esc(referral.patientId || "")}</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; background:#f4f7fb; color:#0b2239; font-family: Manrope, Arial, Helvetica, sans-serif; font-size:12px; line-height:1.5; }
  .doc { max-width:820px; margin:18px auto; background:#fff; padding:34px 38px; box-shadow:0 8px 30px rgba(4,32,58,.12); }
  .head { display:flex; align-items:flex-start; gap:16px; border-bottom:3px solid #00a7b8; padding-bottom:14px; }
  .head img { width:62px; height:62px; object-fit:contain; }
  .brand h1 { margin:0; font-size:21px; letter-spacing:-.02em; }
  .brand p { margin:3px 0 0; color:#55708a; font-size:11px; }
  .head-meta { margin-left:auto; text-align:right; font-size:10.5px; color:#55708a; }
  .head-meta strong { display:block; color:#0b2239; font-size:12px; }
  h2 { text-align:center; font-size:15px; letter-spacing:.16em; text-transform:uppercase; margin:20px 0 16px; color:#054a63; }
  h3 { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:#054a63; margin:16px 0 6px; }
  .grid { width:100%; border-collapse:collapse; margin-bottom:8px; }
  .grid td { width:50%; padding:4px 8px; vertical-align:top; }
  .grid .k { display:block; font-size:9px; text-transform:uppercase; letter-spacing:.08em; color:#6c8297; font-weight:700; }
  .grid .v { font-weight:600; }
  .band { background:#eef8fa; border:1px solid #bfe5ea; border-left:4px solid #00a7b8; padding:9px 12px; border-radius:4px; margin:10px 0; }
  .band .k { font-size:9px; text-transform:uppercase; letter-spacing:.08em; color:#527183; font-weight:700; }
  .two-col { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  .ai { border:1px dashed #9ec9d2; padding:10px 12px; margin:10px 0; background:#fbfeff; }
  .ai strong { color:#054a63; }
  .tests { width:100%; border-collapse:collapse; margin-top:6px; }
  .tests th, .tests td { border:1px solid #d3e0ea; padding:7px 8px; text-align:left; vertical-align:top; }
  .tests th { background:#f1f6fa; font-size:9px; text-transform:uppercase; letter-spacing:.06em; color:#527183; }
  ul { margin:4px 0; padding-left:18px; }
  li { margin:2px 0; }
  p { margin:4px 0; }
  .pre { white-space:pre-wrap; }
  .small { font-size:10.5px; }
  .muted { color:#70859a; }
  .sign { width:100%; border-collapse:collapse; margin-top:26px; }
  .sign td { width:50%; padding:0 12px; vertical-align:bottom; }
  .sign-label { font-size:9px; text-transform:uppercase; letter-spacing:.08em; color:#6c8297; font-weight:700; }
  .sign-line { min-height:26px; border-bottom:1px solid #9fb1c1; padding-top:16px; font-weight:600; }
  .foot { margin-top:20px; border-top:1px solid #dbe5ee; padding-top:10px; font-size:9.5px; color:#6c8297; text-align:center; }
  @media print { body { background:#fff; } .doc { margin:0; box-shadow:none; max-width:none; } }
</style></head>
<body>
  <div class="doc">
    <div class="head">
      <img src="logo-transparent.png" alt="OSMun-XAI" />
      <div class="brand">
        <h1>OSMun-XAI Hospital</h1>
        <p>Hypertension Diagnostic Support · Clinical Management Unit</p>
      </div>
      <div class="head-meta">
        <strong>Final Clinical Assessment</strong>
        Referral no. ${esc(referral.id)}<br/>
        Date: ${esc(fmtDate(values.finalDate))}
      </div>
    </div>

    <h2>Final Clinical Assessment Report</h2>

    <table class="grid">
      <tr>
        <td><span class="k">Patient name</span><span class="v">${esc(referral.patientName || "—")}</span></td>
        <td><span class="k">Patient ID</span><span class="v">${esc(referral.patientId || "—")}</span></td>
      </tr>
      <tr>
        <td><span class="k">Date of birth</span><span class="v">${dob ? esc(fmtDate(dob)) : "Not recorded"}</span></td>
        <td><span class="k">Computed age</span><span class="v">${age != null ? age + " years old" : "—"}</span></td>
      </tr>
      <tr>
        <td><span class="k">Sex</span><span class="v">${esc(referral.sex || "—")}</span></td>
        <td><span class="k">Initial assessment reference</span><span class="v">${esc(referral.assessmentId)}</span></td>
      </tr>
      <tr>
        <td><span class="k">Initial visit</span><span class="v">${esc(fmtEncounter(referral.encounterAt))}</span></td>
        <td><span class="k">Blood pressure</span><span class="v">${esc(bp)} mmHg</span></td>
      </tr>
    </table>

    <div class="two-col">
      <div class="band"><div class="k">Presenting symptoms</div><div>${symptoms.length ? esc(symptoms.join(", ")) : "None reported"}</div></div>
      <div class="band"><div class="k">Medical history / risk factors</div><div>${history.length ? esc(history.join(", ")) : "None reported"}</div></div>
    </div>

    <h3>Preliminary AI estimate (unchanged)</h3>
    <div class="ai">
      <strong>${esc(p.meta.label)}</strong> · estimated episode risk ${esc(risk)} · confidence ${esc(confidence)} · triage ${esc(triageLabel(p.triage))}.<br/>
      <span class="muted">This is the original decision-support estimate from the initial assessment. It was not modified by the diagnostic results.</span>
    </div>

    <h3>Explainability — strongest contributing factors</h3>
    <ul>${factorRows}</ul>

    <h3>Encoded diagnostic results</h3>
    <table class="tests">
      <thead><tr><th>Requested examination</th><th>Encoded result / status</th></tr></thead>
      <tbody>${testRows}</tbody>
    </table>

    <h3>Updated clinical findings</h3>
    <p class="pre">${esc(values.clinicalFindings || "—")}</p>

    <h3>Clinical recommendations</h3>
    <p class="pre">${esc(values.recommendations || "—")}</p>

    ${explanationState && explanationState.text ? `<h3>Documentation narrative</h3><p class="pre small">${esc(explanationState.text)}</p>` : ""}

    <p class="small muted" style="margin-top:12px">Diagnostic tests provide supporting clinical information. They do not automatically establish or rule out any heart disease. The preliminary AI estimate remains decision support only; the final clinical judgement is the reviewing physician's.</p>

    <table class="sign">
      <tr>
        <td>
          <div class="sign-label">Reviewing physician</div>
          <div class="sign-line">${esc(values.reviewer || userDisplayName())}</div>
        </td>
        <td>
          <div class="sign-label">Date of final assessment</div>
          <div class="sign-line">${esc(fmtEncounter(values.finalDate))}</div>
        </td>
      </tr>
    </table>

    <div class="foot">
      OSMun-XAI · Explainable AI Diagnostic Support System for Hypertensive Episode Detection<br/>
      Generated from the initial assessment, authorized referral, encoded diagnostic results, and doctor-reviewed findings.
    </div>
  </div>
</body></html>`;
}

function openPreview() {
  if (!referral) return;
  const dialog = $("#preview-dialog");
  const frame = $("#preview-frame");
  if (!dialog || !frame) return;
  frame.srcdoc = buildDocumentHtml();
  const sub = $("#preview-subtitle");
  if (sub) sub.textContent = finalRecord ? "Saved final assessment · print or save as PDF" : "Draft preview · not yet saved";
  dialog.showModal();
}

function printDocument() {
  const dialog = $("#preview-dialog");
  if (!dialog) return;
  if (!dialog.open) openPreview();
  const frame = $("#preview-frame");
  if (!frame) return;
  // srcdoc is parsed asynchronously, so allow it a moment before printing.
  window.setTimeout(() => {
    if (!frame.contentWindow) return;
    frame.contentWindow.focus();
    frame.contentWindow.print();
  }, 250);
}

function downloadPdf() {
  printDocument();
  toast("Use “Save as PDF” in the print dialog", {
    type: "info",
    description: "The final assessment is formatted as a print-ready document.",
  });
}

/* -------------------------------- events -------------------------------- */
function bindStaticEvents() {
  const followup = $("#btn-followup");
  if (followup) followup.innerHTML = `${icon("activity", 16)} Follow-up Checkups`;

  const close = $("#preview-close");
  if (close) close.innerHTML = icon("x", 16);
  const printBtn = $("#preview-print");
  if (printBtn) printBtn.innerHTML = `${icon("printer", 16)} Print`;
  const downloadBtn = $("#preview-download");
  if (downloadBtn) downloadBtn.innerHTML = `${icon("download", 16)} Download PDF`;

  if (close) close.addEventListener("click", () => $("#preview-dialog").close());
  const dialog = $("#preview-dialog");
  if (dialog) dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  if (printBtn) printBtn.addEventListener("click", printDocument);
  if (downloadBtn) downloadBtn.addEventListener("click", downloadPdf);
}

/* -------------------------------- boot ---------------------------------- */
function showFatal(message) {
  const loading = $("#loading-card");
  if (loading) loading.hidden = true;
  showAlert(message);
}

async function boot() {
  bindStaticEvents();

  const params = new URLSearchParams(window.location.search);
  const referralId = (params.get("id") || "").trim();
  if (!referralId) {
    showFatal("No referral was selected. Open this page from a follow-up checkup.");
    return;
  }

  let session = await apiGet("api/auth_session.php");
  if (!session || !session.user) {
    // Static deployments (for example Vercel) cannot execute the PHP
    // session endpoint. Fall back to the browser's prototype session.
    const localUser = typeof authGetSession === "function" ? authGetSession() : null;
    session = localUser ? { user: localUser } : null;
  }
  if (!session || !session.user) {
    window.location.replace("login.html");
    return;
  }
  currentUser = session.user;
  canFinalize = FINAL_ROLES.includes(currentUser.role);

  const detail = await apiGet(`api/diagnostics.php?view=detail&id=${encodeURIComponent(referralId)}`);
  if (!detail.ok || !detail.referral) {
    showFatal(detail.message || "Could not load this referral.");
    return;
  }
  referral = detail.referral;

  const finalData = await apiGet(`api/final_assessments.php?referralId=${encodeURIComponent(referralId)}`);
  finalRecord = finalData.ok ? finalData.final : null;

  computed = runEngine(normalizeInput(snapshotInput()));

  const storedAi = finalRecord && finalRecord.finalJson && finalRecord.finalJson.ai;
  if (storedAi && storedAi.explanation) {
    explanationState = { text: storedAi.explanation, source: "saved", model: "" };
  }

  const loading = $("#loading-card");
  if (loading) loading.hidden = true;
  const content = $("#final-content");
  if (content) content.hidden = false;

  const followup = $("#btn-followup");
  if (followup) followup.href = `followup.html?id=${encodeURIComponent(referral.id)}`;

  renderAll();

  if (!explanationState) generateExplanation();
}

boot();
