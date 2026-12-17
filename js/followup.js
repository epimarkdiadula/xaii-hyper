/* =====================================================================
   followup.js — Follow-up Checkups (followup.html)
   - referral queue with search, status filter and sorting
   - patient / initial assessment summary
   - per-test actual result encoding, attachments and audit trail
   - cancel / not applicable with documented authorization
   - doctor review gate and final assessment link
   ===================================================================== */

initPage("followup");

const APPROVER_ROLES = ["Physician", "Administrator"];
const ENCODER_ROLES = ["Physician", "Administrator", "Nurse"];
let currentUser = null;
let canApprove = false;
let canEncode = false;
let referrals = [];
let currentReferral = null;
let query = "";
let statusFilter = "all";
let sortMode = "newest";
let pendingCancel = null;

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
  return CLASS_META[key] || { short: key || "—", tone: "caution", label: key || "—" };
}

function statusBadge(status) {
  const safe = status || "Awaiting Diagnostic Tests";
  return `<span class="badge tone-${statusTone(safe)}"><span class="dot bg-tone"></span> ${esc(safe)}</span>`;
}

function patientDob(ref) {
  return ref.dateOfBirth || (ref.snapshot && ref.snapshot.input && ref.snapshot.input.dateOfBirth) || "";
}

function computedAge(ref) {
  const dob = patientDob(ref);
  const fromDob = dob ? ageFromDob(dob) : null;
  if (fromDob != null) return fromDob;
  return ref.age != null ? ref.age : null;
}

function snapshotInput(ref) {
  return (ref.snapshot && ref.snapshot.input) || {};
}

function snapshotAssessment(ref) {
  return (ref.snapshot && ref.snapshot.assessment) || {};
}

function counts(ref) {
  return ref.counts || summarizeRequests(ref.requests || []);
}

function findRequest(referral, requestId) {
  return (referral.requests || []).find((q) => q.id === requestId) || null;
}

function fieldHint(f) {
  if (!f) return "";
  const parts = [];
  if (f.unit) parts.push(f.unit);
  if (f.ref) parts.push(`ref ${f.ref}`);
  return parts.join(" · ");
}

function userDisplayName() {
  return (currentUser && (currentUser.full_name || currentUser.name)) || "Clinician";
}

/* ------------------------------- list ----------------------------------- */
function renderStatusOptions() {
  const sel = $("#fu-status");
  if (!sel) return;
  sel.innerHTML =
    `<option value="all">All follow-up statuses</option>` +
    FOLLOWUP_STATUSES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
}

function renderStats() {
  const pendingTests = referrals.reduce((sum, r) => sum + counts(r).pending, 0);
  const awaitingReview = referrals.filter((r) => r.status === "Awaiting Doctor Review").length;
  const completed = referrals.filter((r) => r.status === "Results Complete" || r.status === "Assessment Completed").length;
  const active = referrals.length - referrals.filter((r) => r.status === "Assessment Completed").length;

  const cards = [
    ["Active follow-ups", String(active), "activity"],
    ["Pending diagnostic tests", String(pendingTests), "flask"],
    ["Awaiting doctor review", String(awaitingReview), "clipboard-list"],
    ["Completed workflows", String(completed), "heart-pulse"],
  ];
  $("#fu-stats").innerHTML = cards
    .map(
      ([label, value, iconName]) => `
      <div class="card stat-box">
        <p class="eyebrow">${esc(label)}</p>
        <p class="stat-box-val mono tabular">${esc(value)}</p>
        <span class="stat-icon">${icon(iconName, 18)}</span>
      </div>`,
    )
    .join("");
}

function filteredReferrals() {
  const q = query.trim().toLowerCase();
  const rows = referrals.filter((r) => {
    const hay = `${r.patientName || ""} ${r.patientId || ""} ${r.id} ${r.assessmentId || ""}`.toLowerCase();
    const matchQ = !q || hay.includes(q);
    const matchS = statusFilter === "all" || r.status === statusFilter;
    return matchQ && matchS;
  });
  const cmp = {
    newest: (a, b) => (a.referralDate < b.referralDate ? 1 : -1),
    oldest: (a, b) => (a.referralDate > b.referralDate ? 1 : -1),
    name: (a, b) => String(a.patientName || "").localeCompare(String(b.patientName || "")),
    progress: (a, b) => counts(b).percent - counts(a).percent,
    pending: (a, b) => counts(b).pending - counts(a).pending,
  };
  return rows.sort(cmp[sortMode] || cmp.newest);
}

