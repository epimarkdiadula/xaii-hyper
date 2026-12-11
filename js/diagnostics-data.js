/* =====================================================================
   diagnostics-data.js — shared catalogue for Diagnostic Tests,
   Follow-up Checkups, and Final Clinical Assessment.
   Descriptions are documentation aids only; they do not order a test.
   ===================================================================== */

const DIAGNOSTIC_CATEGORIES = ["Cardiac Tests", "Laboratory Tests", "Imaging and Other Examinations"];

const DIAGNOSTIC_CATALOG = [
  /* ------------------------------- Cardiac ------------------------------- */
  {
    code: "ecg",
    name: "12-Lead Electrocardiogram (ECG/EKG)",
    category: "Cardiac Tests",
    description: "Records the heart's electrical activity from 12 leads.",
    purpose: "Screens for arrhythmia, conduction delay, ischemia, and left ventricular hypertrophy.",
    fields: [
      { key: "heart_rate", label: "Heart Rate", type: "number", unit: "bpm", ref: "60–100" },
      { key: "rhythm", label: "Cardiac Rhythm", type: "select", options: ["Normal sinus rhythm", "Sinus tachycardia", "Sinus bradycardia", "Atrial fibrillation", "Atrial flutter", "Other"] },
      { key: "pr_interval", label: "PR Interval", type: "text", unit: "ms", ref: "120–200" },
      { key: "qrs_duration", label: "QRS Duration", type: "text", unit: "ms", ref: "<120" },
      { key: "qt_qtc", label: "QT / QTc Interval", type: "text", unit: "ms", ref: "QTc <450 (M) / <460 (F)" },
      { key: "st_segment", label: "ST Segment Findings", type: "textarea" },
      { key: "interpretation", label: "ECG Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "echo",
    name: "Echocardiogram",
    category: "Cardiac Tests",
    description: "Ultrasound imaging of cardiac structure and function.",
    purpose: "Assesses ejection fraction, chamber size, wall thickness, valves, and left ventricular function.",
    fields: [
      { key: "ejection_fraction", label: "Ejection Fraction (EF)", type: "number", unit: "%", ref: "≥55" },
      { key: "lv_function", label: "Left Ventricular Function", type: "select", options: ["Normal", "Mildly reduced", "Moderately reduced", "Severely reduced"] },
      { key: "chamber_size", label: "Chamber Size", type: "text" },
      { key: "wall_thickness", label: "Wall Thickness", type: "text" },
      { key: "valve_findings", label: "Valve Findings", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "stress",
    name: "Exercise Stress Test",
    category: "Cardiac Tests",
    description: "Monitored exercise to assess cardiac response to stress.",
    purpose: "Evaluates exercise-induced ischemia, arrhythmia, and blood-pressure response.",
    fields: [
      { key: "protocol", label: "Protocol / Duration", type: "text" },
      { key: "max_heart_rate", label: "Maximum Heart Rate", type: "number", unit: "bpm" },
      { key: "bp_response", label: "Blood Pressure Response", type: "text" },
      { key: "symptoms_during", label: "Symptoms During Test", type: "textarea" },
      { key: "interpretation", label: "Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "holter",
    name: "Holter Monitoring",
    category: "Cardiac Tests",
    description: "Ambulatory ECG monitoring over 24–48 hours.",
    purpose: "Detects intermittent arrhythmias and ST changes not seen on a resting ECG.",
    fields: [
      { key: "duration", label: "Monitoring Duration", type: "text", unit: "hours" },
      { key: "rhythm_findings", label: "Rhythm Findings", type: "textarea" },
      { key: "st_changes", label: "ST / Ischemic Changes", type: "textarea" },
      { key: "interpretation", label: "Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },

  /* ------------------------------ Laboratory ----------------------------- */
  {
    code: "cbc",
    name: "Complete Blood Count (CBC)",
    category: "Laboratory Tests",
    description: "Measures red cells, white cells, and platelets.",
    purpose: "Screens for anemia, infection, and hematologic abnormalities.",
    fields: [
      { key: "hemoglobin", label: "Hemoglobin", type: "number", unit: "g/dL", ref: "M 13.5–17.5 / F 12.0–15.5" },
      { key: "hematocrit", label: "Hematocrit", type: "number", unit: "%", ref: "M 41–53 / F 36–46" },
      { key: "wbc", label: "White Blood Cell Count", type: "number", unit: "×10⁹/L", ref: "4.0–11.0" },
      { key: "platelets", label: "Platelet Count", type: "number", unit: "×10⁹/L", ref: "150–450" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "lipid",
    name: "Lipid Profile",
    category: "Laboratory Tests",
    description: "Measures cholesterol fractions and triglycerides.",
    purpose: "Estimates atherosclerotic cardiovascular risk and guides risk-factor management.",
    fields: [
      { key: "total_cholesterol", label: "Total Cholesterol", type: "number", unit: "mg/dL", ref: "<200" },
      { key: "ldl", label: "LDL Cholesterol", type: "number", unit: "mg/dL", ref: "<100" },
      { key: "hdl", label: "HDL Cholesterol", type: "number", unit: "mg/dL", ref: "M >40 / F >50" },
      { key: "triglycerides", label: "Triglycerides", type: "number", unit: "mg/dL", ref: "<150" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "fbg",
    name: "Fasting Blood Glucose",
    category: "Laboratory Tests",
    description: "Measures blood glucose after fasting.",
    purpose: "Screens for diabetes and impaired fasting glucose.",
    fields: [
      { key: "fasting_glucose", label: "Fasting Blood Glucose", type: "number", unit: "mg/dL", ref: "70–99" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "hba1c",
    name: "HbA1c",
    category: "Laboratory Tests",
    description: "Reflects average blood glucose over the previous 2–3 months.",
    purpose: "Assesses long-term glycemic control and diabetes risk.",
    fields: [
      { key: "hba1c", label: "HbA1c", type: "number", unit: "%", ref: "<5.7" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "creatinine",
    name: "Serum Creatinine",
    category: "Laboratory Tests",
    description: "Measures creatinine concentration in serum.",
    purpose: "Evaluates renal function and helps detect kidney involvement.",
    fields: [
      { key: "serum_creatinine", label: "Serum Creatinine", type: "number", unit: "mg/dL", ref: "0.6–1.2" },
      { key: "egfr", label: "eGFR", type: "number", unit: "mL/min/1.73m²", ref: "≥90" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "bun",
    name: "Blood Urea Nitrogen (BUN)",
    category: "Laboratory Tests",
    description: "Measures urea nitrogen in blood.",
    purpose: "Supports assessment of renal function and hydration status.",
    fields: [
      { key: "bun", label: "Blood Urea Nitrogen", type: "number", unit: "mg/dL", ref: "7–20" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "electrolytes",
    name: "Electrolytes (Sodium and Potassium)",
    category: "Laboratory Tests",
    description: "Measures serum sodium and potassium.",
    purpose: "Detects electrolyte disturbances relevant to blood pressure and arrhythmia risk.",
    fields: [
      { key: "sodium", label: "Sodium", type: "number", unit: "mmol/L", ref: "135–145" },
      { key: "potassium", label: "Potassium", type: "number", unit: "mmol/L", ref: "3.5–5.0" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "troponin",
    name: "Cardiac Troponin (when clinically indicated)",
    category: "Laboratory Tests",
    description: "Measures cardiac-specific troponin in blood.",
    purpose: "Assesses for myocardial injury when clinically suspected.",
    fields: [
      { key: "troponin", label: "Cardiac Troponin", type: "text", unit: "ng/mL", ref: "Assay-specific" },
      { key: "assay", label: "Assay / Manufacturer", type: "text" },
      { key: "interpretation", label: "Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },

  /* --------------------------- Imaging and other ------------------------- */
  {
    code: "cxr",
    name: "Chest X-ray",
    category: "Imaging and Other Examinations",
    description: "Radiograph of the chest.",
    purpose: "Evaluates cardiomegaly, pulmonary congestion, and other thoracic abnormalities.",
    fields: [
      { key: "findings", label: "Radiographic Findings", type: "textarea" },
      { key: "interpretation", label: "Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "ct_angio",
    name: "CT Coronary Angiography (when indicated)",
    category: "Imaging and Other Examinations",
    description: "CT imaging of the coronary arteries.",
    purpose: "Assesses coronary artery anatomy and calcification when clinically indicated.",
    fields: [
      { key: "findings", label: "Imaging Findings", type: "textarea" },
      { key: "calcium_score", label: "Calcium Score (if reported)", type: "text" },
      { key: "interpretation", label: "Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
  {
    code: "other",
    name: "Other Physician-Requested Examination",
    category: "Imaging and Other Examinations",
    description: "A test requested at the physician's discretion.",
    purpose: "Captures examinations not listed in the standard catalogue.",
    fields: [
      { key: "test_name", label: "Examination Name", type: "text" },
      { key: "findings", label: "Findings / Result", type: "textarea" },
      { key: "interpretation", label: "Interpretation", type: "textarea" },
      { key: "notes", label: "Additional Notes", type: "textarea" },
    ],
  },
];

const GENERIC_TEST_FIELDS = [
  { key: "findings", label: "Findings / Result", type: "textarea" },
  { key: "interpretation", label: "Interpretation", type: "textarea" },
  { key: "notes", label: "Additional Notes", type: "textarea" },
];

function diagnosticTest(code) {
  return DIAGNOSTIC_CATALOG.find((t) => t.code === code) || null;
}

function resultFieldsFor(code) {
  const test = diagnosticTest(code);
  return test && test.fields.length ? test.fields : GENERIC_TEST_FIELDS;
}

function testsByCategory() {
  return DIAGNOSTIC_CATEGORIES.map((category) => ({
    category,
    tests: DIAGNOSTIC_CATALOG.filter((t) => t.category === category),
  }));
}

/* --------------------------- workflow statuses --------------------------- */
const FOLLOWUP_STATUSES = [
  "Awaiting Diagnostic Tests",
  "Partially Completed",
  "Awaiting Doctor Review",
  "Results Complete",
  "Assessment Completed",
];

function statusTone(status) {
  switch (status) {
    case "Results Complete":
    case "Assessment Completed":
      return "safe";
    case "Awaiting Doctor Review":
      return "caution";
    case "Partially Completed":
      return "urgent";
    case "Awaiting Diagnostic Tests":
    default:
      return "crisis";
  }
}

function isRequestComplete(req) {
  if (!req) return false;
  if (req.status === "cancelled" || req.status === "not_applicable") return true;
  return req.status === "completed" || req.result_status === "completed" || !!req.result;
}

function summarizeRequests(requests = []) {
  const total = requests.length;
  const cancelled = requests.filter((r) => r.status === "cancelled" || r.status === "not_applicable").length;
  const completed = requests.filter((r) => isRequestComplete(r)).length;
  const encoded = requests.filter((r) => r.result_status === "completed" || (r.result && r.result.result_json) || (r.result && r.result.resultJson)).length;
  const pending = total - completed;
  const percent = total ? Math.round((completed / total) * 100) : 0;
  return { total, completed, pending, cancelled, encoded, percent, allDone: total > 0 && completed === total };
}

function resultValue(result, key) {
  if (!result) return "";
  const raw = result.result_json ?? result.resultJson ?? result;
  if (!raw) return "";
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed[key] ?? "";
    } catch (e) {
      return "";
    }
  }
  return raw[key] ?? "";
}
