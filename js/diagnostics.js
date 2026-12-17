/* =====================================================================
   diagnostics.js — Diagnostic Tests module (diagnostics.html)
   - choose a saved initial assessment
   - select grouped diagnostic tests with clinical notes
   - generate, preview, print and authorize a referral form
   ===================================================================== */

initPage("diagnostics");

const APPROVER_ROLES = ["Physician", "Administrator"];
let currentUser = null;
let canApprove = false;
let assessments = [];
let referrals = [];
let currentAssessment = null;
let currentReferral = null;
let selectedTests = new Map();
let assessmentQuery = "";
let assessmentFilter = "all";
let referralQuery = "";
let referralStatus = "all";

/* ------------------------------- helpers -------------------------------- */
function localNow() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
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

function sessionUser() {
  return apiGet("api/auth_session.php").then((d) => {
    if (d && d.user) return d.user;
    // Static deployments (for example Vercel) cannot execute the PHP
    // session endpoint. Fall back to the browser's prototype session.
    return typeof authGetSession === "function" ? authGetSession() : null;
  });
}

function patientName(a) {
  return (a && (a.fullName || (a.input && a.input.fullName))) || "Unregistered patient";
}

function patientDob(a) {
  return (a && (a.dateOfBirth || (a.input && a.input.dateOfBirth))) || "";
}

function computedAge(a) {
  const dob = patientDob(a);
  const fromDob = dob ? ageFromDob(dob) : null;
  if (fromDob != null) return fromDob;
  return a && a.age != null ? a.age : null;
}

function classMeta(key) {
  return CLASS_META[key] || { short: key || "—", tone: "caution", label: key || "—" };
}

function statusBadge(status) {
  const safe = status || "Awaiting Diagnostic Tests";
  return `<span class="badge tone-${statusTone(safe)}"><span class="dot bg-tone"></span> ${esc(safe)}</span>`;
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

function findReferral(id) {
  return referrals.find((r) => r.id === id) || null;
}

function referralCounts(ref) {
  if (ref && ref.counts) return ref.counts;
  return summarizeRequests((ref && ref.requests) || []);
}

/* ------------------------------- rendering ------------------------------ */
function renderAssessmentFilters() {
  const filter = $("#assessment-filter");
  if (!filter) return;
  filter.innerHTML = `
    <option value="all">All assessments</option>
    <option value="none">No referral yet</option>
    <option value="referred">Referral exists</option>`;
}

function renderAssessments() {
  const body = $("#assessment-body");
  if (!body) return;
  const q = assessmentQuery.trim().toLowerCase();
  const rows = assessments.filter((a) => {
    const hay = `${patientName(a)} ${a.patientId || ""} ${a.id} ${a.dateOfBirth || ""}`.toLowerCase();
    const matchQ = !q || hay.includes(q);
    const hasRef = !!a.referralId;
    const matchF = assessmentFilter === "all" || (assessmentFilter === "none" ? !hasRef : hasRef);
    return matchQ && matchF;
  });

  $("#assessment-count").textContent = `${rows.length} of ${assessments.length} saved assessments`;

  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="4" class="empty-row">No assessments match the current search.</td></tr>`;
    return;
  }

  body.innerHTML = rows
    .map((a) => {
      const meta = classMeta(a.classification);
      const active = currentAssessment && currentAssessment.id === a.id;
      return `
        <tr class="clickable-row ${active ? "is-selected" : ""}" data-assessment="${esc(a.id)}">
          <td>
            <span class="cell-name">${esc(patientName(a))}</span>
            <span class="cell-sub mono">${esc(a.patientId || "—")} · ${computedAge(a) ?? "—"} y ${esc((a.sex || "")[0] || "")}</span>
          </td>
          <td class="mono xs nowrap">${esc(formatEncounter(a.encounterAt || a.savedAt))}</td>
          <td><span class="badge tone-${meta.tone}">${esc(meta.short)}</span></td>
          <td>${a.referralId ? statusBadge(a.referralStatus) : `<span class="muted xs">Not referred</span>`}</td>
        </tr>`;
    })
    .join("");
}

function renderReferralFilters() {
  const sel = $("#referral-status-filter");
  if (!sel) return;
  sel.innerHTML =
    `<option value="all">All statuses</option>` +
    FOLLOWUP_STATUSES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
}

function renderReferrals() {
  const body = $("#referral-body");
  if (!body) return;
  const q = referralQuery.trim().toLowerCase();
  const rows = referrals.filter((r) => {
    const hay = `${r.patientName || ""} ${r.patientId || ""} ${r.id} ${r.assessmentId || ""}`.toLowerCase();
    const matchQ = !q || hay.includes(q);
    const matchS = referralStatus === "all" || r.status === referralStatus;
    return matchQ && matchS;
  });

  $("#referral-count").textContent = `${rows.length} of ${referrals.length} referrals`;

  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="7" class="empty-row">No referral records match the current search.</td></tr>`;
    return;
  }

  body.innerHTML = rows
    .map((r) => {
      const c = referralCounts(r);
      return `
        <tr>
          <td>
            <span class="cell-name">${esc(r.patientName || "Unregistered")}</span>
            <span class="cell-sub mono">${esc(r.patientId || "—")} · ${r.age ?? "—"} y</span>
          </td>
          <td class="mono xs nowrap">${esc(formatDate(r.referralDate))}</td>
          <td class="mono tabular">${c.requested}</td>
          <td class="mono tabular text-safe">${c.completed}</td>
          <td class="mono tabular ${c.pending ? "text-crisis" : ""}">${c.pending}</td>
          <td>${statusBadge(r.status)}${r.final ? `<span class="saved-tag">final</span>` : ""}${r.finalStale ? `<span class="saved-tag text-crisis">stale final</span>` : ""}</td>
          <td class="right nowrap">
            <button type="button" class="btn btn-ghost btn-sm" data-open-referral="${esc(r.id)}">${icon("folder-open", 16)} Open</button>
            <a class="btn btn-ghost btn-sm" href="followup.html?id=${encodeURIComponent(r.id)}">${icon("activity", 16)} Follow-up</a>
          </td>
        </tr>`;
    })
    .join("");
}

