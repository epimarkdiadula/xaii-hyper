/* =====================================================================
   auth.js — prototype authentication for the static capstone build.
   NOTE: localStorage is suitable for a classroom/demo prototype only.
   Production authentication should use a server-side backend + database.
   ===================================================================== */

const AUTH_USERS_KEY = "MediGuide-XAI-users-v1";
const AUTH_SESSION_KEY = "MediGuide-XAI-session-v1";
const AUTH_2FA_KEY = "MediGuide-XAI-2fa-v1";

function authLoadUsers() {
  try {
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    const users = raw ? JSON.parse(raw) : [];
    return Array.isArray(users) ? users : [];
  } catch (e) {
    return [];
  }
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
      return { ok: false, message: (data && data.message) || "Invalid account, role, or password." };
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
      return { ok: false, message: (data && data.message) || "Invalid or expired verification code." };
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
