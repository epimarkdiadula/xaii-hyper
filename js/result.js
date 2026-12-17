/* =====================================================================
   result.js — the Assessment RESULT page (result.html) and the result
   panels shared with the Assessment page.
   ===================================================================== */

// The most recent assessment result (used by tooltips and the report)
let latest = null;

const GROUP_LABEL = {
  vitals: "Vital sign",
  demographics: "Demographic",
  symptoms: "Symptom",
  history: "History",
  labs: "Laboratory",
};

/* ---------- RESULT PANELS ---------- */
function diagnosisHtml(a) {
  const i = state.input;
  const meta = CLASS_META[a.classification];
  const isCrisis = meta.tone === "crisis";
  const circ = 2 * Math.PI * 30;

  const redFlags = a.redFlags.length
    ? `<div class="redflag-box">
         <p class="redflag-title">${icon("alert-triangle", 14)} ${a.classification === "emergency" ? "Target-organ damage indicators" : "Red-flag findings"}</p>
         <ul class="redflag-list">${a.redFlags.map((r) => `<li><span class="bullet"></span>${esc(r)}</li>`).join("")}</ul>
       </div>`
    : "";

  return `
    <section class="card diagnosis tone-${meta.tone} ${isCrisis ? "is-crisis" : ""}">
      <div class="diagnosis-stripe bg-tone"></div>
      <div class="diagnosis-grid">
        <div>
          <div class="badge-row">
            <span class="badge tone-${meta.tone}">${icon(isCrisis ? "siren" : "shield-alert", 14)} ${meta.short}</span>
            <span class="badge tone-${a.triage.tone}"><span class="dot bg-tone"></span> ${a.triage.label}</span>
          </div>

          <h2 class="diagnosis-title">${meta.label}</h2>
          <p class="muted small">Guideline range: <strong class="fg">${meta.range}</strong> · ACC/AHA 2017 / PSH 2020</p>

          <div class="vitals-line">
            <div>
              <p class="eyebrow">Blood pressure</p>
              <p class="bp-big mono tabular text-tone">${i.systolic}<span class="slash">/</span>${i.diastolic}<span class="bp-unit">mmHg</span></p>
            </div>
            <div class="mini-grid">
              ${miniHtml("HR", i.heartRate, "bpm")}
              ${miniHtml("SpO₂", i.spo2, "%", i.spo2 < 94)}
              ${miniHtml("RR", i.respiratoryRate, "/min")}
            </div>
          </div>

          <p class="small triage-line"><strong>${a.triage.label}:</strong> <span class="muted">${a.triage.detail}</span></p>
          ${redFlags}
        </div>

        <div class="confidence-panel">
          <div class="confidence-top">
            <svg width="76" height="76" viewBox="0 0 76 76" class="ring">
              <circle cx="38" cy="38" r="30" fill="none" stroke="var(--border)" stroke-width="7" />
              <circle cx="38" cy="38" r="30" fill="none" stroke="var(--${meta.tone})" stroke-width="7" stroke-linecap="round"
                stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - a.confidence)}" />
            </svg>
            <div>
              <p class="eyebrow">Diagnostic confidence</p>
              <p class="conf-big mono tabular">${pct(a.confidence)}%</p>
              <p class="muted xs conf-note">Episode probability ${pct(a.riskScore)}% · 95% CI ${pct(a.uncertainty.interval[0])}–${pct(a.uncertainty.interval[1])}%</p>
            </div>
          </div>

          <div>
            <div class="risk-head eyebrow"><span>Hypertensive-episode risk</span><span class="mono tabular">${pct(a.riskScore)}%</span></div>
            <div class="risk-track"><div class="risk-fill" style="width:${pct(a.riskScore)}%"></div></div>
          </div>

          <div class="metric-grid">
            ${metricHtml("Epistemic (data)", `${pct(a.uncertainty.epistemic)}%`, "missing inputs")}
            ${metricHtml("Aleatoric (margin)", `${pct(a.uncertainty.aleatoric)}%`, "threshold proximity")}
            ${metricHtml("Model output f(x)", a.logit.toFixed(2), "log-odds")}
            ${metricHtml("Red flags", String(a.redFlags.length), `${a.symptomCount} symptoms`)}
          </div>

          <div class="btn-row">
            <button type="button" class="btn btn-primary grow" data-action="save">${icon("save", 16)} Save assessment</button>
            <button type="button" class="btn btn-outline" data-action="report">${icon("printer", 16)} Report</button>
          </div>
        </div>
      </div>
    </section>`;
}

