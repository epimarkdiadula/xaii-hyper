initPage("settings");

// Populate profile fields from the secure session endpoint
(async function () {
  try {
    const res = await fetch("api/auth_session.php", { credentials: "same-origin" });
    const data = await res.json();
    if (data && data.ok && data.user) {
      $("#set-name").value = data.user.full_name || data.user.name || "";
      $("#set-email").value = data.user.email || "";
      $("#set-role").value = data.user.role || "";
    }
  } catch (e) { /* ignore */ }
})();

// Show whether the local AI explanation service (Ollama) is reachable
(async function () {
  const field = document.getElementById("set-ai-status");
  if (!field) return;
  try {
    const res = await fetch("api/ai_explain.php?status=1", { credentials: "same-origin" });
    const data = await res.json();
    if (data && data.online) {
      field.value = `Online - local model (${data.model})`;
    } else {
      field.value = "Offline - using rule-based fallback";
    }
  } catch (e) {
    field.value = "Offline - using rule-based fallback";
  }
})();

$("#cp-save").addEventListener("click", async () => {
  const current = $("#cp-current").value;
  const next = $("#cp-new").value;
  const confirm = $("#cp-confirm").value;
  if (next !== confirm) { toast("Passwords do not match.", { type: "caution" }); return; }
  if (next.length < 8) { toast("Password must be at least 8 characters.", { type: "caution" }); return; }
  try {
    const res = await fetch("api/auth_change_password.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    });
    const data = await res.json();
    if (!data.ok) { toast(data.message || "Update failed.", { type: "crisis" }); return; }
    toast("Password updated.", { type: "success" });
    $("#cp-current").value = "";
    $("#cp-new").value = "";
    $("#cp-confirm").value = "";
  } catch (e) { toast("Could not reach server.", { type: "crisis" }); }
});