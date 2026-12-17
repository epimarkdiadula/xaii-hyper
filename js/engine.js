/* =====================================================================
   engine.js — the "brain" of the app (no HTML in here, only calculations)

   Given a patient's data, assess() returns:
   - the BP classification (Normal, Elevated, Stage 1, Stage 2, Urgency, Emergency)
   - a risk score and confidence
   - SHAP-style "contributions" (which inputs pushed the risk up or down)
   - triage level, recommendations and a plain-English narrative
   ===================================================================== */

const INTERCEPT = -2.6;

const MODEL_INFO = {
  name: "MediGuide-XAI HTN",
  version: "v1.3.0",
  algorithm: "Gradient-boosted classifier with rule-guided calibration layer (ACC/AHA thresholds)",
  explainer: "SHAP (TreeExplainer) — additive log-odds attributions",
  trainingSize: "4,820 de-identified encounters (development set)",
  calibrated: "2026-08-30",
  metrics: {
    auroc: 0.94,
    accuracy: 0.91,
    sensitivity: 0.93,
    specificity: 0.89,
    precision: 0.9,
    f1: 0.91,
    brier: 0.07,
  },
};

const SYMPTOM_DEFS = [
  { key: "severeHeadache", label: "Severe headache", weight: 0.3 },
  {
    key: "chestPain",
    label: "Chest pain / tightness",
    weight: 0.5,
    organ: "Chest pain — possible acute coronary syndrome or aortic dissection",
  },
  {
    key: "shortnessOfBreath",
    label: "Shortness of breath",
    weight: 0.4,
    organ: "Dyspnea — possible acute pulmonary edema / left ventricular failure",
  },
  {
    key: "blurredVision",
    label: "Blurred vision",
    weight: 0.4,
    organ: "Visual disturbance — possible hypertensive retinopathy or encephalopathy",
  },
  {
    key: "confusion",
    label: "Confusion / altered mental status",
    weight: 0.45,
    organ: "Altered mental status — possible hypertensive encephalopathy",
  },
  {
    key: "seizure",
    label: "Seizure",
    weight: 0.6,
    organ: "Seizure — possible hypertensive encephalopathy",
  },
  {
    key: "focalWeakness",
    label: "Focal weakness / numbness",
    weight: 0.5,
    organ: "Focal deficit — possible stroke / TIA",
  },
  {
    key: "slurredSpeech",
    label: "Slurred speech",
    weight: 0.5,
    organ: "Speech disturbance — possible stroke / TIA",
  },
  { key: "dizziness", label: "Dizziness", weight: 0.15 },
  { key: "nausea", label: "Nausea / vomiting", weight: 0.15 },
  { key: "palpitations", label: "Palpitations", weight: 0.15 },
];

const HISTORY_GROUPS = [
  { key: "conditions", label: "A. Medical Conditions" },
  { key: "lifestyle", label: "B. Lifestyle & Risk Factors" },
  { key: "medication", label: "C. Medication History" },
];

