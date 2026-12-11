<?php
/**
 * api/upload_result.php
 * Accepts one original laboratory / diagnostic report attachment.
 * Files are stored outside the JSON API surface with random names and are
 * streamed back through the authenticated download_attachment.php endpoint.
 */

require __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(['ok' => false, 'message' => 'Method not allowed'], 405);
}

require_any_role(['Physician', 'Administrator', 'Nurse']);

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    respond(['ok' => false, 'message' => 'No file was uploaded.'], 400);
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    respond(['ok' => false, 'message' => 'The upload did not complete. Please try again.'], 400);
}

$maxBytes = 10 * 1024 * 1024; // 10 MB
if (($file['size'] ?? 0) <= 0 || $file['size'] > $maxBytes) {
    respond(['ok' => false, 'message' => 'The file must be between 1 byte and 10 MB.'], 400);
}

$original = (string)($file['name'] ?? 'report');
$ext = strtolower(pathinfo($original, PATHINFO_EXTENSION));
$allowed = [
    'pdf' => 'application/pdf',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
];
if (!isset($allowed[$ext])) {
    respond(['ok' => false, 'message' => 'Only PDF, JPG, PNG, or WEBP reports are accepted.'], 400);
}

/* Check the real file signature where finfo is available. */
if (class_exists('finfo')) {
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);
    $valid = [
        'pdf' => ['application/pdf', 'application/x-pdf'],
        'jpg' => ['image/jpeg', 'image/jpg'],
        'jpeg' => ['image/jpeg', 'image/jpg'],
        'png' => ['image/png'],
        'webp' => ['image/webp'],
    ];
    if ($mime && !in_array($mime, $valid[$ext], true)) {
        respond(['ok' => false, 'message' => 'The file content does not match its extension.'], 400);
    }
}

$dir = __DIR__ . '/../uploads/diagnostics';
if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
    respond(['ok' => false, 'message' => 'The upload directory is not writable.'], 500);
}

$stored = 'ATT-' . strtoupper(bin2hex(random_bytes(12))) . '.' . $ext;
$target = $dir . '/' . $stored;
if (!move_uploaded_file($file['tmp_name'], $target)) {
    respond(['ok' => false, 'message' => 'Could not store the uploaded file.'], 500);
}

respond([
    'ok' => true,
    'path' => $stored,
    'name' => mb_substr($original, 0, 200),
    'size' => (int)$file['size'],
    'mime' => $allowed[$ext],
]);