function assessmentSummaryHtml(a) {
  const input = a.input || {};
  const meta = classMeta(a.classification);
  const dob = patientDob(a);
  const age = computedAge(a);
  const symptoms = (typeof SYMPTOM_DEFS !== "undefined" ? SYMPTOM_DEFS : [])
    .filter((d) => input.symptoms && input.symptoms[d.key])
    .map((d) => d.label);
  const history = typeof historySummaryLines === "function"
    ? historySummaryLines(input)
    : (typeof HISTORY_DEFS !== "undefined" ? HISTORY_DEFS : [])
        .filter((d) => input.history && input.history[d.key])
        .map((d) => d.label);
  const bp = `${input.initialSystolic ?? input.systolic ?? "—"}/${input.initialDiastolic ?? input.diastolic ?? "—"}`;
  return `
    <div class="assessment-summary">
      <div class="summary-head">
        <div>
          <p class="eyebrow text-primary">Selected initial assessment</p>
          <h3 class="summary-name">${esc(patientName(a))}</h3>
          <p class="muted small mono">${esc(a.patientId || "—")} · ${esc(a.id)}</p>
        </div>
        <span class="badge tone-${meta.tone}">${esc(meta.label)}</span>
      </div>
      <div class="info-grid">
        <div class="info-cell"><span class="eyebrow">Date of birth</span><strong>${dob ? esc(formatDate(dob)) : "—"}</strong></div>
        <div class="info-cell"><span class="eyebrow">Computed age</span><strong>${age != null ? `${age} years old` : "—"}</strong></div>
        <div class="info-cell"><span class="eyebrow">Sex</span><strong>${esc(a.sex || "—")}</strong></div>
        <div class="info-cell"><span class="eyebrow">Initial visit</span><strong>${esc(formatEncounter(a.encounterAt || a.savedAt))}</strong></div>
        <div class="info-cell"><span class="eyebrow">Initial BP</span><strong class="mono">${esc(bp)} mmHg</strong></div>
        <div class="info-cell"><span class="eyebrow">Heart rate</span><strong class="mono">${esc(input.heartRate ?? "—")} bpm</strong></div>
        <div class="info-cell"><span class="eyebrow">Preliminary AI risk</span><strong class="mono">${typeof a.riskScore === "number" ? Math.round(a.riskScore * 100) + "%" : "—"}</strong></div>
        <div class="info-cell"><span class="eyebrow">Triage</span><strong>${esc(a.triage || "—")}</strong></div>
      </div>
      <div class="chip-lines">
        <p><span class="eyebrow">Symptoms</span> <span>${symptoms.length ? symptoms.map(esc).join(", ") : "None reported"}</span></p>
        <p><span class="eyebrow">History / risk factors</span> <span>${history.length ? history.map(esc).join(", ") : "None reported"}</span></p>
      </div>
      <p class="ai-note">${icon("cpu", 14)} The AI classification and risk above are preliminary decision support and are not changed by diagnostic testing.</p>
    </div>`;
}

