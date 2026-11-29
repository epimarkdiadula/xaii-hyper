<?php
require __DIR__ . '/config.php';
$u = current_user();
if ($u) log_activity($pdo, $u['id'] ?? null, $u['name'] ?? $u['full_name'] ?? 'User', 'User logged out', 'authentication');
session_destroy();
respond(['ok'=>true]);
