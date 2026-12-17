/* =====================================================================
   data.js — sample (demo) patients and the pre-made records log.
   Edit the names/values here if you want different sample data.
   ===================================================================== */

const noSymptoms = {
  severeHeadache: false,
  chestPain: false,
  shortnessOfBreath: false,
  blurredVision: false,
  dizziness: false,
  nausea: false,
  palpitations: false,
};

const noHistory = {
  priorHypertension: false,
  diabetes: false,
  ckd: false,
  previousStroke: false,
  heartDisease: false,
  heartFailure: false,
  highCholesterol: false,
  smoking: false,
  highSodium: false,
  sedentary: false,
  obesity: false,
  alcohol: false,
  familyHistory: false,
  onAntihypertensives: false,
  medicationNonAdherence: false,
  bpIncreasingMeds: false,
};

const noHistoryDetails = {
  onAntihypertensives: { medicationName: "", dosage: "", frequency: "", adherence: "" },
  familyHistory: { familyMember: "", conditionType: "" },
  smoking: { smokingFrequency: "", yearsSmoking: "" },
  alcohol: { alcoholFrequency: "" },
  previousStroke: { strokeDate: "", strokeNotes: "" },
};

// Keep legacy records readable: fill any missing history keys with false.
function normalizeHistory(value) {
  const out = { ...noHistory };
  if (value && typeof value === "object") {
    for (const key of Object.keys(noHistory)) out[key] = !!value[key];
  }
  return out;
}

// Fill missing conditional-detail fields with empty strings (old records have none).
function normalizeHistoryDetails(value) {
  const out = {};
  for (const parent of Object.keys(noHistoryDetails)) {
    out[parent] = { ...noHistoryDetails[parent] };
    const src = value && typeof value === "object" && value[parent] && typeof value[parent] === "object" ? value[parent] : null;
    if (src) {
      for (const key of Object.keys(out[parent])) {
        out[parent][key] = src[key] == null ? "" : String(src[key]);
      }
    }
  }
  return out;
}

function ensureHistoryShape(input) {
  if (!input || typeof input !== "object") return input;
  input.history = normalizeHistory(input.history);
  input.historyDetails = normalizeHistoryDetails(input.historyDetails);
  return input;
}

// Human-readable selected history/risk factors, including any optional details.
function historySummaryLines(input) {
  const history = normalizeHistory(input && input.history);
  const details = normalizeHistoryDetails(input && input.historyDetails);
  return HISTORY_DEFS.filter((d) => history[d.key]).map((d) => {
    const def = HISTORY_DETAIL_DEFS[d.key];
    if (!def) return d.label;
    const parts = [];
    for (const field of def.fields) {
      const value = (details[d.key] && details[d.key][field.key]) || "";
      if (value) parts.push(`${field.label}: ${value}`);
    }
    return parts.length ? `${d.label} (${parts.join("; ")})` : d.label;
  });
}

/* ---------- date of birth / age helpers (age is always computed) ---------- */
function parseDob(value) {
  if (!value) return null;
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ageFromDob(dateOfBirth, asOf = new Date()) {
  const dob = parseDob(dateOfBirth);
  if (!dob) return null;
  let age = asOf.getFullYear() - dob.getFullYear();
  const monthDiff = asOf.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && asOf.getDate() < dob.getDate())) age--;
  return age >= 0 ? age : null;
}

// Demo helper: a plausible birth date that produces the requested age today.
function dobForAge(age) {
  const today = new Date();
  const year = today.getFullYear() - Math.max(0, Number(age) || 0);
  return `${year}-01-15`;
}

function todayIsoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isFutureDate(value) {
  if (!value) return false;
  return value > todayIsoDate();
}

// An empty patient form with healthy default values
function blankPatient(encounterAt) {
  return {
    patientId: "",
    fullName: "",
    dateOfBirth: dobForAge(45),
    age: 45,
    sex: "Female",
    encounterAt: encounterAt,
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
    historyDetails: normalizeHistoryDetails(),
    labs: { creatinine: null, glucose: null, cholesterol: null, egfr: null, potassium: null, sodium: null, acr: null },
  };
}