function testOptionHtml(test) {
  const extra = test.code === "other"
    ? `<input class="input" type="text" data-other-name="${esc(test.code)}" placeholder="Enter the additional examination name" />`
    : "";
  return `
    <div class="test-option" data-option="${esc(test.code)}">
      <label class="test-option-main">
        <input type="checkbox" data-test="${esc(test.code)}" />
        <span class="test-option-copy">
          <span class="test-name">${esc(test.name)}</span>
          <span class="test-desc">${esc(test.description)}</span>
          <span class="test-purpose">Purpose: ${esc(test.purpose)}</span>
        </span>
      </label>
      <div class="test-note" data-note-wrap="${esc(test.code)}" hidden>
        ${extra}
        <input class="input" type="text" data-test-note="${esc(test.code)}" placeholder="Clinical reason / specific request for this test" />
      </div>
    </div>`;
}

function renderSelectionForm() {
  const groups = testsByCategory();
  $("#work-title").textContent = "2 · Diagnostic test selection";
  $("#work-subtitle").textContent = "Select all appropriate tests and document why each is requested.";
  $("#work-body").innerHTML = `
    ${assessmentSummaryHtml(currentAssessment)}
    <div class="diag-section">
      <div class="section-head">
        <div>
          <h3 class="card-title">Ordered examinations</h3>
          <p class="muted xs">Descriptions are documentation aids. The physician decides which tests to request.</p>
        </div>
        <span class="selected-count" id="test-selected-count">0 selected</span>
      </div>
      <div class="test-groups">
        ${groups
          .map(
            (g) => `
          <div class="test-group">
            <p class="test-group-title">${icon(g.category === "Cardiac Tests" ? "heart-pulse" : g.category === "Laboratory Tests" ? "flask" : "activity", 16, "text-primary")} ${esc(g.category)}</p>
            <div class="test-list">${g.tests.map(testOptionHtml).join("")}</div>
          </div>`,
          )
          .join("")}
      </div>
    </div>
    <div class="diag-section">
      <div class="section-head"><h3 class="card-title">Referral details</h3></div>
      <label class="field">
        <span class="field-label">Reason for referral <span class="hint">required</span></span>
        <textarea class="input textarea" id="referral-reason" rows="3" placeholder="Clinical question and relevant findings that justify these examinations."></textarea>
      </label>
      <div class="grid-2">
        <label class="field">
          <span class="field-label">Referring doctor</span>
          <input class="input" id="referral-doctor" type="text" value="${esc(currentUser ? currentUser.full_name || currentUser.name || "" : "")}" />
        </label>
        <label class="field">
          <span class="field-label">Date of referral</span>
          <input class="input mono" id="referral-date" type="datetime-local" value="${localNow()}" />
        </label>
      </div>
      <div class="btn-row diag-actions">
        <button type="button" class="btn btn-primary" id="create-referral">${icon("save", 16)} Save &amp; generate referral</button>
        <button type="button" class="btn btn-outline" id="clear-tests">Clear selection</button>
      </div>
      <p class="muted xs">The referral is saved as a draft. A physician must authorize it before it is finalized.</p>
    </div>`;

  selectedTests = new Map();
  $$("[data-test]", $("#work-body")).forEach((cb) =>
    cb.addEventListener("change", () => {
      const code = cb.dataset.test;
      const option = cb.closest(".test-option");
      const noteWrap = $(`[data-note-wrap="${code}"]`, $("#work-body"));
      if (cb.checked) {
        selectedTests.set(code, { note: "", name: "" });
        option.classList.add("is-selected");
        if (noteWrap) noteWrap.hidden = false;
      } else {
        selectedTests.delete(code);
        option.classList.remove("is-selected");
        if (noteWrap) noteWrap.hidden = true;
      }
      updateSelectedCount();
    }),
  );

  $$("[data-test-note]", $("#work-body")).forEach((input) =>
    input.addEventListener("input", () => {
      const entry = selectedTests.get(input.dataset.testNote);
      if (entry) entry.note = input.value;
    }),
  );

  $$("[data-other-name]", $("#work-body")).forEach((input) =>
    input.addEventListener("input", () => {
      const entry = selectedTests.get(input.dataset.otherName);
      if (entry) entry.name = input.value;
    }),
  );

  $("#clear-tests").addEventListener("click", () => {
    selectedTests.clear();
    $$("[data-test]", $("#work-body")).forEach((cb) => (cb.checked = false));
    $$(".test-option", $("#work-body")).forEach((o) => o.classList.remove("is-selected"));
    $$("[data-note-wrap]", $("#work-body")).forEach((w) => (w.hidden = true));
    $$("[data-test-note], [data-other-name]", $("#work-body")).forEach((i) => (i.value = ""));
    updateSelectedCount();
    toast("Test selection cleared");
  });

  $("#create-referral").addEventListener("click", createReferral);
  updateSelectedCount();
}

