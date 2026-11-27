<?php
require __DIR__ . '/config.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'message'=>'Method not allowed'],405);
$d = json_input();
$name = trim($d['name'] ?? '');
$employeeId = trim($d['employeeId'] ?? '');
$email = trim($d['email'] ?? '');
$role = trim($d['role'] ?? 'Administrator');
if ($role === '') $role = 'Administrator';
$password = $d['password'] ?? '';
if (!$name || !$employeeId || !$email || !$role || strlen($password) < 8) {
    respond(['ok'=>false,'message'=>'All fields required; password min 8 chars.'],400);
}
$stmt = $pdo->prepare('SELECT id FROM users WHERE email = :e OR employee_id = :ei');
$stmt->execute([':e'=>$email, ':ei'=>$employeeId]);
if ($stmt->fetch()) respond(['ok'=>false,'message'=>'Account already exists.'],409);

$id = 'USR-' . uniqid();
$stmt = $pdo->prepare('INSERT INTO users (id,name,full_name,employee_id,email,role,password_hash,created_at) VALUES (:id,:name,:fn,:ei,:email,:role,:ph,:ca)');
$stmt->execute([
  ':id'=>$id, ':name'=>$name, ':fn'=>$name, ':ei'=>$employeeId, ':email'=>$email, ':role'=>$role,
  ':ph'=>password_hash($password, PASSWORD_DEFAULT), ':ca'=>date('Y-m-d H:i:s')
]);
respond(['ok'=>true,'user'=>['id'=>$id,'name'=>$name,'employeeId'=>$employeeId,'email'=>$email,'role'=>$role]]);
