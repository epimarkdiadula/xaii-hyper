<?php
/**
 * api/final_assessments.php
 * Final clinical assessment - gated by encoded results and a current doctor review.
 *
 * GET  ?referralId=REF-...   final assessment + referral/results snapshot
 * GET  (no id)               all final assessments
 * POST { referralId, clinicalFindings, recommendations, finalDate, ai? }
 */

require __DIR__ . '/config.php';
require __DIR__ . '/diagnostics_lib.php';

function final_new_id() {
    return 'FIN-' . strtoupper(bin2hex(random_bytes(8)));
}

function final_requests($pdo, $referralId) {
    $stmt = $pdo->prepare(
        'SELECT q.id, q.test_code, q.test_name, q.test_category, q.clinical_note, q.status,
                q.result_status, q.requested_at, q.cancel_reason, q.cancelled_by_name, q.cancelled_at,
                t.result_json, t.test_date, t.encoded_by_name, t.attachment_path, t.attachment_name,
                t.updated_at AS result_updated_at
         FROM diagnostic_test_requests q
         LEFT JOIN diagnostic_test_results t ON t.request_id = q.id
         WHERE q.referral_id = :rid
         ORDER BY q.requested_at ASC, q.test_name ASC'
    );
    $stmt->execute([':rid' => $referralId]);
    $out = [];
    foreach ($stmt->fetchAll() as $r) {
        $decoded = null;
        if (!empty($r['result_json'])) {
            $decoded = json_decode($r['result_json'], true);
            if (!is_array($decoded)) $decoded = null;
        }
        $out[] = [
            'id' => $r['id'],
            'testCode' => $r['test_code'],
            'testName' => $r['test_name'],
            'testCategory' => $r['test_category'],
            'clinicalNote' => $r['clinical_note'],
            'status' => $r['status'],
            'resultStatus' => $r['result_status'],
            'requestedAt' => $r['requested_at'],
            'cancelReason' => $r['cancel_reason'],
            'cancelledByName' => $r['cancelled_by_name'],
            'cancelledAt' => $r['cancelled_at'],
            'resultJson' => $decoded,
            'testDate' => $r['test_date'],
            'encodedByName' => $r['encoded_by_name'],
            'attachmentPath' => $r['attachment_path'],
            'attachmentName' => $r['attachment_name'],
            'resultUpdatedAt' => $r['result_updated_at'],
        ];
    }
    return $out;
}

function serialize_final($pdo, $row, $requests = null, $referral = null) {
    $json = null;
    if (!empty($row['final_json'])) {
        $decoded = json_decode($row['final_json'], true);
        if (is_array($decoded)) $json = $decoded;
    }
    $out = [
        'id' => $row['id'],
        'referralId' => $row['referral_id'],
        'assessmentId' => $row['assessment_id'],
        'patientId' => $row['patient_id'],
        'finalJson' => $json,
        'clinicalFindings' => $row['clinical_findings'],
        'recommendations' => $row['recommendations'],
        'reviewedBy' => $row['reviewed_by'],
        'reviewedByName' => $row['reviewed_by_name'],
        'finalDate' => $row['final_date'],
        'createdAt' => $row['created_at'],
        'updatedAt' => $row['updated_at'],
    ];
    if ($requests !== null) $out['requests'] = $requests;
    if ($referral !== null) {
        $out['referral'] = [
            'id' => $referral['id'],
            'patientName' => $referral['patient_name'],
            'dateOfBirth' => $referral['date_of_birth'],
            'age' => $referral['age'] !== null ? (int)$referral['age'] : null,
            'sex' => $referral['sex'],
            'status' => $referral['status'],
            'referralDate' => $referral['referral_date'],
            'snapshot' => !empty($referral['snapshot_json']) ? json_decode($referral['snapshot_json'], true) : null,
            'reviewValid' => referral_review_valid($pdo, $referral['id']),
            'finalValid' => referral_final_valid($pdo, $referral['id']),
        ];
    }
    return $out;
}

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $referralId = trim($_GET['referralId'] ?? '');
    if ($referralId !== '') {
        $stmt = $pdo->prepare('SELECT * FROM final_assessments WHERE referral_id = :rid LIMIT 1');
        $stmt->execute([':rid' => $referralId]);
        $row = $stmt->fetch();
        if (!$row) {
            // Also return the referral context so the page can explain the gate.
            $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
            $stmt->execute([':id' => $referralId]);
            $ref = $stmt->fetch();
            if (!$ref) respond(['ok' => false, 'message' => 'Referral not found.'], 404);
            respond(['ok' => true, 'final' => null, 'requests' => final_requests($pdo, $referralId)]);
        }
        $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
        $stmt->execute([':id' => $referralId]);
        $ref = $stmt->fetch();
        $requests = final_requests($pdo, $referralId);
        respond([
            'ok' => true,
            'final' => serialize_final($pdo, $row, $requests, $ref),
        ]);
    }

    $stmt = $pdo->query('SELECT * FROM final_assessments ORDER BY final_date DESC');
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = serialize_final($pdo, $row);
    }
    respond(['ok' => true, 'finals' => $out]);
}

