initPage("settings");

async function sb() {
  if (window.supabaseClient) return window.supabaseClient;
  let tries = 0;
  while (!window.supabaseClient && tries < 50) {
    await new Promise((r) => setTimeout(r, 50));
    tries++;
  }
  return window.supabaseClient;
}

(async function () {
  const client = await sb();
  if (!client) return;
  const { data: { session } } = await client.auth.getSession();
  if (session && session.user) {
    const { data: profile } = await client.from("profiles").select("*").eq("id", session.user.id).single();
    if (profile) {
      $("#set-name").value = profile.full_name || profile.name || "";
      $("#set-email").value = profile.email || "";
      $("#set-role").value = profile.role || "";
    } else {
      $("#set-name").value = session.user.email || "";
      $("#set-email").value = session.user.email || "";
      $("#set-role").value = "Staff";
    }
  }
})();

$("#cp-save").addEventListener("click", async () => {
  const client = await sb();
  if (!client) { toast("Supabase client not loaded.", { type: "crisis" }); return; }
  const current = $("#cp-current").value;
  const next = $("#cp-new").value;
  const confirm = $("#cp-confirm").value;
  if (next !== confirm) { toast("Passwords do not match.", { type: "caution" }); return; }
  if (next.length < 8) { toast("Password must be at least 8 characters.", { type: "caution" }); return; }
  // Supabase requires the current password to be verified by re-authenticating
  const { data: { session } } = await client.auth.getSession();
  if (!session || !session.user || !session.user.email) { toast("Not authenticated.", { type: "crisis" }); return; }
  const { error: signInError } = await client.auth.signInWithPassword({ email: session.user.email, password: current });
  if (signInError) { toast("Current password is incorrect.", { type: "crisis" }); return; }
  const { error } = await client.auth.updateUser({ password: next });
  if (error) { toast(error.message || "Update failed.", { type: "crisis" }); return; }
  toast("Password updated.", { type: "success" });
  $("#cp-current").value = "";
  $("#cp-new").value = "";
  $("#cp-confirm").value = "";
});