initPage("logs");

async function sb() {
  if (window.supabaseClient) return window.supabaseClient;
  let tries = 0;
  while (!window.supabaseClient && tries < 50) {
    await new Promise((r) => setTimeout(r, 50));
    tries++;
  }
  return window.supabaseClient;
}

async function ensureAuth() {
  let user = window.currentUser;
  if (!user) {
    const client = await sb();
    if (client) {
      const { data: { session } } = await client.auth.getSession();
      if (session && session.user) {
        const { data: profile } = await client.from("profiles").select("*").eq("id", session.user.id).single();
        user = profile ? { id: profile.id, name: profile.full_name || profile.name, full_name: profile.full_name || profile.name, role: profile.role } : null;
        if (user) authSetSession(user);
      }
    }
  }
  if (!user) {
    window.location.replace("login.html");
    return false;
  }
  window.currentUser = user;
  return true;
}

async function loadLogs() {
  const client = await sb();
  if (!client) { toast("Supabase client not loaded.", { type: "crisis" }); return; }
  const q = $("#log-search").value.trim().toLowerCase();
  const type = $("#log-type-filter").value;
  const status = $("#log-status-filter").value;
  let query = client.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(200);
  if (type) query = query.eq("activity_type", type);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) { toast(error.message || "Failed to load logs.", { type: "crisis" }); return; }
  let logs = data || [];
  if (q) logs = logs.filter((l) => ((l.user_name || "") + " " + (l.activity || "")).toLowerCase().includes(q));
  renderLogs(logs);
}

function renderLogs(logs) {
  const tbody = $("#logs-tbody");
  if (!logs.length) { tbody.innerHTML = `<tr><td colspan="5" class="muted small">No activity logs found.</td></tr>`; return; }
  tbody.innerHTML = logs.map((l) => `
    <tr>
      <td class="mono xs">${esc(formatEncounter(l.created_at))}</td>
      <td>${esc(l.user_name || "—")}</td>
      <td>${esc(l.activity)}</td>
      <td><span class="badge tone-caution">${esc(l.activity_type || "system")}</span></td>
      <td><span class="badge ${l.status === "success" ? "tone-safe" : "tone-crisis"}">${esc(l.status)}</span></td>
    </tr>`).join("");
}

["log-search", "log-type-filter", "log-status-filter"].forEach((id) => {
  const el = $("#" + id);
  if (el) {
    el.addEventListener("input", () => loadLogs());
    el.addEventListener("change", () => loadLogs());
  }
});

(async () => {
  const ok = await ensureAuth();
  if (!ok) return;
  loadLogs();
})();