function updateSelectedCount() {
  const el = $("#test-selected-count");
  if (el) el.textContent = `${selectedTests.size} selected`;
  const btn = $("#create-referral");
  if (btn) btn.disabled = selectedTests.size === 0;
}

function existingTestsTable(referral) {
  const requests = referral.requests || [];
  if (!requests.length) return `<p class="muted small">No tests are attached to this referral.</p>`;
  return `
    <div class="table-wrap table-wrap-flush">
      <table class="data-table">
        <thead>
          <tr>
            <th>Test</th>
            <th>Category</th>
            <th>Clinical note</th>
            <th>Status</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          ${requests
            .map((q) => {
              const done = isRequestComplete(q);
              const res = q.result;
              return `
                <tr>
                  <td><span class="cell-name">${esc(q.testName)}</span><span class="cell-sub mono">${esc(q.testCode)}</span></td>
                  <td class="xs muted">${esc(q.testCategory)}</td>
                  <td class="xs">${q.clinicalNote ? esc(q.clinicalNote) : `<span class="muted">—</span>`}</td>
                  <td>${done
                    ? `<span class="badge tone-safe">${esc(q.status === "completed" ? "Completed" : q.status === "not_applicable" ? "Not applicable" : "Cancelled")}</span>`
                    : `<span class="badge tone-crisis">Pending</span>`}</td>
                  <td class="xs">${res
                    ? `<span class="text-safe">${esc(res.encodedByName || "Encoded")}</span><span class="cell-sub mono">${esc(formatDate(res.testDate))}</span>`
                    : `<span class="muted">Awaiting result</span>`}</td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>`;
}

function renderExistingReferral() {
  const ref = currentReferral;
  const a = currentAssessment;
  if (!ref) return;
  const c = referralCounts(ref);
  const authorized = !!ref.authorizedAt;
  const isFinal = !!ref.final;
  const id = ref.id;

  $("#work-title").textContent = "2 · Referral record";
  $("#work-subtitle").textContent = "Review the saved tests, authorize the referral, or continue to follow-up.";
  $("#work-body").innerHTML = `
    ${assessmentSummaryHtml(a || {
      patientId: ref.patientId,
      fullName: ref.patientName,
      dateOfBirth: ref.dateOfBirth,
      age: ref.age,
      sex: ref.sex,
      encounterAt: ref.encounterAt,
      classification: ref.snapshot && ref.snapshot.assessment ? ref.snapshot.assessment.classification : null,
      riskScore: ref.snapshot && ref.snapshot.assessment ? ref.snapshot.assessment.riskScore : null,
      triage: ref.snapshot && ref.snapshot.assessment ? ref.snapshot.assessment.triage : null,
      input: ref.snapshot ? ref.snapshot.input : {},
    })}
    <div class="diag-section">
      <div class="status-line">
        <div>
          <p class="eyebrow">Referral status</p>
          <div class="btn-row">${statusBadge(ref.status)} ${isFinal ? `<span class="badge tone-safe">${esc(ref.finalStale ? "Final needs re-review" : "Final assessment saved")}</span>` : ""}</div>
        </div>
        <div class="right">
          <p class="eyebrow">Authorization</p>
          <p class="small">${authorized
            ? `${esc(ref.authorizedByName || ref.referringDoctor || "Physician")} · ${esc(formatEncounter(ref.authorizedAt))}`
            : `<span class="text-crisis">Draft — awaiting physician authorization</span>`}</p>
        </div>
      </div>
      <div class="progress">
        <div class="progress-meta">
          <span>${c.completed} of ${c.requested} tests completed</span>
          <strong class="mono">${c.percent}%</strong>
        </div>
        <div class="progress-track"><div class="progress-bar" style="width:${c.percent}%"></div></div>
      </div>
      <div class="info-grid">
        <div class="info-cell"><span class="eyebrow">Referral no.</span><strong class="mono">${esc(ref.id)}</strong></div>
        <div class="info-cell"><span class="eyebrow">Assessment ref.</span><strong class="mono">${esc(ref.assessmentId)}</strong></div>
        <div class="info-cell"><span class="eyebrow">Referral date</span><strong>${esc(formatEncounter(ref.referralDate))}</strong></div>
        <div class="info-cell"><span class="eyebrow">Referring doctor</span><strong>${esc(ref.referringDoctor || "—")}</strong></div>
        <div class="info-cell info-cell-wide"><span class="eyebrow">Reason for referral</span><strong>${esc(ref.reason || "—")}</strong></div>
      </div>
      ${existingTestsTable(ref)}
      <div class="btn-row diag-actions">
        <button type="button" class="btn btn-primary" data-action="preview">${icon("folder-open", 16)} Preview referral</button>
        <button type="button" class="btn btn-outline" data-action="print">${icon("printer", 16)} Print</button>
        <button type="button" class="btn btn-outline" data-action="pdf">${icon("download", 16)} Download PDF</button>
        ${
          authorized
            ? `<a class="btn btn-secondary" href="followup.html?id=${encodeURIComponent(id)}">${icon("activity", 16)} Open follow-up</a>`
            : `<button type="button" class="btn btn-secondary" data-action="authorize" ${canApprove ? "" : "disabled"}>${icon("shield-alert", 16)} Authorize &amp; finalize</button>`
        }
        ${isFinal ? `<a class="btn btn-secondary" href="final-assessment.html?id=${encodeURIComponent(id)}">${icon("clipboard-list", 16)} Final assessment</a>` : ""}
      </div>
      ${canApprove || authorized ? "" : `<p class="muted xs">Only a Physician or Administrator can authorize a referral.</p>`}
    </div>`;

  const body = $("#work-body");
  body.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.action === "preview") openPreview();
      if (btn.dataset.action === "print") printReferral();
      if (btn.dataset.action === "pdf") downloadPdf();
      if (btn.dataset.action === "authorize") authorizeReferral();
    });
  });
}

/* ------------------------------- workflow ------------------------------- */
async function selectAssessment(id) {
  currentAssessment = assessments.find((a) => a.id === id) || null;
  currentReferral = null;
  selectedTests = new Map();
  clearAlert();
  renderAssessments();
  if (!currentAssessment) return;

  const ref = currentAssessment.referralId ? findReferral(currentAssessment.referralId) : null;
  if (ref) {
    currentReferral = ref;
    renderExistingReferral();
    return;
  }

  renderSelectionForm();
  const card = $(".diag-work");
  if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function createReferral() {
  if (!currentAssessment) return;
  const reason = ($("#referral-reason") || {}).value || "";
  const doctor = ($("#referral-doctor") || {}).value || "";
  const referralDate = ($("#referral-date") || {}).value || "";
  if (!selectedTests.size) {
    showAlert("Select at least one diagnostic test before generating the referral.");
    return;
  }
  if (!reason.trim()) {
    showAlert("Enter the reason for referral.");
    return;
  }

  const tests = Array.from(selectedTests.entries()).map(([code, v]) => ({
    code,
    note: (v.note || "").trim(),
    name: (v.name || "").trim(),
  }));

  const btn = $("#create-referral");
  if (btn) { btn.disabled = true; btn.innerHTML = `${icon("timer", 16)} Saving…`; }

  const data = await apiPost("api/diagnostics.php", {
    action: "create",
    assessmentId: currentAssessment.id,
    tests,
    reason,
    referringDoctor: doctor,
    referralDate,
  });

  if (!data.ok) {
    if (data.existingId) {
      await reloadReferrals();
      const detail = await apiGet(`api/diagnostics.php?view=detail&id=${encodeURIComponent(data.existingId)}`);
      if (detail.ok && detail.referral) {
        currentReferral = detail.referral;
        currentAssessment.referralId = detail.referral.id;
        currentAssessment.referralStatus = detail.referral.status;
        renderAssessments();
        renderExistingReferral();
        toast("This assessment already has a referral", { type: "info" });
        return;
      }
    }
    showAlert(data.message || "Could not create the referral.");
    if (btn) { btn.disabled = false; btn.innerHTML = `${icon("save", 16)} Save & generate referral`; }
    return;
  }

  currentReferral = data.referral;
  currentAssessment.referralId = currentReferral.id;
  currentAssessment.referralStatus = currentReferral.status;
  await reloadReferrals();
  renderAssessments();
  renderExistingReferral();
  openPreview();
  toast("Referral saved as a draft", {
    type: "success",
    description: "Physician authorization is required before it is finalized.",
  });
}

async function authorizeReferral() {
  if (!canApprove) {
    showAlert("Only a Physician or Administrator can authorize a referral.");
    return;
  }
  if (!currentReferral) return;
  const doctor = ($("#referral-doctor") || {}).value || "";
  const data = await apiPost("api/diagnostics.php", {
    action: "authorize",
    referralId: currentReferral.id,
    signature: (currentUser && (currentUser.full_name || currentUser.name)) || doctor,
  });
  if (!data.ok) {
    showAlert(data.message || "Could not authorize the referral.");
    return;
  }
  currentReferral = data.referral;
  await reloadReferrals();
  renderExistingReferral();
  toast("Referral authorized and finalized", { type: "success" });
}

async function reloadReferrals() {
  const data = await apiGet("api/diagnostics.php");
  if (data.ok && Array.isArray(data.referrals)) {
    referrals = data.referrals;
    assessments.forEach((a) => {
      const ref = referrals.find((r) => r.assessmentId === a.id);
      a.referralId = ref ? ref.id : null;
      a.referralStatus = ref ? ref.status : null;
    });
    renderReferrals();
  }
}

/* --------------------------- referral document --------------------------- */
function referralHtml(ref) {
  const a = (ref.snapshot && ref.snapshot.assessment) || currentAssessment || {};
  const input = (ref.snapshot && ref.snapshot.input) || a.input || {};
  const name = input.fullName || ref.patientName || a.fullName || "—";
  const patientId = input.patientId || ref.patientId || a.patientId || "—";
  const dob = input.dateOfBirth || ref.dateOfBirth || a.dateOfBirth || "";
  const age = dob ? ageFromDob(dob) : (ref.age ?? a.age);
  const sex = input.sex || ref.sex || a.sex || "—";
  const bp = `${input.initialSystolic ?? input.systolic ?? "—"}/${input.initialDiastolic ?? input.diastolic ?? "—"}`;
  const hr = input.heartRate ?? "—";
  const symptoms = (typeof SYMPTOM_DEFS !== "undefined" ? SYMPTOM_DEFS : [])
    .filter((d) => input.symptoms && input.symptoms[d.key]).map((d) => d.label);
  const history = typeof historySummaryLines === "function"
    ? historySummaryLines(input)
    : (typeof HISTORY_DEFS !== "undefined" ? HISTORY_DEFS : [])
        .filter((d) => input.history && input.history[d.key]).map((d) => d.label);
  const meta = classMeta(a.classification);
  const risk = typeof a.riskScore === "number" ? `${Math.round(a.riskScore * 100)}%` : "—";
  const requests = ref.requests || [];
  const authorized = !!ref.authorizedAt;

  const tests = requests
    .map(
      (q, i) => `
      <tr>
        <td class="c">${i + 1}</td>
        <td><strong>${esc(q.testName)}</strong><div class="small muted">${esc(q.testCategory)}</div></td>
        <td>${q.clinicalNote ? esc(q.clinicalNote) : "<span class='muted'>—</span>"}</td>
      </tr>`,
    )
    .join("") || `<tr><td colspan="3" class="muted">No tests selected.</td></tr>`;

  const watermark = authorized
    ? ""
    : `<div class="watermark">DRAFT — AWAITING PHYSICIAN AUTHORIZATION</div>`;

  const signatureBlock = `
    <table class="sign-table">
      <tr>
        <td>
          <div class="sign-label">Referring physician</div>
          <div class="sign-line">${esc(ref.referringDoctor || "—")}</div>
        </td>
        <td>
          <div class="sign-label">Physician signature / authorization</div>
          <div class="sign-line">${authorized ? esc(ref.authorizedByName || "Authorized") : "&nbsp;"}</div>
        </td>
        <td>
          <div class="sign-label">Date</div>
          <div class="sign-line">${esc(formatDate(ref.authorizedAt || ref.referralDate))}</div>
        </td>
      </tr>
    </table>
    ${authorized
      ? `<p class="auth-stamp">Electronically authorized by ${esc(ref.authorizedByName || "physician")} on ${esc(formatEncounter(ref.authorizedAt))} · Referral ${esc(ref.id)}</p>`
      : `<p class="auth-stamp muted">This referral is a draft until a physician signs it. Electronic authorization is recorded in the audit trail.</p>`}
  `;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Diagnostic Test Referral — ${esc(patientId)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; background:#f4f7fb; color:#0b2239; font-family: Manrope, Arial, Helvetica, sans-serif; font-size:12px; line-height:1.5; }
  .doc { position:relative; max-width:820px; margin:18px auto; background:#fff; padding:34px 38px; box-shadow:0 8px 30px rgba(4,32,58,.12); overflow:hidden; }
  .head { display:flex; align-items:flex-start; gap:16px; border-bottom:3px solid #00a7b8; padding-bottom:14px; }
  .head img { width:62px; height:62px; object-fit:contain; }
  .brand h1 { margin:0; font-size:21px; letter-spacing:-.02em; }
  .brand p { margin:3px 0 0; color:#55708a; font-size:11px; }
  .head-meta { margin-left:auto; text-align:right; font-size:10.5px; color:#55708a; }
  .head-meta strong { display:block; color:#0b2239; font-size:12px; }
  h2 { text-align:center; font-size:15px; letter-spacing:.16em; text-transform:uppercase; margin:20px 0 16px; color:#054a63; }
  .grid { width:100%; border-collapse:collapse; margin-bottom:14px; }
  .grid td { width:50%; padding:5px 8px; vertical-align:top; }
  .grid .k { display:block; font-size:9px; text-transform:uppercase; letter-spacing:.08em; color:#6c8297; font-weight:700; }
  .grid .v { font-weight:600; }
  .band { background:#eef8fa; border:1px solid #bfe5ea; border-left:4px solid #00a7b8; padding:10px 12px; border-radius:4px; margin:12px 0; }
  .band .k { font-size:9px; text-transform:uppercase; letter-spacing:.08em; color:#527183; font-weight:700; }
  .two-col { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  .list { margin:0; padding-left:16px; }
  .list li { margin:2px 0; }
  .tests { width:100%; border-collapse:collapse; margin-top:6px; }
  .tests th, .tests td { border:1px solid #d3e0ea; padding:7px 8px; text-align:left; vertical-align:top; }
  .tests th { background:#f1f6fa; font-size:9px; text-transform:uppercase; letter-spacing:.06em; color:#527183; }
  .tests .c { width:26px; text-align:center; color:#527183; }
  .small { font-size:10.5px; }
  .muted { color:#70859a; }
  .ai { border:1px dashed #9ec9d2; padding:10px 12px; margin:12px 0; background:#fbfeff; }
  .ai strong { color:#054a63; }
  .sign-table { width:100%; border-collapse:collapse; margin-top:26px; }
  .sign-table td { width:33%; padding:0 12px; vertical-align:bottom; }
  .sign-label { font-size:9px; text-transform:uppercase; letter-spacing:.08em; color:#6c8297; font-weight:700; }
  .sign-line { min-height:26px; border-bottom:1px solid #9fb1c1; padding-top:16px; font-weight:600; }
  .auth-stamp { margin:14px 0 0; font-size:10px; color:#4f6a80; text-align:center; }
  .foot { margin-top:20px; border-top:1px solid #dbe5ee; padding-top:10px; font-size:9.5px; color:#6c8297; text-align:center; }
  .watermark { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; transform:rotate(-26deg); font-size:42px; font-weight:800; letter-spacing:.08em; color:rgba(190,35,60,.12); pointer-events:none; white-space:nowrap; }
  @media print { body { background:#fff; } .doc { margin:0; box-shadow:none; max-width:none; } }
</style></head>
<body>
  <div class="doc">
    ${watermark}
    <div class="head">
      <img src="logo-transparent.png" alt="OSMun-XAI" />
      <div class="brand">
        <h1>OSMun-XAI Hospital</h1>
        <p>Hypertension Diagnostic Support · Clinical Management Unit</p>
      </div>
      <div class="head-meta">
        <strong>Diagnostic Test Referral</strong>
        Referral no. ${esc(ref.id)}<br/>
        Date: ${esc(formatDate(ref.referralDate))}
      </div>
    </div>

    <h2>Diagnostic Test Referral Form</h2>

    <table class="grid">
      <tr>
        <td><span class="k">Patient name</span><span class="v">${esc(name)}</span></td>
        <td><span class="k">Patient ID</span><span class="v">${esc(patientId)}</span></td>
      </tr>
      <tr>
        <td><span class="k">Date of birth</span><span class="v">${dob ? esc(formatDate(dob)) : "Not recorded"}</span></td>
        <td><span class="k">Computed age</span><span class="v">${age != null ? age + " years old" : "—"}</span></td>
      </tr>
      <tr>
        <td><span class="k">Sex</span><span class="v">${esc(sex)}</span></td>
        <td><span class="k">Initial assessment reference</span><span class="v" style="font-family:monospace">${esc(ref.assessmentId)}</span></td>
      </tr>
      <tr>
        <td><span class="k">Initial visit</span><span class="v">${esc(formatEncounter(ref.encounterAt || (input.encounterAt || "")))}</span></td>
        <td><span class="k">Initial blood pressure / heart rate</span><span class="v">${esc(bp)} mmHg · ${esc(hr)} bpm</span></td>
      </tr>
    </table>

    <div class="two-col">
      <div class="band">
        <div class="k">Presenting symptoms</div>
        <div>${symptoms.length ? esc(symptoms.join(", ")) : "None reported"}</div>
      </div>
      <div class="band">
        <div class="k">Medical history / risk factors</div>
        <div>${history.length ? esc(history.join(", ")) : "None reported"}</div>
      </div>
    </div>

    <div class="ai">
      <strong>Preliminary AI assessment (unchanged):</strong>
      ${esc(meta.label)} · estimated episode risk ${esc(risk)} · triage ${esc(a.triage || "—")}.
      <span class="muted">This is decision support only and does not replace clinical judgement.</span>
    </div>

    <div class="band">
      <div class="k">Reason for referral</div>
      <div>${esc(ref.reason || "—")}</div>
    </div>

    <table class="tests">
      <thead><tr><th class="c">#</th><th>Requested examination</th><th>Clinical reason / specific request</th></tr></thead>
      <tbody>${tests}</tbody>
    </table>

    <p class="small muted" style="margin-top:10px">Diagnostic tests provide supporting clinical information. They do not automatically establish or rule out any heart disease. Results must be interpreted by the attending physician.</p>

    ${signatureBlock}

    <div class="foot">
      OSMun-XAI · Explainable AI Diagnostic Support System for Hypertensive Episode Detection<br/>
      Generated from the patient's saved initial assessment and authorized referral record.
    </div>
  </div>
</body></html>`;
}

