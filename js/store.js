/* =====================================================================
   store.js — the app's memory.

   Because each page (index / dashboard / records) is a separate HTML file,
   the browser forgets JavaScript variables when you switch pages.
   So we save things in the browser's storage:

   - localStorage   -> the assessments you save (kept even after closing the browser)
   - sessionStorage -> the patient currently open in the form (kept while you
                       move between pages in the same tab)
   ===================================================================== */

const RECORDS_KEY = "MediGuide-XAI-records-v1";
const INPUT_KEY = "MediGuide-XAI-current-input-v1";

function pad(n) {
  return String(n).padStart(2, "0");
}

// Current date/time in the format the datetime-local input wants: "2026-09-12T08:42"
function nowLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function loadCurrentInput() {
  try {
    const raw = sessionStorage.getItem(INPUT_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    /* ignore corrupt storage */
  }
  return null;
}

function saveCurrentInput() {
  try {
    sessionStorage.setItem(INPUT_KEY, JSON.stringify(state.input));
  } catch (e) {
    /* storage may be blocked */
  }
}

// Seed records + the ones the user saved earlier, newest first
function loadRecords() {
  let saved = [];
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) saved = parsed;
    }
  } catch (e) {
    /* ignore corrupt storage */
  }
  const seedIds = new Set(SEED_RECORDS.map((r) => r.id));
  const merged = [...saved.filter((r) => !seedIds.has(r.id)), ...SEED_RECORDS];
  return merged.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

// Only the records saved by the user are written to storage (seed data is rebuilt each time)
function persistRecords() {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(state.records.filter((r) => r.source === "user")));
  } catch (e) {
    /* quota / private mode */
  }
}

/* ---------- the shared state object ---------- */
const state = {
  input: loadCurrentInput() || structuredClone(DEMO_PATIENTS[0].input),
  role: "Physician", // "Physician" | "Triage Nurse" | "Admin"
  records: loadRecords(),
};

function loadDemo(id) {
  const demo = DEMO_PATIENTS.find((d) => d.id === id);
  if (demo) {
    state.input = structuredClone(demo.input);
    saveCurrentInput();
  }
}

function loadRecord(record) {
  state.input = structuredClone(record.input);
  saveCurrentInput();
}

function newPatient() {
  const seq = String(Math.floor(Math.random() * 900) + 100).padStart(5, "0");
  state.input = { ...blankPatient(nowLocal()), patientId: `OSM-2026-${seq}` };
  saveCurrentInput();
}

function saveAssessment() {
  const a = assess(state.input);
  const record = {
    id: `${state.input.patientId || "UNREG"}-${Date.now()}`,
    source: "user",
    savedAt: nowLocal(),
    clinician: state.role,
    input: structuredClone(state.input),
    classification: a.classification,
    riskScore: a.riskScore,
    confidence: a.confidence,
    triage: a.triage.level,
  };
  state.records = [record, ...state.records];
  persistRecords();
  pushAssessmentToServer(record, state.input);
  return record;
}

/* ---------- optional backend sync (XAMPP/localhost) ---------- */
function isHttp() {
  return location.protocol === "http:" || location.protocol === "https:";
}

async function sb() {
  if (window.supabaseClient) return window.supabaseClient;
  let tries = 0;
  while (!window.supabaseClient && tries < 50) {
    await new Promise((r) => setTimeout(r, 50));
    tries++;
  }
  return window.supabaseClient;
}

async function syncRecordsFromServer() {
  const client = await sb();
  if (!client) return;
  try {
    const { data, error } = await client.from("assessments").select("*").order("saved_at", { ascending: false });
    if (error || !Array.isArray(data)) return;
    const out = data.map((r) => ({
      id: r.id,
      source: "user",
      savedAt: r.saved_at,
      clinician: r.clinician,
      classification: r.classification,
      riskScore: Number(r.risk_score || 0),
      confidence: Number(r.confidence || 0),
      triage: r.triage,
      input: r.input_json || {},
    }));
    state.records = out;
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(state.records.filter((r) => r.source === "user"))); } catch (e) { /* ignore */ }
    if (typeof window.refreshRecordsView === "function") window.refreshRecordsView();
    if (typeof window.refreshDashboardView === "function") window.refreshDashboardView();
  } catch (e) { /* backend not available; keep local data */ }
}

async function pushAssessmentToServer(record, input) {
  const client = await sb();
  if (!client) return;
  try {
    await client.from("assessments").upsert({
      id: record.id,
      patient_id: input.patientId || null,
      full_name: input.fullName || null,
      age: input.age || null,
      sex: input.sex || null,
      encounter_at: input.encounterAt || null,
      clinician: record.clinician,
      classification: record.classification,
      risk_score: record.riskScore,
      confidence: record.confidence,
      triage: record.triage,
      input_json: input,
      saved_at: record.savedAt || new Date().toISOString(),
    });
  } catch (e) { /* ignore */ }
}

document.addEventListener("DOMContentLoaded", () => { syncRecordsFromServer(); });

function deleteRecord(id) {
  state.records = state.records.filter((r) => r.id !== id);
  persistRecords();
}
