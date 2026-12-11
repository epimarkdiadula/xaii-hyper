# OSMun-XAI — Hypertension Diagnostic Support

A plain **HTML / CSS / JavaScript** clinical workflow backed by **PHP + MySQL** (XAMPP).
No Node.js, no `npm install`, no build step.

The app runs an initial AI-assisted hypertension assessment, lets a physician order
diagnostic tests, records the actual test results during follow-up, and then produces a
doctor-reviewed **Final Clinical Assessment**. The AI prediction from the first encounter
stays preliminary and is never rewritten by the test results.

## How to run

1. Install **XAMPP** and start **Apache** and **MySQL**.
2. Copy this folder into `C:\xampp\htdocs\` (this copy lives at `C:\xampp\htdocs\xaii-hyper`).
3. Open <http://localhost/phpmyadmin>, create a database named `osmun_htn`, and import
   `database.sql`.
4. Run the additional migrations (see [Database setup](#database-setup)) so the clinical
   workflow tables exist.
5. Open <http://localhost/xaii-hyper/> — **not** the `file://` path, so PHP and MySQL are used.

Sign in with the seeded administrator account (`admin@example.com` / `password123`) and
complete the prototype two-factor step with code **123456**.

## Pages

```
index.html            Assessment page (patient form, DOB/age, AI result, save)
dashboard.html        Dashboard (counts, charts, queues)
diagnostics.html      Diagnostic Tests (select tests, referral form, authorize, print)
followup.html         Follow-up Checkups (result encoding, attachments, doctor review)
final-assessment.html Final Clinical Assessment (gated, printable report)
result.html           Result page (AI explanation, XAI factors, care plan)
records.html          Records page (BP trend chart + searchable log)
users.html            User Management
activity-logs.html    Activity Logs
settings.html         Settings
login.html            2fa.html            register.html
```

## What is in the folder

```
css/
  styles.css          All styling. Colours are at the top (:root).

js/                   (the order they are loaded in each HTML file matters)
  engine.js           The "brain": classification, risk score, SHAP-style contributions
  data.js             Demo patients, DOB/age helpers, symptom/history definitions
  store.js            Remembers the open patient between pages (browser storage)
  ui.js               Shared helpers: sidebar, header, footer, icons, toast, page setup
  diagnostics-data.js Shared diagnostic catalogue, result field schemas, status helpers
  assessment.js       Code for index.html
  dashboard.js        Code for dashboard.html
  diagnostics.js      Code for diagnostics.html
  followup.js         Code for followup.html
  final-assessment.js Code for final-assessment.html
  result.js           Code for result.html
  records.js          Code for records.html
  auth.js             Login / registration / 2FA calls
  settings.js         Code for settings.html
  users.js            Code for users.html
  activity-logs.js    Code for activity-logs.html

api/                  PHP endpoints (auth, assessments, diagnostics, results, final review)
uploads/diagnostics/  Private uploaded report attachments (not committed)
```

## Clinical workflow

1. **Assessment** (`index.html`)
   - Record the patient's **date of birth**; age is computed and shown read-only.
     Future dates are rejected and age is always re-derived from DOB on save.
   - The initial AI prediction, risk, triage, and XAI factors are saved with the encounter.
   - Laboratory values are **not** required at this stage.

2. **Diagnostic Tests** (`diagnostics.html`)
   - Pick an initial assessment and select tests from grouped checklists
     (Cardiac, Laboratory, Imaging/Other).
   - Document why each test is requested, add notes, and enter additional requests.
   - Preview the referral form (OSMun-XAI branding, demographics, findings, selected
     tests, reason, referring doctor, signature block).
   - A Physician/Administrator must **authorize** the referral before any result can be
     encoded. The referral is stored as a snapshot of the initial encounter.

3. **Follow-up Checkups** (`followup.html`)
   - Queue columns: Patient ID, Name, Age, Initial Visit, Referral Date,
     Requested/Completed/Pending tests, Status, Action. Search, filter, and sort.
   - Open a patient to see demographics, the initial assessment summary, the preliminary
     AI prediction, and each requested test with its status.
   - Encode only **actual** result values (units, reference ranges, interpretation),
     test date, encoding clinician, and an optional attachment (PDF/JPG/PNG/WEBP, ≤10 MB).
   - Edits keep a full audit trail. Cancelling or marking a test *not applicable* requires
     a documented reason and Physician/Administrator authorization.
   - Workflow statuses:
     `Awaiting Diagnostic Tests` → `Partially Completed` → `Awaiting Doctor Review` →
     `Results Complete` → `Assessment Completed`.

