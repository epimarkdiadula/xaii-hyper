<?php
/**
 * api/test_results.php
 * Encode or edit an actual diagnostic test result.
 *
 * POST { requestId, result: {field: value}, testDate, attachmentPath?, attachmentName? }
 *
 * Rules:
 *  - the referral must be authorized by a doctor;
 *  - the test must not be cancelled or marked not applicable;
 *  - at least one actual encoded field (or an attached report) is required;
 *  - every edit is stored in diagnostic_result_audit;
 *  - editing a result after review makes the review stale.
 */

require __DIR__ . '/config.php';
require __DIR__ . '/diagnostics_lib.php';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    require_auth();
    $requestId = trim($_GET['requestId'] ?? '');
    if ($requestId === '') respond(['ok' => false, 'message' => 'Missing test request id.'], 400);
    $stmt = $pdo->prepare(
        'SELECT id, action, changed_by_name, old_json, new_json, created_at
         FROM diagnostic_result_audit WHERE request_id = :rid ORDER BY created_at DESC'
    );
    $stmt->execute([':rid' => $requestId]);
    $out = [];
    foreach ($stmt->fetchAll() as $r) {
        $old = $r['old_json'] ? json_decode($r['old_json'], true) : null;
        $new = $r['new_json'] ? json_decode($r['new_json'], true) : null;
        $out[] = [
            'id' => $r['id'],
            'action' => $r['action'],
            'changedByName' => $r['changed_by_name'],
            'oldJson' => is_array($old) ? $old : null,
            'newJson' => is_array($new) ? $new : null,
            'createdAt' => $r['created_at'],
        ];
    }
    respond(['ok' => true, 'audit' => $out]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(['ok' => false, 'message' => 'Method not allowed'], 405);
}

$u = require_any_role(['Physician', 'Administrator', 'Nurse']);
$d = json_input();

$requestId = trim($d['requestId'] ?? '');
if ($requestId === '') respond(['ok' => false, 'message' => 'Missing test request id.'], 400);

$stmt = $pdo->prepare(
    'SELECT q.*, r.authorized_at
     FROM diagnostic_test_requests q
     JOIN diagnostic_referrals r ON r.id = q.referral_id
     WHERE q.id = :id'
);
$stmt->execute([':id' => $requestId]);
$req = $stmt->fetch();
if (!$req) respond(['ok' => false, 'message' => 'Test request not found.'], 404);
if (empty($req['authorized_at'])) {
    respond(['ok' => false, 'message' => 'The referral must be authorized before results can be encoded.'], 409);
}
if (in_array($req['status'], ['cancelled', 'not_applicable'], true)) {
    respond(['ok' => false, 'message' => 'This test was cancelled or marked not applicable.'], 409);
}

/* ------------------------------ result values ------------------------------ */
$raw = $d['result'] ?? null;
if (!is_array($raw)) $raw = [];
$clean = [];
foreach ($raw as $key => $value) {
    if (!preg_match('/^[A-Za-z0-9_]+$/', (string)$key)) continue;
    if (is_array($value) || is_object($value)) continue;
    $value = trim((string)$value);
    if ($value === '') continue;
    $clean[$key] = mb_substr($value, 0, 4000);
}

/* ------------------------------- attachment -------------------------------- */
$attachmentPath = null;
$attachmentName = null;
if (!empty($d['attachmentPath'])) {
    $candidate = basename((string)$d['attachmentPath']);
    if (preg_match('/^[A-Za-z0-9_-]{6,90}\.(pdf|jpe?g|png|webp)$/i', $candidate)) {
        $full = __DIR__ . '/../uploads/diagnostics/' . $candidate;
        if (is_file($full)) {
            $attachmentPath = $candidate;
            $attachmentName = mb_substr(trim((string)($d['attachmentName'] ?? $candidate)), 0, 200);
        }
    }
    if (!$attachmentPath) {
        respond(['ok' => false, 'message' => 'The attached file could not be verified. Upload it again.'], 400);
    }
}

if (!$clean && !$attachmentPath) {
    respond(['ok' => false, 'message' => 'Enter at least one actual result value or attach the original report.'], 400);
}

