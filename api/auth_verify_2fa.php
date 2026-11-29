<?php
require __DIR__ . '/config.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'message'=>'Method not allowed'],405);
$d = json_input();
$code = trim($d['code'] ?? '');
if (!isset($_SESSION['pending_2fa'])) respond(['ok'=>false,'message'=>'No pending 2FA.'],400);
if ($code !== '123456') respond(['ok'=>false,'message'=>'Invalid code.'],401);
$userId = $_SESSION['pending_2fa'];
$stmt = $pdo->prepare('SELECT id,name,full_name,employee_id,email,role FROM users WHERE id = :id');
$stmt->execute([':id'=>$userId]);
$user = $stmt->fetch();
if (!$user) respond(['ok'=>false,'message'=>'User not found.'],404);
if (!empty($user['full_name'])) $user['name'] = $user['full_name'];
$_SESSION['user'] = $user;
unset($_SESSION['pending_2fa']);
log_activity($pdo, $user['id'], $user['name'] ?? $user['full_name'] ?? 'User', 'User logged in', 'authentication');
respond(['ok'=>true,'user'=>$user]);