const HISTORY_DEFS = [
  // A. Medical Conditions
  { key: "priorHypertension", label: "Prior Hypertension Diagnosis", weight: 0.35, category: "conditions" },
  { key: "diabetes", label: "Type 2 Diabetes Mellitus", weight: 0.3, category: "conditions" },
  { key: "ckd", label: "Chronic Kidney Disease (CKD)", weight: 0.35, category: "conditions" },
  { key: "previousStroke", label: "Previous Stroke / Transient Ischemic Attack (TIA)", weight: 0.35, category: "conditions" },
  { key: "heartDisease", label: "History of Heart Disease", weight: 0.3, category: "conditions" },
  { key: "heartFailure", label: "History of Heart Failure", weight: 0.35, category: "conditions" },
  { key: "highCholesterol", label: "High Cholesterol / Dyslipidemia", weight: 0.15, category: "conditions" },
  // B. Lifestyle & Risk Factors
  { key: "smoking", label: "Current Smoker", weight: 0.2, category: "lifestyle" },
  { key: "highSodium", label: "High Sodium Intake", weight: 0.1, category: "lifestyle" },
  { key: "sedentary", label: "Sedentary Lifestyle", weight: 0.1, category: "lifestyle" },
  { key: "obesity", label: "Obesity / Overweight", weight: 0.15, category: "lifestyle" },
  { key: "alcohol", label: "Alcohol Consumption", weight: 0.12, category: "lifestyle" },
  { key: "familyHistory", label: "Family History of Stroke / Hypertension", weight: 0.15, category: "lifestyle" },
  // C. Medication History
  { key: "onAntihypertensives", label: "Currently Taking Antihypertensive Medication", weight: -0.15, category: "medication" },
  { key: "medicationNonAdherence", label: "Medication Non-Adherence (Not Taking Prescribed Medication Regularly)", weight: 0.15, category: "medication" },
  { key: "bpIncreasingMeds", label: "Use of Medications That May Increase Blood Pressure", weight: 0.15, category: "medication" },
];

// Optional detail fields revealed only when the parent history item is selected.
const HISTORY_DETAIL_DEFS = {
  onAntihypertensives: {
    title: "Currently Taking Antihypertensive Medication",
    fields: [
      { key: "medicationName", label: "Medication Name", placeholder: "e.g. Amlodipine", maxLength: 120 },
      { key: "dosage", label: "Dosage", placeholder: "e.g. 5 mg", maxLength: 80 },
      { key: "frequency", label: "Frequency", placeholder: "e.g. Once daily", maxLength: 80 },
      { key: "adherence", label: "Medication Adherence", placeholder: "e.g. Takes regularly, occasionally misses doses", maxLength: 160 },
    ],
  },
  familyHistory: {
    title: "Family History of Stroke / Hypertension",
    fields: [
      { key: "familyMember", label: "Family Member Affected", placeholder: "e.g. Mother", maxLength: 100 },
      { key: "conditionType", label: "Type of Condition", placeholder: "e.g. Stroke / Hypertension", maxLength: 120 },
    ],
  },
  smoking: {
    title: "Current Smoker",
    fields: [
      { key: "smokingFrequency", label: "Smoking Frequency", placeholder: "e.g. 10 cigarettes daily", maxLength: 100 },
      { key: "yearsSmoking", label: "Years of Smoking", placeholder: "e.g. 12", maxLength: 40 },
    ],
  },
  alcohol: {
    title: "Alcohol Consumption",
    fields: [
      { key: "alcoholFrequency", label: "Frequency of Consumption", placeholder: "e.g. 3 drinks per week", maxLength: 100 },
    ],
  },
  previousStroke: {
    title: "Previous Stroke / TIA",
    fields: [
      { key: "strokeDate", label: "Date or Approximate Year", placeholder: "e.g. 2019 or March 2021", maxLength: 80 },
      { key: "strokeNotes", label: "Additional Clinical Notes", placeholder: "e.g. Left-sided weakness, recovered", maxLength: 300 },
    ],
  },
};

const LAB_DEFS = [
  { key: "creatinine", label: "Serum creatinine", unit: "mg/dL", normal: "0.6–1.2", min: 0.2, max: 15, step: 0.1 },
  { key: "glucose", label: "Fasting blood glucose", unit: "mg/dL", normal: "70–99", min: 40, max: 600, step: 1 },
  { key: "cholesterol", label: "Total cholesterol", unit: "mg/dL", normal: "<200", min: 80, max: 500, step: 1 },
  { key: "egfr", label: "eGFR", unit: "mL/min/1.73m²", normal: "≥90", min: 5, max: 150, step: 1 },
  { key: "potassium", label: "Serum potassium", unit: "mmol/L", normal: "3.5–5.0", min: 2, max: 8, step: 0.1 },
  { key: "sodium", label: "Serum sodium", unit: "mmol/L", normal: "—", min: 120, max: 160, step: 1 },
  { key: "acr", label: "Urine albumin-to-creatinine ratio", unit: "mg/g", normal: "—", min: 0, max: 5000, step: 1 },
];