if ($method !== 'POST') respond(['ok' => false, 'message' => 'Method not allowed'], 405);

$u = require_any_role(['Physician', 'Administrator']);
$d = json_input();
$referralId = trim($d['referralId'] ?? '');
if ($referralId === '') respond(['ok' => false, 'message' => 'Missing referral id.'], 400);

$stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
$stmt->execute([':id' => $referralId]);
$ref = $stmt->fetch();
if (!$ref) respond(['ok' => false, 'message' => 'Referral not found.'], 404);
if (empty($ref['authorized_at'])) respond(['ok' => false, 'message' => 'The referral must be authorized before final assessment.'], 409);

$requests = final_requests($pdo, $referralId);
if (!$requests) respond(['ok' => false, 'message' => 'No diagnostic tests are attached to this referral.'], 409);
$pending = array_filter($requests, function ($q) {
    return !in_array($q['status'], ['completed', 'cancelled', 'not_applicable'], true);
});
if ($pending) {
    respond(['ok' => false, 'message' => 'All requested tests must be completed, cancelled, or marked not applicable first.'], 409);
}
if (!referral_review_valid($pdo, $referralId)) {
    respond(['ok' => false, 'message' => 'A current doctor review of the encoded results is required before the final assessment.'], 409);
}

$findings = trim((string)($d['clinicalFindings'] ?? ''));
$recommendations = trim((string)($d['recommendations'] ?? ''));
if (mb_strlen($findings) < 10) {
    respond(['ok' => false, 'message' => 'Enter the updated clinical findings (at least 10 characters).'], 400);
}
if (mb_strlen($recommendations) < 10) {
    respond(['ok' => false, 'message' => 'Enter the clinical recommendations (at least 10 characters).'], 400);
}
$findings = mb_substr($findings, 0, 8000);
$recommendations = mb_substr($recommendations, 0, 8000);

$finalDate = to_mysql_datetime($d['finalDate'] ?? null);
if (substr($finalDate, 0, 10) > date('Y-m-d')) {
    respond(['ok' => false, 'message' => 'The final assessment date cannot be in the future.'], 400);
}

$snapshot = [];
if (!empty($ref['snapshot_json'])) {
    $decoded = json_decode($ref['snapshot_json'], true);
    if (is_array($decoded)) $snapshot = $decoded;
}

/* The AI wording is optional documentation aid; the model was already run on
   the initial assessment. Keep only supplied, plain strings. */
$ai = [];
if (isset($d['ai']) && is_array($d['ai'])) {
    foreach (['explanation', 'preliminaryLabel', 'xaiSummary'] as $key) {
        if (isset($d['ai'][$key]) && is_scalar($d['ai'][$key])) {
            $ai[$key] = mb_substr(trim((string)$d['ai'][$key]), 0, 3000);
        }
    }
    if (isset($d['ai']['topFactors']) && is_array($d['ai']['topFactors'])) {
        $factors = [];
        foreach (array_slice($d['ai']['topFactors'], 0, 8) as $f) {
            if (!is_array($f)) continue;
            $factors[] = [
                'label' => mb_substr(trim((string)($f['label'] ?? '')), 0, 120),
                'effect' => mb_substr(trim((string)($f['effect'] ?? '')), 0, 40),
                'strength' => mb_substr(trim((string)($f['strength'] ?? '')), 0, 20),
            ];
        }
        if ($factors) $ai['topFactors'] = $factors;
    }
}

$resultsSummary = [];
foreach ($requests as $q) {
    $resultsSummary[] = [
        'testName' => $q['testName'],
        'testCategory' => $q['testCategory'],
        'status' => $q['status'],
        'resultStatus' => $q['resultStatus'],
        'testDate' => $q['testDate'],
        'encodedByName' => $q['encodedByName'],
        'resultJson' => $q['resultJson'],
        'cancelReason' => $q['cancelReason'],
        'attachmentName' => $q['attachmentName'],
    ];
}

