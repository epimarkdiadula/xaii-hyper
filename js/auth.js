/* =====================================================================
   auth.js — prototype authentication for the static capstone build.
   NOTE: localStorage is suitable for a classroom/demo prototype only.
   Production authentication should use a server-side backend + database.
   ===================================================================== */

const AUTH_USERS_KEY = "MediGuide-XAI-users-v1";
const AUTH_SESSION_KEY = "MediGuide-XAI-session-v1";
const AUTH_2FA_KEY = "MediGuide-XAI-2fa-v1";

// Fixed administrator account for the static/Vercel demo build.
// Visitors sign in with these credentials; no registration is required.
const AUTH_DEFAULT_ADMIN = Object.freeze({
  id: "USR-ADMIN-001",
  name: "System Administrator",
  employeeId: "ADM-001",
  email: "admin@example.com",
  role: "Administrator",
  password: "password123",
});

// Account creation is only available on a local development host.
const AUTH_REGISTRATION_ENABLED =
  location.hostname === "localhost" ||
  location.hostname === "127.0.0.1" ||
  location.protocol === "file:";

function authDefaultAdminUser() {
  return {
    id: AUTH_DEFAULT_ADMIN.id,
    name: AUTH_DEFAULT_ADMIN.name,
    employeeId: AUTH_DEFAULT_ADMIN.employeeId,
    email: AUTH_DEFAULT_ADMIN.email,
    role: AUTH_DEFAULT_ADMIN.role,
    passwordHash: authHashDemo(AUTH_DEFAULT_ADMIN.password),
    createdAt: "2026-01-01T00:00:00.000Z",
    builtIn: true,
  };
}

function authIsDefaultAdmin(identifier, password) {
  const id = authNormalize(identifier);
  return (
    (id === authNormalize(AUTH_DEFAULT_ADMIN.email) ||
      id === authNormalize(AUTH_DEFAULT_ADMIN.employeeId)) &&
    password === AUTH_DEFAULT_ADMIN.password
  );
}

function authLoadUsers() {
  let users = [];
  try {
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) users = parsed;
  } catch (e) {
    users = [];
  }
  const admin = authDefaultAdminUser();
  const hasAdmin = users.some(
    (u) =>
      authNormalize(u.email) === authNormalize(admin.email) ||
      authNormalize(u.employeeId) === authNormalize(admin.employeeId)
  );
  return hasAdmin ? users : [admin, ...users];
}

function authSaveUsers(users) {
  localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
}

