/* =====================================================================
   assessment.js — the Assessment page (index.html)

   How it works:
   1. buildForm()       draws the form ONE time.
   2. Every time you type/click, we update state.input and call renderResults().
   3. renderResults()   runs assess() and re-draws the four result panels.
   ===================================================================== */

initPage("assessment");

/* ---------- vital signs: label, limits, and the colour flag rules ---------- */
const VITALS = [
  { key: "initialSystolic", label: "Initial Systolic BP", unit: "mmHg", min: 60, max: 260, step: 1,
    flag: (v) => (v > 180 ? "crisis" : v >= 130 ? "caution" : "safe") },
  { key: "initialDiastolic", label: "Initial Diastolic BP", unit: "mmHg", min: 30, max: 160, step: 1,
    flag: (v) => (v > 120 ? "crisis" : v >= 80 ? "caution" : "safe") },
  { key: "systolic", label: "Repeat Systolic BP", unit: "mmHg", min: 60, max: 260, step: 1,
    flag: (v) => (v > 180 ? "crisis" : v >= 130 ? "caution" : "safe") },
  { key: "diastolic", label: "Repeat Diastolic BP", unit: "mmHg", min: 30, max: 160, step: 1,
    flag: (v) => (v > 120 ? "crisis" : v >= 80 ? "caution" : "safe") },
  { key: "heartRate", label: "Heart rate", unit: "bpm", min: 30, max: 220, step: 1,
    flag: (v) => (v > 120 || v < 45 ? "crisis" : v > 100 || v < 55 ? "caution" : "safe") },
  { key: "respiratoryRate", label: "Respiratory rate", unit: "/min", min: 6, max: 50, step: 1,
    flag: (v) => (v > 28 ? "crisis" : v > 20 || v < 12 ? "caution" : "safe") },
  { key: "spo2", label: "SpO₂", unit: "%", min: 60, max: 100, step: 1,
    flag: (v) => (v < 90 ? "crisis" : v < 95 ? "caution" : "safe") },
  { key: "temperature", label: "Body temp", unit: "°C", min: 33, max: 42, step: 0.1,
    flag: (v) => (v >= 39 ? "crisis" : v >= 37.6 || v < 35.5 ? "caution" : "safe") },
];


const TONE_COLOR = { safe: "#2f8f6b", caution: "#b8860b", urgent: "#d2571f", crisis: "#b8232f" };


/* =====================================================================
   THE FORM
   ===================================================================== */
function sectionHtml(iconName, title, subtitle, bodyHtml) {
  return `
    <section class="card">
      <header class="card-head">
        <span class="icon-box">${icon(iconName, 16)}</span>
        <div><h2 class="card-title">${title}</h2><p class="muted xs">${subtitle}</p></div>
      </header>
      <div class="card-body">${bodyHtml}</div>
    </section>`;
}

function fieldHtml(label, controlHtml, hint = "", extraClass = "") {
  return `
    <div class="field ${extraClass}">
      <label class="field-label"><span>${label}</span>${hint ? `<span class="hint mono">${hint}</span>` : ""}</label>
      ${controlHtml}
    </div>`;
}

function checkGridHtml(defs, group) {
  return `<div class="check-grid">${defs
    .map(
      (d) => `
      <label class="check-item ${d.organ ? "is-critical" : ""}">
        <input type="checkbox" data-group="${group}" data-key="${d.key}" />
        <span class="check-label">${d.label}</span>
        <span class="chip-crisis">red flag</span>
      </label>`,
    )
    .join("")}</div>`;
}

function historyCheckItemHtml(d) {
  return `
    <label class="check-item">
      <input type="checkbox" data-group="history" data-key="${d.key}" />
      <span class="check-label">${esc(d.label)}</span>
    </label>`;
}