/* --------------------------------- test date ------------------------------- */
$testDate = trim((string)($d['testDate'] ?? ''));
if ($testDate !== '') {
    $ts = strtotime($testDate);
    if (!$ts) respond(['ok' => false, 'message' => 'Invalid test date.'], 400);
    $testDate = date('Y-m-d', $ts);
    if ($testDate > date('Y-m-d')) {
        respond(['ok' => false, 'message' => 'The test date cannot be in the future.'], 400);
    }
} else {
    $testDate = date('Y-m-d');
}

$newJson = json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$now = date('Y-m-d H:i:s');

$stmt = $pdo->prepare('SELECT * FROM diagnostic_test_results WHERE request_id = :rid');
$stmt->execute([':rid' => $requestId]);
$existing = $stmt->fetch();

try {
    $pdo->beginTransaction();
    if ($existing) {
        $stmt = $pdo->prepare(
            'UPDATE diagnostic_test_results
             SET result_json = :json, test_date = :date, encoded_by = :by, encoded_by_name = :byname,
                 attachment_path = :path, attachment_name = :name, updated_at = :updated
             WHERE id = :id'
        );
        $stmt->execute([
            ':json' => $newJson,
            ':date' => $testDate,
            ':by' => $u['id'] ?? null,
            ':byname' => user_display_name($u),
            ':path' => $attachmentPath ?: $existing['attachment_path'],
            ':name' => $attachmentName ?: $existing['attachment_name'],
            ':updated' => $now,
            ':id' => $existing['id'],
        ]);
        $resultId = $existing['id'];
        $action = 'updated';
        $oldJson = $existing['result_json'];
    } else {
        $resultId = 'RES-' . strtoupper(bin2hex(random_bytes(8)));
        $stmt = $pdo->prepare(
            'INSERT INTO diagnostic_test_results
             (id, request_id, referral_id, test_code, result_json, test_date, encoded_by,
              encoded_by_name, attachment_path, attachment_name, created_at, updated_at)
             VALUES
             (:id, :rid, :ref, :code, :json, :date, :by, :byname, :path, :name, :created, :updated)'
        );
        $stmt->execute([
            ':id' => $resultId,
            ':rid' => $requestId,
            ':ref' => $req['referral_id'],
            ':code' => $req['test_code'],
            ':json' => $newJson,
            ':date' => $testDate,
            ':by' => $u['id'] ?? null,
            ':byname' => user_display_name($u),
            ':path' => $attachmentPath,
            ':name' => $attachmentName,
            ':created' => $now,
            ':updated' => $now,
        ]);
        $action = 'created';
        $oldJson = null;
    }

    $stmt = $pdo->prepare(
        'UPDATE diagnostic_test_requests SET status = :s, result_status = :rs WHERE id = :id'
    );
    $stmt->execute([':s' => 'completed', ':rs' => 'completed', ':id' => $requestId]);

    $audit = $pdo->prepare(
        'INSERT INTO diagnostic_result_audit
         (id, result_id, request_id, action, changed_by, changed_by_name, old_json, new_json, created_at)
         VALUES (:id, :result, :request, :action, :by, :byname, :old, :new, :at)'
    );
    $audit->execute([
        ':id' => 'AUD-' . strtoupper(bin2hex(random_bytes(6))),
        ':result' => $resultId,
        ':request' => $requestId,
        ':action' => $action,
        ':by' => $u['id'] ?? null,
        ':byname' => user_display_name($u),
        ':old' => $oldJson,
        ':new' => $newJson,
        ':at' => $now,
    ]);

    invalidate_workflow_after_result_change(
        $pdo,
        $req['referral_id'],
        'A diagnostic test result was ' . ($action === 'created' ? 'encoded' : 'edited') . ' after the previous review.'
    );

    $pdo->commit();
} catch (Exception $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    respond(['ok' => false, 'message' => 'Could not save the result: ' . $e->getMessage()], 500);
}

$status = recompute_referral_status($pdo, $req['referral_id']);
log_activity(
    $pdo,
    $u['id'] ?? null,
    user_display_name($u),
    ($action === 'created' ? 'Encoded' : 'Edited') . ' result for ' . $req['test_name'],
    'diagnostics'
);

respond([
    'ok' => true,
    'resultId' => $resultId,
    'action' => $action,
    'referralId' => $req['referral_id'],
    'referralStatus' => $status,
]);