function miniHtml(label, value, unit, warn = false) {
  return `<div><p class="eyebrow">${label}</p><p class="mini-val mono tabular ${warn ? "text-crisis" : ""}">${value}<span class="mini-unit">${unit}</span></p></div>`;
}

function metricHtml(label, value, hint) {
  return `<div class="metric"><p class="eyebrow xs2">${label}</p><p class="metric-val mono tabular">${value}</p><p class="muted xs2">${hint}</p></div>`;
}

function importanceHtml(a) {
  const data = a.contributions.slice(0, 12);
  const maxAbs = Math.max(0.5, ...data.map((d) => Math.abs(d.value)));
  const domain = maxAbs * 1.1;
  const sumPos = a.contributions.filter((c) => c.value > 0).reduce((s, c) => s + c.value, 0);
  const sumNeg = a.contributions.filter((c) => c.value < 0).reduce((s, c) => s + c.value, 0);

  const rows = data
    .map((d, idx) => {
      const pos = d.value >= 0;
      const w = (Math.abs(d.value) / domain) * 50;
      const barStyle = pos ? `left:50%;width:${w}%` : `right:50%;width:${w}%`;
      const valStyle = pos ? `left:calc(50% + ${w}% + 5px)` : `right:calc(50% + ${w}% + 5px)`;
      const text = d.value > 0 ? `+${d.value.toFixed(2)}` : d.value.toFixed(2);
      return `
        <div class="fi-row" data-idx="${idx}">
          <span class="fi-label">${esc(d.label)}</span>
          <div class="fi-track">
            <span class="fi-zero"></span>
            <span class="fi-bar ${pos ? "pos" : "neg"}" style="${barStyle}"></span>
            <span class="fi-value mono" style="${valStyle}">${text}</span>
          </div>
        </div>`;
    })
    .join("");

  const tick = (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));

  return `
    <section class="card">
      <header class="card-head card-head-split">
        <div>
          <h3 class="card-title">SHAP feature contributions</h3>
          <p class="muted xs">Additive log-odds attribution of each input to the hypertensive-episode prediction (top ${data.length})</p>
        </div>
        <div class="legend">
          <span><span class="swatch bg-crisis"></span> Increases risk (+)</span>
          <span><span class="swatch bg-safe"></span> Decreases risk (−)</span>
        </div>
      </header>
      <div class="fi-chart">
        ${rows}
        <div class="fi-row fi-axis">
          <span></span>
          <div class="fi-track fi-ticks mono">
            <span>${tick(-domain)}</span><span>0.0</span><span>${tick(domain)}</span>
          </div>
        </div>
      </div>
      <div class="stat-strip">
        ${statHtml("Base value E[f(x)]", INTERCEPT.toFixed(2))}
        ${statHtml("Σ positive", `+${sumPos.toFixed(2)}`, "text-crisis")}
        ${statHtml("Σ negative", sumNeg.toFixed(2), "text-safe")}
        ${statHtml("Output f(x) → P", `${a.logit.toFixed(2)} → ${pct(a.riskScore)}%`)}
      </div>
    </section>`;
}

function statHtml(label, value, toneClass = "") {
  return `<div class="stat"><p class="eyebrow xs2">${label}</p><p class="stat-val mono tabular ${toneClass}">${value}</p></div>`;
}