function historyDetailHtml(parentKey, def) {
  const fields = def.fields
    .map((f) =>
      fieldHtml(
        esc(f.label),
        `<input class="input" type="text" maxlength="${f.maxLength || 160}" data-history-detail="${esc(parentKey)}" data-detail-key="${esc(f.key)}" placeholder="${esc(f.placeholder || "")}" autocomplete="off" />`,
        "optional",
      ),
    )
    .join("");
  return `
    <div class="history-detail" data-history-detail-group="${esc(parentKey)}" hidden>
      <p class="history-detail-title">${esc(def.title)} <span class="muted">— optional details</span></p>
      <div class="history-detail-grid">${fields}</div>
    </div>`;
}

function historyGroupsHtml() {
  return `<div class="history-groups">${HISTORY_GROUPS.map((group) => {
    const defs = HISTORY_DEFS.filter((d) => d.category === group.key);
    const items = defs.map(historyCheckItemHtml).join("");
    const details = defs
      .filter((d) => HISTORY_DETAIL_DEFS[d.key])
      .map((d) => historyDetailHtml(d.key, HISTORY_DETAIL_DEFS[d.key]))
      .join("");
    return `
      <div class="history-group">
        <p class="history-group-label">${esc(group.label)}</p>
        <div class="check-grid">${items}</div>
        ${details}
      </div>`;
  }).join("")}</div>`;
}

function buildForm() {
  const demographics = `
    <div class="grid-2">
      ${fieldHtml("Patient ID", `<input class="input mono" type="text" data-field="patientId" placeholder="OSM-2026-00000" />`)}
      ${fieldHtml("Full name", `<input class="input" type="text" data-field="fullName" placeholder="Surname, Given" />`)}
      ${fieldHtml("Date of birth", `<input class="input mono" type="date" max="${todayIsoDate()}" data-field="dateOfBirth" aria-label="Date of birth" />`)}
      ${fieldHtml("Computed age", `<input class="input mono tabular" type="text" data-age-display readonly aria-readonly="true" placeholder="—" tabindex="-1" />`, "years old · auto")}
      ${fieldHtml(
        "Sex",
        `<select class="input" data-field="sex"><option value="Female">Female</option><option value="Male">Male</option></select>`,
      )}
      ${fieldHtml(
        "Encounter date & time",
        `<div class="row-gap">
           <input class="input mono" type="datetime-local" data-field="encounterAt" />
           <button type="button" class="btn btn-secondary btn-now" data-action="now">${icon("timer", 14)} Now</button>
         </div>`,
      )}
    </div>`;

  const vitals = `<div class="grid-vitals">${VITALS.map((v) =>
    fieldHtml(
      v.label,
      `<div class="input-wrap">
         <input class="input input-vital mono tabular" type="number" min="${v.min}" max="${v.max}" step="${v.step}" data-vital="${v.key}" />
         <span class="flag-dot" data-flag="${v.key}"></span>
       </div>`,
      v.unit,
    ),
  ).join("")}</div>`;

  $("#form-col").innerHTML = `
    <div class="stack-sm">
      ${sectionHtml("clipboard-list", "Patient demographics", "Encounter identification · age is computed from date of birth", demographics)}
      ${sectionHtml("heart-pulse", "Vital signs", "Live threshold flags per ACC/AHA", vitals)}
      ${sectionHtml("stethoscope", "Clinical symptoms", "Presenting complaints", checkGridHtml(SYMPTOM_DEFS, "symptoms"))}
      ${sectionHtml("history", "Medical history &amp; risk factors", "Comorbidities and lifestyle", historyGroupsHtml())}
    </div>`;
}

// Fill the read-only age field from the stored date of birth.
function setComputedAgeDisplay() {
  const i = state.input;
  if (!i.dateOfBirth && i.age != null) i.dateOfBirth = dobForAge(i.age);
  const age = i.dateOfBirth ? ageFromDob(i.dateOfBirth) : null;
  if (age != null) i.age = age;
  const el = $("[data-age-display]");
  if (el) el.value = age != null ? String(age) : "";
}

