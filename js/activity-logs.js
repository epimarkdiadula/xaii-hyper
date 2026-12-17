initPage("logs");

async function ensureAuth() {
  let user = window.currentUser;
  if (!user) {
    try {
      const res = await fetch("api/auth_session.php", { credentials: "same-origin" });
      const data = await res.json();
      if (data && data.ok && data.user) user = data.user;
    } catch (e) { /* ignore */ }
  }
  if (!user && typeof authGetSession === "function") user = authGetSession();
  if (!user) {
    window.location.replace("login.html");
    return false;
  }
  window.currentUser = user;
  return true;
}

async function loadLogs() {
  const q = encodeURIComponent($("#log-search").value.trim());
  const type = encodeURIComponent($("#log-type-filter").value);
  const status = encodeURIComponent($("#log-status-filter").value);
  try {
    const res = await fetch(`api/activity_logs.php?q=${q}&type=${type}&status=${status}&limit=200`, { credentials: "same-origin" });
    const data = await res.json();
    if (!data.ok) { toast(data.message || "Failed to load logs.", { type: "crisis" }); return; }
    renderLogs(data.logs || []);
  } catch (e) { toast("Could not reach server.", { type: "crisis" }); }
}

function renderLogs(logs) {
  const tbody = $("#logs-tbody");
  if (!logs.length) { tbody.innerHTML = `<tr><td colspan="5" class="muted small">No activity logs found.</td></tr>`; return; }
  tbody.innerHTML = logs.map((l) => `
    <tr>
      <td class="mono xs">${esc(formatEncounter(l.createdAt))}</td>
      <td>${esc(l.userName || "—")}</td>
      <td>${esc(l.activity)}</td>
      <td><span class="badge tone-caution">${esc(l.type || "system")}</span></td>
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