function narrativeHtml(a) {
  const sections = a.narrative
    .map((s) => `<div><h4 class="narr-title">${esc(s.title)}</h4><p class="narr-text">${esc(s.text)}</p></div>`)
    .join("");

  const critical = a.criticalIndicators.length
    ? `<ul class="crit-list">${a.criticalIndicators
        .map((c) => `<li><span class="bullet-lg"></span><span>${esc(c)}</span></li>`)
        .join("")}</ul>`
    : `<p class="muted small crit-empty">No critical indicators identified for this encounter.</p>`;

  return `
    <section class="card">
      <header class="card-head">
        <span class="icon-box">${icon("cpu", 16)}</span>
        <div>
          <h3 class="card-title">AI clinical reasoning</h3>
          <p class="muted xs">Plain-language justification generated from the SHAP decomposition</p>
        </div>
      </header>
      <div class="narrative-grid">
        <div class="stack-sm2">${sections}</div>
        <aside class="crit-box">
          <p class="eyebrow crit-head">${icon("sparkles", 14)} Critical indicators</p>
          ${critical}
        </aside>
      </div>
    </section>`;
}

function blockHtml(iconName, title, items, tone, note = "") {
  return `
    <section class="card tone-${tone}">
      <header class="card-head card-head-sm">
        <span class="icon-box-sm bg-tone-soft text-tone">${icon(iconName, 16)}</span>
        <h4 class="card-title-sm">${title}</h4>
      </header>
      <ol class="rec-list">
        ${items.map((it, n) => `<li><span class="num">${n + 1}</span><span class="rec-text">${esc(it)}</span></li>`).join("")}
      </ol>
      ${note ? `<p class="rec-note">${note}</p>` : ""}
    </section>`;
}

function decisionHtml(a) {
  const meta = CLASS_META[a.classification];
  const nurseNote =
    state.role === "Triage Nurse"
      ? "Pharmacologic decisions require physician review — shown for situational awareness."
      : "";

  return `
    <div class="stack-sm">
      <div class="triage-banner badge-box tone-${a.triage.tone}">
        <span class="triage-icon bg-tone">${icon("siren", 20)}</span>
        <div class="triage-main">
          <p class="eyebrow triage-eyebrow">Triage priority</p>
          <p class="triage-label">${a.triage.label}</p>
          <p class="small">${a.triage.detail}</p>
        </div>
        <div class="triage-side xs">
          <p>${meta.label}</p>
          <p class="mono">${meta.range}</p>
        </div>
      </div>

      <div class="grid-rec">
        ${blockHtml("ambulance", "Immediate actions &amp; assessment", a.recommendations.immediate, "crisis")}
        ${blockHtml("pill", "Medication assessment", a.recommendations.medication, "urgent", nurseNote)}
        ${blockHtml("heart-handshake", "Lifestyle guidance", a.recommendations.lifestyle, "safe")}
        ${blockHtml("book-marked", "Referral &amp; follow-up protocol", a.recommendations.referral, "caution")}
      </div>

      <div class="evidence">
        <p class="eyebrow">Evidence base</p>
        <ul class="evidence-list">${GUIDELINE_REFERENCES.map((g) => `<li>• ${esc(g)}</li>`).join("")}</ul>
      </div>
    </div>`;
}

function renderResults() {
  latest = assess(state.input);
  const d = $("#diagnosis");
  if (d) d.innerHTML = diagnosisHtml(latest);
  const imp = $("#importance");
  if (imp) imp.innerHTML = importanceHtml(latest);
  const nar = $("#narrative");
  if (nar) nar.innerHTML = narrativeHtml(latest);
  const dec = $("#decision");
  if (dec) dec.innerHTML = decisionHtml(latest);
  renderAIExplanation().then(() => renderAIPlanRationale());
  renderMLResult();
}

function buildMLPayload() {
  const i = state.input;
  return {
    RIDAGEYR: i.age,
    RIAGENDR: i.sex === "Male" ? 1 : 2,
    BPQ020: i.history.priorHypertension ? 1 : 2,
    BPQ150: i.history.onAntihypertensives ? 1 : 2,
  };
}

