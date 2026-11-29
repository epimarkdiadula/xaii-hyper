<?php
require __DIR__ . '/config.php';
$u = require_auth();
$isAdmin = (($u['role'] ?? '') === 'Administrator');
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $q = trim($_GET['q'] ?? '');
    $role = trim($_GET['role'] ?? '');
    $status = trim($_GET['status'] ?? '');
    $sql = 'SELECT id, name, full_name, employee_id, email, role, status, created_at FROM users WHERE 1=1';
    $params = [];
    if ($q !== '') {
        $sql .= ' AND (name LIKE :q OR full_name LIKE :q OR email LIKE :q OR employee_id LIKE :q)';
        $params[':q'] = '%' . $q . '%';
    }
    if ($role !== '') { $sql .= ' AND role = :role'; $params[':role'] = $role; }
    if ($status !== '') { $sql .= ' AND status = :status'; $params[':status'] = $status; }
    $sql .= ' ORDER BY created_at DESC';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $out[] = [
            'id' => $r['id'],
            'name' => $r['name'],
            'fullName' => $r['full_name'] ?: $r['name'],
            'employeeId' => $r['employee_id'],
            'email' => $r['email'],
            'role' => $r['role'],
            'status' => $r['status'],
            'createdAt' => $r['created_at'],
        ];
    }
    respond(['ok' => true, 'users' => $out]);
}

if ($method === 'POST') {
    if (!$isAdmin) respond(['ok' => false, 'message' => 'Administrator access required.'], 403);
    $d = json_input();
    $name = trim($d['name'] ?? '');
    $employeeId = trim($d['employeeId'] ?? '');
    $email = trim($d['email'] ?? '');
    $role = trim($d['role'] ?? 'Staff');
    $password = $d['password'] ?? '';
    $status = trim($d['status'] ?? 'active');
    if (!$name || !$employeeId || !$email || !$role || strlen($password) < 8) {
        respond(['ok' => false, 'message' => 'All fields required; password min 8 chars.'], 400);
    }
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = :e OR employee_id = :ei');
    $stmt->execute([':e' => $email, ':ei' => $employeeId]);
    if ($stmt->fetch()) respond(['ok' => false, 'message' => 'Account already exists.'], 409);

    $id = 'USR-' . uniqid();
    $stmt = $pdo->prepare('INSERT INTO users (id, name, full_name, employee_id, email, role, status, password_hash, created_at) VALUES (:id, :name, :fn, :ei, :email, :role, :status, :ph, :ca)');
    $stmt->execute([
        ':id' => $id, ':name' => $name, ':fn' => $name, ':ei' => $employeeId, ':email' => $email,
        ':role' => $role, ':status' => $status, ':ph' => password_hash($password, PASSWORD_DEFAULT),
        ':ca' => date('Y-m-d H:i:s'),
    ]);
    log_activity($pdo, $u['id'], $u['name'] ?? $u['full_name'] ?? 'User', "Created user account: $name ($email)", 'user_management');
    respond(['ok' => true, 'user' => ['id' => $id, 'name' => $name, 'employeeId' => $employeeId, 'email' => $email, 'role' => $role, 'status' => $status]]);
}

if ($method === 'PUT') {
    if (!$isAdmin) respond(['ok' => false, 'message' => 'Administrator access required.'], 403);
    $d = json_input();
    $id = trim($d['id'] ?? '');
    if (!$id) respond(['ok' => false, 'message' => 'Missing user id.'], 400);
    $fields = [];
    $params = [':id' => $id];
    if (isset($d['name'])) { $fields[] = 'name = :name'; $fields[] = 'full_name = :full_name'; $params[':name'] = trim($d['name']); $params[':full_name'] = trim($d['name']); }
    if (isset($d['employeeId'])) { $fields[] = 'employee_id = :employee_id'; $params[':employee_id'] = trim($d['employeeId']); }
    if (isset($d['email'])) { $fields[] = 'email = :email'; $params[':email'] = trim($d['email']); }
    if (isset($d['role'])) { $fields[] = 'role = :role'; $params[':role'] = trim($d['role']); }
    if (isset($d['status'])) { $fields[] = 'status = :status'; $params[':status'] = trim($d['status']); }
    if (isset($d['password']) && strlen($d['password']) >= 8) {
        $fields[] = 'password_hash = :ph';
        $params[':ph'] = password_hash($d['password'], PASSWORD_DEFAULT);
    }
    // Uniqueness checks for updated identifiers
    if (isset($d['email'])) {
        $stmt = $pdo->prepare('SELECT id FROM users WHERE email = :e AND id <> :id');
        $stmt->execute([':e' => trim($d['email']), ':id' => $id]);
        if ($stmt->fetch()) respond(['ok' => false, 'message' => 'Email already in use.'], 409);
    }
    if (isset($d['employeeId'])) {
        $stmt = $pdo->prepare('SELECT id FROM users WHERE employee_id = :ei AND id <> :id');
        $stmt->execute([':ei' => trim($d['employeeId']), ':id' => $id]);
        if ($stmt->fetch()) respond(['ok' => false, 'message' => 'Employee ID already in use.'], 409);
    }

    // Prevent removing the last active administrator
    $stmt = $pdo->prepare('SELECT role, status FROM users WHERE id = :id');
    $stmt->execute([':id' => $id]);
    $current = $stmt->fetch();
    if ($current && $current['role'] === 'Administrator' && $current['status'] === 'active') {
        $removingAdmin = (isset($d['role']) && trim($d['role']) !== 'Administrator')
            || (isset($d['status']) && trim($d['status']) !== 'active');
        if ($removingAdmin) {
            $activeAdmins = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'Administrator' AND status = 'active'")->fetchColumn();
            if ($activeAdmins <= 1) respond(['ok' => false, 'message' => 'Cannot remove or deactivate the last administrator.'], 400);
        }
    }

    if (!$fields) respond(['ok' => false, 'message' => 'Nothing to update.'], 400);
    $sql = 'UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = :id';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    log_activity($pdo, $u['id'], $u['name'] ?? $u['full_name'] ?? 'User', "Updated user account: $id", 'user_management');
    respond(['ok' => true]);
}

if ($method === 'DELETE') {
    if (!$isAdmin) respond(['ok' => false, 'message' => 'Administrator access required.'], 403);
    $d = json_input();
    $id = trim($d['id'] ?? '');
    if (!$id) respond(['ok' => false, 'message' => 'Missing user id.'], 400);
    if ($id === ($u['id'] ?? '')) respond(['ok' => false, 'message' => 'You cannot delete your own account.'], 400);
    $stmt = $pdo->prepare('SELECT role FROM users WHERE id = :id');
    $stmt->execute([':id' => $id]);
    $target = $stmt->fetch();
    if (!$target) respond(['ok' => false, 'message' => 'User not found.'], 404);
    if ($target['role'] === 'Administrator') {
        $adminCount = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'Administrator'")->fetchColumn();
        if ($adminCount <= 1) respond(['ok' => false, 'message' => 'Cannot delete the last administrator.'], 400);
    }
    $stmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
    $stmt->execute([':id' => $id]);
    log_activity($pdo, $u['id'], $u['name'] ?? $u['full_name'] ?? 'User', "Deleted user account: $id", 'user_management');
    respond(['ok' => true]);
}

respond(['ok' => false, 'message' => 'Method not allowed'], 405);