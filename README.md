# MediGuide-XAI — plain HTML / CSS / JavaScript version

This is the same app as the original React project, rewritten with **only HTML, CSS and JavaScript**.
No Node.js, no `npm install`, no build step.

## How to run

1. Open this folder in **VS Code**.
2. Right-click `index.html` → **Open with Live Server**.

(You can also just double-click `index.html`. Live Server is nicer because the page refreshes when you save.)

## What is in the folder

```
index.html        Assessment page  (form + AI results)
dashboard.html    Dashboard page   (numbers, charts, queues)
records.html      Records page     (BP trend chart + searchable log)
favicon.ico

css/
  styles.css      ALL the styling. Colours are at the top (:root).

js/               (the order they are loaded in the HTML matters)
  engine.js       The "brain": classification, risk score, SHAP-style contributions, recommendations
  data.js         Sample patients and pre-made records
  store.js        Remembers data between pages (browser storage)
  ui.js           Shared helpers: header, footer, icons, toast, tooltip
  assessment.js   Code for index.html
  dashboard.js    Code for dashboard.html
  records.js      Code for records.html
```

## Where do I change things?

| I want to…                         | Edit this                                   |
| ---------------------------------- | ------------------------------------------- |
| Change colours                     | `css/styles.css` → the `:root { ... }` block |
| Change sample patients             | `js/data.js`                                |
| Change the BP thresholds / advice  | `js/engine.js`                              |
| Change the header or menu links    | `js/ui.js` → `renderHeader()`               |
| Change the page layout / text      | the `.html` file of that page               |

## Good to know

- Assessments you click **Save assessment** on are stored in your browser (`localStorage`), so they
  stay after you close the tab. To wipe them: open DevTools → Application → Local Storage → delete
  `MediGuide-XAI-records-v1`.
- The patient currently open in the form is kept while you move between pages in the same tab
  (`sessionStorage`).
- Charts are drawn with plain HTML/SVG, so there is no chart library to install.
- The Google Fonts link needs internet. Without it the page still works with a fallback font.

## User Login / Registration

The project now includes `login.html`, `register.html`, and `2fa.html`.
- Create a clinical user account from **Create a user account**.
- Sign in using Employee ID or email + password + selected clinical role.
- Complete the prototype two-factor step with code **123456**.
- Assessment, Dashboard, and Records require a signed-in session.
- Use **Sign out** in the header to end the session.

**Important:** this is a browser-only authentication prototype using localStorage/sessionStorage. It is not suitable for real patient data or production authentication. For the actual capstone deployment, connect the login to a PHP/MySQL backend (for example through XAMPP), store passwords with server-side `password_hash()`, and validate sessions on the server.

## Running with a PHP/MySQL backend (XAMPP)
1. Install XAMPP and start **Apache** and **MySQL**.
2. Copy this project folder into `C:\\xampp\\htdocs\\` (e.g. `C:\\xampp\\htdocs\\osmun-heart-guard-html`).
3. Open `http://localhost/phpmyadmin`, create a database named `osmun_htn`, then **Import** `database.sql`.
4. Open `http://localhost/osmun-heart-guard-html/` (not the file:// path) so PHP and MySQL are used.
5. The `api/` folder contains PHP endpoints; assessment records sync automatically when served over http://localhost.

## Machine Learning / SHAP Integration
1. Install Python packages:
   `pip install -r ai/requirements.txt`
2. Train the model (optional — trained artifacts are **not** bundled in this repository):
   `cd ai/src`
   `python preprocess.py`
   `python train.py`
3. Start the ML API:
   `cd ai`
   `python -m uvicorn api.main:app --host 127.0.0.1 --port 8000`
4. Import `database_ml_migration.sql` in phpMyAdmin if you want ML prediction storage.
5. Open `http://localhost/osmun-heart-guard-html/`.

The result page calls the ML service through PHP and displays a screening prediction plus SHAP feature contributions. This is decision support only, not a medical diagnosis.

## Local AI Explanation (Ollama)
The Result page can ask a **local** large language model to rewrite the assessment engine's findings into clinician-facing prose. This is optional and fully local — no patient data leaves the machine.

The AI produces two separate cards, requested in sequence so the second appears as soon as the first finishes:

- **AI Clinical Explanation** — a 3–5 sentence explanation of the result: classification, risk, contributing factors, and red flags.
- **AI Plan Rationale** — a 2–3 sentence explanation of *why the rule-based care plan follows from the result*. It only summarises the supplied plan; it never adds, removes, or changes an action, drug, dose, or follow-up interval. The four care-plan panels remain deterministic and authoritative.

1. Install Ollama from <https://ollama.com/download>.
2. Pull a model once: `ollama pull llama3.2:1b` (≈1.3 GB; use `llama3.2` for better quality on machines with 8 GB+ free RAM).
3. Keep Ollama running. It listens on `http://127.0.0.1:11434` by default.
4. Open the Result page. The **AI Clinical Explanation** card is generated automatically, followed by **AI Plan Rationale**.
5. Settings → *AI Explanation Service* shows whether the local model is Online or using the rule-based fallback.

**Fallback:** if Ollama is stopped or the model is missing, `js/result.js` silently falls back to deterministic text produced by `js/engine.js` for both cards. The assessment and all other features keep working.

**Grounded, not free-form:** only the computed findings (classification, BP, risk, contributing factors, red flags) are sent for the explanation. The care plan is sent only for the rationale request. The patient's name and ID are never sent. The model is instructed not to invent facts, change the risk score, or prescribe treatment.

**Configuration** (`api/ai_explain.php`, environment variables — defaults work locally):

| Variable | Default | Purpose |
|---|---|---|
| `AI_BASE_URL` | `http://127.0.0.1:11434/v1` | OpenAI-compatible endpoint |
| `AI_MODEL` | `llama3.2:1b` | Ollama model name |
| `AI_API_KEY` | *(empty)* | Only needed for cloud providers |
| `AI_TIMEOUT` | `120` | Seconds |

Because the endpoint is OpenAI-compatible, the same code can later point to a hosted provider by changing these variables — no frontend changes required.