async function renderMLResult() {
  const host = $("#ml-result");
  if (!host) return;
  host.innerHTML = `
    <section class="card">
      <header class="card-head">
        <span class="icon-box">${icon("cpu", 16)}</span>
        <div>
          <h3 class="card-title">Machine Learning Model (NHANES)</h3>
          <p class="muted xs">Loading prediction and SHAP explanation...</p>
        </div>
      </header>
    </section>`;

  try {
    const predRes = await fetch("api/ml_predict.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildMLPayload()),
    });
    const predData = await predRes.json();
    if (!predData.ok) throw new Error(predData.message || "Prediction failed");

    const expRes = await fetch("api/ml_explain.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildMLPayload()),
    });
    const expData = await expRes.json();

    const r = predData.result;
    const e = expData.ok ? expData.result : null;
    const top = e && Array.isArray(e.contributions) ? e.contributions.slice(0, 8) : [];

    host.innerHTML = `
      <section class="card">
        <header class="card-head">
          <span class="icon-box">${icon("cpu", 16)}</span>
          <div>
            <h3 class="card-title">Machine Learning Model (NHANES)</h3>
            <p class="muted xs">${esc(r.model_version)} · screening support only</p>
          </div>
        </header>
        <div class="card-body">
          <p><strong>Prediction:</strong> ${esc(r.prediction)} (${Math.round(r.probability * 100)}%)</p>
          <p class="muted xs">${esc(r.disclaimer)}</p>
          ${top.length ? `<ul class="crit-list">${top.map((c) => `<li><span class="bullet-lg"></span><span>${esc(c.feature)}: ${Number(c.shap).toFixed(3)}</span></li>`).join("")}</ul>` : ""}
        </div>
      </section>`;
  } catch (err) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head">
          <span class="icon-box">${icon("cpu", 16)}</span>
          <div>
            <h3 class="card-title">Machine Learning Model (NHANES)</h3>
            <p class="muted xs">Unavailable: ${esc(err.message)}</p>
          </div>
        </header>
      </section>`;
  }
}

/* ---------- local AI explanation (Ollama) with deterministic fallback ---------- */
function buildAIPayload(focus = "result") {
  const a = latest;
  const i = state.input;
  const meta = CLASS_META[a.classification];
  const payload = {
    // No patient name, ID, or free-text identifiers are sent.
    focus,
    classification: meta.label,
    blood_pressure: `${i.systolic}/${i.diastolic} mmHg`,
    heart_rate: `${i.heartRate} bpm`,
    risk_percent: Math.round(a.riskScore * 100),
    confidence_percent: Math.round(a.confidence * 100),
    triage: a.triage.label,
    guideline: "2017 ACC/AHA hypertension guideline",
    top_factors: a.contributions.slice(0, 6).map((c) => {
      const magnitude = Math.abs(c.value);
      const strength = magnitude >= 1 ? "strong" : magnitude >= 0.4 ? "moderate" : "mild";
      return {
        factor: c.label,
        effect: c.value >= 0 ? "increases risk" : "decreases risk",
        strength,
      };
    }),
    red_flags: a.redFlags.slice(0, 6),
    history_factors: typeof historySummaryLines === "function" ? historySummaryLines(i) : [],
  };

  if (focus === "plan") {
    // The rule-based care plan is supplied only so the model can explain it.
    payload.care_plan = {
      immediate: a.recommendations.immediate.slice(0, 4),
      medication: a.recommendations.medication.slice(0, 4),
      lifestyle: a.recommendations.lifestyle.slice(0, 4),
      referral: a.recommendations.referral.slice(0, 3),
    };
  }
  return payload;
}

function fallbackExplanation(a) {
  const meta = CLASS_META[a.classification];
  const sections = (a.narrative || [])
    .filter((s) => /rationale|driver/i.test(s.title))
    .map((s) => s.text);
  if (sections.length) return sections.join(" ");
  const drivers = (a.contributions || [])
    .slice(0, 3)
    .map((c) => `${c.label} (${c.value >= 0 ? "+" : ""}${c.value.toFixed(2)})`)
    .join(", ");
  return `The encounter is classified as ${meta.label} with an estimated ${Math.round(a.riskScore * 100)}% risk. The strongest contributing factors are ${drivers}.`;
}

function fallbackPlanRationale(a) {
  const meta = CLASS_META[a.classification];
  return `Why this plan: ${meta.label} with an estimated ${Math.round(a.riskScore * 100)}% risk calls for the guideline protocol shown above. The sequence starts with confirming the reading and checking for target-organ involvement, then reviews medication, reinforces lifestyle measures, and sets the follow-up interval according to the ${meta.label} pathway.`;
}

function paragraphsHtml(text) {
  return String(text)
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join("");
}

async function renderAIExplanation() {
  const host = $("#ai-explanation");
  if (!host || !latest) return;

  host.innerHTML = `
    <section class="card">
      <header class="card-head">
        <span class="icon-box">${icon("sparkles", 16)}</span>
        <div>
          <h3 class="card-title">AI Clinical Explanation</h3>
          <p class="muted xs">Generating a plain-language explanation and plan rationale with the local model... this can take up to a minute on CPU.</p>
        </div>
      </header>
    </section>`;

  try {
    const res = await fetch("api/ai_explain.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(buildAIPayload("result")),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok || !data.explanation) {
      throw new Error((data && data.message) || "AI service unavailable");
    }
    host.innerHTML = `
      <section class="card">
        <header class="card-head">
          <span class="icon-box">${icon("sparkles", 16)}</span>
          <div>
            <h3 class="card-title">AI Clinical Explanation</h3>
            <p class="muted xs">Local model ${esc(data.model || "Ollama")} - grounded on the assessment engine's findings</p>
          </div>
        </header>
        <div class="card-body">
          ${paragraphsHtml(data.explanation)}
          <p class="muted xs">Generated on this machine; no patient identifiers were sent to an external service.</p>
        </div>
      </section>`;
  } catch (err) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head">
          <span class="icon-box">${icon("sparkles", 16)}</span>
          <div>
            <h3 class="card-title">Clinical Explanation</h3>
            <p class="muted xs">Rule-based fallback - local AI service is not running</p>
          </div>
        </header>
        <div class="card-body">
          ${paragraphsHtml(fallbackExplanation(latest))}
          <p class="muted xs">Start Ollama to replace this with an AI-written explanation. The clinical assessment above is unaffected.</p>
        </div>
      </section>`;
  }
}