function authGetSession() {
  try {
    const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function authSetSession(user) {
  sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({
    id: user.id,
    name: user.name,
    employeeId: user.employeeId,
    email: user.email,
    role: user.role,
    signedInAt: new Date().toISOString()
  }));
}

function isHttp() {
  return location.protocol === "http:" || location.protocol === "https:";
}

function showLogoutModal() {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "logout-modal-overlay";
    overlay.innerHTML = `
      <div class="logout-modal" role="dialog" aria-modal="true" aria-labelledby="logout-title">
        <h3 id="logout-title">Sign out?</h3>
        <p>You will be returned to the login screen.</p>
        <div class="logout-modal-actions">
          <button type="button" class="btn btn-outline btn-sm" data-cancel>Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" data-confirm>Sign out</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("open"));
    const cleanup = (result) => {
      overlay.classList.remove("open");
      setTimeout(() => { overlay.remove(); resolve(result); }, 200);
    };
    overlay.querySelector("[data-cancel]").addEventListener("click", () => cleanup(false));
    overlay.querySelector("[data-confirm]").addEventListener("click", () => cleanup(true));
    overlay.addEventListener("click", (e) => { if (e.target === overlay) cleanup(false); });
  });
}

async function authSignOut() {
  const confirmed = await showLogoutModal();
  if (!confirmed) return;
  if (isHttp()) {
    try { await fetch("api/auth_logout.php", { method: "POST", credentials: "same-origin" }); } catch (e) { /* ignore */ }
  }
  sessionStorage.removeItem(AUTH_SESSION_KEY);
  sessionStorage.removeItem(AUTH_2FA_KEY);
  window.location.href = "login.html";
}

function requireAuth() {
  if (!authGetSession()) window.location.replace("login.html");
}

function authNormalize(value) {
  return String(value || "").trim().toLowerCase();
}

function authHashDemo(password) {
  // Lightweight deterministic obfuscation for the static prototype.
  // Do not use this as a production password hashing mechanism.
  let hash = 2166136261;
  for (let i = 0; i < password.length; i++) {
    hash ^= password.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

async function authCreateUser({ name, employeeId, email, role, password }) {
  if (!AUTH_REGISTRATION_ENABLED) {
    return {
      ok: false,
      message: "Account creation is disabled. Please sign in with the provided administrator account.",
    };
  }
  role = role || "Administrator";
  if (isHttp()) {
    try {
      const res = await fetch("api/auth_register.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name, employeeId, email, role, password }),
      });
      const data = await res.json();
      if (data && data.ok) return { ok: true, user: data.user };
      return { ok: false, message: (data && data.message) || "Registration failed." };
    } catch (e) { /* fall through to local */ }
  }
  const users = authLoadUsers();
  const normalizedEmail = authNormalize(email);
  const normalizedEmployeeId = authNormalize(employeeId);

  if (users.some(u => authNormalize(u.email) === normalizedEmail)) {
    return { ok: false, message: "That email is already registered." };
  }
  if (users.some(u => authNormalize(u.employeeId) === normalizedEmployeeId)) {
    return { ok: false, message: "That employee ID is already registered." };
  }

  const user = {
    id: `USR-${Date.now()}`,
    name: name.trim(),
    employeeId: employeeId.trim(),
    email: normalizedEmail,
    role,
    passwordHash: authHashDemo(password),
    createdAt: new Date().toISOString()
  };
  users.push(user);
  authSaveUsers(users);
  return { ok: true, user };
}

async function authLogin(identifier, password, role = "Administrator") {
  if (isHttp()) {
    try {
      const res = await fetch("api/auth_login.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ identifier, password, role }),
      });
      const data = await res.json();
      if (data && data.ok) {
        sessionStorage.setItem(AUTH_2FA_KEY, JSON.stringify({ userId: "backend", code: "123456", expiresAt: Date.now() + 3 * 60 * 1000 }));
        return { ok: true, user: { id: "backend", name: identifier, role } };
      }
      // On a static host (for example Vercel) the PHP endpoint may answer
      // with a non-JSON 404. The fixed demo admin is still allowed to sign in
      // through the local prototype fallback below.
      if (!authIsDefaultAdmin(identifier, password)) {
        return { ok: false, message: (data && data.message) || "Invalid account, role, or password." };
      }
    } catch (e) { /* fall through to local */ }
  }
  const users = authLoadUsers();
  const id = authNormalize(identifier);
  const user = users.find(u =>
    (authNormalize(u.email) === id || authNormalize(u.employeeId) === id) &&
    (!role || u.role === role) &&
    u.passwordHash === authHashDemo(password)
  );

  if (!user) return { ok: false, message: "Invalid account, role, or password." };

  // Prototype 2FA: the user enters 123456 on the verification screen.
  sessionStorage.setItem(AUTH_2FA_KEY, JSON.stringify({
    userId: user.id,
    code: "123456",
    expiresAt: Date.now() + 3 * 60 * 1000
  }));
  return { ok: true, user };
}

async function authVerify2FA(code) {
  if (isHttp()) {
    try {
      const res = await fetch("api/auth_verify_2fa.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (data && data.ok && data.user) {
        authSetSession({
          id: data.user.id,
          name: data.user.name,
          employeeId: data.user.employee_id || data.user.employeeId,
          email: data.user.email,
          role: data.user.role,
        });
        sessionStorage.removeItem(AUTH_2FA_KEY);
        return { ok: true, user: data.user };
      }
      // Fall through to the local prototype verification when the PHP
      // endpoint is unavailable (static/Vercel deployment).
    } catch (e) { /* fall through to local */ }
  }
  try {
    const pending = JSON.parse(sessionStorage.getItem(AUTH_2FA_KEY) || "null");
    if (!pending || Date.now() > pending.expiresAt || String(code).trim() !== pending.code) {
      return { ok: false, message: "Invalid or expired verification code." };
    }
    const user = authLoadUsers().find(u => u.id === pending.userId);
    if (!user) return { ok: false, message: "Account could not be found." };
    authSetSession(user);
    sessionStorage.removeItem(AUTH_2FA_KEY);
    return { ok: true, user };
  } catch (e) {
    return { ok: false, message: "Verification failed. Please sign in again." };
  }
}

function authGetRoleLabel(role) {
  const map = {
    Physician: "Physician",
    Nurse: "Nurse",
    Researcher: "Researcher",
    Administrator: "Administrator"
  };
  return map[role] || role || "Clinical User";
}