const DEMO_PATIENTS = [
  {
    id: "crisis",
    label: "Hypertensive Crisis Episode",
    description: "58M, 196/124, chest pain, dyspnea, renal impairment",
    input: {
      patientId: "OSM-2026-00147",
      fullName: "Reynaldo M. Santos",
      dateOfBirth: dobForAge(58),
      age: 58,
      sex: "Male",
      encounterAt: "2026-09-12T08:42",
      systolic: 196,
      diastolic: 124,
      heartRate: 104,
      respiratoryRate: 22,
      spo2: 93,
      temperature: 36.9,
      symptoms: {
        ...noSymptoms,
        severeHeadache: true,
        chestPain: true,
        shortnessOfBreath: true,
        blurredVision: true,
        nausea: true,
      },
      history: {
        ...noHistory,
        priorHypertension: true,
        diabetes: true,
        smoking: true,
        highSodium: true,
        familyHistory: true,
      },
      historyDetails: {
        ...normalizeHistoryDetails(),
        smoking: { smokingFrequency: "15 cigarettes daily", yearsSmoking: "30" },
        familyHistory: { familyMember: "Father", conditionType: "Stroke" },
      },
      labs: { creatinine: 1.6, glucose: 182, cholesterol: 238, egfr: 48, potassium: 4.9 },
    },
    history: [
      { date: "2026-03-04T09:10", systolic: 152, diastolic: 94, heartRate: 84 },
      { date: "2026-04-15T10:05", systolic: 158, diastolic: 98, heartRate: 88 },
      { date: "2026-05-27T08:50", systolic: 164, diastolic: 101, heartRate: 90 },
      { date: "2026-07-02T09:30", systolic: 171, diastolic: 106, heartRate: 92 },
      { date: "2026-08-11T11:20", systolic: 178, diastolic: 112, heartRate: 96 },
    ],
  },
  {
    id: "stage2-dm",
    label: "Stage 2 HTN with Diabetes",
    description: "62F, 158/96, dizziness, on medication, FBG 168",
    input: {
      patientId: "OSM-2026-00212",
      fullName: "Maria Lourdes G. Villanueva",
      dateOfBirth: dobForAge(62),
      age: 62,
      sex: "Female",
      encounterAt: "2026-09-12T09:15",
      systolic: 158,
      diastolic: 96,
      heartRate: 88,
      respiratoryRate: 18,
      spo2: 97,
      temperature: 36.7,
      symptoms: { ...noSymptoms, dizziness: true, severeHeadache: true },
      history: {
        ...noHistory,
        priorHypertension: true,
        diabetes: true,
        sedentary: true,
        familyHistory: true,
        onAntihypertensives: true,
      },
      historyDetails: {
        ...normalizeHistoryDetails(),
        onAntihypertensives: {
          medicationName: "Losartan",
          dosage: "50 mg",
          frequency: "Once daily",
          adherence: "Takes regularly but occasionally misses evening doses",
        },
        familyHistory: { familyMember: "Mother", conditionType: "Hypertension" },
      },
      labs: { creatinine: 1.1, glucose: 168, cholesterol: 214, egfr: 66, potassium: 4.3 },
    },
    history: [
      { date: "2026-02-10T14:00", systolic: 146, diastolic: 90, heartRate: 82 },
      { date: "2026-03-24T13:30", systolic: 150, diastolic: 92, heartRate: 84 },
      { date: "2026-05-06T15:10", systolic: 144, diastolic: 88, heartRate: 80 },
      { date: "2026-06-18T13:45", systolic: 152, diastolic: 94, heartRate: 86 },
      { date: "2026-07-30T14:20", systolic: 149, diastolic: 91, heartRate: 83 },
    ],
  },
  {
    id: "elevated",
    label: "Borderline Elevated",
    description: "41M, 128/78, asymptomatic, high sodium intake",
    input: {
      patientId: "OSM-2026-00305",
      fullName: "Joel A. Dimaculangan",
      dateOfBirth: dobForAge(41),
      age: 41,
      sex: "Male",
      encounterAt: "2026-09-12T10:02",
      systolic: 128,
      diastolic: 78,
      heartRate: 76,
      respiratoryRate: 16,
      spo2: 98,
      temperature: 36.6,
      symptoms: { ...noSymptoms },
      history: { ...noHistory, highSodium: true, sedentary: true, familyHistory: true },
      labs: { creatinine: 0.9, glucose: 98, cholesterol: 196, egfr: null, potassium: null },
    },
    history: [
      { date: "2025-11-12T09:00", systolic: 118, diastolic: 76, heartRate: 72 },
      { date: "2026-02-20T09:40", systolic: 122, diastolic: 77, heartRate: 74 },
      { date: "2026-05-14T10:15", systolic: 125, diastolic: 79, heartRate: 75 },
      { date: "2026-07-22T09:25", systolic: 127, diastolic: 78, heartRate: 76 },
    ],
  },
  {
    id: "normal",
    label: "Normal Healthy",
    description: "29F, 112/72, no symptoms or risk factors",
    input: {
      patientId: "OSM-2026-00418",
      fullName: "Angelica R. Bautista",
      dateOfBirth: dobForAge(29),
      age: 29,
      sex: "Female",
      encounterAt: "2026-09-12T10:30",
      systolic: 112,
      diastolic: 72,
      heartRate: 68,
      respiratoryRate: 14,
      spo2: 99,
      temperature: 36.5,
      symptoms: { ...noSymptoms },
      history: { ...noHistory },
      labs: { creatinine: null, glucose: 88, cholesterol: null, egfr: null, potassium: null },
    },
    history: [
      { date: "2025-09-03T08:30", systolic: 110, diastolic: 70, heartRate: 66 },
      { date: "2026-03-11T08:45", systolic: 114, diastolic: 73, heartRate: 70 },
      { date: "2026-06-25T09:05", systolic: 111, diastolic: 71, heartRate: 67 },
    ],
  },
];