/* ---------- AI rationale for the rule-based care plan ---------- */
async function renderAIPlanRationale() {
  const host = $("#ai-plan");
  if (!host || !latest) return;

  host.innerHTML = `
    <section class="card">
      <header class="card-head">
        <span class="icon-box">${icon("sparkles", 16)}</span>
        <div>
          <h3 class="card-title">AI Plan Rationale</h3>
          <p class="muted xs">Explaining how the care plan follows from the result with the local model...</p>
        </div>
      </header>
    </section>`;

  try {
    const res = await fetch("api/ai_explain.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(buildAIPayload("plan")),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok || !data.explanation) {
      throw new Error((data && data.message) || "AI service unavailable");
    }
    host.innerHTML = `
      <section class="card">
        <header class="card-head">
          <span class="icon-box">${icon("sparkles", 16)}</span>
          <div>
            <h3 class="card-title">AI Plan Rationale</h3>
            <p class="muted xs">Local model ${esc(data.model || "Ollama")} - summarising the care plan above, not changing it</p>
          </div>
        </header>
        <div class="card-body">
          ${paragraphsHtml(data.explanation)}
          <p class="muted xs">The protocol panels above remain the authoritative source; the model only explains them.</p>
        </div>
      </section>`;
  } catch (err) {
    host.innerHTML = `
      <section class="card">
        <header class="card-head">
          <span class="icon-box">${icon("sparkles", 16)}</span>
          <div>
            <h3 class="card-title">Plan Rationale</h3>
            <p class="muted xs">Rule-based fallback - local AI service is not running</p>
          </div>
        </header>
        <div class="card-body">
          ${paragraphsHtml(fallbackPlanRationale(latest))}
          <p class="muted xs">Start Ollama to replace this with an AI-written rationale. The care plan itself is unaffected.</p>
        </div>
      </section>`;
  }
}