// Copy the values from state.input INTO the form controls
function syncFormFromInput() {
  const i = state.input;
  if (!i.labs) i.labs = { creatinine: null, glucose: null, cholesterol: null, egfr: null, potassium: null, sodium: null, acr: null };
  if (!i.dateOfBirth && i.age != null) i.dateOfBirth = dobForAge(i.age);
  i.history = normalizeHistory(i.history);
  i.historyDetails = normalizeHistoryDetails(i.historyDetails);
  $$("[data-field]").forEach((el) => (el.value = i[el.dataset.field] ?? ""));
  $$("[data-vital]").forEach((el) => (el.value = i[el.dataset.vital]));
  if (i.initialSystolic == null) i.initialSystolic = i.systolic;
  if (i.initialDiastolic == null) i.initialDiastolic = i.diastolic;
  if (i.systolic == null) i.systolic = i.initialSystolic;
  if (i.diastolic == null) i.diastolic = i.initialDiastolic;
  $$("input[type=checkbox]").forEach((el) => (el.checked = !!i[el.dataset.group][el.dataset.key]));
  $$("[data-history-detail]").forEach((el) => {
    const parent = el.dataset.historyDetail;
    const key = el.dataset.detailKey;
    el.value = (i.historyDetails[parent] && i.historyDetails[parent][key]) || "";
  });
  setComputedAgeDisplay();
  refreshFormDecorations();
}

// Colour dots and highlighted checkboxes
function refreshFormDecorations() {
  const i = state.input;

  VITALS.forEach((v) => {
    const flag = v.flag(i[v.key]);
    const dot = $(`[data-flag="${v.key}"]`);
    if (dot) dot.className = `flag-dot flag-${flag}`;
    const input = $(`[data-vital="${v.key}"]`);
    if (input) input.classList.toggle("is-crisis", flag === "crisis");
  });

  $$(".check-item").forEach((label) => {
    label.classList.toggle("is-checked", $("input", label).checked);
  });
  $$("[data-history-detail-group]").forEach((panel) => {
    panel.hidden = !i.history[panel.dataset.historyDetailGroup];
  });
}

// One listener handles every field in the form
function onFormInput(e) {
  const el = e.target;
  const i = state.input;

  if (el.dataset.field) {
    const f = el.dataset.field;
    if (f === "dateOfBirth") {
      if (isFutureDate(el.value)) {
        el.value = "";
        i.dateOfBirth = "";
        toast("Date of birth cannot be in the future", { type: "error" });
      } else {
        i.dateOfBirth = el.value;
      }
      setComputedAgeDisplay();
    } else {
      i[f] = el.value;
    }
  } else if (el.dataset.vital) {
    i[el.dataset.vital] = Number(el.value) || 0;
    // keep the primary BP used for classification in sync with repeat/initial values
    i.systolic = i.systolic || i.initialSystolic || 0;
    i.diastolic = i.diastolic || i.initialDiastolic || 0;
  } else if (el.dataset.historyDetail) {
    const parent = el.dataset.historyDetail;
    const key = el.dataset.detailKey;
    if (!i.historyDetails) i.historyDetails = normalizeHistoryDetails();
    if (!i.historyDetails[parent]) i.historyDetails[parent] = {};
    i.historyDetails[parent][key] = el.value;
  } else if (el.type === "checkbox") {
    const group = el.dataset.group;
    const key = el.dataset.key;
    i[group][key] = el.checked;
    if (group === "history" && !el.checked && i.historyDetails && i.historyDetails[key]) {
      for (const field of Object.keys(i.historyDetails[key])) i.historyDetails[key][field] = "";
      $$(`[data-history-detail="${key}"]`).forEach((input) => (input.value = ""));
    }
  } else {
    return;
  }

  saveCurrentInput();
  refreshFormDecorations();
  renderResults();
}

function onFormClick(e) {
  const btn = e.target.closest("[data-action='now']");
  if (btn) {
    state.input.encounterAt = nowLocal();
    $("[data-field='encounterAt']").value = state.input.encounterAt;
    saveCurrentInput();
    renderResults();
  }
}

/* =====================================================================
   START
   ===================================================================== */
// Called by the header when you pick a sample patient / "New assessment"
window.onPatientChanged = function () {
  syncFormFromInput();
  renderResults();
};

buildForm();
$("#form-col").addEventListener("input", onFormInput);
$("#form-col").addEventListener("click", onFormClick);
syncFormFromInput();
renderResults();
