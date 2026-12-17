initPage("users");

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

let usersCache = [];
let editingId = null;

async function loadUsers() {
  const q = encodeURIComponent($("#user-search").value.trim());
  const role = encodeURIComponent($("#user-role-filter").value);
  const status = encodeURIComponent($("#user-status-filter").value);
  try {
    const res = await fetch(`api/users.php?q=${q}&role=${role}&status=${status}`, { credentials: "same-origin" });
    const data = await res.json();
    if (!data.ok) { toast(data.message || "Failed to load users.", { type: "crisis" }); return; }
    usersCache = data.users || [];
    renderUsers();
  } catch (e) { toast("Could not reach server.", { type: "crisis" }); }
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
        <button class="btn btn-ghost btn-sm" data-edit="${esc(u.id)}">Edit</button>
        <button class="btn btn-ghost btn-sm" data-toggle="${esc(u.id)}">${u.status === "active" ? "Deactivate" : "Activate"}</button>
        <button class="btn btn-ghost btn-sm" data-delete="${esc(u.id)}">Delete</button>
      </td>
    </tr>`).join("");
}

function openUserModal(user) {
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
  const payload = {
    name: $("#um-name").value.trim(),
    employeeId: $("#um-employee").value.trim(),
    email: $("#um-email").value.trim(),
    role: $("#um-role").value,
    status: $("#um-status").value,
  };
  const pw = $("#um-password").value;
  if (pw) payload.password = pw;
  try {
    let res;
    if (editingId) {
      payload.id = editingId;
      res = await fetch("api/users.php", { method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(payload) });
    } else {
      if (!pw || pw.length < 8) { toast("Password min 8 chars.", { type: "caution" }); return; }
      payload.password = pw;
      res = await fetch("api/users.php", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(payload) });
    }
    const data = await res.json();
    if (!data.ok) { toast(data.message || "Save failed.", { type: "crisis" }); return; }
    toast("User saved.", { type: "success" });
    $("#user-modal").close();
    loadUsers();
  } catch (e) { toast("Could not reach server.", { type: "crisis" }); }
}

async function toggleUser(id) {
  const u = usersCache.find((x) => x.id === id);
  if (!u) return;
  const newStatus = u.status === "active" ? "inactive" : "active";
  try {
    const res = await fetch("api/users.php", { method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ id, status: newStatus }) });
    const data = await res.json();
    if (!data.ok) { toast(data.message || "Update failed.", { type: "crisis" }); return; }
    toast(`User ${newStatus}.`, { type: "success" });
    loadUsers();
  } catch (e) { toast("Could not reach server.", { type: "crisis" }); }
}

async function deleteUser(id) {
  if (!confirm("Delete this user account?")) return;
  try {
    const res = await fetch("api/users.php", { method: "DELETE", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ id }) });
    const data = await res.json();
    if (!data.ok) { toast(data.message || "Delete failed.", { type: "crisis" }); return; }
    toast("User deleted.", { type: "success" });
    loadUsers();
  } catch (e) { toast("Could not reach server.", { type: "crisis" }); }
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
  $("#" + id).addEventListener("input", () => loadUsers());
  $("#" + id).addEventListener("change", () => loadUsers());
});

(async () => {
  const ok = await ensureAuth();
  if (!ok) return;
  loadUsers();
})();