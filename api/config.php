<?php
// api/config.php — shared DB connection + helpers
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

session_start();

$dbHost = 'localhost';
$dbName = 'osmun_htn';
$dbUser = 'root';
$dbPass = '';

try {
    $pdo = new PDO("mysql:host=$dbHost;dbname=$dbName;charset=utf8mb4", $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'message' => 'Database connection failed. Import database.sql first.']);
    exit;
}

function json_input() {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function respond($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

function current_user() {
    return isset($_SESSION['user']) ? $_SESSION['user'] : null;
}

function require_auth() {
    $u = current_user();
    if (!$u) respond(['ok' => false, 'message' => 'Authentication required.'], 401);
    return $u;
}

function require_admin() {
    $u = require_auth();
    if (($u['role'] ?? '') !== 'Administrator') respond(['ok' => false, 'message' => 'Administrator access required.'], 403);
    return $u;
}

function user_display_name($u) {
    if (!$u) return 'User';
    $name = trim((string)($u['full_name'] ?? ''));
    if ($name === '') $name = trim((string)($u['name'] ?? ''));
    return $name !== '' ? $name : 'User';
}

function user_has_role($u, $roles) {
    return $u && in_array(($u['role'] ?? ''), $roles, true);
}

function require_any_role($roles) {
    $u = require_auth();
    if (!user_has_role($u, $roles)) {
        respond(['ok' => false, 'message' => 'Your role is not authorized for this clinical action.'], 403);
    }
    return $u;
}

// Normalise a datetime-local or ISO value into MySQL DATETIME.
function to_mysql_datetime($value) {
    if (!$value) return date('Y-m-d H:i:s');
    $ts = strtotime(str_replace('T', ' ', (string)$value));
    return $ts ? date('Y-m-d H:i:s', $ts) : date('Y-m-d H:i:s');
}

function log_activity($pdo, $userId, $userName, $activity, $type = 'system', $status = 'success') {
    try {
        $stmt = $pdo->prepare('INSERT INTO activity_logs (id, user_id, user_name, activity, activity_type, status, created_at) VALUES (:id, :uid, :name, :act, :type, :status, :ca)');
        $stmt->execute([
            ':id' => 'LOG-' . uniqid(),
            ':uid' => $userId,
            ':name' => $userName,
            ':act' => $activity,
            ':type' => $type,
            ':status' => $status,
            ':ca' => date('Y-m-d H:i:s'),
        ]);
    } catch (Exception $e) {
        // logging must not break the main operation
    }
}
