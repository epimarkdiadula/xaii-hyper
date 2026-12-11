/* =====================================================================
   ui.js — helpers shared by all pages:
   icons, text formatting, toast messages, tooltips, header and footer.
   ===================================================================== */

/* ---------- tiny shortcuts ---------- */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/* Bump when page markup changes. Versioned page links avoid stale cached HTML. */
const PAGE_VERSION = "52";
const pageUrl = (file) => `${file}?v=${PAGE_VERSION}`;

// Makes user-typed text safe to put inside HTML (prevents "<script>" tricks)
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* ---------- icons (inline SVG, no internet needed) ---------- */
const ICON_PATHS = {
  "heart-pulse":
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  stethoscope:
    '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
  "file-plus":
    '<path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M3 15h6"/><path d="M6 12v6"/>',
  "clipboard-list":
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  flask:
    '<path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  "alert-triangle":
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  printer:
    '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
  "shield-alert":
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  siren:
    '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z"/><path d="M21 12h1"/><path d="M18.5 4.5 18 5"/><path d="M2 12h1"/><path d="M12 2v1"/><path d="m4.929 4.929.707.707"/><path d="M12 12v6"/>',
  cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  sparkles:
    '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  ambulance:
    '<path d="M10 10H6"/><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 8H14"/><path d="M8 8v4"/><path d="M9 18h6"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
  "heart-handshake":
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M12 5 9.04 7.96a2.17 2.17 0 0 0 0 3.08c.82.82 2.13.85 3 .07l2.07-1.9a2.82 2.82 0 0 1 3.79 0l2.96 2.66"/><path d="m18 15-2-2"/><path d="m15 18-2-2"/>',
  "settings":
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  "book-marked":
    '<path d="M10 2v8l3-3 3 3V2"/><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  "folder-open":
    '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  activity:
    '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  "trending-up": '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  "clipboard-check":
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
};

