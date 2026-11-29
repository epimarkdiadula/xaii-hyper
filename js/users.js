initPage("users");

async function sb() {
  if (window.supabaseClient) return window.supabaseClient;
  let tries = 0;
  while (!window.supabaseClient && tries < 50) {
    await new Promise((r) => setTimeout(r, 50));
    tries++;
  }
  return window.supabaseClient;
}

function isAdmin() {
  return !!(window.currentUser && window.currentUser.role === "Administrator");
}

async function ensureAuth() {
  let user = window.currentUser;
  if (!user) {
    const client = await sb();
    if (client) {
      const { data: { session } } = await client.auth.getSession();
      if (session && session.user) {
        const { data: profile } = await client.from("profiles").select("*").eq("id", session.user.id).single();
        user = profile ? { id: profile.id, name: profile.full_name || profile.name, full_name: profile.full_name || profile.name, employee_id: profile.employee_id, email: profile.email, role: profile.role, status: profile.status } : null;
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

let usersCache = [];
let editingId = null;

async function loadUsers() {
  const client = await sb();
  if (!client) { toast("Supabase client not loaded.", { type: "crisis" }); return; }
  const q = $("#user-search").value.trim().toLowerCase();
  const role = $("#user-role-filter").value;
  const status = $("#user-status-filter").value;
  const { data, error } = await client.from("profiles").select("*").order("created_at", { ascending: false });
  if (error) { toast(error.message || "Failed to load users.", { type: "crisis" }); return; }
  usersCache = (data || []).map((u) => ({
    id: u.id,
    name: u.name,
    fullName: u.full_name || u.name,
    employeeId: u.employee_id,
    email: u.email,
    role: u.role,
    status: u.status,
    createdAt: u.created_at,
  }));
  if (q) usersCache = usersCache.filter((u) => (u.fullName + " " + u.email + " " + u.employeeId).toLowerCase().includes(q));
  if (role) usersCache = usersCache.filter((u) => u.role === role);
  if (status) usersCache = usersCache.filter((u) => u.status === status);
  renderUsers();
}

function renderUsers() {
  const tbody = $("#users-tbody");
  if (!usersCache.length) { tbody.innerHTML = `<tr><td colspan="7" class="muted small">No users found.</td></tr>`; return; }
  tbody.innerHTML = usersCache.map((u) => `
    <tr>
      <td>${esc(u.fullName || u.name)}</td>
      <td class="mono">${esc(u.employeeId)}</td>
      <td>${esc(u.email)}</td>
      <td>${esc(u.role)}</td>
      <td><span class="badge ${u.status === "active" ? "tone-safe" : "tone-crisis"}">${esc(u.status)}</span></td>
      <td class="mono xs">${esc(formatDate(u.createdAt))}</td>
      <td>
        ${isAdmin() ? `<button class="btn btn-ghost btn-sm" data-edit="${esc(u.id)}">Edit</button>
        <button class="btn btn-ghost btn-sm" data-toggle="${esc(u.id)}">${u.status === "active" ? "Deactivate" : "Activate"}</button>
        <button class="btn btn-ghost btn-sm" data-delete="${esc(u.id)}">Delete</button>` : "—"}
      </td>
    </tr>`).join("");
}

function openUserModal(user) {
  if (!isAdmin()) { toast("Administrator access required.", { type: "caution" }); return; }
  editingId = user ? user.id : null;
  $("#user-modal-title").textContent = user ? "Edit User" : "Add User";
  $("#um-name").value = user ? (user.fullName || user.name) : "";
  $("#um-employee").value = user ? user.employeeId : "";
  $("#um-email").value = user ? user.email : "";
  $("#um-role").value = user ? user.role : "Staff";
  $("#um-status").value = user ? user.status : "active";
  $("#um-password").value = "";
  $("#user-modal").showModal();
}

async function saveUser() {
  if (!isAdmin()) { toast("Administrator access required.", { type: "caution" }); return; }
  const client = await sb();
  if (!client) { toast("Supabase client not loaded.", { type: "crisis" }); return; }
  const payload = {
    name: $("#um-name").value.trim(),
    full_name: $("#um-name").value.trim(),
    employee_id: $("#um-employee").value.trim(),
    email: $("#um-email").value.trim(),
    role: $("#um-role").value,
    status: $("#um-status").value,
  };
  const pw = $("#um-password").value;
  try {
    if (editingId) {
      const { error } = await client.from("profiles").update(payload).eq("id", editingId);
      if (error) { toast(error.message || "Update failed.", { type: "crisis" }); return; }
    } else {
      if (!pw || pw.length < 8) { toast("Password min 8 chars.", { type: "caution" }); return; }
      const res = await authCreateUser({ name: payload.name, employeeId: payload.employee_id, email: payload.email, role: payload.role, password: pw });
      if (!res.ok) { toast(res.message || "Create failed.", { type: "crisis" }); return; }
      // Update status/role if needed
      if (res.user && res.user.id) {
        await client.from("profiles").update({ role: payload.role, status: payload.status }).eq("id", res.user.id);
      }
    }
    toast("User saved.", { type: "success" });
    $("#user-modal").close();
    loadUsers();
  } catch (e) { toast("Could not reach Supabase.", { type: "crisis" }); }
}

async function toggleUser(id) {
  if (!isAdmin()) { toast("Administrator access required.", { type: "caution" }); return; }
  const client = await sb();
  const u = usersCache.find((x) => x.id === id);
  if (!u || !client) return;
  const newStatus = u.status === "active" ? "inactive" : "active";
  const { error } = await client.from("profiles").update({ status: newStatus }).eq("id", id);
  if (error) { toast(error.message || "Update failed.", { type: "crisis" }); return; }
  toast(`User ${newStatus}.`, { type: "success" });
  loadUsers();
}

async function deleteUser(id) {
  if (!isAdmin()) { toast("Administrator access required.", { type: "caution" }); return; }
  if (!confirm("Delete this user profile? The auth account may remain in Supabase Auth.")) return;
  const client = await sb();
  if (!client) return;
  const { error } = await client.from("profiles").delete().eq("id", id);
  if (error) { toast(error.message || "Delete failed.", { type: "crisis" }); return; }
  toast("User profile deleted.", { type: "success" });
  loadUsers();
}

$("#btn-add-user").addEventListener("click", () => openUserModal(null));
$("#user-modal-close").addEventListener("click", () => $("#user-modal").close());
$("#user-modal-save").addEventListener("click", saveUser);

$("#users-tbody").addEventListener("click", (e) => {
  const editBtn = e.target.closest("[data-edit]");
  if (editBtn) { const u = usersCache.find((x) => x.id === editBtn.dataset.edit); openUserModal(u); return; }
  const toggleBtn = e.target.closest("[data-toggle]");
  if (toggleBtn) { toggleUser(toggleBtn.dataset.toggle); return; }
  const deleteBtn = e.target.closest("[data-delete]");
  if (deleteBtn) { deleteUser(deleteBtn.dataset.delete); return; }
});

["user-search", "user-role-filter", "user-status-filter"].forEach((id) => {
  const el = $("#" + id);
  if (el) {
    el.addEventListener("input", () => loadUsers());
    el.addEventListener("change", () => loadUsers());
  }
});

(async () => {
  const ok = await ensureAuth();
  if (!ok) return;
  // Hide management controls for non-admins
  if (!isAdmin()) {
    const btn = $("#btn-add-user");
    if (btn) btn.style.display = "none";
  }
  loadUsers();
})();