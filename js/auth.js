/* =====================================================================
   auth.js — Supabase authentication for MediGuide-XAI
   ===================================================================== */

const AUTH_SESSION_KEY = "osmun-xai-session-v1";

function sb() {
  return window.supabaseClient || null;
}

async function waitForSb() {
  let tries = 0;
  while (!sb() && tries < 50) {
    await new Promise((r) => setTimeout(r, 50));
    tries++;
  }
  return sb();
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
  if (!user) return;
  sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({
    id: user.id,
    name: user.name || user.full_name || user.email,
    employeeId: user.employee_id || user.employeeId,
    email: user.email,
    role: user.role || "Staff",
    signedInAt: new Date().toISOString(),
  }));
}

async function fetchProfile(userId) {
  const client = await waitForSb();
  if (!client || !userId) return null;
  const { data, error } = await client.from("profiles").select("*").eq("id", userId).single();
  if (error || !data) {
    console.error("fetchProfile error:", error);
    return null;
  }
  return {
    id: data.id,
    name: data.full_name || data.name,
    full_name: data.full_name || data.name,
    employee_id: data.employee_id,
    email: data.email,
    role: data.role,
    status: data.status,
  };
}

async function authSignOut() {
  const confirmed = typeof showLogoutModal === "function" ? await showLogoutModal() : true;
  if (!confirmed) return;
  const client = await waitForSb();
  if (client) {
    try { await client.auth.signOut(); } catch (e) { /* ignore */ }
  }
  sessionStorage.removeItem(AUTH_SESSION_KEY);
  window.location.href = "login.html";
}

function requireAuth() {
  // Lightweight guard; full verification happens in loadCurrentUserProfile()
  if (!authGetSession()) {
    // Allow Supabase session to be checked asynchronously
  }
}

async function authLogin(identifier, password) {
  const client = await waitForSb();
  if (!client) return { ok: false, message: "Supabase client not loaded." };

  let email = (identifier || "").trim();
  if (email && !email.includes("@")) {
    const { data } = await client.from("profiles").select("email").eq("employee_id", email).maybeSingle();
    if (data && data.email) email = data.email;
  }

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, message: error.message };

  let profile = await fetchProfile(data.user.id);
  if (!profile) {
    // Try to create the profile if it is missing (RLS allows self-insert)
    try {
      await client.from("profiles").insert({
        id: data.user.id,
        name: (data.user.email || "").split("@")[0] || "User",
        full_name: (data.user.email || "").split("@")[0] || "User",
        email: data.user.email,
        role: "Staff",
        status: "active",
      });
      profile = await fetchProfile(data.user.id);
    } catch (e) { /* ignore */ }
  }
  if (!profile) {
    const { error: qErr } = await client.from("profiles").select("*").eq("id", data.user.id).single();
    return { ok: false, message: "Profile not found: " + (qErr ? qErr.message : "no row") };
  }
  // Cache for synchronous guards
  authSetSession(profile);
  return { ok: true, user: profile };
}

async function authVerify2FA(code) {
  // 2FA is not implemented; accept the prototype flow and load the session.
  const client = await waitForSb();
  if (!client) return { ok: false, message: "Supabase client not loaded." };
  const { data: { session } } = await client.auth.getSession();
  if (!session) return { ok: false, message: "No active session." };
  let profile = await fetchProfile(session.user.id);
  if (!profile) {
    try {
      await client.from("profiles").insert({
        id: session.user.id,
        name: (session.user.email || "").split("@")[0] || "User",
        full_name: (session.user.email || "").split("@")[0] || "User",
        email: session.user.email,
        role: "Staff",
        status: "active",
      });
      profile = await fetchProfile(session.user.id);
    } catch (e) { /* ignore */ }
  }
  if (!profile) return { ok: false, message: "Profile not found." };
  authSetSession(profile);
  try {
    await client.from("activity_logs").insert({
      id: "LOG-" + Date.now(),
      user_id: profile.id,
      user_name: profile.name || profile.full_name,
      activity: "User logged in",
      activity_type: "authentication",
      status: "success",
    });
  } catch (e) { /* ignore */ }
  return { ok: true, user: profile };
}

async function authCreateUser({ name, employeeId, email, role, password }) {
  const client = await waitForSb();
  if (!client) return { ok: false, message: "Supabase client not loaded." };

  // Use a separate client instance so the admin session is not replaced.
  const tempClient = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  const { data, error } = await tempClient.auth.signUp({
    email,
    password,
    options: {
      data: {
        name: name.trim(),
        full_name: name.trim(),
        employee_id: employeeId.trim(),
        role: role || "Staff",
      },
    },
  });

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    user: {
      id: data.user ? data.user.id : null,
      name: name.trim(),
      employeeId: employeeId.trim(),
      email,
      role: role || "Staff",
    },
  };
}

function authGetRoleLabel(role) {
  const map = {
    Physician: "Physician",
    Nurse: "Nurse",
    Researcher: "Researcher",
    Administrator: "Administrator",
    Staff: "Staff",
  };
  return map[role] || role || "Clinical User";
}