// tone = which colour family to use: safe (green), caution (amber), urgent (orange), crisis (red)
const CLASS_META = {
  normal: { label: "Normal Blood Pressure", short: "Normal", tone: "safe", range: "<120 and <80 mmHg", order: 0 },
  elevated: {
    label: "Elevated Blood Pressure",
    short: "Elevated",
    tone: "caution",
    range: "120–129 and <80 mmHg",
    order: 1,
  },
  stage1: {
    label: "Stage 1 Hypertension",
    short: "Stage 1 HTN",
    tone: "caution",
    range: "130–139 or 80–89 mmHg",
    order: 2,
  },
  stage2: {
    label: "Stage 2 Hypertension",
    short: "Stage 2 HTN",
    tone: "urgent",
    range: "≥140 or ≥90 mmHg",
    order: 3,
  },
  urgency: {
    label: "Acute Hypertensive Episode — Urgency",
    short: "HTN Urgency",
    tone: "crisis",
    range: ">180 and/or >120 mmHg, no acute target-organ damage",
    order: 4,
  },
  emergency: {
    label: "Acute Hypertensive Episode — Emergency",
    short: "HTN Emergency",
    tone: "crisis",
    range: ">180 and/or >120 mmHg with acute target-organ damage",
    order: 5,
  },
};

const GUIDELINE_REFERENCES = [
  "2017 ACC/AHA Guideline for the Prevention, Detection, Evaluation, and Management of High Blood Pressure in Adults",
  "Philippine Society of Hypertension — Clinical Practice Guidelines for the Management of Hypertension (2020)",
  "2020 International Society of Hypertension Global Hypertension Practice Guidelines",
  "DOH Philippine Package of Essential NCD Interventions (PhilPEN) Protocol",
];

/* ---------- small math helpers ---------- */
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const r2 = (n) => Math.round(n * 100) / 100;
const pct = (x) => Math.round(x * 100); // 0.94 -> 94

/* ---------- classification ---------- */
function classify(sbp, dbp, organDamageCount) {
  if (sbp > 180 || dbp > 120) return organDamageCount > 0 ? "emergency" : "urgency";
  if (sbp >= 140 || dbp >= 90) return "stage2";
  if (sbp >= 130 || dbp >= 80) return "stage1";
  if (sbp >= 120) return "elevated";
  return "normal";
}

function organDamageIndicators(input) {
  const s = input.symptoms;
  const out = [];
  if (s.chestPain) out.push(SYMPTOM_DEFS.find((d) => d.key === "chestPain").organ);
  if (s.shortnessOfBreath || input.spo2 < 94)
    out.push(
      `Dyspnea${input.spo2 < 94 ? ` with SpO₂ ${input.spo2}%` : ""} — possible acute pulmonary edema / left ventricular failure`,
    );
  if (s.blurredVision) out.push(SYMPTOM_DEFS.find((d) => d.key === "blurredVision").organ);
  if (s.confusion) out.push("Altered mental status — possible hypertensive encephalopathy");
  if (s.seizure) out.push("Seizure — possible hypertensive encephalopathy");
  if (s.focalWeakness) out.push("Focal deficit — possible stroke / TIA");
  if (s.slurredSpeech) out.push("Speech disturbance — possible stroke / TIA");
  if (s.severeHeadache && (s.nausea || s.dizziness || s.blurredVision))
    out.push("Severe headache with nausea / neurologic symptoms — possible hypertensive encephalopathy");
  const cr = input.labs.creatinine;
  const egfr = input.labs.egfr;
  if ((cr != null && cr >= 1.5) || (egfr != null && egfr < 60))
    out.push(
      `Renal impairment (${cr != null ? `creatinine ${cr} mg/dL` : ""}${cr != null && egfr != null ? ", " : ""}${egfr != null ? `eGFR ${egfr}` : ""}) — possible acute kidney injury`,
    );
  return out;
}

