<?php
require __DIR__ . '/config.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'message'=>'Method not allowed'],405);
$d = json_input();
$identifier = trim($d['identifier'] ?? '');
$password = $d['password'] ?? '';
$stmt = $pdo->prepare('SELECT * FROM users WHERE email = :id OR employee_id = :id');
$stmt->execute([':id'=>$identifier]);
$user = $stmt->fetch();
if (!$user || !password_verify($password, $user['password_hash'])) {
    respond(['ok'=>false,'message'=>'Invalid account, role, or password.'],401);
}
// pending 2FA
$_SESSION['pending_2fa'] = $user['id'];
respond(['ok'=>true,'message'=>'Credentials accepted. Complete 2FA.']);
