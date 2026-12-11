<?php
/**
 * api/download_attachment.php
 * Authenticated streaming of an original diagnostic report.
 * GET ?requestId=REQ-...  (&inline=1 to preview PDFs/images in the browser)
 */

require __DIR__ . '/config.php';
require_auth();

$requestId = trim($_GET['requestId'] ?? '');
if ($requestId === '') {
    http_response_code(400);
    exit('Missing request id.');
}

$stmt = $pdo->prepare(
    'SELECT attachment_path, attachment_name FROM diagnostic_test_results WHERE request_id = :rid LIMIT 1'
);
$stmt->execute([':rid' => $requestId]);
$row = $stmt->fetch();
if (!$row || empty($row['attachment_path'])) {
    http_response_code(404);
    exit('No attachment is stored for this test.');
}

$stored = basename($row['attachment_path']);
if (!preg_match('/^[A-Za-z0-9_-]{6,90}\.(pdf|jpe?g|png|webp)$/i', $stored)) {
    http_response_code(400);
    exit('Invalid attachment.');
}

$path = __DIR__ . '/../uploads/diagnostics/' . $stored;
if (!is_file($path)) {
    http_response_code(404);
    exit('Attachment file is missing.');
}

$ext = strtolower(pathinfo($stored, PATHINFO_EXTENSION));
$types = [
    'pdf' => 'application/pdf',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
];
$type = $types[$ext] ?? 'application/octet-stream';
$name = $row['attachment_name'] ?: ('report.' . $ext);
$name = str_replace(['"', "\r", "\n"], '', basename($name));
$inline = !empty($_GET['inline']);

header('Content-Type: ' . $type);
header('Content-Length: ' . filesize($path));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, no-store');
header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $name . '"');
readfile($path);
exit;