/* ---------- clicks on the result panels (Save / Report buttons) ---------- */
function bindResultEvents() {
  const diagnosisEl = $("#diagnosis");
  if (diagnosisEl) {
    diagnosisEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;

      if (btn.dataset.action === "save") {
        const rec = saveAssessment();
        toast("Assessment saved to records", {
          type: "success",
          description: `${rec.input.fullName || "Unregistered patient"} · signed by ${state.role}`,
        });
      }
      if (btn.dataset.action === "report") openReport();
    });
  }

  const importanceEl = $("#importance");
  if (importanceEl) {
    importanceEl.addEventListener("mousemove", (e) => {
      const row = e.target.closest(".fi-row[data-idx]");
      if (!row || !latest) return hideTip();
      const d = latest.contributions[Number(row.dataset.idx)];
      const good = d.value < 0;
      showTip(
        `<p class="tip-title">${esc(d.label)}</p>
         <p class="tip-muted">${GROUP_LABEL[d.group]} · value ${esc(d.display)}</p>
         <p class="tip-value mono ${good ? "text-safe" : "text-crisis"}">SHAP ${d.value >= 0 ? "+" : ""}${d.value.toFixed(2)} log-odds</p>`,
        e,
      );
    });
    importanceEl.addEventListener("mouseleave", hideTip);
  }
}

/* =====================================================================
   REPORT (pop-up, print, export)
   ===================================================================== */
const PRINT_CSS = `
  body { font-family: "Manrope", Arial, sans-serif; color: #1c2430; margin: 0; padding: 24px; font-size: 12.5px; }
  h1,h2,h3,h4 { margin: 0; }
  table { border-collapse: collapse; width: 100%; }
  td, th { border: 1px solid #d5dde3; padding: 5px 8px; text-align: left; vertical-align: top; }
  th { background: #eef3f5; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; }
  .mono { font-family: "JetBrains Mono", Menlo, monospace; }
  .hdr { display:flex; justify-content:space-between; align-items:flex-start; border-bottom: 3px solid #1f5f66; padding-bottom: 10px; margin-bottom: 14px; }
  .tag { display:inline-block; padding: 3px 8px; border: 1px solid; border-radius: 4px; font-weight: 700; font-size: 11px; text-transform: uppercase; }
  .sec { margin-top: 14px; }
  .sec h3 { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #1f5f66; margin-bottom: 6px; }
  .grid2 { display:grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .small { font-size: 11px; color: #5a6672; }
  ul, ol { margin: 4px 0 0 18px; padding: 0; } li { margin-bottom: 3px; }
  .sig { display:grid; grid-template-columns: 1fr 1fr 1fr; gap: 24px; margin-top: 28px; }
  .sig div { border-top: 1px solid #1c2430; padding-top: 4px; font-size: 11px; }
  .bar { height: 8px; background:#e5eaee; border-radius: 4px; overflow:hidden; } .bar span { display:block; height:100%; }
`;