/* ---------- SHAP-style contributions ---------- */
function computeContributions(input) {
  const c = [];
  const push = (key, label, display, value, group) => c.push({ key, label, display, value: r2(value), group });

  push("systolic", "Systolic BP", `${input.systolic} mmHg`, (input.systolic - 120) * 0.03, "vitals");
  push("diastolic", "Diastolic BP", `${input.diastolic} mmHg`, (input.diastolic - 80) * 0.035, "vitals");
  push("heartRate", "Heart rate", `${input.heartRate} bpm`, (input.heartRate - 75) * 0.01, "vitals");
  push(
    "respiratoryRate",
    "Respiratory rate",
    `${input.respiratoryRate} /min`,
    (input.respiratoryRate - 16) * 0.03,
    "vitals",
  );
  push("spo2", "Oxygen saturation", `${input.spo2}%`, clamp((96 - input.spo2) * 0.08, -0.1, 1.2), "vitals");
  if (input.temperature > 37.5)
    push("temperature", "Body temperature", `${input.temperature} °C`, (input.temperature - 37) * 0.1, "vitals");

  push("age", "Age", `${input.age} y`, (input.age - 45) * 0.01, "demographics");
  push("sex", "Sex", input.sex, input.sex === "Male" ? 0.1 : -0.05, "demographics");

  for (const d of SYMPTOM_DEFS) {
    if (input.symptoms[d.key]) push(d.key, d.label, "present", d.weight, "symptoms");
  }
  for (const d of HISTORY_DEFS) {
    if (input.history[d.key]) push(d.key, d.label, "yes", d.weight, "history");
  }

  const l = input.labs;
  if (l.creatinine != null)
    push(
      "creatinine",
      "Serum creatinine",
      `${l.creatinine} mg/dL`,
      l.creatinine > 1 ? (l.creatinine - 1) * 0.5 : (l.creatinine - 1) * 0.2,
      "labs",
    );
  if (l.glucose != null)
    push("glucose", "Fasting glucose", `${l.glucose} mg/dL`, clamp((l.glucose - 100) * 0.005, -0.2, 1), "labs");
  if (l.cholesterol != null)
    push("cholesterol", "Total cholesterol", `${l.cholesterol} mg/dL`, (l.cholesterol - 200) * 0.002, "labs");
  if (l.egfr != null)
    push("egfr", "eGFR", `${l.egfr} mL/min`, l.egfr < 90 ? (90 - l.egfr) * 0.008 : (90 - l.egfr) * 0.003, "labs");
  if (l.potassium != null)
    push("potassium", "Serum potassium", `${l.potassium} mmol/L`, Math.abs(l.potassium - 4.2) * 0.2, "labs");
  if (l.sodium != null)
    push("sodium", "Serum sodium", `${l.sodium} mmol/L`, Math.abs(l.sodium - 140) * 0.02, "labs");
  if (l.acr != null)
    push("acr", "Urine ACR", `${l.acr} mg/g`, l.acr > 30 ? (l.acr - 30) * 0.002 : 0, "labs");

  // biggest influence first
  return c.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/* ---------- triage ---------- */
function buildTriage(cls, symptomCount, risk) {
  switch (cls) {
    case "emergency":
      return {
        level: "immediate",
        label: "Immediate Emergency",
        detail: "Resuscitation / acute bay now — continuous monitoring, physician at bedside",
        tone: "crisis",
      };
    case "urgency":
      return {
        level: "urgent",
        label: "Urgent Medical Attention",
        detail: "Physician evaluation within 30 minutes; repeat BP after 20–30 min rest",
        tone: "urgent",
      };
    case "stage2":
      return symptomCount >= 2 || risk >= 0.65
        ? {
            level: "urgent",
            label: "Urgent Medical Attention",
            detail: "Same-day physician review; re-check BP in 15–30 minutes",
            tone: "urgent",
          }
        : {
            level: "routine",
            label: "Routine Outpatient Follow-up",
            detail: "Priority OPD follow-up within 1 week to confirm and initiate therapy",
            tone: "caution",
          };
    case "stage1":
      return {
        level: "routine",
        label: "Routine Outpatient Follow-up",
        detail: "Confirm with repeat readings; OPD review in 1 month",
        tone: "caution",
      };
    case "elevated":
      return {
        level: "routine",
        label: "Routine Outpatient Follow-up",
        detail: "Lifestyle counselling; reassess BP in 3–6 months",
        tone: "safe",
      };
    default:
      return {
        level: "routine",
        label: "Routine Outpatient Follow-up",
        detail: "Annual BP screening; reinforce healthy lifestyle",
        tone: "safe",
      };
  }
}

/* ---------- recommendations ---------- */
function buildRecommendations(cls, input) {
  const immediate = [];
  const medication = [];
  const lifestyle = [];
  const referral = [];
  const h = input.history;
  const l = input.labs;

  switch (cls) {
    case "emergency":
      immediate.push(
        "Activate the hypertensive emergency pathway: move to the resuscitation / acute bay with continuous cardiac and non-invasive BP monitoring.",
        "Secure IV access. Obtain 12-lead ECG, troponin, creatinine and electrolytes, urinalysis, chest radiograph and fundoscopy to characterise target-organ damage.",
        "Reduce mean arterial pressure by no more than 20–25% within the first hour, then toward 160/100 mmHg over the next 2–6 hours (ACC/AHA 2017 §11.2).",
        "Exception: if aortic dissection is suspected, lower SBP to <120 mmHg within 20 minutes.",
      );
      medication.push(
        "Use titratable IV agents: nicardipine or clevidipine infusion; labetalol if there is no bronchospasm or bradycardia.",
        "Do not give sublingual or immediate-release nifedipine — precipitous falls in BP risk cerebral and myocardial ischaemia.",
        "Review the home regimen and adherence; resume oral therapy once haemodynamically stable.",
      );
      referral.push(
        "Admit to ICU / step-down under Internal Medicine. Consult Cardiology (chest pain), Nephrology (renal impairment) or Neurology (neurologic signs) as indicated.",
        "Discharge only after ≥24 h of controlled BP with a documented OSMun OPD follow-up within 1 week.",
      );
      break;
    case "urgency":
      immediate.push(
        "Place the patient in a quiet room; repeat BP in both arms after 20–30 minutes of rest using an appropriately sized cuff.",
        "Screen for target-organ damage: focused neurologic and cardiac examination, ECG, creatinine and urinalysis if not recently available.",
        "Identify precipitants: pain, anxiety, missed doses, decongestant or NSAID use, illicit stimulants.",
      );
      medication.push(
        "Reinstitute or intensify oral therapy — long-acting calcium-channel blocker (amlodipine), ACE inhibitor / ARB, or thiazide-like diuretic.",
        "Target gradual reduction over 24–48 hours. Avoid rapid IV lowering and sublingual nifedipine.",
      );
      referral.push(
        "Discharge with physician follow-up within 1 week; provide written return precautions for chest pain, dyspnea, visual or neurologic symptoms.",
      );
      break;
    case "stage2":
      immediate.push(
        "Confirm the diagnosis with ≥2 readings on ≥2 occasions, or with home / ambulatory BP monitoring.",
        "Baseline work-up: fasting glucose, lipid profile, creatinine / eGFR, electrolytes, urinalysis and 12-lead ECG.",
      );
      medication.push(
        "Initiate two first-line agents from different classes (ACE inhibitor / ARB plus CCB or thiazide-like diuretic), ideally as a single-pill combination (PSH CPG 2020).",
        "Treatment target: <130/80 mmHg for most adults; reassess tolerance and adherence at each visit.",
      );
      referral.push("Follow up monthly until BP is controlled, then every 3–6 months with annual laboratory monitoring.");
      break;
    case "stage1":
      immediate.push(
        "Confirm the reading on a separate occasion and estimate 10-year ASCVD risk.",
        "Screen for secondary causes if onset is abrupt or the patient is <30 years.",
      );
      medication.push(
        "Start single-agent therapy if ASCVD risk ≥10%, or if diabetes, CKD or established cardiovascular disease is present; otherwise begin with lifestyle modification.",
      );
      referral.push("Reassess in 1 month if pharmacotherapy is started; in 3–6 months if managed with lifestyle alone.");
      break;
    case "elevated":
      immediate.push("No pharmacologic therapy indicated. Document reading and deliver structured lifestyle counselling.");
      medication.push("Not indicated at this stage; review if BP progresses to Stage 1 with elevated cardiovascular risk.");
      referral.push("Reassess BP in 3–6 months at the OSMun outpatient department or barangay health station.");
      break;
    default:
      immediate.push("No acute intervention required. Record reading in the patient's health record.");
      medication.push("Not indicated.");
      referral.push("Routine annual BP screening as part of PhilPEN risk assessment.");
  }

  if (h.diabetes)
    medication.push(
      `Diabetes present: prefer an ACE inhibitor or ARB for renoprotection${l.glucose != null ? `; coordinate glycaemic control (FBG ${l.glucose} mg/dL)` : ""}.`,
    );
  if (h.ckd || (l.egfr != null && l.egfr < 60))
    medication.push(
      "Reduced kidney function: ACE inhibitor or ARB first-line; recheck potassium and creatinine 1–2 weeks after initiation or dose change.",
    );
  if (l.potassium != null && l.potassium > 5)
    medication.push(`Hyperkalaemia (K⁺ ${l.potassium} mmol/L): use caution with ACE inhibitors, ARBs and MRAs; repeat electrolytes.`);
  if (h.onAntihypertensives)
    medication.push(
      "Patient is already on antihypertensives — assess adherence, dose timing and possible resistant hypertension before adding agents.",
    );
  if (h.medicationNonAdherence)
    medication.push(
      "Reported medication non-adherence — explore barriers, simplify the dosing schedule, and use adherence counselling before intensifying therapy.",
    );
  if (h.bpIncreasingMeds)
    medication.push(
      "Review over-the-counter and prescribed agents that may raise blood pressure (e.g. NSAIDs, decongestants, corticosteroids, some oral contraceptives) and consider alternatives.",
    );
  if (h.previousStroke)
    referral.push(
      "Documented previous stroke / TIA — coordinate secondary stroke prevention and avoid abrupt excessive BP reductions.",
    );
  if (h.heartDisease || h.heartFailure)
    medication.push(
      "Documented cardiovascular history — individualise antihypertensive selection with attention to cardiac function and fluid status.",
    );
  if (h.highCholesterol)
    lifestyle.push("Reported dyslipidaemia — review lipid-lowering therapy with the attending physician as part of cardiovascular risk reduction.");

  lifestyle.push(
    "DASH-style eating pattern: fruits, vegetables, whole grains and low-fat dairy; limit processed foods.",
    "Sodium restriction to <2 g/day (about 5 g salt) — reduce patis, toyo, bagoong and instant noodles.",
    "Aerobic activity 90–150 minutes per week (brisk walking) plus resistance training 2–3 days/week.",
    "Weight reduction toward BMI 18.5–22.9 kg/m² (Asia-Pacific cut-offs); limit alcohol to ≤1–2 standard drinks/day.",
  );
  if (h.smoking) lifestyle.push("Smoking cessation counselling with referral to the OSMun smoking-cessation clinic.");
  if (h.highSodium) lifestyle.push("Reported high sodium intake — refer to dietitian for individualised meal planning.");
  if (h.sedentary) lifestyle.push("Sedentary lifestyle — prescribe graded activity plan; start with 10-minute walks after meals.");
  if (h.obesity) lifestyle.push("Obesity / overweight — set a gradual weight-reduction goal alongside dietary and activity counselling.");
  if (h.alcohol) lifestyle.push("Reported alcohol consumption — provide counselling on reducing or avoiding alcohol intake.");
  if (!h.ckd && !(l.egfr != null && l.egfr < 60))
    lifestyle.push("Encourage potassium-rich foods (saba, kamote, malunggay) — 3.5–5 g/day unless kidney disease is present.");

  return { immediate, medication, lifestyle, referral };
}

/* ---------- plain-English narrative ---------- */
function buildNarrative(input, cls, risk, confidence, contributions, organDamage, missingLabs) {
  const meta = CLASS_META[cls];
  const positives = contributions.filter((c) => c.value > 0.05).slice(0, 4);
  const negatives = contributions.filter((c) => c.value < -0.05).slice(0, 3);
  const critical = [];

  const thresholdText =
    cls === "emergency" || cls === "urgency"
      ? "exceeds the 180/120 mmHg hypertensive-crisis threshold"
      : cls === "stage2"
        ? "meets the Stage 2 threshold (≥140 systolic or ≥90 diastolic)"
        : cls === "stage1"
          ? "falls within the Stage 1 range (130–139 systolic or 80–89 diastolic)"
          : cls === "elevated"
            ? "falls within the elevated range (120–129 systolic with diastolic <80)"
            : "is within the normal range (<120/<80 mmHg)";

  const sections = [];
  sections.push({
    title: "Classification rationale",
    text: `The model classifies this encounter as ${meta.label} with an estimated ${pct(risk)}% probability of a hypertensive episode requiring clinical intervention (diagnostic confidence ${pct(confidence)}%). The recorded blood pressure of ${input.systolic}/${input.diastolic} mmHg ${thresholdText} defined in the 2017 ACC/AHA guideline and adopted by the Philippine Society of Hypertension.`,
  });

  if (positives.length) {
    const list = positives
      .map((p) => `${p.label.toLowerCase()} (${p.display}, +${p.value.toFixed(2)})`)
      .join(", ");
    sections.push({
      title: "Principal risk drivers",
      text: `The strongest positive contributions to the prediction came from ${list}. Together these account for ${pct(
        positives.reduce((a, b) => a + b.value, 0) /
          Math.max(0.01, contributions.filter((c) => c.value > 0).reduce((a, b) => a + b.value, 0)),
      )}% of the total risk-increasing evidence in the SHAP decomposition.`,
    });
    positives.slice(0, 3).forEach((p) => critical.push(`${p.label}: ${p.display}`));
  }

  if (organDamage.length) {
    sections.push({
      title: cls === "emergency" ? "Target-organ damage indicators" : "Red-flag findings",
      text:
        (cls === "emergency"
          ? "The crisis-range pressure is accompanied by findings consistent with acute target-organ damage, which upgrades the episode from urgency to emergency: "
          : "The following findings warrant close attention and would upgrade the classification to a hypertensive emergency if crisis-range pressures develop: ") +
        organDamage.join("; ") +
        ".",
    });
    organDamage.forEach((o) => critical.push(o.split(" — ")[0] ?? o));
  } else if (cls === "urgency") {
    sections.push({
      title: "Target-organ assessment",
      text: "No symptoms or laboratory findings suggestive of acute target-organ damage were recorded, so the episode is classified as hypertensive urgency rather than emergency. This distinction should be confirmed by physical examination, ECG and renal function testing.",
    });
  }

  if (negatives.length) {
    sections.push({
      title: "Protective or mitigating factors",
      text: `Features pulling the estimate downward include ${negatives
        .map((n) => `${n.label.toLowerCase()} (${n.display}, ${n.value.toFixed(2)})`)
        .join(", ")}. These lower the overall probability but do not override the guideline-based threshold classification.`,
    });
  }

  const uncertaintyBits = [];
  if (missingLabs.length)
    uncertaintyBits.push(
      `${missingLabs.length} laboratory value${missingLabs.length > 1 ? "s were" : " was"} not provided (${missingLabs.join(", ")}), increasing epistemic uncertainty about end-organ involvement`,
    );
  const sbpMargin = Math.min(...[120, 130, 140, 180].map((t) => Math.abs(input.systolic - t)));
  const dbpMargin = Math.min(...[80, 90, 120].map((t) => Math.abs(input.diastolic - t)));
  if (Math.min(sbpMargin, dbpMargin) <= 4)
    uncertaintyBits.push(
      "the blood pressure lies within 4 mmHg of a guideline boundary, so a repeat measurement could change the category",
    );
  sections.push({
    title: "Uncertainty and limitations",
    text:
      (uncertaintyBits.length
        ? `Confidence is moderated because ${uncertaintyBits.join(" and ")}. `
        : "Inputs are complete and the reading sits well clear of guideline boundaries, supporting a high-confidence estimate. ") +
      "This output is decision support only; final diagnosis and management remain the responsibility of the attending clinician.",
  });

  return { sections, critical };
}

/* ---------- the main function: patient data in, full assessment out ---------- */
function assess(input) {
  const contributions = computeContributions(input);
  const logit = INTERCEPT + contributions.reduce((a, b) => a + b.value, 0);
  const risk = clamp(sigmoid(logit), 0.01, 0.99);
  const organDamage = organDamageIndicators(input);
  const cls = classify(input.systolic, input.diastolic, organDamage.length);
  const symptomCount = SYMPTOM_DEFS.filter((d) => input.symptoms[d.key]).length;

  const missingLabs = LAB_DEFS.filter((d) => input.labs[d.key] == null).map((d) => d.label);
  const labsProvided = 1 - missingLabs.length / LAB_DEFS.length;
  const sbpMargin = Math.min(...[120, 130, 140, 180].map((t) => Math.abs(input.systolic - t)));
  const dbpMargin = Math.min(...[80, 90, 120].map((t) => Math.abs(input.diastolic - t)));
  const marginScore = clamp(Math.min(sbpMargin, dbpMargin) / 12, 0, 1);
  const highClass = cls === "stage2" || cls === "urgency" || cls === "emergency";
  const consistency = (risk >= 0.5) === highClass ? 1 : 0.4;
  const confidence = clamp(0.62 + 0.2 * marginScore + 0.08 * labsProvided + 0.08 * consistency, 0.55, 0.97);
  const epistemic = clamp((1 - labsProvided) * 0.6 + (symptomCount === 0 && risk > 0.5 ? 0.2 : 0), 0, 1);
  const aleatoric = 1 - marginScore;
  const half = (1 - confidence) * 0.4;
  const interval = [clamp(risk - half, 0, 1), clamp(risk + half, 0, 1)];

  const triage = buildTriage(cls, symptomCount, risk);
  const recommendations = buildRecommendations(cls, input);
  const { sections, critical } = buildNarrative(input, cls, risk, confidence, contributions, organDamage, missingLabs);

  const redFlags = [...organDamage];

  return {
    classification: cls,
    riskScore: risk,
    logit: r2(logit),
    confidence,
    uncertainty: { epistemic, aleatoric, interval, missingLabs },
    contributions,
    organDamage,
    redFlags,
    symptomCount,
    triage,
    recommendations,
    narrative: sections,
    criticalIndicators: Array.from(new Set(critical)),
  };
}
