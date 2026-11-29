<?php
require __DIR__ . '/config.php';
$admin = require_admin();
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $q = trim($_GET['q'] ?? '');
    $type = trim($_GET['type'] ?? '');
    $status = trim($_GET['status'] ?? '');
    $limit = (int)($_GET['limit'] ?? 100);
    if ($limit < 1 || $limit > 500) $limit = 100;
    $sql = 'SELECT id, user_id, user_name, activity, activity_type, status, created_at FROM activity_logs WHERE 1=1';
    $params = [];
    if ($q !== '') {
        $sql .= ' AND (user_name LIKE :q OR activity LIKE :q)';
        $params[':q'] = '%' . $q . '%';
    }
    if ($type !== '') { $sql .= ' AND activity_type = :type'; $params[':type'] = $type; }
    if ($status !== '') { $sql .= ' AND status = :status'; $params[':status'] = $status; }
    $sql .= ' ORDER BY created_at DESC LIMIT ' . $limit;
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $out[] = [
            'id' => $r['id'],
            'userId' => $r['user_id'],
            'userName' => $r['user_name'],
            'activity' => $r['activity'],
            'type' => $r['activity_type'],
            'status' => $r['status'],
            'createdAt' => $r['created_at'],
        ];
    }
    respond(['ok' => true, 'logs' => $out]);
}

if ($method === 'POST') {
    $d = json_input();
    $activity = trim($d['activity'] ?? '');
    if (!$activity) respond(['ok' => false, 'message' => 'Missing activity.'], 400);
    $userId = $d['userId'] ?? ($admin['id'] ?? null);
    $userName = $d['userName'] ?? ($admin['name'] ?? $admin['full_name'] ?? 'Administrator');
    $type = trim($d['type'] ?? 'system');
    $status = trim($d['status'] ?? 'success');
    log_activity($pdo, $userId, $userName, $activity, $type, $status);
    respond(['ok' => true]);
}

respond(['ok' => false, 'message' => 'Method not allowed'], 405);