function reportBodyHtml() {
  const i = state.input;
  const a = latest || assess(i);
  const meta = CLASS_META[a.classification];
  const color = TONE_COLOR[meta.tone];
  const generatedAt = new Date().toLocaleString("en-PH");

  const symptoms = SYMPTOM_DEFS.filter((d) => i.symptoms[d.key]).map((d) => d.label);
  const history = typeof historySummaryLines === "function"
    ? historySummaryLines(i)
    : HISTORY_DEFS.filter((d) => i.history && i.history[d.key]).map((d) => d.label);
  const list = (arr) => arr.map((r) => `<li>${esc(r)}</li>`).join("");

  return `
    <div class="hdr">
      <div>
        <h1 style="font-size:18px;font-weight:800">MediGuide-XAI</h1>
        <div class="small">Civic Center, Brgy. Tunasan, Muntinlupa City · Department of Internal Medicine / Emergency</div>
        <div style="margin-top:6px;font-weight:700">Hypertensive Episode Diagnostic Support — Assessment Sheet</div>
      </div>
      <div style="text-align:right" class="small">
        <div>Report no. <span class="mono">${esc(i.patientId || "UNREG")}-${esc(i.encounterAt.replace(/\D/g, "").slice(0, 12))}</span></div>
        <div>Generated ${esc(generatedAt)}</div>
        <div>${MODEL_INFO.name} ${MODEL_INFO.version} · Explainable AI decision support</div>
      </div>
    </div>

    <div class="grid2">
      <table><tbody>
        <tr><th style="width:36%">Patient ID</th><td class="mono">${esc(i.patientId || "—")}</td></tr>
        <tr><th>Name</th><td>${esc(i.fullName || "—")}</td></tr>
        <tr><th>Date of birth</th><td>${i.dateOfBirth ? esc(formatDate(i.dateOfBirth)) : "—"}</td></tr>
        <tr><th>Age / Sex</th><td>${i.age} y / ${i.sex}</td></tr>
        <tr><th>Encounter</th><td>${esc(formatEncounter(i.encounterAt))}</td></tr>
        <tr><th>Assessed by</th><td>${state.role}</td></tr>
      </tbody></table>
      <table><tbody>
        <tr><th style="width:40%">Blood pressure</th><td class="mono" style="font-weight:700;font-size:15px;color:${color}">${i.systolic}/${i.diastolic} mmHg</td></tr>
        <tr><th>Heart rate / RR</th><td class="mono">${i.heartRate} bpm / ${i.respiratoryRate} per min</td></tr>
        <tr><th>SpO₂ / Temp</th><td class="mono">${i.spo2}% / ${i.temperature} °C</td></tr>
        <tr><th>Classification</th><td><span class="tag" style="color:${color};border-color:${color}">${meta.label}</span></td></tr>
        <tr><th>Triage priority</th><td style="font-weight:700">${a.triage.label}</td></tr>
      </tbody></table>
    </div>

    <div class="sec grid2">
      <div>
        <h3>Presenting symptoms</h3>
        <div>${symptoms.length ? esc(symptoms.join(", ")) : "None reported"}</div>
        <h3 style="margin-top:10px">History &amp; risk factors</h3>
        <div>${history.length ? esc(history.join(", ")) : "None reported"}</div>
      </div>
      <div>
        <h3>Diagnostic tests</h3>
        <div class="small">Laboratory values are no longer collected during the initial assessment. Select and request tests in the Diagnostic Tests module; encode actual results in Follow-up Checkups.</div>
      </div>
    </div>

    <div class="sec">
      <h3>AI diagnostic output</h3>
      <div class="grid2">
        <div>
          <div class="small">Probability of hypertensive episode requiring intervention</div>
          <div class="mono" style="font-size:20px;font-weight:800">${pct(a.riskScore)}% <span class="small mono">(95% CI ${pct(a.uncertainty.interval[0])}–${pct(a.uncertainty.interval[1])}%)</span></div>
          <div class="bar" style="margin-top:4px"><span style="width:${pct(a.riskScore)}%;background:${color}"></span></div>
        </div>
        <div>
          <div class="small">Diagnostic confidence</div>
          <div class="mono" style="font-size:20px;font-weight:800">${pct(a.confidence)}%</div>
          <div class="small">Epistemic ${pct(a.uncertainty.epistemic)}% · Aleatoric ${pct(a.uncertainty.aleatoric)}% · f(x) = ${a.logit.toFixed(2)} log-odds</div>
        </div>
      </div>
      ${
        a.redFlags.length
          ? `<div style="margin-top:8px"><strong style="color:${TONE_COLOR.crisis}">Red-flag / target-organ indicators:</strong><ul>${list(a.redFlags)}</ul></div>`
          : ""
      }
    </div>

    <div class="sec grid2">
      <div>
        <h3>Top feature contributions (SHAP, log-odds)</h3>
        <table>
          <thead><tr><th>Feature</th><th>Value</th><th>Contribution</th></tr></thead>
          <tbody>${a.contributions
            .slice(0, 8)
            .map(
              (c) => `<tr><td>${esc(c.label)}</td><td class="mono">${esc(c.display)}</td>
                <td class="mono" style="color:${c.value >= 0 ? TONE_COLOR.crisis : TONE_COLOR.safe};font-weight:700">${c.value >= 0 ? "+" : ""}${c.value.toFixed(2)}</td></tr>`,
            )
            .join("")}</tbody>
        </table>
      </div>
      <div>
        <h3>Clinical reasoning</h3>
        ${a.narrative
          .slice(0, 3)
          .map((n) => `<p style="margin:0 0 6px;line-height:1.5"><strong>${esc(n.title)}. </strong>${esc(n.text)}</p>`)
          .join("")}
      </div>
    </div>

    <div class="sec">
      <h3>Recommended actions</h3>
      <div class="grid2">
        <div>
          <strong>Immediate</strong><ol>${list(a.recommendations.immediate)}</ol>
          <strong>Referral &amp; follow-up</strong><ol>${list(a.recommendations.referral)}</ol>
        </div>
        <div>
          <strong>Medication assessment</strong><ol>${list(a.recommendations.medication)}</ol>
          <strong>Lifestyle</strong><ol>${list(a.recommendations.lifestyle.slice(0, 4))}</ol>
        </div>
      </div>
    </div>

    <div class="sig">
      <div>Attending Physician (signature over printed name)</div>
      <div>Triage Nurse</div>
      <div>Date &amp; time reviewed</div>
    </div>
    <p class="small" style="margin-top:16px">
      This summary was generated by an explainable AI clinical decision-support system developed as a BSIT capstone
      project of Pamantasan ng Lungsod ng Muntinlupa (Balonzo, Diadula, Naranjo, 2026). It supports but does not
      replace clinical judgement. Guidelines: 2017 ACC/AHA; PSH CPG 2020.
    </p>`;
}