function icon(name, size = 16, extraClass = "") {
  return `<svg class="icon ${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}

/* ---------- date formatting ---------- */
function formatEncounter(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
}

/* ---------- toast messages (the small pop-up in the bottom-right) ---------- */
function toast(message, options = {}) {
  const { type = "info", description = "" } = options;
  let root = $("#toast-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "toast-root";
    document.body.appendChild(root);
  }
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.innerHTML = `<p class="toast-title">${esc(message)}</p>${description ? `<p class="toast-desc">${esc(description)}</p>` : ""}`;
  root.appendChild(el);
  setTimeout(() => el.classList.add("toast-hide"), 3200);
  setTimeout(() => el.remove(), 3700);
}

// Use this before switching to another page; the toast will show on the new page
function queueToast(message, options = {}) {
  try {
    sessionStorage.setItem("osmun-pending-toast", JSON.stringify({ message, options }));
  } catch (e) {
    /* ignore */
  }
}

function showPendingToast() {
  try {
    const raw = sessionStorage.getItem("osmun-pending-toast");
    if (raw) {
      sessionStorage.removeItem("osmun-pending-toast");
      const t = JSON.parse(raw);
      toast(t.message, t.options);
    }
  } catch (e) {
    /* ignore */
  }
}

/* ---------- hover tooltip used by the charts ---------- */
function getTip() {
  let tip = $("#tooltip");
  if (!tip) {
    tip = document.createElement("div");
    tip.id = "tooltip";
    document.body.appendChild(tip);
  }
  return tip;
}

function showTip(html, event) {
  const tip = getTip();
  tip.innerHTML = html;
  tip.style.display = "block";
  moveTip(event);
}

function moveTip(event) {
  const tip = getTip();
  const pad = 14;
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  if (x + w > window.innerWidth - 8) x = event.clientX - w - pad;
  if (y + h > window.innerHeight - 8) y = event.clientY - h - pad;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}

function hideTip() {
  getTip().style.display = "none";
}

/* ---------- header + footer (written once, used on every page) ---------- */
function goToPatientPage(message) {
  // If the page has its own onPatientChanged() (the Assessment page does), use it.
  // Otherwise go to the Assessment page and show the message there.
  if (typeof window.onPatientChanged === "function") {
    window.onPatientChanged();
    toast(message, { type: "success" });
  } else {
    queueToast(message, { type: "success" });
    window.location.href = pageUrl("index.html");
  }
}

function renderHeader(activePage) {
  const nav = [
    { href: "index.html", label: "Assessment", key: "assessment" },
    { href: "result.html", label: "Result", key: "result" },
    { href: "dashboard.html", label: "Dashboard", key: "dashboard" },
    { href: "records.html", label: "Records", key: "records" },
  ];

  const demoItems = DEMO_PATIENTS.map(
    (d) => `<button type="button" class="dropdown-item" data-demo="${d.id}">${esc(d.label)}</button>`,
  ).join("");

  const navItems = nav
    .map((n) => `<a href="${pageUrl(n.href)}" class="${n.key === activePage ? "active" : ""}">${n.label}</a>`)
    .join("");

  const sidebarHost = $("#app-sidebar");
  if (sidebarHost) {
    sidebarHost.className = "sidebar";
    sidebarHost.innerHTML = `
      <div class="sidebar-brand">
        <img src="logo-transparent.png" alt="MediGuide-XAI Logo" />
        <div><strong>MediGuide<span class="xai">-XAI</span></strong><span>Smarter Insights. Better Decision.</span></div>
      </div>
      <nav class="sidebar-nav">
        <p class="sidebar-section">Clinical Management</p>
        <a href="${pageUrl("dashboard.html")}" class="sidebar-link ${activePage === "dashboard" ? "active" : ""}">${icon("gauge", 16)} Dashboard</a>
        <a href="${pageUrl("index.html")}" class="sidebar-link ${activePage === "assessment" ? "active" : ""}">${icon("clipboard-list", 16)} Assessment</a>
        <a href="${pageUrl("diagnostics.html")}" class="sidebar-link ${activePage === "diagnostics" ? "active" : ""}">${icon("flask", 16)} Diagnostic Tests</a>
        <a href="${pageUrl("followup.html")}" class="sidebar-link ${activePage === "followup" ? "active" : ""}">${icon("activity", 16)} Follow-up Checkups</a>
        <a href="${pageUrl("result.html")}" class="sidebar-link ${activePage === "result" ? "active" : ""}">${icon("heart-pulse", 16)} Results</a>
        <a href="${pageUrl("records.html")}" class="sidebar-link ${activePage === "records" ? "active" : ""}">${icon("folder-open", 16)} Records</a>
      <div class="sidebar-divider"></div>
      <p class="sidebar-section">System Management</p>
      <a href="${pageUrl("users.html")}" class="sidebar-link ${activePage === "users" ? "active" : ""}">${icon("users", 16)} <span class="sidebar-link-label">User Management</span> <span class="badge tone-caution admin-badge">ADMIN</span></a>
      <a href="${pageUrl("activity-logs.html")}" class="sidebar-link ${activePage === "logs" ? "active" : ""}">${icon("clipboard-list", 16)} <span class="sidebar-link-label">Activity Logs</span> <span class="badge tone-caution admin-badge">ADMIN</span></a>
      <a href="${pageUrl("settings.html")}" class="sidebar-link ${activePage === "settings" ? "active" : ""}">${icon("settings", 16)} Settings</a>
        <a href="#" class="sidebar-link" onclick="authSignOut(); return false;">${icon("users", 16)} Logout</a>
      </nav>
      <div class="sidebar-footer">MediGuide-XAI<br/>Clinical Decision Support</div>`;
  }

  const host = $("#app-header");
  host.className = "topbar";
  host.innerHTML = `
    <div class="topbar-brand">
      <img src="logo-transparent.png" alt="MediGuide-XAI" class="topbar-logo" />
      <div class="topbar-brand-text">
        <strong class="topbar-brand-title">MediGuide-XAI</strong>
        <span class="topbar-brand-sub">Hypertension Diagnostic Support</span>
      </div>
    </div>
    <div class="topbar-center">
      <div class="dropdown" id="demo-dropdown">
        <button type="button" class="btn btn-header" id="demo-toggle" aria-haspopup="true" aria-expanded="false">
          ${icon("stethoscope", 16, "text-teal")} Sample patients ${icon("chevron-down", 14, "opacity-70")}
        </button>
        <div class="dropdown-menu" role="menu">
          <p class="dropdown-label">Load a sample case</p>
          <div class="dropdown-sep"></div>
          ${demoItems}
          <div class="dropdown-sep"></div>
          <button type="button" class="dropdown-item" data-new="1">${icon("file-plus", 16)} New assessment</button>
        </div>
      </div>
    </div>
    <div class="topbar-right header-account" id="user-profile">
      <div class="header-user-copy">
        <strong id="user-name">Loading…</strong>
        <span id="user-role">—</span>
      </div>
      <span id="user-avatar" style="width:32px;height:32px;border-radius:50%;background:#00D5E8;color:#031B32;display:grid;place-items:center;font-weight:700;">?</span>
    </div>`;
  const dd = $("#demo-dropdown");
  const toggle = $("#demo-toggle");
  if (toggle) toggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = dd.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", () => {
    if (dd) dd.classList.remove("open");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
  });
  if (dd) $$("[data-demo]", dd).forEach((btn) =>
    btn.addEventListener("click", () => {
      const demo = DEMO_PATIENTS.find((d) => d.id === btn.dataset.demo);
      loadDemo(demo.id);
      dd.classList.remove("open");
      goToPatientPage(`Loaded ${demo.label}`);
    }),
  );
  const newBtn = dd ? $("[data-new]", dd) : null;
  if (newBtn) newBtn.addEventListener("click", () => {
    newPatient();
    dd.classList.remove("open");
    goToPatientPage("New blank form ready");
  });

  loadCurrentUserProfile();
}


function isHttp() {
  return location.protocol === "http:" || location.protocol === "https:";
}

async function loadCurrentUserProfile() {
  let user = null;
  if (isHttp()) {
    try {
      const res = await fetch("api/auth_session.php", { credentials: "same-origin" });
      const data = await res.json();
      if (data && data.ok && data.user) {
        user = data.user;
      } else {
        window.location.replace("login.html");
        return;
      }
    } catch (e) {
      /* fall through to local session */
    }
  }
  if (!user) {
    try {
      const s = authGetSession ? authGetSession() : null;
      if (s) user = { name: s.name, role: s.role };
    } catch (e) { /* ignore */ }
  }
  if (!user) {
    window.location.replace("login.html");
    return;
  }
  window.currentUser = user;
  const name = (user.full_name || user.name || "User").trim();
  const role = user.role || "Staff";
  const initial = (name.charAt(0) || "U").toUpperCase();
  const nameEl = $("#user-name");
  if (nameEl) nameEl.textContent = name;
  const roleEl = $("#user-role");
  if (roleEl) roleEl.textContent = role;
  const avatarEl = $("#user-avatar");
  if (avatarEl) avatarEl.textContent = initial;
}

function renderFooter() {
  const host = $("#app-footer");
  host.className = "app-footer";
  host.innerHTML = `
    <div class="footer-inner">
      <p>MediGuide-XAI · Explainable AI Diagnostic Support System for Hypertensive Episode Detection —
      clinical decision support only; not a substitute for physician judgement.</p>
      <p class="mono">PLMun CITCS · BSIT Capstone 2026 · Balonzo · Diadula · Naranjo</p>
    </div>`;
}

// Every page calls this once at the start
function initPage(activePage) {
  renderHeader(activePage);
  renderFooter();
  showPendingToast();
}