$finalJson = [
    'patient' => [
        'patientId' => $ref['patient_id'],
        'fullName' => $ref['patient_name'],
        'dateOfBirth' => $ref['date_of_birth'],
        'age' => $ref['age'] !== null ? (int)$ref['age'] : null,
        'sex' => $ref['sex'],
        'initialVisit' => $ref['encounter_at'],
    ],
    'initialAssessment' => $snapshot,
    'preliminaryAI' => [
        'label' => 'Initial AI prediction - preliminary',
        'classification' => $snapshot['assessment']['classification'] ?? null,
        'riskScore' => $snapshot['assessment']['riskScore'] ?? null,
        'confidence' => $snapshot['assessment']['confidence'] ?? null,
        'triage' => $snapshot['assessment']['triage'] ?? null,
        'note' => 'The initial AI output remains a preliminary decision-support estimate. It was not modified by the diagnostic results. Diagnostic tests do not automatically establish or rule out heart disease.',
    ],
    'xai' => $ai,
    'diagnosticResults' => $resultsSummary,
    'clinicalFindings' => $findings,
    'recommendations' => $recommendations,
    'reviewedBy' => [
        'id' => $u['id'] ?? null,
        'name' => user_display_name($u),
        'date' => $finalDate,
    ],
    'generatedAt' => date('Y-m-d H:i:s'),
];

$now = date('Y-m-d H:i:s');
$stmt = $pdo->prepare('SELECT * FROM final_assessments WHERE referral_id = :rid LIMIT 1');
$stmt->execute([':rid' => $referralId]);
$existing = $stmt->fetch();

try {
    if ($existing) {
        $stmt = $pdo->prepare(
            'UPDATE final_assessments
             SET final_json = :json, clinical_findings = :findings, recommendations = :recs,
                 reviewed_by = :by, reviewed_by_name = :byname, final_date = :date, updated_at = :updated,
                 invalidated_at = NULL, invalidated_reason = NULL
             WHERE id = :id'
        );
        $stmt->execute([
            ':json' => json_encode($finalJson, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ':findings' => $findings,
            ':recs' => $recommendations,
            ':by' => $u['id'] ?? null,
            ':byname' => user_display_name($u),
            ':date' => $finalDate,
            ':updated' => $now,
            ':id' => $existing['id'],
        ]);
        $finalId = $existing['id'];
        $action = 'updated';
    } else {
        $finalId = final_new_id();
        $stmt = $pdo->prepare(
            'INSERT INTO final_assessments
             (id, referral_id, assessment_id, patient_id, final_json, clinical_findings,
              recommendations, reviewed_by, reviewed_by_name, final_date, created_at, updated_at)
             VALUES
             (:id, :rid, :aid, :pid, :json, :findings, :recs, :by, :byname, :date, :created, :updated)'
        );
        $stmt->execute([
            ':id' => $finalId,
            ':rid' => $referralId,
            ':aid' => $ref['assessment_id'],
            ':pid' => $ref['patient_id'],
            ':json' => json_encode($finalJson, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ':findings' => $findings,
            ':recs' => $recommendations,
            ':by' => $u['id'] ?? null,
            ':byname' => user_display_name($u),
            ':date' => $finalDate,
            ':created' => $now,
            ':updated' => $now,
        ]);
        $action = 'created';
    }
} catch (Exception $e) {
    respond(['ok' => false, 'message' => 'Could not save the final assessment: ' . $e->getMessage()], 500);
}

recompute_referral_status($pdo, $referralId);
log_activity(
    $pdo,
    $u['id'] ?? null,
    user_display_name($u),
    ($action === 'created' ? 'Completed' : 'Updated') . ' final clinical assessment for ' . ($ref['patient_name'] ?: $ref['patient_id']),
    'diagnostics'
);

$stmt = $pdo->prepare('SELECT * FROM final_assessments WHERE id = :id');
$stmt->execute([':id' => $finalId]);
$row = $stmt->fetch();

// Re-read the referral so the response reflects the recomputed status.
$stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
$stmt->execute([':id' => $referralId]);
$refFresh = $stmt->fetch();

respond([
    'ok' => true,
    'final' => serialize_final($pdo, $row, final_requests($pdo, $referralId), $refFresh),
]);