// Extra patients that only appear in the Records / Dashboard pages
const EXTRA_PATIENTS = [
  {
    input: {
      ...blankPatient("2026-09-11T15:20"),
      patientId: "OSM-2026-00133",
      fullName: "Teresita L. Ocampo",
      dateOfBirth: dobForAge(71),
      age: 71,
      sex: "Female",
      systolic: 184,
      diastolic: 108,
      heartRate: 92,
      respiratoryRate: 18,
      spo2: 97,
      symptoms: { ...noSymptoms, severeHeadache: true },
      history: {
        ...noHistory,
        priorHypertension: true,
        ckd: true,
        familyHistory: true,
        onAntihypertensives: true,
      },
      historyDetails: {
        ...normalizeHistoryDetails(),
        onAntihypertensives: {
          medicationName: "Amlodipine",
          dosage: "5 mg",
          frequency: "Once daily",
          adherence: "Takes regularly",
        },
      },
      labs: { creatinine: 1.3, glucose: 104, cholesterol: 221, egfr: 58, potassium: 4.6 },
    },
    history: [
      { date: "2026-06-05T10:00", systolic: 162, diastolic: 98, heartRate: 86 },
      { date: "2026-07-24T10:30", systolic: 170, diastolic: 102, heartRate: 88 },
    ],
  },
  {
    input: {
      ...blankPatient("2026-09-11T11:05"),
      patientId: "OSM-2026-00276",
      fullName: "Christian P. Magbanua",
      dateOfBirth: dobForAge(36),
      age: 36,
      sex: "Male",
      systolic: 136,
      diastolic: 86,
      heartRate: 80,
      symptoms: { ...noSymptoms, palpitations: true },
      history: { ...noHistory, smoking: true, sedentary: true },
      historyDetails: {
        ...normalizeHistoryDetails(),
        smoking: { smokingFrequency: "Half pack daily", yearsSmoking: "8" },
      },
      labs: { creatinine: 1.0, glucose: 96, cholesterol: 208, egfr: 98, potassium: 4.1 },
    },
    history: [{ date: "2026-04-02T11:15", systolic: 132, diastolic: 84, heartRate: 78 }],
  },
  {
    input: {
      ...blankPatient("2026-09-10T16:40"),
      patientId: "OSM-2026-00389",
      fullName: "Rosalinda F. Espiritu",
      dateOfBirth: dobForAge(54),
      age: 54,
      sex: "Female",
      systolic: 147,
      diastolic: 92,
      heartRate: 84,
      symptoms: { ...noSymptoms, dizziness: true },
      history: { ...noHistory, priorHypertension: true, highSodium: true },
      labs: { creatinine: 0.9, glucose: 112, cholesterol: 232, egfr: 82, potassium: 4.0 },
    },
    history: [
      { date: "2026-05-19T16:00", systolic: 142, diastolic: 90, heartRate: 82 },
      { date: "2026-07-14T16:30", systolic: 145, diastolic: 91, heartRate: 83 },
    ],
  },
];

// Turns a patient input into a "record" (a row in the log)
function recordFrom(input, idSuffix, clinician) {
  const a = assess(input);
  return {
    id: `${input.patientId}-${idSuffix}`,
    source: "seed",
    savedAt: input.encounterAt,
    clinician: clinician,
    input: input,
    classification: a.classification,
    riskScore: a.riskScore,
    confidence: a.confidence,
    triage: a.triage.level,
  };
}

// Earlier visits: same risk profile, calmer symptom picture.
function historicalInput(base, h) {
  const calmerSymptoms = {
    ...noSymptoms,
    dizziness: base.symptoms.dizziness,
    severeHeadache: base.symptoms.severeHeadache && h.systolic >= 160,
  };
  return {
    ...base,
    encounterAt: h.date,
    systolic: h.systolic,
    diastolic: h.diastolic,
    heartRate: h.heartRate,
    spo2: Math.max(base.spo2, 96),
    respiratoryRate: Math.min(base.respiratoryRate, 18),
    symptoms: calmerSymptoms,
    labs: {
      ...base.labs,
      creatinine: base.labs.creatinine != null ? Math.min(base.labs.creatinine, 1.2) : null,
      egfr: base.labs.egfr != null ? Math.max(base.labs.egfr, 62) : null,
    },
  };
}

function buildSeedRecords() {
  const out = [];
  const all = [...DEMO_PATIENTS.map((d) => ({ input: d.input, history: d.history })), ...EXTRA_PATIENTS];
  all.forEach((p, i) => {
    p.history.forEach((h, j) =>
      out.push(recordFrom(historicalInput(p.input, h), `v${j + 1}`, j % 2 ? "Physician" : "Triage Nurse")),
    );
    out.push(recordFrom(p.input, "latest", i % 3 === 0 ? "Physician" : "Triage Nurse"));
  });
  return out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

const SEED_RECORDS = buildSeedRecords();
