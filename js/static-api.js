/* =====================================================================
   static-api.js — browser-only demo backend for static deployments
   (for example Vercel) where PHP + MySQL endpoints cannot run.

   The wrapper tries the real request first. On XAMPP/Apache the PHP
   endpoints answer with JSON, so the real database is used. When the
   response is not JSON (for example a static 404 page), the request is
   answered with demo data kept in localStorage instead. This keeps
   Diagnostic Tests, Follow-up Checkups, Final Assessment, User
   Management and Activity Logs usable on a static host.
   ===================================================================== */
(function () {
  "use strict";

  const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  if (!nativeFetch) return;

  const KEYS = {
    users: "MediGuide-XAI-demo-users-v1",
    logs: "MediGuide-XAI-demo-logs-v1",
    referrals: "MediGuide-XAI-demo-referrals-v1",
    finals: "MediGuide-XAI-demo-finals-v1",
    audit: "MediGuide-XAI-demo-audit-v1",
    attachments: "MediGuide-XAI-demo-attachments-v1",
    records: "MediGuide-XAI-records-v1",
    session: "MediGuide-XAI-session-v1",
  };

  /* ------------------------------- utilities ------------------------------ */
  const pad2 = (n) => String(n).padStart(2, "0");

  function localIso(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }
  function nowIso() { return localIso(new Date()); }
  function daysAgo(days, hour = 9, minute = 0) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    d.setHours(hour, minute, 0, 0);
    return d;
  }
  function isoDaysAgo(days, hour, minute) { return localIso(daysAgo(days, hour, minute)); }
  function dateDaysAgo(days) {
    const d = daysAgo(days);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function todayDate() { return dateDaysAgo(0); }
  function minutesAgoIso(mins) { return localIso(new Date(Date.now() - mins * 60000)); }

  function randomId(prefix, bytes = 8) {
    let hex = "";
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(bytes);
      window.crypto.getRandomValues(arr);
      hex = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
    } else {
      hex = Array.from({ length: bytes * 2 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    }
    return `${prefix}-${hex.toUpperCase()}`;
  }

  function toDbDate(value) {
    if (!value) return todayDate();
    const s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return todayDate();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function toLocalDateTime(value, fallback = nowIso()) {
    if (!value) return fallback;
    const s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return `${s}:00`;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)) return s.slice(0, 19);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00`;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? fallback : localIso(d);
  }

  function text(value, max = 255) {
    if (value == null) return "";
    return String(value).replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  }

  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? undefined : JSON.parse(raw);
    } catch (e) { return undefined; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function ensureArray(key, seed) {
    const cur = readJson(key);
    if (Array.isArray(cur)) return cur;
    const arr = seed();
    writeJson(key, arr);
    return arr;
  }
  function ensureObject(key, seed) {
    const cur = readJson(key);
    if (cur && typeof cur === "object" && !Array.isArray(cur)) return cur;
    const obj = seed();
    writeJson(key, obj);
    return obj;
  }

  function localSession() {
    let s = null;
    try {
      const raw = sessionStorage.getItem(KEYS.session) || localStorage.getItem(KEYS.session);
      s = raw ? JSON.parse(raw) : null;
    } catch (e) { s = null; }
    return s && typeof s === "object" ? s : null;
  }
  function currentUser() {
    const s = localSession();
    if (!s) return null;
    return {
      id: s.id || "USR-ADMIN-001",
      name: s.name || "User",
      full_name: s.name || "User",
      employee_id: s.employeeId || "",
      employeeId: s.employeeId || "",
      email: s.email || "",
      role: s.role || "Administrator",
    };
  }
  function userName(u) {
    const user = u || currentUser();
    return (user && (user.full_name || user.name)) || "Clinician";
  }
  function isAdmin(u) {
    return ((u || currentUser() || {}).role === "Administrator");
  }
  function hasRole(roles, u) {
    return roles.includes(((u || currentUser()) || {}).role);
  }
  function loginUserId(name) {
    return name || "";
  }

  /* ------------------------------ seed users ------------------------------ */
  function seedUsers() {
    return [
      { id: "USR-ADMIN-001", name: "System Administrator", fullName: "System Administrator", employeeId: "ADM-001", email: "admin@example.com", role: "Administrator", status: "active", createdAt: "2026-01-01T08:00:00", builtIn: true },
      { id: "USR-20260120-001", name: "Dr. Samuel P. Aquino", fullName: "Dr. Samuel P. Aquino", employeeId: "EMP-1997", email: "samuel.aquino@osmun-xai.org", role: "Physician", status: "inactive", createdAt: "2026-01-20T10:15:00" },
      { id: "USR-20260214-001", name: "Dr. Elena M. Reyes", fullName: "Dr. Elena M. Reyes", employeeId: "EMP-2041", email: "elena.reyes@osmun-xai.org", role: "Physician", status: "active", createdAt: "2026-02-14T09:20:00" },
      { id: "USR-20260302-001", name: "Nurse Carlo D. Mendoza", fullName: "Nurse Carlo D. Mendoza", employeeId: "EMP-2088", email: "carlo.mendoza@osmun-xai.org", role: "Nurse", status: "active", createdAt: "2026-03-02T11:05:00" },
      { id: "USR-20260419-001", name: "Grace A. Villareal", fullName: "Grace A. Villareal", employeeId: "EMP-2104", email: "grace.villareal@osmun-xai.org", role: "Staff", status: "active", createdAt: "2026-04-19T14:30:00" },
      { id: "USR-20260508-001", name: "Nurse Aileen C. Soriano", fullName: "Nurse Aileen C. Soriano", employeeId: "EMP-2150", email: "aileen.soriano@osmun-xai.org", role: "Nurse", status: "active", createdAt: "2026-05-08T08:45:00" },
    ];
  }
  function loadUsers() { return ensureArray(KEYS.users, seedUsers); }
  function saveUsers(list) { writeJson(KEYS.users, list); }

  /* --------------------------- seed activity logs -------------------------- */
  function seedLogs() {
    const items = [
      [3, "System Administrator", "Signed in to the clinical decision support system", "authentication", "success"],
      [8, "Security Monitor", "Session integrity check passed", "security", "success"],
      [24, "System Administrator", "Signed out", "authentication", "success"],
      [58, "System Administrator", "Exported assessment record for Reynaldo M. Santos (OSM-2026-00147)", "assessment", "success"],
      [160, "Dr. Elena M. Reyes", "Authorized diagnostic referral REF-DEMO-0001", "diagnostics", "success"],
      [182, "System Administrator", "Created diagnostic test referral for Reynaldo M. Santos", "diagnostics", "success"],
      [205, "System Administrator", "Saved initial assessment for Maria Lourdes G. Villanueva (OSM-2026-00212)", "assessment", "success"],
      [230, "Local AI Service", "AI explanation service online (llama3.2:1b)", "system", "success"],
      [275, "Dr. Elena M. Reyes", "Reviewed diagnostic results for REF-DEMO-0002", "diagnostics", "success"],
      [310, "Triage Nurse", "Saved initial assessment for Teresita L. Ocampo (OSM-2026-00133)", "assessment", "success"],
      [420, "System Administrator", "Created user account: Nurse Aileen C. Soriano (aileen.soriano@osmun-xai.org)", "user_management", "success"],
      [840, "Dr. Elena M. Reyes", "Updated user account: USR-20260214-001", "user_management", "success"],
      [1420, "System Administrator", "Saved initial assessment for Rosalinda F. Espiritu (OSM-2026-00389)", "assessment", "success"],
      [2680, "Local AI Service", "AI explanation timed out; rule-based explanation used", "system", "failed"],
      [4320, "System Administrator", "Updated user account: Dr. Samuel P. Aquino", "user_management", "success"],
      [5780, "Unknown user", "Failed sign-in attempt for unknown account", "authentication", "failed"],
      [7200, "Unknown user", "Unauthorized attempt to open User Management blocked", "security", "failed"],
    ];
    return items.map(([mins, user, activity, type, status], i) => ({
      id: `LOG-DEMO-${String(1001 + i)}`,
      userId: user === "System Administrator" ? "USR-ADMIN-001" : null,
      userName: user,
      activity,
      type,
      status,
      createdAt: minutesAgoIso(mins),
    }));
  }
  function loadLogs() { return ensureArray(KEYS.logs, seedLogs); }
  function saveLogs(list) { writeJson(KEYS.logs, list); }

  function pushLog(activity, type = "system", status = "success", user) {
    const u = user || currentUser();
    const logs = loadLogs();
    logs.unshift({
      id: `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      userId: u ? u.id : null,
      userName: userName(u) || "System",
      activity: text(activity, 500),
      type,
      status,
      createdAt: nowIso(),
    });
    saveLogs(logs.slice(0, 500));
  }

  /* ----------------------- diagnostic test catalogue ---------------------- */
  const FALLBACK_CATALOG = {
    ecg: { name: "12-Lead Electrocardiogram (ECG/EKG)", category: "Cardiac Tests" },
    echo: { name: "Echocardiogram", category: "Cardiac Tests" },
    stress: { name: "Exercise Stress Test", category: "Cardiac Tests" },
    holter: { name: "Holter Monitoring", category: "Cardiac Tests" },
    cbc: { name: "Complete Blood Count (CBC)", category: "Laboratory Tests" },
    lipid: { name: "Lipid Profile", category: "Laboratory Tests" },
    fbg: { name: "Fasting Blood Glucose", category: "Laboratory Tests" },
    hba1c: { name: "HbA1c", category: "Laboratory Tests" },
    creatinine: { name: "Serum Creatinine", category: "Laboratory Tests" },
    bun: { name: "Blood Urea Nitrogen (BUN)", category: "Laboratory Tests" },
    electrolytes: { name: "Electrolytes (Sodium and Potassium)", category: "Laboratory Tests" },
    troponin: { name: "Cardiac Troponin (when clinically indicated)", category: "Laboratory Tests" },
    cxr: { name: "Chest X-ray", category: "Imaging and Other Examinations" },
    ct_angio: { name: "CT Coronary Angiography (when indicated)", category: "Imaging and Other Examinations" },
    other: { name: "Other Physician-Requested Examination", category: "Imaging and Other Examinations" },
  };
  function catalogEntry(code) {
    if (typeof diagnosticTest === "function") {
      const t = diagnosticTest(code);
      if (t) return { name: t.name, category: t.category };
    }
    return FALLBACK_CATALOG[code] || null;
  }

  /* --------------------------- saved assessments -------------------------- */
  function recordToAssessment(rec) {
    const input = (rec && rec.input) || {};
    return {
      id: rec.id,
      patientId: input.patientId || "",
      fullName: input.fullName || "Unregistered patient",
      dateOfBirth: input.dateOfBirth || null,
      age: input.age != null ? Number(input.age) : null,
      sex: input.sex || "",
      encounterAt: input.encounterAt || rec.savedAt || "",
      clinician: rec.clinician || "",
      classification: rec.classification || "",
      riskScore: rec.riskScore != null ? Number(rec.riskScore) : 0,
      confidence: rec.confidence != null ? Number(rec.confidence) : 0,
      triage: rec.triage || "",
      input,
      savedAt: rec.savedAt || "",
    };
  }
  function seedAssessments() {
    const records = typeof SEED_RECORDS !== "undefined" && Array.isArray(SEED_RECORDS) ? SEED_RECORDS : [];
    const latest = new Map();
    records.forEach((r) => {
      const pid = (r.input && r.input.patientId) || r.id;
      const cur = latest.get(pid);
      if (!cur || String(r.savedAt || "") > String(cur.savedAt || "")) latest.set(pid, r);
    });
    return Array.from(latest.values()).map(recordToAssessment);
  }
  function savedUserAssessments() {
    const raw = readJson(KEYS.records);
    const arr = Array.isArray(raw) ? raw : [];
    return arr.filter((r) => r && r.source === "user").map(recordToAssessment);
  }
  function allAssessments() {
    const merged = [...savedUserAssessments(), ...seedAssessments()];
    return merged.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
  }
  function findAssessment(id) {
    return allAssessments().find((a) => a.id === id) || null;
  }

  /* --------------------------- seed referrals ----------------------------- */
  function computeCounts(requests = []) {
    const total = requests.length;
    const completed = requests.filter((q) => ["completed", "cancelled", "not_applicable"].includes(q.status)).length;
    return {
      requested: total,
      completed,
      pending: total - completed,
      percent: total ? Math.round((completed / total) * 100) : 0,
    };
  }

  function buildFinalJsonDoc(ref, findings, recommendations, reviewer, finalDate, ai) {
    const snapshot = ref.snapshot || {};
    const assessment = snapshot.assessment || {};
    const resultsSummary = (ref.requests || []).map((q) => ({
      testName: q.testName,
      testCategory: q.testCategory,
      status: q.status,
      resultStatus: q.resultStatus,
      testDate: q.result ? q.result.testDate : null,
      encodedByName: q.result ? q.result.encodedByName : null,
      resultJson: q.result ? q.result.resultJson : null,
      cancelReason: q.cancelReason || null,
      attachmentName: q.result ? q.result.attachmentName : null,
    }));
    return {
      patient: {
        patientId: ref.patientId,
        fullName: ref.patientName,
        dateOfBirth: ref.dateOfBirth,
        age: ref.age,
        sex: ref.sex,
        initialVisit: ref.encounterAt,
      },
      initialAssessment: snapshot,
      preliminaryAI: {
        label: "Initial AI prediction - preliminary",
        classification: assessment.classification || null,
        riskScore: assessment.riskScore != null ? assessment.riskScore : null,
        confidence: assessment.confidence != null ? assessment.confidence : null,
        triage: assessment.triage || null,
        note: "The initial AI output remains a preliminary decision-support estimate. It was not modified by the diagnostic results. Diagnostic tests do not automatically establish or rule out heart disease.",
      },
      xai: ai || {},
      diagnosticResults: resultsSummary,
      clinicalFindings: findings,
      recommendations: recommendations,
      reviewedBy: {
        id: reviewer.id || null,
        name: reviewer.name || "Clinician",
        date: finalDate,
      },
      generatedAt: nowIso(),
    };
  }

  function snapshotFor(a, reason, doctor) {
    return {
      assessment: {
        id: a.id,
        patientId: a.patientId,
        fullName: a.fullName,
        dateOfBirth: a.dateOfBirth,
        age: a.age,
        sex: a.sex,
        encounterAt: a.encounterAt,
        clinician: a.clinician,
        classification: a.classification,
        riskScore: a.riskScore,
        confidence: a.confidence,
        triage: a.triage,
      },
      input: a.input,
      reason,
      referringDoctor: doctor,
    };
  }

  function seedReferrals() {
    const seeds = seedAssessments();
    const byPatient = (pid) => seeds.find((a) => a.patientId === pid) || null;

    function makeReq(refId, seq, code, note, requestedAt, status, result) {
      const entry = catalogEntry(code) || { name: code, category: "Laboratory Tests" };
      return {
        id: `REQ-DEMO-${seq}`,
        referralId: refId,
        testCode: code,
        testName: entry.name,
        testCategory: entry.category,
        clinicalNote: note,
        status: status || "pending",
        resultStatus: status || "pending",
        requestedAt,
        cancelReason: null,
        cancelledBy: null,
        cancelledByName: null,
        cancelledAt: null,
        result: result || null,
      };
    }
    function makeResult(seq, json, testDate, encodedByName, encodedBy) {
      const stamp = `${testDate}T12:00:00`;
      return {
        id: `RES-DEMO-${seq}`,
        resultJson: json,
        testDate,
        encodedBy: encodedBy || "USR-20260214-001",
        encodedByName: encodedByName || "Dr. Elena M. Reyes",
        attachmentPath: null,
        attachmentName: null,
        createdAt: stamp,
        updatedAt: stamp,
      };
    }

    const out = [];

    /* 1. Reynaldo M. Santos — authorized, partially completed */
    const a1 = byPatient("OSM-2026-00147");
    if (a1) {
      const reason = "Evaluate for hypertensive target-organ damage given chest pain, dyspnea, and impaired renal function with blood pressure 196/124 mmHg.";
      const ref = {
        id: "REF-DEMO-0001", assessmentId: a1.id, patientId: a1.patientId, patientName: a1.fullName,
        dateOfBirth: a1.dateOfBirth, age: a1.age, sex: a1.sex, encounterAt: a1.encounterAt,
        referralDate: isoDaysAgo(7, 9, 30), referringDoctor: "Dr. Elena M. Reyes", reason,
        status: "Partially Completed",
        authorizedBy: "USR-20260214-001", authorizedByName: "Dr. Elena M. Reyes", authorizedAt: isoDaysAgo(7, 10, 5),
        createdByName: "System Administrator", createdAt: isoDaysAgo(7, 9, 35), updatedAt: isoDaysAgo(5, 14, 20),
        requests: [
          makeReq("REF-DEMO-0001", "0001", "ecg", "Chest pain with severe hypertension; assess for ischemia and left ventricular hypertrophy.", isoDaysAgo(7, 9, 35), "completed",
            makeResult("0001", {
              heart_rate: "104",
              rhythm: "Sinus tachycardia",
              pr_interval: "176",
              qrs_duration: "112",
              qt_qtc: "468",
              st_segment: "No acute ST elevation. ST depression in leads V5-V6 with T-wave inversion.",
              interpretation: "Sinus tachycardia with left ventricular hypertrophy and repolarization abnormalities; no acute ST-elevation myocardial infarction pattern.",
              notes: "Correlate with serial troponin and clinical examination.",
            }, dateDaysAgo(7), "Dr. Elena M. Reyes")),
          makeReq("REF-DEMO-0001", "0002", "lipid", "Assess atherosclerotic cardiovascular risk.", isoDaysAgo(7, 9, 35), "pending"),
          makeReq("REF-DEMO-0001", "0003", "cxr", "Evaluate for cardiomegaly and pulmonary congestion.", isoDaysAgo(7, 9, 35), "pending"),
        ],
        visits: [{
          id: "VIS-DEMO-0001", visitDate: isoDaysAgo(5, 14, 0),
          notes: "Patient reports persistent headache and exertional dyspnea. Blood pressure 158/96 mmHg on repeat measurement. ECG reviewed; awaiting lipid profile and chest radiograph.",
          doctorName: "Dr. Elena M. Reyes", createdAt: isoDaysAgo(5, 14, 20),
        }],
        review: null,
        snapshot: snapshotFor(a1, reason, "Dr. Elena M. Reyes"),
      };
      out.push(ref);
    }

    /* 2. Maria Lourdes G. Villanueva — results complete, ready for final assessment */
    const a2 = byPatient("OSM-2026-00212");
    if (a2) {
      const reason = "Stage 2 hypertension with diabetes and dizziness; assess glycemic control, lipid risk, and renal function before finalizing the management plan.";
      const ref = {
        id: "REF-DEMO-0002", assessmentId: a2.id, patientId: a2.patientId, patientName: a2.fullName,
        dateOfBirth: a2.dateOfBirth, age: a2.age, sex: a2.sex, encounterAt: a2.encounterAt,
        referralDate: isoDaysAgo(6, 9, 35), referringDoctor: "Dr. Elena M. Reyes", reason,
        status: "Results Complete",
        authorizedBy: "USR-20260214-001", authorizedByName: "Dr. Elena M. Reyes", authorizedAt: isoDaysAgo(6, 10, 0),
        createdByName: "System Administrator", createdAt: isoDaysAgo(6, 9, 40), updatedAt: isoDaysAgo(3, 11, 15),
        requests: [
          makeReq("REF-DEMO-0002", "0004", "hba1c", "Assess long-term glycemic control in known diabetes.", isoDaysAgo(6, 9, 40), "completed",
            makeResult("0004", { hba1c: "7.8", notes: "Above target; suggests suboptimal long-term glycemic control." }, dateDaysAgo(4), "Dr. Elena M. Reyes")),
          makeReq("REF-DEMO-0002", "0005", "lipid", "Cardiovascular risk stratification in hypertension with diabetes.", isoDaysAgo(6, 9, 40), "completed",
            makeResult("0005", { total_cholesterol: "234", ldl: "148", hdl: "42", triglycerides: "198", notes: "LDL above target for high cardiovascular risk." }, dateDaysAgo(4), "Dr. Elena M. Reyes")),
          makeReq("REF-DEMO-0002", "0006", "creatinine", "Baseline renal function on antihypertensive therapy.", isoDaysAgo(6, 9, 40), "completed",
            makeResult("0006", { serum_creatinine: "1.08", egfr: "68", notes: "Mildly reduced eGFR; repeat in 3 months." }, dateDaysAgo(4), "Dr. Elena M. Reyes")),
        ],
        visits: [{
          id: "VIS-DEMO-0002", visitDate: isoDaysAgo(3, 11, 0),
          notes: "Reviewed HbA1c, lipid profile, and creatinine with the patient. Reinforced medication adherence and low-sodium diet; final clinical assessment pending.",
          doctorName: "Dr. Elena M. Reyes", createdAt: isoDaysAgo(3, 11, 5),
        }],
        review: {
          id: "REV-DEMO-0001", reviewedBy: "USR-20260214-001", reviewedByName: "Dr. Elena M. Reyes",
          reviewNote: "All requested tests completed. Results reviewed and integrated; proceed to final clinical assessment.",
          reviewedAt: isoDaysAgo(3, 11, 15), invalidatedAt: null, invalidatedReason: null,
        },
        snapshot: snapshotFor(a2, reason, "Dr. Elena M. Reyes"),
      };
      out.push(ref);
    }

    /* 3. Teresita L. Ocampo — draft referral awaiting authorization */
    const a3 = byPatient("OSM-2026-00133");
    if (a3) {
      const reason = "Evaluate for left ventricular hypertrophy and renal involvement in an older adult with uncontrolled hypertension.";
      const ref = {
        id: "REF-DEMO-0003", assessmentId: a3.id, patientId: a3.patientId, patientName: a3.fullName,
        dateOfBirth: a3.dateOfBirth, age: a3.age, sex: a3.sex, encounterAt: a3.encounterAt,
        referralDate: isoDaysAgo(1, 15, 10), referringDoctor: "System Administrator", reason,
        status: "Awaiting Diagnostic Tests",
        authorizedBy: null, authorizedByName: null, authorizedAt: null,
        createdByName: "System Administrator", createdAt: isoDaysAgo(1, 15, 12), updatedAt: isoDaysAgo(1, 15, 12),
        requests: [
          makeReq("REF-DEMO-0003", "0007", "ecg", "Symptomatic hypertension in a 71-year-old; screen for LVH and arrhythmia.", isoDaysAgo(1, 15, 12), "pending"),
          makeReq("REF-DEMO-0003", "0008", "creatinine", "Assess renal function before adjusting antihypertensive regimen.", isoDaysAgo(1, 15, 12), "pending"),
        ],
        visits: [],
        review: null,
        snapshot: snapshotFor(a3, reason, "System Administrator"),
      };
      out.push(ref);
    }

    /* 4. Rosalinda F. Espiritu — completed workflow with saved final assessment */
    const a4 = byPatient("OSM-2026-00389");
    if (a4) {
      const reason = "Stage 2 hypertension with dizziness; evaluate lipid profile and fasting glucose for additional cardiovascular risk factors.";
      const ref = {
        id: "REF-DEMO-0004", assessmentId: a4.id, patientId: a4.patientId, patientName: a4.fullName,
        dateOfBirth: a4.dateOfBirth, age: a4.age, sex: a4.sex, encounterAt: a4.encounterAt,
        referralDate: isoDaysAgo(12, 10, 0), referringDoctor: "System Administrator", reason,
        status: "Assessment Completed",
        authorizedBy: "USR-ADMIN-001", authorizedByName: "System Administrator", authorizedAt: isoDaysAgo(12, 10, 30),
        createdByName: "System Administrator", createdAt: isoDaysAgo(12, 10, 5), updatedAt: isoDaysAgo(8, 16, 5),
        requests: [
          makeReq("REF-DEMO-0004", "0009", "lipid", "Cardiovascular risk assessment.", isoDaysAgo(12, 10, 5), "completed",
            makeResult("0009", { total_cholesterol: "226", ldl: "138", hdl: "48", triglycerides: "176", notes: "LDL above target for intermediate-to-high cardiovascular risk." }, dateDaysAgo(10), "System Administrator", "USR-ADMIN-001")),
          makeReq("REF-DEMO-0004", "0010", "fbg", "Screen for impaired fasting glucose.", isoDaysAgo(12, 10, 5), "completed",
            makeResult("0010", { fasting_glucose: "118", notes: "Impaired fasting glucose; repeat and correlate with HbA1c." }, dateDaysAgo(10), "System Administrator", "USR-ADMIN-001")),
        ],
        visits: [{
          id: "VIS-DEMO-0003", visitDate: isoDaysAgo(8, 16, 0),
          notes: "Final assessment discussed with the patient. Home blood-pressure monitoring and medication adherence reinforced; follow-up in 4 weeks.",
          doctorName: "System Administrator", createdAt: isoDaysAgo(8, 16, 5),
        }],
        review: {
          id: "REV-DEMO-0002", reviewedBy: "USR-ADMIN-001", reviewedByName: "System Administrator",
          reviewNote: "Diagnostic results reviewed. LDL above target and mildly elevated fasting glucose noted; no acute findings on review.",
          reviewedAt: isoDaysAgo(9, 10, 0), invalidatedAt: null, invalidatedReason: null,
        },
        snapshot: snapshotFor(a4, reason, "System Administrator"),
      };
      out.push(ref);
    }

    /* 5. Joel A. Dimaculangan — all tests done, waiting for doctor review */
    const a5 = byPatient("OSM-2026-00305");
    if (a5) {
      const reason = "Borderline elevated blood pressure with high sodium intake and sedentary lifestyle; screen for metabolic risk factors.";
      const ref = {
        id: "REF-DEMO-0005", assessmentId: a5.id, patientId: a5.patientId, patientName: a5.fullName,
        dateOfBirth: a5.dateOfBirth, age: a5.age, sex: a5.sex, encounterAt: a5.encounterAt,
        referralDate: isoDaysAgo(4, 13, 20), referringDoctor: "Dr. Elena M. Reyes", reason,
        status: "Awaiting Doctor Review",
        authorizedBy: "USR-20260214-001", authorizedByName: "Dr. Elena M. Reyes", authorizedAt: isoDaysAgo(4, 13, 45),
        createdByName: "System Administrator", createdAt: isoDaysAgo(4, 13, 25), updatedAt: isoDaysAgo(2, 15, 30),
        requests: [
          makeReq("REF-DEMO-0005", "0011", "ecg", "Baseline cardiac evaluation for borderline hypertension.", isoDaysAgo(4, 13, 25), "completed",
            makeResult("0011", { heart_rate: "78", rhythm: "Normal sinus rhythm", pr_interval: "164", qrs_duration: "92", qt_qtc: "424", st_segment: "No ST-T wave abnormalities.", interpretation: "Normal electrocardiogram.", notes: "No acute findings." }, dateDaysAgo(3), "Dr. Elena M. Reyes")),
          makeReq("REF-DEMO-0005", "0012", "lipid", "Screen for dyslipidemia.", isoDaysAgo(4, 13, 25), "completed",
            makeResult("0012", { total_cholesterol: "204", ldl: "126", hdl: "44", triglycerides: "170", notes: "Borderline LDL and triglycerides; lifestyle modification advised." }, dateDaysAgo(3), "Dr. Elena M. Reyes")),
        ],
        visits: [],
        review: null,
        snapshot: snapshotFor(a5, reason, "Dr. Elena M. Reyes"),
      };
      out.push(ref);
    }

    return out;
  }

  function seedFinals() {
    const referrals = loadReferrals();
    const ref4 = referrals.find((r) => r.id === "REF-DEMO-0004");
    if (!ref4) return [];
    const findings = "Fifty-four-year-old female with stage 2 hypertension and intermittent dizziness. Lipid profile demonstrated LDL above target; fasting glucose was mildly elevated. No acute findings were noted on review of the encoded results.";
    const recommendations = "Continue antihypertensive therapy with home blood-pressure monitoring. Reinforce low-sodium diet, regular exercise, and weight management. Consider statin therapy for LDL above target. Repeat fasting glucose and HbA1c in 3 months and follow up in 4 weeks.";
    const finalDate = isoDaysAgo(8, 16, 0);
    const reviewer = { id: "USR-ADMIN-001", name: "System Administrator" };
    const ai = {
      preliminaryLabel: "Stage 2 Hypertension — preliminary",
      xaiSummary: "The preliminary AI classification is based on the initial assessment and remains unchanged by diagnostic results.",
      topFactors: [],
    };
    return [{
      id: "FIN-DEMO-0001",
      referralId: ref4.id,
      assessmentId: ref4.assessmentId,
      patientId: ref4.patientId,
      finalJson: buildFinalJsonDoc(ref4, findings, recommendations, reviewer, finalDate, ai),
      clinicalFindings: findings,
      recommendations,
      reviewedBy: reviewer.id,
      reviewedByName: reviewer.name,
      finalDate,
      createdAt: isoDaysAgo(8, 16, 5),
      updatedAt: isoDaysAgo(8, 16, 5),
      invalidatedAt: null,
      invalidatedReason: null,
    }];
  }

  function loadReferrals() { return ensureArray(KEYS.referrals, seedReferrals); }
  function saveReferrals(list) { writeJson(KEYS.referrals, list); }
  function loadFinals() { return ensureArray(KEYS.finals, seedFinals); }
  function saveFinals(list) { writeJson(KEYS.finals, list); }
  function loadAudit() { return ensureObject(KEYS.audit, () => ({})); }
  function saveAudit(map) { writeJson(KEYS.audit, map); }
  function loadAttachments() { return ensureObject(KEYS.attachments, () => ({})); }
  function saveAttachments(map) { writeJson(KEYS.attachments, map); }

  /* --------------------------- serialization ------------------------------ */
  function publicReferral(ref, detail) {
    const requests = (ref.requests || []).map((q) => JSON.parse(JSON.stringify(q)));
    const finals = loadFinals();
    const finalRow = finals.find((f) => f.referralId === ref.id) || null;
    const review = ref.review || null;
    const reviewValid = !!(review && !review.invalidatedAt);
    const finalValid = !!(finalRow && !finalRow.invalidatedAt);
    const out = {
      id: ref.id,
      assessmentId: ref.assessmentId,
      patientId: ref.patientId,
      patientName: ref.patientName,
      dateOfBirth: ref.dateOfBirth || null,
      age: ref.age != null ? Number(ref.age) : null,
      sex: ref.sex || "",
      encounterAt: ref.encounterAt || "",
      referralDate: ref.referralDate,
      referringDoctor: ref.referringDoctor || "",
      reason: ref.reason || "",
      status: ref.status,
      authorizedBy: ref.authorizedBy || null,
      authorizedByName: ref.authorizedByName || null,
      authorizedAt: ref.authorizedAt || null,
      createdByName: ref.createdByName || null,
      createdAt: ref.createdAt,
      updatedAt: ref.updatedAt,
      counts: computeCounts(requests),
      requests,
      review: review ? {
        id: review.id,
        reviewedBy: review.reviewedBy || null,
        reviewedByName: review.reviewedByName || null,
        reviewNote: review.reviewNote || null,
        reviewedAt: review.reviewedAt,
        invalidatedAt: review.invalidatedAt || null,
        invalidatedReason: review.invalidatedReason || null,
      } : null,
      reviewValid,
      final: finalRow ? {
        id: finalRow.id,
        finalDate: finalRow.finalDate,
        reviewedByName: finalRow.reviewedByName,
        createdAt: finalRow.createdAt,
      } : null,
      finalValid,
      finalStale: finalRow ? !finalValid : false,
      snapshot: ref.snapshot || null,
    };
    if (detail) out.visits = (ref.visits || []).map((v) => ({ ...v }));
    return out;
  }

  function recomputeStatus(ref) {
    const statuses = (ref.requests || []).map((q) => q.status);
    const total = statuses.length;
    const done = statuses.filter((s) => ["completed", "cancelled", "not_applicable"].includes(s)).length;
    const any = statuses.filter((s) => s !== "pending").length;
    const finals = loadFinals();
    const finalRow = finals.find((f) => f.referralId === ref.id) || null;
    const reviewValid = !!(ref.review && !ref.review.invalidatedAt);
    const finalValid = !!(finalRow && !finalRow.invalidatedAt);
    let status = "Awaiting Diagnostic Tests";
    if (finalValid && reviewValid) status = "Assessment Completed";
    else if (reviewValid) status = "Results Complete";
    else if (total > 0 && done === total) status = "Awaiting Doctor Review";
    else if (any > 0) status = "Partially Completed";
    ref.status = status;
    ref.updatedAt = nowIso();
    return status;
  }

  function invalidateWorkflow(ref, reason) {
    const now = nowIso();
    const cleanReason = text(reason, 255);
    if (ref.review && !ref.review.invalidatedAt) {
      ref.review.invalidatedAt = now;
      ref.review.invalidatedReason = cleanReason;
    }
    const finals = loadFinals();
    let changed = false;
    finals.forEach((f) => {
      if (f.referralId === ref.id && !f.invalidatedAt) {
        f.invalidatedAt = now;
        f.invalidatedReason = cleanReason;
        f.updatedAt = now;
        changed = true;
      }
    });
    if (changed) saveFinals(finals);
  }

  function finalRequests(ref) {
    return (ref.requests || []).map((q) => ({
      id: q.id,
      testCode: q.testCode,
      testName: q.testName,
      testCategory: q.testCategory,
      clinicalNote: q.clinicalNote || null,
      status: q.status,
      resultStatus: q.resultStatus,
      requestedAt: q.requestedAt,
      cancelReason: q.cancelReason || null,
      cancelledByName: q.cancelledByName || null,
      cancelledAt: q.cancelledAt || null,
      resultJson: q.result ? q.result.resultJson : null,
      testDate: q.result ? q.result.testDate : null,
      encodedByName: q.result ? q.result.encodedByName : null,
      attachmentPath: q.result ? q.result.attachmentPath : null,
      attachmentName: q.result ? q.result.attachmentName : null,
      resultUpdatedAt: q.result ? q.result.updatedAt : null,
    }));
  }

  function serializeFinal(row, requests, ref) {
    const out = {
      id: row.id,
      referralId: row.referralId,
      assessmentId: row.assessmentId,
      patientId: row.patientId,
      finalJson: row.finalJson || null,
      clinicalFindings: row.clinicalFindings,
      recommendations: row.recommendations,
      reviewedBy: row.reviewedBy,
      reviewedByName: row.reviewedByName,
      finalDate: row.finalDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    if (requests !== undefined && requests !== null) out.requests = requests;
    if (ref) {
      const reviewValid = !!(ref.review && !ref.review.invalidatedAt);
      const finalValid = !!(row && !row.invalidatedAt);
      out.referral = {
        id: ref.id,
        patientName: ref.patientName,
        dateOfBirth: ref.dateOfBirth || null,
        age: ref.age != null ? Number(ref.age) : null,
        sex: ref.sex || "",
        status: ref.status,
        referralDate: ref.referralDate,
        snapshot: ref.snapshot || null,
        reviewValid,
        finalValid,
      };
    }
    return out;
  }

  function findReferral(id) {
    return loadReferrals().find((r) => r.id === id) || null;
  }

  /* ---------------------------- api handlers ------------------------------ */
  function jsonBody(init) {
    if (!init || init.body == null) return {};
    if (typeof init.body === "string") {
      try {
        const parsed = JSON.parse(init.body);
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch (e) { return {}; }
    }
    return {};
  }
  function ok(extra) { return { status: 200, body: Object.assign({ ok: true }, extra || {}) }; }
  function fail(message, status = 400, extra) {
    return { status, body: Object.assign({ ok: false, message }, extra || {}) };
  }

  function handleSession() {
    const user = currentUser();
    if (!user) return { status: 200, body: { ok: false, user: null } };
    return ok({ user });
  }

  function handleUsers(url, init) {
    const method = (init.method || "GET").toUpperCase();
    if (method === "GET") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const role = url.searchParams.get("role") || "";
      const status = url.searchParams.get("status") || "";
      const users = loadUsers()
        .filter((u) => {
          const hay = `${u.name || ""} ${u.fullName || ""} ${u.email || ""} ${u.employeeId || ""}`.toLowerCase();
          return (!q || hay.includes(q)) && (!role || u.role === role) && (!status || u.status === status);
        })
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return ok({ users });
    }

    const actor = currentUser();
    if (!isAdmin(actor)) return fail("Administrator access required.", 403);
    const body = jsonBody(init);

    if (method === "POST") {
      const name = text(body.name, 120);
      const employeeId = text(body.employeeId, 60);
      const email = text(body.email, 190).toLowerCase();
      const role = text(body.role || "Staff", 40);
      const password = String(body.password || "");
      const status = text(body.status || "active", 20);
      if (!name || !employeeId || !email || !role || password.length < 8) {
        return fail("All fields required; password min 8 chars.", 400);
      }
      const all = loadUsers();
      if (all.some((u) => String(u.email || "").toLowerCase() === email || String(u.employeeId || "").toLowerCase() === employeeId.toLowerCase())) {
        return fail("Account already exists.", 409);
      }
      const user = {
        id: `USR-${Date.now()}`,
        name,
        fullName: name,
        employeeId,
        email,
        role,
        status,
        createdAt: nowIso(),
      };
      all.push(user);
      saveUsers(all);
      pushLog(`Created user account: ${name} (${email})`, "user_management", "success", actor);
      return ok({ user: { id: user.id, name, employeeId, email, role, status } });
    }

    if (method === "PUT") {
      const id = text(body.id, 80);
      if (!id) return fail("Missing user id.", 400);
      const all = loadUsers();
      const idx = all.findIndex((u) => u.id === id);
      if (idx < 0) return fail("User not found.", 404);
      const current = all[idx];
      const updated = Object.assign({}, current);

      if (body.name !== undefined) { updated.name = text(body.name, 120); updated.fullName = updated.name; }
      if (body.employeeId !== undefined) updated.employeeId = text(body.employeeId, 60);
      if (body.email !== undefined) updated.email = text(body.email, 190).toLowerCase();
      if (body.role !== undefined) updated.role = text(body.role, 40);
      if (body.status !== undefined) updated.status = text(body.status, 20);

      if (updated.email && all.some((u) => u.id !== id && String(u.email || "").toLowerCase() === updated.email.toLowerCase())) {
        return fail("Email already in use.", 409);
      }
      if (updated.employeeId && all.some((u) => u.id !== id && String(u.employeeId || "").toLowerCase() === updated.employeeId.toLowerCase())) {
        return fail("Employee ID already in use.", 409);
      }

      if (current.role === "Administrator" && current.status === "active") {
        const removingAdmin =
          (body.role !== undefined && updated.role !== "Administrator") ||
          (body.status !== undefined && updated.status !== "active");
        if (removingAdmin) {
          const activeAdmins = all.filter((u) => u.role === "Administrator" && u.status === "active").length;
          if (activeAdmins <= 1) return fail("Cannot remove or deactivate the last administrator.", 400);
        }
      }

      const changed = ["name", "employeeId", "email", "role", "status"].some((k) => body[k] !== undefined) || !!body.password;
      if (!changed) return fail("Nothing to update.", 400);

      all[idx] = updated;
      saveUsers(all);
      pushLog(`Updated user account: ${id}`, "user_management", "success", actor);
      return { status: 200, body: { ok: true } };
    }

    if (method === "DELETE") {
      const id = text(body.id, 80);
      if (!id) return fail("Missing user id.", 400);
      if (actor && id === actor.id) return fail("You cannot delete your own account.", 400);
      const all = loadUsers();
      const target = all.find((u) => u.id === id);
      if (!target) return fail("User not found.", 404);
      if (target.role === "Administrator") {
        const adminCount = all.filter((u) => u.role === "Administrator").length;
        if (adminCount <= 1) return fail("Cannot delete the last administrator.", 400);
      }
      saveUsers(all.filter((u) => u.id !== id));
      pushLog(`Deleted user account: ${id}`, "user_management", "success", actor);
      return { status: 200, body: { ok: true } };
    }

    return fail("Method not allowed", 405);
  }

  function handleActivityLogs(url, init) {
    const method = (init.method || "GET").toUpperCase();
    if (method === "GET") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const type = url.searchParams.get("type") || "";
      const status = url.searchParams.get("status") || "";
      let limit = parseInt(url.searchParams.get("limit") || "100", 10);
      if (!Number.isFinite(limit) || limit < 1 || limit > 500) limit = 100;
      const logs = loadLogs()
        .filter((l) => {
          const hay = `${l.userName || ""} ${l.activity || ""}`.toLowerCase();
          return (!q || hay.includes(q)) && (!type || l.type === type) && (!status || l.status === status);
        })
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .slice(0, limit);
      return ok({ logs });
    }
    if (method === "POST") {
      const body = jsonBody(init);
      const activity = text(body.activity, 500);
      if (!activity) return fail("Missing activity.", 400);
      const actor = currentUser();
      const entry = {
        id: `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
        userId: body.userId || (actor ? actor.id : null),
        userName: text(body.userName || userName(actor), 120),
        activity,
        type: text(body.type || "system", 60),
        status: text(body.status || "success", 20),
        createdAt: nowIso(),
      };
      const logs = loadLogs();
      logs.unshift(entry);
      saveLogs(logs.slice(0, 500));
      return { status: 200, body: { ok: true } };
    }
    return fail("Method not allowed", 405);
  }

  function addAudit(requestId, entry) {
    const map = loadAudit();
    if (!Array.isArray(map[requestId])) map[requestId] = [];
    map[requestId].unshift(entry);
    saveAudit(map);
  }

  function handleDiagnostics(url, init) {
    const method = (init.method || "GET").toUpperCase();

    if (method === "GET") {
      const view = url.searchParams.get("view") || "list";
      if (view === "assessments") {
        const referrals = loadReferrals();
        const assessments = allAssessments().map((a) => {
          const ref = referrals.find((r) => r.assessmentId === a.id);
          return Object.assign({}, a, {
            referralId: ref ? ref.id : null,
            referralStatus: ref ? ref.status : null,
          });
        });
        return ok({ assessments });
      }
      if (view === "detail" || view === "referral") {
        const id = (url.searchParams.get("id") || "").trim();
        if (!id) return fail("Missing referral id.", 400);
        const ref = findReferral(id);
        if (!ref) return fail("Referral not found.", 404);
        return ok({ referral: publicReferral(ref, true) });
      }
      const referrals = loadReferrals()
        .slice()
        .sort((a, b) => String(b.referralDate || "").localeCompare(String(a.referralDate || "")))
        .map((r) => publicReferral(r, false));
      return ok({ referrals });
    }

    if (method !== "POST") return fail("Method not allowed", 405);
    const body = jsonBody(init);
    const action = text(body.action, 40);
    const actor = currentUser();
    const all = loadReferrals();

    if (action === "create") {
      const assessmentId = text(body.assessmentId, 120);
      if (!assessmentId) return fail("Select an initial assessment.", 400);
      const assessment = findAssessment(assessmentId);
      if (!assessment) return fail("Assessment not found.", 404);
      const existing = all.find((r) => r.assessmentId === assessmentId);
      if (existing) {
        return fail("A referral already exists for this assessment.", 409, { existingId: existing.id });
      }
      const tests = Array.isArray(body.tests) ? body.tests : [];
      if (!tests.length) return fail("Select at least one diagnostic test.", 400);
      const clean = [];
      tests.forEach((t) => {
        const code = text(t && t.code, 60);
        const entry = catalogEntry(code);
        if (!entry) return;
        let name = entry.name;
        if (code === "other") {
          const custom = text(t.name, 150);
          if (custom) name = custom;
        }
        const note = text(t.note, 1000);
        clean.push({ code, name, category: entry.category, note: note || null });
      });
      if (!clean.length) return fail("Select at least one valid diagnostic test.", 400);
      const reason = text(body.reason, 4000);
      if (!reason) return fail("Enter the reason for referral.", 400);
      const doctor = text(body.referringDoctor, 120) || userName(actor);
      const now = nowIso();
      const refId = randomId("REF");
      const referral = {
        id: refId,
        assessmentId,
        patientId: assessment.patientId,
        patientName: assessment.fullName,
        dateOfBirth: assessment.dateOfBirth,
        age: assessment.age,
        sex: assessment.sex,
        encounterAt: assessment.encounterAt,
        referralDate: toLocalDateTime(body.referralDate, now),
        referringDoctor: doctor,
        reason,
        status: "Awaiting Diagnostic Tests",
        authorizedBy: null,
        authorizedByName: null,
        authorizedAt: null,
        createdByName: userName(actor),
        createdAt: now,
        updatedAt: now,
        requests: clean.map((t) => ({
          id: randomId("REQ"),
          referralId: refId,
          testCode: t.code,
          testName: t.name,
          testCategory: t.category,
          clinicalNote: t.note,
          status: "pending",
          resultStatus: "pending",
          requestedAt: now,
          cancelReason: null,
          cancelledBy: null,
          cancelledByName: null,
          cancelledAt: null,
          result: null,
        })),
        visits: [],
        review: null,
        snapshot: snapshotFor(assessment, reason, doctor),
      };
      all.push(referral);
      saveReferrals(all);
      pushLog(`Created diagnostic test referral for ${assessment.fullName || assessment.patientId}`, "diagnostics", "success", actor);
      return ok({ referral: publicReferral(referral, true) });
    }

    if (action === "authorize") {
      if (!hasRole(["Physician", "Administrator"], actor)) return fail("Physician or Administrator access required.", 403);
      const ref = all.find((r) => r.id === text(body.referralId, 120));
      if (!ref) return fail("Referral not found.", 404);
      if (ref.authorizedAt) {
        return { status: 200, body: { ok: true, message: "Referral is already authorized.", referral: publicReferral(ref, true) } };
      }
      const signature = text(body.signature, 120) || userName(actor);
      const now = nowIso();
      ref.authorizedBy = actor ? actor.id : null;
      ref.authorizedByName = userName(actor);
      ref.authorizedAt = now;
      ref.referringDoctor = signature;
      ref.updatedAt = now;
      saveReferrals(all);
      pushLog(`Authorized diagnostic referral ${ref.id}`, "diagnostics", "success", actor);
      return ok({ referral: publicReferral(ref, true) });
    }

    if (action === "cancel-test") {
      if (!hasRole(["Physician", "Administrator"], actor)) return fail("Physician or Administrator access required.", 403);
      const requestId = text(body.requestId, 120);
      if (!requestId) return fail("Missing test request id.", 400);
      const reason = text(body.reason, 2000);
      if (reason.length < 5) {
        return fail("Document the reason (at least 5 characters) for cancelling or marking the test not applicable.", 400);
      }
      const kind = body.kind === "not_applicable" ? "not_applicable" : "cancelled";
      let ref = null;
      let req = null;
      for (const r of all) {
        const found = (r.requests || []).find((q) => q.id === requestId);
        if (found) { ref = r; req = found; break; }
      }
      if (!req) return fail("Test request not found.", 404);
      if (req.status === "completed" || req.resultStatus === "completed") {
        return fail("A completed result cannot be cancelled. Edit the result instead.", 409);
      }
      const now = nowIso();
      const oldStatus = { status: req.status, result_status: req.resultStatus };
      req.status = kind;
      req.resultStatus = kind;
      req.cancelReason = reason;
      req.cancelledBy = actor ? actor.id : null;
      req.cancelledByName = userName(actor);
      req.cancelledAt = now;
      addAudit(requestId, {
        id: randomId("AUD"),
        action: kind,
        changedByName: userName(actor),
        oldJson: oldStatus,
        newJson: { status: kind, reason },
        createdAt: now,
      });
      invalidateWorkflow(ref, `A requested test was ${kind === "cancelled" ? "cancelled" : "marked not applicable"} after the previous review.`);
      recomputeStatus(ref);
      saveReferrals(all);
      pushLog(`Marked test ${req.testName} as ${kind.replace("_", " ")}`, "diagnostics", "success", actor);
      return ok({ referral: publicReferral(ref, true) });
    }

    if (action === "review") {
      if (!hasRole(["Physician", "Administrator"], actor)) return fail("Physician or Administrator access required.", 403);
      const ref = all.find((r) => r.id === text(body.referralId, 120));
      if (!ref) return fail("Referral not found.", 404);
      if (!ref.authorizedAt) return fail("Authorize the referral before reviewing results.", 409);
      const requests = ref.requests || [];
      if (!requests.length) return fail("No diagnostic tests are attached to this referral.", 409);
      if (requests.some((q) => !["completed", "cancelled", "not_applicable"].includes(q.status))) {
        return fail("All requested tests must be completed, cancelled, or marked not applicable before review.", 409);
      }
      const note = text(body.reviewNote, 4000);
      const now = nowIso();
      if (ref.review) {
        ref.review.reviewedBy = actor ? actor.id : null;
        ref.review.reviewedByName = userName(actor);
        ref.review.reviewNote = note || null;
        ref.review.reviewedAt = now;
        ref.review.invalidatedAt = null;
        ref.review.invalidatedReason = null;
      } else {
        ref.review = {
          id: randomId("REV"),
          reviewedBy: actor ? actor.id : null,
          reviewedByName: userName(actor),
          reviewNote: note || null,
          reviewedAt: now,
          invalidatedAt: null,
          invalidatedReason: null,
        };
      }
      recomputeStatus(ref);
      saveReferrals(all);
      pushLog(`Reviewed diagnostic results for referral ${ref.id}`, "diagnostics", "success", actor);
      return ok({ referral: publicReferral(ref, true) });
    }

    if (action === "add-visit") {
      if (!hasRole(["Physician", "Administrator", "Nurse"], actor)) return fail("Clinician access required.", 403);
      const ref = all.find((r) => r.id === text(body.referralId, 120));
      if (!ref) return fail("Referral not found.", 404);
      const notes = text(body.notes, 4000);
      if (!notes) return fail("Enter follow-up notes.", 400);
      const now = nowIso();
      if (!Array.isArray(ref.visits)) ref.visits = [];
      ref.visits.push({
        id: randomId("VIS"),
        visitDate: toLocalDateTime(body.visitDate, now),
        notes,
        doctorName: userName(actor),
        createdAt: now,
      });
      saveReferrals(all);
      pushLog(`Recorded follow-up visit for referral ${ref.id}`, "diagnostics", "success", actor);
      return ok({ referral: publicReferral(ref, true) });
    }

    return fail("Unknown action.", 400);
  }

  function handleTestResults(url, init) {
    const method = (init.method || "GET").toUpperCase();

    if (method === "GET") {
      const requestId = (url.searchParams.get("requestId") || "").trim();
      if (!requestId) return fail("Missing test request id.", 400);
      const audit = (loadAudit()[requestId] || []).map((e) => JSON.parse(JSON.stringify(e)));
      return ok({ audit });
    }
    if (method !== "POST") return fail("Method not allowed", 405);

    const actor = currentUser();
    if (!hasRole(["Physician", "Administrator", "Nurse"], actor)) return fail("Clinician access required.", 403);
    const body = jsonBody(init);
    const requestId = text(body.requestId, 120);
    if (!requestId) return fail("Missing test request id.", 400);

    const all = loadReferrals();
    let ref = null;
    let req = null;
    for (const r of all) {
      const found = (r.requests || []).find((q) => q.id === requestId);
      if (found) { ref = r; req = found; break; }
    }
    if (!req) return fail("Test request not found.", 404);
    if (!ref.authorizedAt) return fail("The referral must be authorized before results can be encoded.", 409);
    if (["cancelled", "not_applicable"].includes(req.status)) {
      return fail("This test was cancelled or marked not applicable.", 409);
    }

    const raw = body.result && typeof body.result === "object" && !Array.isArray(body.result) ? body.result : {};
    const clean = {};
    Object.keys(raw).forEach((key) => {
      if (!/^[A-Za-z0-9_]+$/.test(key)) return;
      const value = raw[key];
      if (value == null || typeof value === "object") return;
      const s = String(value).trim();
      if (!s) return;
      clean[key] = s.slice(0, 4000);
    });

    let attachmentPath = null;
    let attachmentName = null;
    if (body.attachmentPath) {
      const candidate = String(body.attachmentPath).split(/[\\/]/).pop();
      if (!/^[A-Za-z0-9_-]{6,90}\.(pdf|jpe?g|png|webp)$/i.test(candidate)) {
        return fail("The attached file could not be verified. Upload it again.", 400);
      }
      const attachments = loadAttachments();
      const existingPath = req.result && req.result.attachmentPath === candidate;
      if (!attachments[candidate] && !existingPath) {
        return fail("The attached file could not be verified. Upload it again.", 400);
      }
      attachmentPath = candidate;
      attachmentName = text(body.attachmentName || candidate, 200);
    }

    if (!Object.keys(clean).length && !attachmentPath) {
      return fail("Enter at least one actual result value or attach the original report.", 400);
    }

    let testDate = String(body.testDate || "").trim();
    if (testDate) {
      testDate = toDbDate(testDate);
      if (testDate > todayDate()) return fail("The test date cannot be in the future.", 400);
    } else {
      testDate = todayDate();
    }

    const now = nowIso();
    let resultRow = req.result ? Object.assign({}, req.result) : null;
    let action = "created";
    let resultId;
    let oldJson = null;
    if (resultRow) {
      action = "updated";
      resultId = resultRow.id;
      oldJson = resultRow.resultJson || null;
      resultRow.resultJson = clean;
      resultRow.testDate = testDate;
      resultRow.encodedBy = actor ? actor.id : null;
      resultRow.encodedByName = userName(actor);
      resultRow.attachmentPath = attachmentPath || resultRow.attachmentPath || null;
      resultRow.attachmentName = attachmentName || resultRow.attachmentName || null;
      resultRow.updatedAt = now;
    } else {
      resultId = randomId("RES");
      resultRow = {
        id: resultId,
        resultJson: clean,
        testDate,
        encodedBy: actor ? actor.id : null,
        encodedByName: userName(actor),
        attachmentPath,
        attachmentName,
        createdAt: now,
        updatedAt: now,
      };
    }
    req.result = resultRow;
    req.status = "completed";
    req.resultStatus = "completed";

    addAudit(requestId, {
      id: randomId("AUD"),
      action,
      changedByName: userName(actor),
      oldJson,
      newJson: clean,
      createdAt: now,
    });
    invalidateWorkflow(ref, `A diagnostic test result was ${action === "created" ? "encoded" : "edited"} after the previous review.`);
    recomputeStatus(ref);
    saveReferrals(all);
    pushLog(`${action === "created" ? "Encoded" : "Edited"} result for ${req.testName}`, "diagnostics", "success", actor);
    return ok({ resultId, action, referralId: ref.id, referralStatus: ref.status });
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read file."));
      reader.readAsDataURL(file);
    });
  }

  function handleUpload(url, init) {
    const method = (init.method || "GET").toUpperCase();
    if (method !== "POST") return fail("Method not allowed", 405);
    if (!hasRole(["Physician", "Administrator", "Nurse"], currentUser())) return fail("Clinician access required.", 403);

    const body = init.body;
    if (typeof FormData === "undefined" || !(body instanceof FormData)) return fail("No file was uploaded.", 400);
    const file = body.get("file");
    if (!file || typeof file === "string") return fail("No file was uploaded.", 400);
    if (!file.size || file.size > 10 * 1024 * 1024) return fail("The file must be between 1 byte and 10 MB.", 400);

    const match = String(file.name || "report").match(/\.(pdf|jpe?g|png|webp)$/i);
    if (!match) return fail("Only PDF, JPG, PNG, or WEBP reports are accepted.", 400);
    const ext = match[1].toLowerCase();
    const allowed = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

    return readFileAsDataUrl(file)
      .then((dataUrl) => {
        const stored = `${randomId("ATT", 12)}.${ext}`;
        const attachments = loadAttachments();
        attachments[stored] = {
          name: text(file.name, 200),
          size: file.size,
          mime: allowed[ext],
          dataUrl,
        };
        if (!writeJson(KEYS.attachments, attachments)) {
          return fail("Could not store the uploaded file because browser storage is full.", 500);
        }
        return ok({ path: stored, name: text(file.name, 200), size: file.size, mime: allowed[ext] });
      })
      .catch(() => fail("Could not store the uploaded file.", 500));
  }

  function handleFinalAssessments(url, init) {
    const method = (init.method || "GET").toUpperCase();

    if (method === "GET") {
      const referralId = (url.searchParams.get("referralId") || "").trim();
      if (referralId) {
        const ref = findReferral(referralId);
        if (!ref) return fail("Referral not found.", 404);
        const row = loadFinals().find((f) => f.referralId === referralId) || null;
        const requests = finalRequests(ref);
        if (!row) return ok({ final: null, requests });
        return ok({ final: serializeFinal(row, requests, ref) });
      }
      const finals = loadFinals()
        .slice()
        .sort((a, b) => String(b.finalDate || "").localeCompare(String(a.finalDate || "")))
        .map((f) => serializeFinal(f));
      return ok({ finals });
    }

    if (method !== "POST") return fail("Method not allowed", 405);
    const actor = currentUser();
    if (!hasRole(["Physician", "Administrator"], actor)) return fail("Physician or Administrator access required.", 403);

    const body = jsonBody(init);
    const referralId = text(body.referralId, 120);
    if (!referralId) return fail("Missing referral id.", 400);

    const refs = loadReferrals();
    const ref = refs.find((r) => r.id === referralId);
    if (!ref) return fail("Referral not found.", 404);
    if (!ref.authorizedAt) return fail("The referral must be authorized before final assessment.", 409);
    const requests = ref.requests || [];
    if (!requests.length) return fail("No diagnostic tests are attached to this referral.", 409);
    if (requests.some((q) => !["completed", "cancelled", "not_applicable"].includes(q.status))) {
      return fail("All requested tests must be completed, cancelled, or marked not applicable first.", 409);
    }
    const reviewValid = !!(ref.review && !ref.review.invalidatedAt);
    if (!reviewValid) {
      return fail("A current doctor review of the encoded results is required before the final assessment.", 409);
    }

    const findings = text(body.clinicalFindings, 8000);
    const recommendations = text(body.recommendations, 8000);
    if (findings.length < 10) return fail("Enter the updated clinical findings (at least 10 characters).", 400);
    if (recommendations.length < 10) return fail("Enter the clinical recommendations (at least 10 characters).", 400);

    const finalDate = toLocalDateTime(body.finalDate, nowIso());
    if (finalDate.slice(0, 10) > todayDate()) {
      return fail("The final assessment date cannot be in the future.", 400);
    }

    const ai = {};
    if (body.ai && typeof body.ai === "object" && !Array.isArray(body.ai)) {
      ["explanation", "preliminaryLabel", "xaiSummary"].forEach((key) => {
        if (body.ai[key] != null && typeof body.ai[key] !== "object") {
          const value = String(body.ai[key]).trim().slice(0, 3000);
          if (value) ai[key] = value;
        }
      });
      if (Array.isArray(body.ai.topFactors)) {
        const factors = [];
        body.ai.topFactors.slice(0, 8).forEach((f) => {
          if (!f || typeof f !== "object") return;
          factors.push({
            label: text(f.label, 120),
            effect: text(f.effect, 40),
            strength: text(f.strength, 20),
          });
        });
        if (factors.length) ai.topFactors = factors;
      }
    }

    const finals = loadFinals();
    const existing = finals.find((f) => f.referralId === referralId) || null;
    const reviewer = { id: actor ? actor.id : null, name: userName(actor) };
    const finalJson = buildFinalJsonDoc(ref, findings, recommendations, reviewer, finalDate, ai);
    const now = nowIso();
    let finalId;
    let action;
    if (existing) {
      finalId = existing.id;
      action = "updated";
      existing.finalJson = finalJson;
      existing.clinicalFindings = findings;
      existing.recommendations = recommendations;
      existing.reviewedBy = reviewer.id;
      existing.reviewedByName = reviewer.name;
      existing.finalDate = finalDate;
      existing.updatedAt = now;
      existing.invalidatedAt = null;
      existing.invalidatedReason = null;
    } else {
      finalId = randomId("FIN");
      action = "created";
      finals.push({
        id: finalId,
        referralId,
        assessmentId: ref.assessmentId,
        patientId: ref.patientId,
        finalJson,
        clinicalFindings: findings,
        recommendations,
        reviewedBy: reviewer.id,
        reviewedByName: reviewer.name,
        finalDate,
        createdAt: now,
        updatedAt: now,
        invalidatedAt: null,
        invalidatedReason: null,
      });
    }
    saveFinals(finals);
    recomputeStatus(ref);
    saveReferrals(refs);
    pushLog(`${action === "created" ? "Completed" : "Updated"} final clinical assessment for ${ref.patientName || ref.patientId}`, "diagnostics", "success", actor);
    const saved = finals.find((f) => f.id === finalId);
    return ok({ final: serializeFinal(saved, finalRequests(ref), ref) });
  }

  function routeApi(url, init) {
    const path = url.pathname;
    if (/\/api\/auth_session\.php$/.test(path)) return handleSession();
    if (/\/api\/auth_logout\.php$/.test(path)) return { status: 200, body: { ok: true } };
    if (/\/api\/auth_login\.php$/.test(path)) return fail("Invalid account, role, or password.", 401);
    if (/\/api\/auth_verify_2fa\.php$/.test(path)) return { status: 200, body: { ok: false } };
    if (/\/api\/auth_register\.php$/.test(path)) {
      return fail("Account creation is disabled. Please sign in with the provided administrator account.", 403);
    }
    if (/\/api\/auth_change_password\.php$/.test(path)) {
      return fail("Password updates are not available in the static demo.", 403);
    }
    if (/\/api\/users\.php$/.test(path)) return handleUsers(url, init);
    if (/\/api\/activity_logs\.php$/.test(path)) return handleActivityLogs(url, init);
    if (/\/api\/diagnostics\.php$/.test(path)) return handleDiagnostics(url, init);
    if (/\/api\/test_results\.php$/.test(path)) return handleTestResults(url, init);
    if (/\/api\/upload_result\.php$/.test(path)) return handleUpload(url, init);
    if (/\/api\/final_assessments\.php$/.test(path)) return handleFinalAssessments(url, init);
    if (/\/api\/ai_explain\.php$/.test(path)) {
      return { status: 200, body: { ok: true, online: false, explanation: null } };
    }
    if (/\/api\/assessments\.php$/.test(path)) {
      return { status: 200, body: { ok: false, message: "Server record sync is unavailable in the static demo." } };
    }
    if (/\/api\/ml_predict\.php$/.test(path) || /\/api\/ml_explain\.php$/.test(path)) {
      return fail("The NHANES machine-learning endpoint is unavailable in the static demo.", 503);
    }
    return null;
  }

  function jsonResponse(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  // Known static hosting domains cannot execute the PHP endpoints, so go
  // straight to the browser demo backend there. Any other host (XAMPP,
  // Apache, etc.) is always tried first and its JSON answer is used as-is.
  const KNOWN_STATIC_HOST = /(^|\.)(vercel\.app|vercel\.dev|netlify\.app|github\.io|pages\.dev|web\.app|firebaseapp\.com|surge\.sh)$/i.test(location.hostname);
  const STATIC_ENDPOINT = /\/api\/(auth_[a-z_0-9]+|users|activity_logs|diagnostics|test_results|upload_result|final_assessments|ai_explain|assessments|ml_predict|ml_explain)\.php$/i;
  let staticHostOnly = KNOWN_STATIC_HOST;

  async function runStatic(url, init) {
    try { return await routeApi(url, init); } catch (e) { return null; }
  }

  window.fetch = async function (input, init) {
    const initOpts = init || {};
    const requestUrl = typeof input === "string" ? input : (input && input.url) || "";

    let apiUrl = null;
    try {
      if (requestUrl) {
        const parsed = new URL(requestUrl, location.href);
        if (parsed.origin === location.origin && /\/api\/[a-z_]+\.php$/i.test(parsed.pathname)) apiUrl = parsed;
      }
    } catch (e) { apiUrl = null; }
    if (!apiUrl) return nativeFetch(input, init);

    if (staticHostOnly) {
      const handled = await runStatic(apiUrl, initOpts);
      if (handled) return jsonResponse(handled.body, handled.status || 200);
    }

    // Real PHP host: keep using the JSON response from MySQL-backed endpoints.
    let real = null;
    try { real = await nativeFetch(input, init); } catch (e) { real = null; }
    if (real) {
      const contentType = (real.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("application/json")) return real;
    }

    // Static host (Vercel, GitHub Pages, etc.): this endpoint returned HTML 404.
    if (STATIC_ENDPOINT.test(apiUrl.pathname)) staticHostOnly = true;
    const handled = await runStatic(apiUrl, initOpts);
    if (handled) return jsonResponse(handled.body, handled.status || 200);
    if (real) return real;
    return jsonResponse({ ok: false, message: "Backend unavailable." }, 503);
  };

  // Keep static-demo attachments viewable from the Follow-up page. Real PHP
  // uploads are never stored in this browser map, so the link still hits PHP.
  document.addEventListener("click", (event) => {
    const target = event.target;
    const link = target && target.closest ? target.closest('a[href*="api/download_attachment.php"]') : null;
    if (!link) return;
    try {
      const href = new URL(link.getAttribute("href"), location.href);
      const requestId = href.searchParams.get("requestId");
      if (!requestId) return;
      let path = null;
      for (const ref of loadReferrals()) {
        const request = (ref.requests || []).find((q) => q.id === requestId);
        if (request) {
          path = request.result && request.result.attachmentPath;
          break;
        }
      }
      if (!path) return;
      const file = loadAttachments()[path];
      if (!file || !file.dataUrl) return;
      event.preventDefault();
      const name = String(file.name || "attachment").replace(/[<>"]/g, "");
      const preview = window.open("", "_blank");
      if (!preview) return;
      preview.document.write(
        `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${name}</title>` +
        `<style>html,body{margin:0;height:100%;background:#0b2239}iframe{border:0;width:100%;height:100%}</style>` +
        `</head><body><iframe src="${file.dataUrl}" title="${name}"></iframe></body></html>`
      );
      preview.document.close();
    } catch (e) { /* ignore and use the default link */ }
  });
})();