function openPreview() {
  if (!currentReferral) return;
  const dialog = $("#referral-dialog");
  const frame = $("#referral-frame");
  if (!dialog || !frame) return;
  frame.srcdoc = referralHtml(currentReferral);
  $("#preview-subtitle").textContent = currentReferral.authorizedAt
    ? `Authorized ${formatEncounter(currentReferral.authorizedAt)} · print or save as PDF`
    : "Draft — awaiting physician authorization";
  dialog.showModal();
}

function printReferral() {
  const frame = $("#referral-frame");
  if (!frame) return;
  const dialog = $("#referral-dialog");
  const doPrint = () => {
    const w = frame.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  if (!dialog.open) openPreview();
  // srcdoc is parsed asynchronously, so allow it a moment before printing.
  window.setTimeout(doPrint, 250);
}

function downloadPdf() {
  printReferral();
  toast("Use “Save as PDF” in the print dialog", {
    type: "info",
    description: "The referral form is formatted as a print-ready document.",
  });
}

/* -------------------------------- events -------------------------------- */
function bindEvents() {
  $("#btn-followup").innerHTML = `${icon("activity", 16)} Follow-up Checkups`;
  const searchIcon = $("#search-icon");
  if (searchIcon) searchIcon.innerHTML = icon("search", 16);
  $("#referral-search-icon").innerHTML = icon("search", 16);
  $("#preview-close").innerHTML = icon("x", 16);
  $("#preview-print").innerHTML = `${icon("printer", 16)} Print`;
  $("#preview-download").innerHTML = `${icon("download", 16)} Download PDF`;
  $$("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon, 24)));

  $("#assessment-search").addEventListener("input", (e) => {
    assessmentQuery = e.target.value;
    renderAssessments();
  });
  $("#assessment-filter").addEventListener("change", (e) => {
    assessmentFilter = e.target.value;
    renderAssessments();
  });
  $("#assessment-body").addEventListener("click", (e) => {
    const row = e.target.closest("[data-assessment]");
    if (row) selectAssessment(row.dataset.assessment);
  });

  $("#referral-search").addEventListener("input", (e) => {
    referralQuery = e.target.value;
    renderReferrals();
  });
  $("#referral-status-filter").addEventListener("change", (e) => {
    referralStatus = e.target.value;
    renderReferrals();
  });
  $("#referral-body").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-referral]");
    if (!btn) return;
    const ref = findReferral(btn.dataset.openReferral);
    if (!ref) return;
    selectAssessment(ref.assessmentId);
    $(".diag-work").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("#preview-close").addEventListener("click", () => $("#referral-dialog").close());
  $("#referral-dialog").addEventListener("click", (e) => {
    if (e.target === $("#referral-dialog")) $("#referral-dialog").close();
  });
  $("#preview-print").addEventListener("click", printReferral);
  $("#preview-download").addEventListener("click", downloadPdf);
}

/* -------------------------------- boot ---------------------------------- */
async function boot() {
  renderAssessmentFilters();
  renderReferralFilters();
  bindEvents();

  const [session, assessData, refData] = await Promise.all([
    sessionUser(),
    apiGet("api/diagnostics.php?view=assessments"),
    apiGet("api/diagnostics.php"),
  ]);

  if (!session) {
    window.location.replace("login.html");
    return;
  }
  currentUser = session;
  canApprove = APPROVER_ROLES.includes(session.role);

  if (assessData.ok && Array.isArray(assessData.assessments)) assessments = assessData.assessments;
  if (refData.ok && Array.isArray(refData.referrals)) referrals = refData.referrals;

  assessments.forEach((a) => {
    const ref = referrals.find((r) => r.assessmentId === a.id);
    a.referralId = ref ? ref.id : null;
    a.referralStatus = ref ? ref.status : null;
  });

  renderAssessments();
  renderReferrals();

  const params = new URLSearchParams(window.location.search);
  const wanted = params.get("assessment");
  if (wanted) selectAssessment(wanted);
}

boot();