function buildReportPage() {
  const i = state.input;
  return `<!doctype html><html><head><meta charset="utf-8">
    <title>MediGuide Clinical Diagnostic Summary — ${esc(i.patientId)}</title>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&family=JetBrains+Mono:wght@400;700&display=swap">
    <style>${PRINT_CSS}</style></head><body>${reportBodyHtml()}</body></html>`;
}

function openReport() {
  const reportDialog = $("#report-dialog");
  const reportFrame = $("#report-frame");
  if (!reportDialog || !reportFrame) return;
  reportFrame.srcdoc = buildReportPage();
  reportDialog.showModal();
}

/* ---------- init ---------- */
function initResultPage() {
  initPage("result");
  renderResults();
  bindResultEvents();

  const reportDialog = $("#report-dialog");
  const reportClose = $("#report-close");
  const reportPrint = $("#report-print");
  const reportExport = $("#report-export");
  const reportFrame = $("#report-frame");

  if (reportClose) reportClose.innerHTML = icon("x", 16);
  if (reportPrint) reportPrint.innerHTML = `${icon("printer", 16)} Print`;
  if (reportExport) reportExport.innerHTML = `${icon("download", 16)} Export`;

  if (reportClose) reportClose.addEventListener("click", () => reportDialog.close());
  if (reportDialog) reportDialog.addEventListener("click", (e) => { if (e.target === reportDialog) reportDialog.close(); });
  if (reportPrint) reportPrint.addEventListener("click", () => { reportFrame.contentWindow.focus(); reportFrame.contentWindow.print(); });
  if (reportExport) reportExport.addEventListener("click", () => {
    const blob = new Blob([buildReportPage()], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `MediGuide-HTN-Report-${state.input.patientId || "encounter"}.html`;
    link.click();
    URL.revokeObjectURL(url);
    toast("Report exported", { type: "success" });
  });

  // back-to-input button if present
  const backBtn = $("#back-to-input");
  if (backBtn) backBtn.addEventListener("click", () => { window.location.href = pageUrl("index.html"); });
}

// Auto-init when loaded on result page
if (document.getElementById("result-page")) {
  document.addEventListener("DOMContentLoaded", initResultPage);
}