function renderList() {
  renderStats();
  const rows = filteredReferrals();
  $("#fu-count").textContent = `${rows.length} of ${referrals.length} referred patients`;
  const body = $("#fu-body");
  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="10" class="empty-row">No referred patients match the current filters.</td></tr>`;
    return;
  }
  body.innerHTML = rows
    .map((r) => {
      const c = counts(r);
      const age = computedAge(r);
      return `
        <tr>
          <td class="mono xs nowrap">${esc(r.patientId || "—")}</td>
          <td>
            <span class="cell-name">${esc(r.patientName || "Unregistered")}</span>
            <span class="cell-sub mono">${esc(r.id)}</span>
          </td>
          <td class="mono tabular">${age != null ? age : "—"}</td>
          <td class="mono xs nowrap">${esc(formatEncounter(r.encounterAt || ""))}</td>
          <td class="mono xs nowrap">${esc(formatDate(r.referralDate))}</td>
          <td class="mono tabular">${c.requested}</td>
          <td class="mono tabular text-safe">${c.completed}</td>
          <td class="mono tabular ${c.pending ? "text-crisis" : ""}">${c.pending}</td>
          <td>${statusBadge(r.status)}${r.final ? `<span class="saved-tag">${r.finalStale ? "needs re-review" : "final"}</span>` : ""}</td>
          <td class="right nowrap">
            <button type="button" class="btn btn-ghost btn-sm" data-open-ref="${esc(r.id)}">${icon("folder-open", 16)} Open</button>
          </td>
        </tr>`;
    })
    .join("");
}

/* --------------------------- patient summary ---------------------------- */
function patientCardHtml(ref) {
  const input = snapshotInput(ref);
  const ai = snapshotAssessment(ref);
  const meta = classMeta(ai.classification || input.classification);
  const dob = patientDob(ref);
  const age = computedAge(ref);
  const symptoms = (typeof SYMPTOM_DEFS !== "undefined" ? SYMPTOM_DEFS : [])
    .filter((d) => input.symptoms && input.symptoms[d.key]).map((d) => d.label);
  const history = typeof historySummaryLines === "function"
    ? historySummaryLines(input)
    : (typeof HISTORY_DEFS !== "undefined" ? HISTORY_DEFS : [])
        .filter((d) => input.history && input.history[d.key]).map((d) => d.label);
  const bp = `${input.initialSystolic ?? input.systolic ?? "—"}/${input.initialDiastolic ?? input.diastolic ?? "—"}`;
  const risk = typeof ai.riskScore === "number" ? `${Math.round(ai.riskScore * 100)}%` : "—";

  return `
    <section class="card fu-card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <p class="eyebrow text-primary">Patient information</p>
          <h2 class="card-title">${esc(ref.patientName || "Unregistered patient")}</h2>
          <p class="muted xs mono">${esc(ref.patientId || "—")} · Referral ${esc(ref.id)}</p>
        </div>
        ${statusBadge(ref.status)}
      </header>
      <div class="fu-body">
        <div class="info-grid">
          <div class="info-cell"><span class="eyebrow">Patient ID</span><strong class="mono">${esc(ref.patientId || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Full name</span><strong>${esc(ref.patientName || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Date of birth</span><strong>${dob ? esc(formatDate(dob)) : "Not recorded"}</strong></div>
          <div class="info-cell"><span class="eyebrow">Computed age</span><strong>${age != null ? age + " years old" : "—"}</strong></div>
          <div class="info-cell"><span class="eyebrow">Gender</span><strong>${esc(ref.sex || input.sex || "—")}</strong></div>
          <div class="info-cell"><span class="eyebrow">Initial assessment date</span><strong>${esc(formatEncounter(ref.encounterAt || input.encounterAt || ""))}</strong></div>
          <div class="info-cell"><span class="eyebrow">Initial blood pressure</span><strong class="mono">${esc(bp)} mmHg</strong></div>
          <div class="info-cell"><span class="eyebrow">Heart rate</span><strong class="mono">${esc(input.heartRate ?? "—")} bpm</strong></div>
        </div>

        <div class="assessment-summary" style="margin-top:1rem;margin-bottom:0;padding-bottom:0;border-bottom:0">
          <div class="chip-lines" style="margin-top:0">
            <p><span class="eyebrow">Symptoms</span> <span>${symptoms.length ? symptoms.map(esc).join(", ") : "None reported"}</span></p>
            <p><span class="eyebrow">Medical history / risk factors</span> <span>${history.length ? history.map(esc).join(", ") : "None reported"}</span></p>
          </div>
        </div>

        <div class="ai-note">
          ${icon("cpu", 14)}
          <span><strong>Initial AI prediction (preliminary):</strong> ${esc(meta.label)} · estimated risk <span class="mono">${esc(risk)}</span> · triage ${esc(ai.triage || "—")}. This preliminary output is preserved and is not changed by the diagnostic results.</span>
        </div>
      </div>
    </section>`;
}

/* --------------------------- requested tests ---------------------------- */
function requestStateBadge(q) {
  if (q.status === "cancelled") return `<span class="badge tone-caution">Cancelled</span>`;
  if (q.status === "not_applicable") return `<span class="badge tone-caution">Not applicable</span>`;
  if (isRequestComplete(q)) return `<span class="badge tone-safe">Result encoded</span>`;
  return `<span class="badge tone-crisis">Pending</span>`;
}

function resultDisplayHtml(q) {
  if (!q.result) {
    if (q.status === "cancelled" || q.status === "not_applicable") {
      return `
        <div class="result-value" style="border-left-color:var(--caution);background:color-mix(in oklab,var(--caution) 7%,transparent)">
          <p class="bold">${esc(q.status === "cancelled" ? "Test cancelled" : "Marked not applicable")}</p>
          <p class="small">${esc(q.cancelReason || "No reason recorded.")}</p>
          <p class="xs muted">${q.cancelledByName ? `Authorized by ${esc(q.cancelledByName)}` : ""} ${q.cancelledAt ? `· ${esc(formatEncounter(q.cancelledAt))}` : ""}</p>
        </div>`;
    }
    return `<p class="muted small">No actual result has been encoded yet. Enter only values from the patient's report.</p>`;
  }

  const fields = resultFieldsFor(q.testCode);
  const json = q.result.resultJson || {};
  const rows = fields
    .filter((f) => json[f.key] !== undefined && json[f.key] !== "")
    .map(
      (f) => `<dt>${esc(f.label)}</dt><dd><strong>${esc(json[f.key])}</strong>${f.unit ? ` <span class="muted">${esc(f.unit)}</span>` : ""}${f.ref ? ` <span class="muted xs">(ref ${esc(f.ref)})</span>` : ""}</dd>`,
    )
    .join("");

  const known = new Set(fields.map((f) => f.key));
  const extras = Object.keys(json)
    .filter((k) => !known.has(k) && json[k] !== "")
    .map((k) => `<dt>${esc(k.replace(/_/g, " "))}</dt><dd>${esc(json[k])}</dd>`)
    .join("");

  const attachment = q.result.attachmentPath
    ? `<div class="attachment">${icon("folder-open", 14)} <a class="text-primary" href="api/download_attachment.php?requestId=${encodeURIComponent(q.id)}&inline=1" target="_blank" rel="noopener">${esc(q.result.attachmentName || "View attached report")}</a></div>`
    : "";

  return `
    <div class="result-value">
      <dl>${rows}${extras}</dl>
      <div class="attachment">
        ${icon("timer", 14)} Test date <strong>${esc(formatDate(q.result.testDate))}</strong>
        · Encoded by <strong>${esc(q.result.encodedByName || "—")}</strong>
      </div>
      ${q.result.updatedAt && q.result.createdAt && q.result.updatedAt !== q.result.createdAt
        ? `<div class="audit-note">Last edited ${esc(formatEncounter(q.result.updatedAt))}. Previous versions are retained in the audit trail.</div>`
        : `<div class="audit-note">Result recorded ${esc(formatEncounter(q.result.createdAt))}.</div>`}
      ${attachment}
    </div>`;
}

function resultControl(f, value) {
  const common = `data-result-key="${esc(f.key)}"`;
  if (f.type === "select") {
    return `<select class="input" ${common}>
      <option value="">— select —</option>
      ${(f.options || []).map((o) => `<option value="${esc(o)}" ${String(value) === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}
    </select>`;
  }
  if (f.type === "textarea") {
    return `<textarea class="input textarea" rows="2" ${common} placeholder="Enter the reported finding">${esc(value)}</textarea>`;
  }
  return `<input class="input mono" type="${f.type === "number" ? "number" : "text"}" ${f.type === "number" ? 'step="any"' : ""} ${common} value="${esc(value)}" placeholder="Enter actual value" />`;
}

function resultFormHtml(q) {
  if (!canEncode) return "";
  if (q.status === "cancelled" || q.status === "not_applicable") return "";
  const json = (q.result && q.result.resultJson) || {};
  const fields = resultFieldsFor(q.testCode);
  return `
    <form class="result-form" data-form-for="${esc(q.id)}" hidden>
      <p class="muted xs">Encode only values taken from the actual report. Blank fields stay blank — nothing is generated automatically.</p>
      <div class="form-grid">
        ${fields.map((f) => `
          <label class="field">
            <span class="field-label">${esc(f.label)} <span class="hint">${esc(fieldHint(f))}</span></span>
            ${resultControl(f, json[f.key] ?? "")}
          </label>`).join("")}
      </div>
      <div class="grid-2">
        <label class="field">
          <span class="field-label">Test date</span>
          <input class="input mono" type="date" data-test-date max="${todayIso()}" value="${esc(q.result && q.result.testDate ? q.result.testDate : todayIso())}" />
        </label>
        <label class="field">
          <span class="field-label">Encoding clinician</span>
          <input class="input" type="text" readonly value="${esc(userDisplayName())}" />
        </label>
      </div>
      <label class="field">
        <span class="field-label">Attach original report <span class="hint">PDF / JPG / PNG · max 10 MB</span></span>
        <input class="input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" data-attachment />
      </label>
      ${q.result && q.result.attachmentName ? `<p class="muted xs">Currently attached: ${esc(q.result.attachmentName)}</p>` : ""}
      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-sm" data-action="save-result" data-request="${esc(q.id)}">${icon("save", 16)} ${q.result ? "Save edited result" : "Save result"}</button>
        <button type="button" class="btn btn-outline btn-sm" data-action="close-form" data-request="${esc(q.id)}">Cancel</button>
      </div>
    </form>`;
}

function requestCardHtml(q, authorized) {
  const done = isRequestComplete(q);
  const resolved = q.status === "cancelled" || q.status === "not_applicable";
  const actions = [];
  if (canEncode && authorized && !resolved) {
    if (q.result) actions.push(`<button type="button" class="btn btn-outline btn-sm" data-action="encode" data-request="${esc(q.id)}">${icon("save", 14)} Edit result</button>`);
    else actions.push(`<button type="button" class="btn btn-primary btn-sm" data-action="encode" data-request="${esc(q.id)}">${icon("save", 14)} Encode result</button>`);
  }
  if (canApprove && !done) {
    actions.push(`<button type="button" class="btn btn-ghost btn-sm text-crisis" data-action="open-cancel" data-request="${esc(q.id)}">${icon("alert-triangle", 14)} Cancel / N/A</button>`);
  }
  if (q.result || resolved) {
    actions.push(`<button type="button" class="btn btn-ghost btn-sm" data-action="audit" data-request="${esc(q.id)}">${icon("history", 14)} Audit trail</button>`);
  }

  return `
    <article class="request-card" data-request-card="${esc(q.id)}">
      <header class="request-head">
        <div>
          <p class="eyebrow">${esc(q.testCategory)}</p>
          <h4 class="card-title-sm">${esc(q.testName)}</h4>
          <div class="request-meta">
            <span>Requested ${esc(formatDate(q.requestedAt))}</span>
            <span>${requestStateBadge(q)}</span>
            <span>Result: ${esc(q.resultStatus === "cancelled" ? "cancelled" : q.resultStatus === "not_applicable" ? "not applicable" : q.resultStatus === "completed" ? "encoded" : "pending")}</span>
          </div>
        </div>
        <div class="request-actions">${actions.join("")}</div>
      </header>
      <div class="request-body">
        ${q.clinicalNote ? `<p class="small"><span class="eyebrow">Clinical reason</span><br/>${esc(q.clinicalNote)}</p>` : ""}
        ${resultDisplayHtml(q)}
        ${resultFormHtml(q)}
      </div>
    </article>`;
}

function testsCardHtml(ref) {
  const c = counts(ref);
  return `
    <section class="card fu-card">
      <header class="card-head card-head-wrap">
        <div class="grow-left">
          <h2 class="card-title">Requested diagnostic tests</h2>
          <p class="muted xs">${c.requested} requested · ${c.completed} completed · ${c.pending} pending</p>
        </div>
        <span class="selected-count">${c.percent}% complete</span>
      </header>
      <div class="fu-body">
        <div class="progress">
          <div class="progress-meta">
            <span>Completion progress</span>
            <strong class="mono">${c.percent}%</strong>
          </div>
          <div class="progress-track"><div class="progress-bar" style="width:${c.percent}%"></div></div>
        </div>
        ${!ref.authorizedAt ? `<p class="page-alert info" style="margin-bottom:.75rem">${icon("shield-alert", 16)} <span>Results cannot be encoded until a physician authorizes the referral.</span></p>` : ""}
        <div class="stack-sm">
          ${(ref.requests || []).length
            ? ref.requests.map((q) => requestCardHtml(q, !!ref.authorizedAt)).join("")
            : `<p class="muted small">No diagnostic tests are attached to this referral.</p>`}
        </div>
      </div>
    </section>`;
}

function visitsCardHtml(ref) {
  const visits = ref.visits || [];
  return `
    <section class="card fu-card">
      <header class="card-head card-head-col">
        <h2 class="card-title">Follow-up visits</h2>
        <p class="muted xs">Record additional consultations without changing the encoded results.</p>
      </header>
      <div class="fu-body">
        ${visits.length
          ? `<div class="visit-list">${visits.map((v) => `
              <div class="visit-item">
                <p class="eyebrow">${esc(formatEncounter(v.visitDate))}</p>
                <p>${esc(v.notes)}</p>
                <p class="muted xs">Recorded by ${esc(v.doctorName || "—")}</p>
              </div>`).join("")}</div>`
          : `<p class="muted small">No additional follow-up visits recorded yet.</p>`}
        <div class="diag-section">
          <div class="grid-2">
            <label class="field">
              <span class="field-label">Visit date</span>
              <input class="input mono" type="datetime-local" id="visit-date" value="${localNow()}" />
            </label>
            <label class="field">
              <span class="field-label">Clinician</span>
              <input class="input" type="text" readonly value="${esc(userDisplayName())}" />
            </label>
          </div>
          <label class="field">
            <span class="field-label">Follow-up notes</span>
            <textarea class="input textarea" id="visit-notes" rows="3" placeholder="Interval history, adherence, symptoms, and plan discussed."></textarea>
          </label>
          <div class="btn-row diag-actions">
            <button type="button" class="btn btn-outline" data-action="add-visit">${icon("save", 16)} Record visit</button>
          </div>
        </div>
      </div>
    </section>`;
}

function reviewCardHtml(ref) {
  const c = counts(ref);
  const allResolved = c.requested > 0 && c.pending === 0;
  const review = ref.review;
  const reviewValid = !!ref.reviewValid;
  const final = ref.final;

  const gate = (ok, label) => `
    <div class="gate-item">
      <span class="${ok ? "gate-ok" : "gate-wait"}">${icon(ok ? "check" : "timer", 15)}</span>
      <span>${esc(label)}</span>
    </div>`;

  let reviewBlock = "";
  if (allResolved && !reviewValid) {
    reviewBlock = `
      ${review ? `<p class="small text-caution">Results changed after the previous review. A fresh doctor review is required before finalization.</p>` : ""}
      <label class="field">
        <span class="field-label">Doctor review note</span>
        <textarea class="input textarea" id="review-note" rows="3" placeholder="Summarise what was reviewed and whether the results are acceptable for the final assessment.">${esc(review ? review.reviewNote || "" : "")}</textarea>
      </label>
      <div class="btn-row diag-actions">
        <button type="button" class="btn btn-primary" data-action="review">${icon("shield-alert", 16)} Review results</button>
      </div>
      <p class="muted xs">Reviewing marks all encoded results as checked. If a result is later edited, the review becomes stale and must be repeated.</p>`;
  } else if (reviewValid) {
    reviewBlock = `
      <div class="result-value" style="border-left-color:var(--safe)">
        <p class="bold text-safe">Results reviewed</p>
        <p class="small">${esc(review.reviewedByName || "Physician")} · ${esc(formatEncounter(review.reviewedAt))}</p>
        ${review.reviewNote ? `<p class="small">${esc(review.reviewNote)}</p>` : ""}
      </div>`;
  } else {
    reviewBlock = `<p class="muted small">A doctor review becomes available once every requested test has an encoded result or an authorized cancellation.</p>`;
  }

  let finalBlock = "";
  if (allResolved && reviewValid) {
    finalBlock = final
      ? `<a class="btn btn-secondary" href="final-assessment.html?id=${encodeURIComponent(ref.id)}">${icon("clipboard-list", 16)} ${ref.finalStale ? "Review final assessment" : "Open final assessment"}</a>`
      : `<a class="btn btn-primary" href="final-assessment.html?id=${encodeURIComponent(ref.id)}">${icon("clipboard-list", 16)} Proceed to final assessment</a>`;
  } else {
    finalBlock = `<button type="button" class="btn btn-secondary" disabled>${icon("clipboard-list", 16)} Final assessment locked</button>`;
  }

  return `
    <section class="card fu-card">
      <header class="card-head card-head-col">
        <h2 class="card-title">Completion &amp; doctor review</h2>
        <p class="muted xs">The final assessment is gated by encoded results and a current review.</p>
      </header>
      <div class="fu-body">
        <div class="progress">
          <div class="progress-meta"><span>Completion</span><strong class="mono">${c.percent}%</strong></div>
          <div class="progress-track"><div class="progress-bar" style="width:${c.percent}%"></div></div>
        </div>
        <div class="gate-list">
          ${gate(!!ref.authorizedAt, ref.authorizedAt ? "Referral authorized" : "Referral awaiting authorization")}
          ${gate(allResolved, allResolved ? "All tests completed or authorized as cancelled / N/A" : `${c.pending} test${c.pending === 1 ? "" : "s"} still pending`)}
          ${gate(reviewValid, reviewValid ? "Current doctor review signed" : "Doctor review pending")}
          ${gate(!!final, final ? (ref.finalStale ? "Final assessment needs re-review" : "Final assessment saved") : "Final assessment not yet completed")}
        </div>
        <div class="diag-section">${reviewBlock}</div>
        <div class="btn-row diag-actions">${finalBlock}
          <a class="btn btn-ghost" href="diagnostics.html?assessment=${encodeURIComponent(ref.assessmentId)}">${icon("folder-open", 16)} Referral</a>
        </div>
      </div>
    </section>`;
}

function referralCardHtml(ref) {
  return `
    <section class="card fu-card">
      <header class="card-head card-head-col">
        <h2 class="card-title">Referral authorization</h2>
        <p class="muted xs">Only authorized referrals accept encoded results.</p>
      </header>
      <div class="fu-body">
        <div class="info-grid">
          <div class="info-cell info-cell-wide"><span class="eyebrow">Referral number</span><strong class="mono">${esc(ref.id)}</strong></div>
          <div class="info-cell info-cell-wide"><span class="eyebrow">Assessment reference</span><strong class="mono">${esc(ref.assessmentId)}</strong></div>
          <div class="info-cell info-cell-wide"><span class="eyebrow">Referring doctor</span><strong>${esc(ref.referringDoctor || "—")}</strong></div>
          <div class="info-cell info-cell-wide"><span class="eyebrow">Authorized</span><strong>${ref.authorizedAt ? `${esc(ref.authorizedByName || "Physician")}<br/><span class="muted xs">${esc(formatEncounter(ref.authorizedAt))}</span>` : `<span class="text-crisis">Not authorized yet</span>`}</strong></div>
          <div class="info-cell info-cell-wide"><span class="eyebrow">Reason for referral</span><strong>${esc(ref.reason || "—")}</strong></div>
        </div>
      </div>
    </section>`;
}

/* ------------------------------- detail --------------------------------- */
function renderDetail() {
  const ref = currentReferral;
  const section = $("#detail-section");
  section.hidden = false;
  $("#detail-main").innerHTML = `${patientCardHtml(ref)}${testsCardHtml(ref)}${visitsCardHtml(ref)}`;
  $("#detail-side").innerHTML = `${reviewCardHtml(ref)}${referralCardHtml(ref)}`;
  section.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function openDetail(id, silent = false) {
  const data = await apiGet(`api/diagnostics.php?view=detail&id=${encodeURIComponent(id)}`);
  if (!data.ok || !data.referral) {
    showAlert(data.message || "Could not load this follow-up record.");
    return;
  }
  currentReferral = data.referral;
  const section = $("#detail-section");
  if (!silent) section.hidden = false;
  $("#detail-main").innerHTML = `${patientCardHtml(currentReferral)}${testsCardHtml(currentReferral)}${visitsCardHtml(currentReferral)}`;
  $("#detail-side").innerHTML = `${reviewCardHtml(currentReferral)}${referralCardHtml(currentReferral)}`;
  if (!silent) {
    history.replaceState(null, "", `followup.html?id=${encodeURIComponent(id)}`);
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

async function refreshAll(preserveDetail = true) {
  const data = await apiGet("api/diagnostics.php");
  if (data.ok && Array.isArray(data.referrals)) {
    referrals = data.referrals;
    renderList();
  }
  if (preserveDetail && currentReferral) {
    await openDetail(currentReferral.id, true);
  }
}

/* ---------------------------- result encoding --------------------------- */
async function uploadFile(file) {
  if (!file) return null;
  if (file.size > 10 * 1024 * 1024) {
    showAlert("The attachment must be 10 MB or smaller.");
    return null;
  }
  if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) {
    showAlert("Only PDF, JPG, PNG, or WEBP reports are accepted.");
    return null;
  }
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("api/upload_result.php", { method: "POST", body: fd, credentials: "same-origin" });
  let data = {};
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!data.ok) {
    showAlert(data.message || "The report could not be uploaded.");
    return null;
  }
  return data;
}

async function saveResult(requestId, card) {
  const form = $(".result-form", card);
  if (!form) return;
  const request = findRequest(currentReferral, requestId);
  const result = {};
  form.querySelectorAll("[data-result-key]").forEach((el) => {
    const key = el.dataset.resultKey;
    const value = (el.value || "").trim();
    if (value !== "") result[key] = value;
  });

  const fileInput = $("[data-attachment]", form);
  const file = fileInput && fileInput.files ? fileInput.files[0] : null;
  let attachmentPath = request && request.result ? request.result.attachmentPath : null;
  let attachmentName = request && request.result ? request.result.attachmentName : null;
  if (file) {
    const uploaded = await uploadFile(file);
    if (!uploaded) return;
    attachmentPath = uploaded.path;
    attachmentName = uploaded.name;
  }

  if (!Object.keys(result).length && !attachmentPath) {
    showAlert("Enter at least one actual result value or attach the original report.");
    return;
  }

  const saveBtn = $('[data-action="save-result"]', form);
  if (saveBtn) { saveBtn.disabled = true; saveBtn.innerHTML = `${icon("timer", 16)} Saving…`; }

  const data = await apiPost("api/test_results.php", {
    requestId,
    result,
    testDate: ($("[data-test-date]", form) || {}).value || todayIso(),
    attachmentPath,
    attachmentName,
  });

  if (!data.ok) {
    showAlert(data.message || "Could not save the result.");
    if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = `${icon("save", 16)} Save result`; }
    return;
  }

  toast(data.action === "created" ? "Diagnostic result encoded" : "Diagnostic result updated", {
    type: "success",
    description: "The audit trail keeps the previous version when a result is edited.",
  });
  await refreshAll(true);
}

/* --------------------------- review / visits ---------------------------- */
async function submitReview() {
  if (!currentReferral) return;
  if (!canApprove) {
    showAlert("Only a Physician or Administrator can review results.");
    return;
  }
  const note = ($("#review-note") || {}).value || "";
  const data = await apiPost("api/diagnostics.php", {
    action: "review",
    referralId: currentReferral.id,
    reviewNote: note,
  });
  if (!data.ok) {
    showAlert(data.message || "Could not record the review.");
    return;
  }
  toast("Results reviewed", { type: "success", description: "The final clinical assessment can now be prepared." });
  await refreshAll(true);
}

async function addVisit() {
  if (!currentReferral) return;
  const notes = ($("#visit-notes") || {}).value || "";
  const visitDate = ($("#visit-date") || {}).value || "";
  if (!notes.trim()) {
    showAlert("Enter follow-up notes before saving the visit.");
    return;
  }
  const data = await apiPost("api/diagnostics.php", {
    action: "add-visit",
    referralId: currentReferral.id,
    notes,
    visitDate,
  });
  if (!data.ok) {
    showAlert(data.message || "Could not record the follow-up visit.");
    return;
  }
  toast("Follow-up visit recorded", { type: "success" });
  await refreshAll(true);
}

/* ---------------------------- cancel dialog ----------------------------- */
function openCancel(requestId) {
  if (!canApprove) {
    showAlert("Only a Physician or Administrator can authorize cancellation.");
    return;
  }
  const request = findRequest(currentReferral, requestId);
  if (!request) return;
  pendingCancel = request;
  $("#cancel-test-name").textContent = `${request.testName} · ${request.testCategory}`;
  $("#cancel-kind").value = "cancelled";
  $("#cancel-reason").value = "";
  $("#cancel-dialog").showModal();
}

async function confirmCancel(event) {
  event.preventDefault();
  if (!pendingCancel) return;
  const reason = ($("#cancel-reason") || {}).value || "";
  if (reason.trim().length < 5) {
    showAlert("Document the reason (at least 5 characters) for cancelling or marking the test not applicable.");
    return;
  }
  const kind = ($("#cancel-kind") || {}).value || "cancelled";
  const data = await apiPost("api/diagnostics.php", {
    action: "cancel-test",
    requestId: pendingCancel.id,
    kind,
    reason,
  });
  if (!data.ok) {
    showAlert(data.message || "Could not update the test.");
    return;
  }
  $("#cancel-dialog").close();
  pendingCancel = null;
  toast(kind === "cancelled" ? "Test cancelled with documented reason" : "Test marked not applicable", {
    type: "success",
    description: "The authorizing user and reason are stored in the audit trail.",
  });
  await refreshAll(true);
}

/* ----------------------------- audit dialog ----------------------------- */
function auditChangeHtml(entry, request) {
  const fields = resultFieldsFor(request.testCode);
  const labelFor = (key) => {
    const f = fields.find((x) => x.key === key);
    return f ? f.label : key.replace(/_/g, " ");
  };
  if (entry.action === "cancelled" || entry.action === "not_applicable") {
    const n = entry.newJson || {};
    return `<p class="small">Status changed to <strong>${esc(n.status || entry.action)}</strong></p>${n.reason ? `<p class="small">Reason: ${esc(n.reason)}</p>` : ""}`;
  }
  const oldJ = entry.oldJson || {};
  const newJ = entry.newJson || {};
  const keys = Array.from(new Set([...Object.keys(oldJ), ...Object.keys(newJ)]));
  const changed = keys.filter((k) => String(oldJ[k] ?? "") !== String(newJ[k] ?? ""));
  if (!changed.length) return `<p class="muted small">No value changes recorded.</p>`;
  return `<dl class="audit-change">${changed
    .map((k) => `<dt>${esc(labelFor(k))}</dt><dd>${oldJ[k] !== undefined ? `<span class="muted">${esc(oldJ[k])}</span> → ` : ""}<strong>${esc(newJ[k] ?? "—")}</strong></dd>`)
    .join("")}</dl>`;
}

async function showAudit(requestId) {
  const request = findRequest(currentReferral, requestId);
  if (!request) return;
  const data = await apiGet(`api/test_results.php?requestId=${encodeURIComponent(requestId)}`);
  if (!data.ok) {
    showAlert(data.message || "Could not load the audit trail.");
    return;
  }
  $("#audit-subtitle").textContent = `${request.testName} · ${request.testCategory}`;
  const entries = data.audit || [];
  $("#audit-body").innerHTML = entries.length
    ? entries
        .map((e) => `
          <div class="audit-entry">
            <div class="audit-entry-head">
              <span class="badge tone-${e.action === "created" ? "safe" : e.action === "updated" ? "caution" : "crisis"}">${esc(e.action)}</span>
              <strong>${esc(e.changedByName || "—")}</strong>
              <span class="muted xs">${esc(formatEncounter(e.createdAt))}</span>
            </div>
            ${auditChangeHtml(e, request)}
          </div>`)
        .join("")
    : `<p class="muted small">No audit entries are recorded for this test yet.</p>`;
  $("#audit-dialog").showModal();
}

/* -------------------------------- events -------------------------------- */
function bindStaticEvents() {
  $("#btn-diagnostics").innerHTML = `${icon("folder-open", 16)} Diagnostic Tests`;
  $("#search-icon").innerHTML = icon("search", 16);
  $("#cancel-close").innerHTML = icon("x", 16);
  $("#audit-close").innerHTML = icon("x", 16);

  $("#fu-search").addEventListener("input", (e) => { query = e.target.value; renderList(); });
  $("#fu-status").addEventListener("change", (e) => { statusFilter = e.target.value; renderList(); });
  $("#fu-sort").addEventListener("change", (e) => { sortMode = e.target.value; renderList(); });

  $("#fu-body").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-ref]");
    if (btn) openDetail(btn.dataset.openRef);
  });

  $("#detail-section").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const requestId = btn.dataset.request;
    const card = btn.closest("[data-request-card]");

    if (action === "encode") {
      const form = card ? $(".result-form", card) : null;
      if (form) form.hidden = !form.hidden;
    }
    if (action === "close-form") {
      const form = card ? $(".result-form", card) : null;
      if (form) form.hidden = true;
    }
    if (action === "save-result" && requestId && card) saveResult(requestId, card);
    if (action === "open-cancel" && requestId) openCancel(requestId);
    if (action === "audit" && requestId) showAudit(requestId);
    if (action === "review") submitReview();
    if (action === "add-visit") addVisit();
  });

  $("#cancel-form").addEventListener("submit", confirmCancel);
  $("#cancel-close").addEventListener("click", () => $("#cancel-dialog").close());
  $("#cancel-abort").addEventListener("click", () => $("#cancel-dialog").close());
  $("#cancel-dialog").addEventListener("click", (e) => {
    if (e.target === $("#cancel-dialog")) $("#cancel-dialog").close();
  });
  $("#audit-close").addEventListener("click", () => $("#audit-dialog").close());
  $("#audit-dialog").addEventListener("click", (e) => {
    if (e.target === $("#audit-dialog")) $("#audit-dialog").close();
  });
}

/* -------------------------------- boot ---------------------------------- */
async function boot() {
  renderStatusOptions();
  bindStaticEvents();
  renderStats();

  const session = await sessionUser();
  if (!session) {
    window.location.replace("login.html");
    return;
  }
  currentUser = session;
  canApprove = APPROVER_ROLES.includes(session.role);
  canEncode = ENCODER_ROLES.includes(session.role);

  const data = await apiGet("api/diagnostics.php");
  if (data.ok && Array.isArray(data.referrals)) referrals = data.referrals;
  renderList();

  const params = new URLSearchParams(window.location.search);
  const wanted = params.get("id");
  if (wanted) openDetail(wanted);
}

boot();
