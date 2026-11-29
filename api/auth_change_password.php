<?php
require __DIR__ . '/config.php';
$u = require_auth();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'message'=>'Method not allowed'],405);
$d = json_input();
$current = $d['currentPassword'] ?? '';
$new = $d['newPassword'] ?? '';
if (strlen($new) < 8) respond(['ok'=>false,'message'=>'New password must be at least 8 characters.'],400);

$stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id');
$stmt->execute([':id'=>$u['id']]);
$row = $stmt->fetch();
if (!$row || !password_verify($current, $row['password_hash'])) {
    respond(['ok'=>false,'message'=>'Current password is incorrect.'],401);
}
$stmt = $pdo->prepare('UPDATE users SET password_hash = :ph WHERE id = :id');
$stmt->execute([':ph'=>password_hash($new, PASSWORD_DEFAULT), ':id'=>$u['id']]);
log_activity($pdo, $u['id'], $u['name'] ?? $u['full_name'] ?? 'User', 'Changed account password', 'security');
respond(['ok'=>true,'message'=>'Password updated successfully.']);