4. **Final Clinical Assessment** (`final-assessment.html`)
   - Unlocks only after the referral is authorized, every test is completed or authorized
     as cancelled / not applicable, and a **current** doctor review is signed.
   - Shows the initial data, the **preliminary** AI prediction/risk, XAI importance,
     explanations, encoded test results, updated findings, recommendations, and reviewer.
   - Preview / Print / Download PDF (the browser's *Save as PDF*).
   - Editing a result after a review/final invalidates them; a fresh review and final
     assessment are required. Previous versions stay in the audit trail.

Diagnostic tests provide supporting clinical information. They do **not** automatically
establish or rule out heart disease, and the AI output remains decision support only.

## Database setup

Import `database.sql` first, then run these migrations (safe to re-run):

| File | Purpose |
|---|---|
| `database_migration_diagnostics.sql` | DOB column, referrals, test requests/results, reviews, finals, audit |
| `database_migration_system_management.sql` | Users / activity logs used by System Management |
| `database_migration_user_profile.sql` | User profile fields |
| `database_ml_migration.sql` | Optional ML prediction storage |

Example (XAMPP shell):

```bash
mysql -u root -e "source C:/xampp/htdocs/xaii-hyper/database_migration_diagnostics.sql"
```

Result attachments are written to `uploads/diagnostics/` with random names and streamed
through `api/download_attachment.php` (authenticated). The directory is kept out of Git.

## Where do I change things?

| I want to…                         | Edit this                                    |
| ---------------------------------- | -------------------------------------------- |
| Change colours                     | `css/styles.css` → the `:root { ... }` block |
| Change sample patients             | `js/data.js`                                 |
| Change the BP thresholds / advice  | `js/engine.js`                               |
| Change the diagnostic catalogue    | `js/diagnostics-data.js`                     |
| Change the sidebar / header        | `js/ui.js` → `renderHeader()`                |
| Change a page layout / text        | the `.html` file of that page                |

## Good to know

- The open patient is kept between pages in the same tab (`sessionStorage`); saved
  assessments and the full workflow live in MySQL.
- Charts are drawn with plain HTML/SVG, so there is no chart library to install.
- The Google Fonts link needs internet. Without it the page still works with a fallback font.
- Role gates: Physician/Administrator can authorize, review, cancel tests, and sign the
  final assessment; Physician/Administrator/Nurse can encode results.

## Authentication

`login.html`, `register.html`, and `2fa.html` use the PHP/MySQL backend:

- Sign in with Employee ID or email + password, then complete the prototype 2FA (code `123456`).
- Passwords are stored server-side with `password_hash()`; sessions are validated by
  `api/auth_session.php`.
- Assessment, Dashboard, Diagnostic Tests, Follow-up, Final Assessment, Records, and System
  Management require a signed-in session.

## Local AI Explanation (Ollama)

The Result and Final Assessment pages can ask a **local** large language model to rewrite the
engine's computed findings into clinician-facing prose. This is optional and fully local —
no patient data leaves the machine.

The Result page produces two cards, requested in sequence:

- **AI Clinical Explanation** — a 3–5 sentence explanation of the result: classification, risk,
  contributing factors, and red flags.
- **AI Plan Rationale** — a 2–3 sentence explanation of *why* the rule-based care plan follows
  from the result. It only summarises the supplied plan; it never adds, removes, or changes an
  action, drug, dose, or follow-up interval. The four care-plan panels remain deterministic and
  authoritative.

The Final Assessment page requests a third, grounded **final narrative** that summarises the
preliminary AI estimate plus the encoded results. It is documented in the printable report and
saved with the final assessment.

1. Install Ollama from <https://ollama.com/download>.
2. Pull a model once: `ollama pull llama3.2:1b` (≈1.3 GB; use `llama3.2` for better quality on
   machines with 8 GB+ free RAM).
3. Keep Ollama running. It listens on `http://127.0.0.1:11434` by default.
4. Open the Result page. The **AI Clinical Explanation** card is generated automatically,
   followed by **AI Plan Rationale**. On the Final Assessment page the narrative is generated
   when the page opens.
5. Settings → *AI Explanation Service* shows whether the local model is Online or using the
   rule-based fallback.

**Fallback:** if Ollama is stopped, the model is missing, or a request times out, the frontend
silently falls back to deterministic text. The assessment and all other features keep working.

**Grounded, not free-form:** only the computed findings (classification, BP, risk, contributing
factors, red flags) are sent for the explanation. The care plan is sent only for the rationale
request. The patient's name and ID are never sent. The model is instructed not to invent facts,
change the risk score, or prescribe treatment.

**Configuration** (`api/ai_explain.php`, environment variables — defaults work locally):

| Variable | Default | Purpose |
|---|---|---|
| `AI_BASE_URL` | `http://127.0.0.1:11434/v1` | OpenAI-compatible endpoint |
| `AI_MODEL` | `llama3.2:1b` | Ollama model name |
| `AI_API_KEY` | *(empty)* | Only needed for cloud providers |
| `AI_TIMEOUT` | `120` | Seconds |

Because the endpoint is OpenAI-compatible, the same code can later point to a hosted provider
by changing these variables — no frontend changes required.

## Machine Learning / SHAP Integration

1. Install Python packages: `pip install -r ai/requirements.txt`
2. Train the model (optional — trained artifacts are **not** bundled in this repository):
   `cd ai/src`, then `python preprocess.py` and `python train.py`
3. Start the ML API: `cd ai`, then
   `python -m uvicorn api.main:app --host 127.0.0.1 --port 8000`
4. Import `database_ml_migration.sql` if you want ML prediction storage.
5. Open <http://localhost/xaii-hyper/>.

The result page calls the ML service through PHP and displays a screening prediction plus SHAP
feature contributions. This is decision support only, not a medical diagnosis.
