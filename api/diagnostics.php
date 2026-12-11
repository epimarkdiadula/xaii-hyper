<?php
/**
 * api/diagnostics.php
 * ---------------------------------------------------------------------------
 * Diagnostic Test Referrals + Follow-up Checkups + Final Assessment gate.
 *
 * GET
 *   (default)          all referrals with requests, results, review, final
 *   ?view=detail&id=   one referral with full detail and follow-up visits
 *   ?view=assessments  saved assessments and whether a referral exists
 *
 * POST { action }
 *   create        create a referral and its requested tests
 *   authorize     physician authorises / signs the referral
 *   cancel-test   mark a test cancelled or not applicable (reason required)
 *   review        physician review of all encoded results
 *   add-visit     record an additional follow-up visit
 * ---------------------------------------------------------------------------
 */

require __DIR__ . '/config.php';
require __DIR__ . '/diagnostics_lib.php';
$u = require_auth();
$method = $_SERVER['REQUEST_METHOD'];

/* ----------------------------- test catalogue ----------------------------- */
function diagnostic_catalog() {
    return [
        'ecg' => ['name' => '12-Lead Electrocardiogram (ECG/EKG)', 'category' => 'Cardiac Tests'],
        'echo' => ['name' => 'Echocardiogram', 'category' => 'Cardiac Tests'],
        'stress' => ['name' => 'Exercise Stress Test', 'category' => 'Cardiac Tests'],
        'holter' => ['name' => 'Holter Monitoring', 'category' => 'Cardiac Tests'],
        'cbc' => ['name' => 'Complete Blood Count (CBC)', 'category' => 'Laboratory Tests'],
        'lipid' => ['name' => 'Lipid Profile', 'category' => 'Laboratory Tests'],
        'fbg' => ['name' => 'Fasting Blood Glucose', 'category' => 'Laboratory Tests'],
        'hba1c' => ['name' => 'HbA1c', 'category' => 'Laboratory Tests'],
        'creatinine' => ['name' => 'Serum Creatinine', 'category' => 'Laboratory Tests'],
        'bun' => ['name' => 'Blood Urea Nitrogen (BUN)', 'category' => 'Laboratory Tests'],
        'electrolytes' => ['name' => 'Electrolytes (Sodium and Potassium)', 'category' => 'Laboratory Tests'],
        'troponin' => ['name' => 'Cardiac Troponin (when clinically indicated)', 'category' => 'Laboratory Tests'],
        'cxr' => ['name' => 'Chest X-ray', 'category' => 'Imaging and Other Examinations'],
        'ct_angio' => ['name' => 'CT Coronary Angiography (when indicated)', 'category' => 'Imaging and Other Examinations'],
        'other' => ['name' => 'Other Physician-Requested Examination', 'category' => 'Imaging and Other Examinations'],
    ];
}

function new_id($prefix) {
    return $prefix . '-' . strtoupper(bin2hex(random_bytes(8)));
}

function map_result_row($r) {
    if (empty($r['result_id'])) return null;
    $json = null;
    if (!empty($r['result_json'])) {
        $decoded = json_decode($r['result_json'], true);
        $json = is_array($decoded) ? $decoded : null;
    }
    return [
        'id' => $r['result_id'],
        'resultJson' => $json,
        'testDate' => $r['test_date'],
        'encodedBy' => $r['encoded_by'],
        'encodedByName' => $r['encoded_by_name'],
        'attachmentPath' => $r['attachment_path'],
        'attachmentName' => $r['attachment_name'],
        'createdAt' => $r['result_created_at'],
        'updatedAt' => $r['result_updated_at'],
    ];
}

function get_requests($pdo, $referralId) {
    $stmt = $pdo->prepare(
        'SELECT q.*,
                t.id AS result_id, t.result_json, t.test_date, t.encoded_by, t.encoded_by_name,
                t.attachment_path, t.attachment_name, t.created_at AS result_created_at,
                t.updated_at AS result_updated_at
         FROM diagnostic_test_requests q
         LEFT JOIN diagnostic_test_results t ON t.request_id = q.id
         WHERE q.referral_id = :rid
         ORDER BY q.requested_at ASC, q.test_name ASC'
    );
    $stmt->execute([':rid' => $referralId]);
    $rows = $stmt->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $out[] = [
            'id' => $r['id'],
            'referralId' => $r['referral_id'],
            'testCode' => $r['test_code'],
            'testName' => $r['test_name'],
            'testCategory' => $r['test_category'],
            'clinicalNote' => $r['clinical_note'],
            'status' => $r['status'],
            'resultStatus' => $r['result_status'],
            'requestedAt' => $r['requested_at'],
            'cancelReason' => $r['cancel_reason'],
            'cancelledBy' => $r['cancelled_by'],
            'cancelledByName' => $r['cancelled_by_name'],
            'cancelledAt' => $r['cancelled_at'],
            'result' => map_result_row($r),
        ];
    }
    return $out;
}

function get_review($pdo, $referralId) {
    $stmt = $pdo->prepare(
        'SELECT id, reviewed_by, reviewed_by_name, review_note, reviewed_at, invalidated_at, invalidated_reason
         FROM diagnostic_reviews WHERE referral_id = :rid ORDER BY reviewed_at DESC LIMIT 1'
    );
    $stmt->execute([':rid' => $referralId]);
    $r = $stmt->fetch();
    if (!$r) return null;
    return [
        'id' => $r['id'],
        'reviewedBy' => $r['reviewed_by'],
        'reviewedByName' => $r['reviewed_by_name'],
        'reviewNote' => $r['review_note'],
        'reviewedAt' => $r['reviewed_at'],
        'invalidatedAt' => $r['invalidated_at'],
        'invalidatedReason' => $r['invalidated_reason'],
    ];
}

function get_final_summary($pdo, $referralId) {
    $stmt = $pdo->prepare(
        'SELECT id, final_date, reviewed_by_name, created_at
         FROM final_assessments WHERE referral_id = :rid LIMIT 1'
    );
    $stmt->execute([':rid' => $referralId]);
    $r = $stmt->fetch();
    if (!$r) return null;
    return [
        'id' => $r['id'],
        'finalDate' => $r['final_date'],
        'reviewedByName' => $r['reviewed_by_name'],
        'createdAt' => $r['created_at'],
    ];
}

function get_visits($pdo, $referralId) {
    $stmt = $pdo->prepare(
        'SELECT id, visit_date, notes, doctor_name, created_at
         FROM follow_up_visits WHERE referral_id = :rid ORDER BY visit_date DESC'
    );
    $stmt->execute([':rid' => $referralId]);
    $out = [];
    foreach ($stmt->fetchAll() as $r) {
        $out[] = [
            'id' => $r['id'],
            'visitDate' => $r['visit_date'],
            'notes' => $r['notes'],
            'doctorName' => $r['doctor_name'],
            'createdAt' => $r['created_at'],
        ];
    }
    return $out;
}

function referral_counts($requests) {
    $total = count($requests);
    $completed = 0;
    $pending = 0;
    foreach ($requests as $q) {
        $done = in_array($q['status'], ['completed', 'cancelled', 'not_applicable'], true);
        if ($done) $completed++;
        else $pending++;
    }
    return [
        'requested' => $total,
        'completed' => $completed,
        'pending' => $pending,
        'percent' => $total ? (int)round(($completed / $total) * 100) : 0,
    ];
}

function serialize_referral($pdo, $row, $detail = false) {
    $requests = get_requests($pdo, $row['id']);
    $counts = referral_counts($requests);
    $review = get_review($pdo, $row['id']);
    $final = get_final_summary($pdo, $row['id']);
    $snapshot = null;
    if (!empty($row['snapshot_json'])) {
        $decoded = json_decode($row['snapshot_json'], true);
        $snapshot = is_array($decoded) ? $decoded : null;
    }
    $out = [
        'id' => $row['id'],
        'assessmentId' => $row['assessment_id'],
        'patientId' => $row['patient_id'],
        'patientName' => $row['patient_name'],
        'dateOfBirth' => $row['date_of_birth'],
        'age' => $row['age'] !== null ? (int)$row['age'] : null,
        'sex' => $row['sex'],
        'encounterAt' => $row['encounter_at'],
        'referralDate' => $row['referral_date'],
        'referringDoctor' => $row['referring_doctor'],
        'reason' => $row['reason'],
        'status' => $row['status'],
        'authorizedBy' => $row['authorized_by'],
        'authorizedByName' => $row['authorized_by_name'],
        'authorizedAt' => $row['authorized_at'],
        'createdByName' => $row['created_by_name'],
        'createdAt' => $row['created_at'],
        'updatedAt' => $row['updated_at'],
        'counts' => $counts,
        'requests' => $requests,
        'review' => $review,
        'reviewValid' => $review ? referral_review_valid($pdo, $row['id']) : false,
        'final' => $final,
        'finalValid' => $final ? referral_final_valid($pdo, $row['id']) : false,
        'finalStale' => $final ? !referral_final_valid($pdo, $row['id']) : false,
        'snapshot' => $snapshot,
    ];
    if ($detail) $out['visits'] = get_visits($pdo, $row['id']);
    return $out;
}

/* --------------------------------- GET ---------------------------------- */
if ($method === 'GET') {
    $view = $_GET['view'] ?? 'list';

    if ($view === 'assessments') {
        $stmt = $pdo->query(
            'SELECT a.id, a.patient_id, a.full_name, a.date_of_birth, a.age, a.sex, a.encounter_at,
                    a.clinician, a.classification, a.risk_score, a.confidence, a.triage,
                    a.input_json, a.saved_at, r.id AS referral_id, r.status AS referral_status
             FROM assessments a
             LEFT JOIN diagnostic_referrals r ON r.assessment_id = a.id
             ORDER BY a.saved_at DESC'
        );
        $out = [];
        foreach ($stmt->fetchAll() as $r) {
            $out[] = [
                'id' => $r['id'],
                'patientId' => $r['patient_id'],
                'fullName' => $r['full_name'],
                'dateOfBirth' => $r['date_of_birth'],
                'age' => $r['age'],
                'sex' => $r['sex'],
                'encounterAt' => $r['encounter_at'],
                'clinician' => $r['clinician'],
                'classification' => $r['classification'],
                'riskScore' => (float)$r['risk_score'],
                'confidence' => (float)$r['confidence'],
                'triage' => $r['triage'],
                'input' => json_decode($r['input_json'], true),
                'savedAt' => $r['saved_at'],
                'referralId' => $r['referral_id'],
                'referralStatus' => $r['referral_status'],
            ];
        }
        respond(['ok' => true, 'assessments' => $out]);
    }

    if ($view === 'detail' || $view === 'referral') {
        $id = trim($_GET['id'] ?? '');
        if ($id === '') respond(['ok' => false, 'message' => 'Missing referral id.'], 400);
        $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        if (!$row) respond(['ok' => false, 'message' => 'Referral not found.'], 404);
        respond(['ok' => true, 'referral' => serialize_referral($pdo, $row, true)]);
    }

    $stmt = $pdo->query('SELECT * FROM diagnostic_referrals ORDER BY referral_date DESC');
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = serialize_referral($pdo, $row, false);
    }
    respond(['ok' => true, 'referrals' => $out]);
}

/* --------------------------------- POST --------------------------------- */
if ($method !== 'POST') respond(['ok' => false, 'message' => 'Method not allowed'], 405);

$d = json_input();
$action = trim($d['action'] ?? '');

if ($action === 'create') {
    $assessmentId = trim($d['assessmentId'] ?? '');
    if ($assessmentId === '') respond(['ok' => false, 'message' => 'Select an initial assessment.'], 400);

    $stmt = $pdo->prepare('SELECT * FROM assessments WHERE id = :id');
    $stmt->execute([':id' => $assessmentId]);
    $assessment = $stmt->fetch();
    if (!$assessment) respond(['ok' => false, 'message' => 'Assessment not found.'], 404);

    $stmt = $pdo->prepare('SELECT id FROM diagnostic_referrals WHERE assessment_id = :id LIMIT 1');
    $stmt->execute([':id' => $assessmentId]);
    if ($existing = $stmt->fetch()) {
        respond(['ok' => false, 'existingId' => $existing['id'], 'message' => 'A referral already exists for this assessment.'], 409);
    }

    $tests = isset($d['tests']) && is_array($d['tests']) ? $d['tests'] : [];
    if (!$tests) respond(['ok' => false, 'message' => 'Select at least one diagnostic test.'], 400);

    $catalog = diagnostic_catalog();
    $cleanTests = [];
    foreach ($tests as $t) {
        $code = trim($t['code'] ?? '');
        if (!isset($catalog[$code])) continue;
        $name = $catalog[$code]['name'];
        if ($code === 'other') {
            $custom = trim($t['name'] ?? '');
            if ($custom !== '') $name = mb_substr($custom, 0, 150);
        }
        $note = trim((string)($t['note'] ?? ''));
        $cleanTests[] = [
            'code' => $code,
            'name' => $name,
            'category' => $catalog[$code]['category'],
            'note' => $note !== '' ? mb_substr($note, 0, 1000) : null,
        ];
    }
    if (!$cleanTests) respond(['ok' => false, 'message' => 'Select at least one valid diagnostic test.'], 400);

    $reason = trim((string)($d['reason'] ?? ''));
    if ($reason === '') respond(['ok' => false, 'message' => 'Enter the reason for referral.'], 400);
    $reason = mb_substr($reason, 0, 4000);

    $referralDate = to_mysql_datetime($d['referralDate'] ?? null);
    $doctor = trim((string)($d['referringDoctor'] ?? ''));
    if ($doctor === '') $doctor = user_display_name($u);
    $doctor = mb_substr($doctor, 0, 120);

    $snapshot = [
        'assessment' => [
            'id' => $assessment['id'],
            'patientId' => $assessment['patient_id'],
            'fullName' => $assessment['full_name'],
            'dateOfBirth' => $assessment['date_of_birth'],
            'age' => $assessment['age'] !== null ? (int)$assessment['age'] : null,
            'sex' => $assessment['sex'],
            'encounterAt' => $assessment['encounter_at'],
            'clinician' => $assessment['clinician'],
            'classification' => $assessment['classification'],
            'riskScore' => (float)$assessment['risk_score'],
            'confidence' => (float)$assessment['confidence'],
            'triage' => $assessment['triage'],
        ],
        'input' => json_decode($assessment['input_json'], true),
        'reason' => $reason,
        'referringDoctor' => $doctor,
    ];

    $referralId = new_id('REF');
    $now = date('Y-m-d H:i:s');

    try {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare(
            'INSERT INTO diagnostic_referrals
             (id, assessment_id, patient_id, patient_name, date_of_birth, age, sex, encounter_at,
              referral_date, referring_doctor, reason, snapshot_json, status, created_by,
              created_by_name, created_at, updated_at)
             VALUES
             (:id, :aid, :pid, :pname, :dob, :age, :sex, :enc,
              :rdate, :doctor, :reason, :snapshot, :status, :cby,
              :cbyname, :created, :updated)'
        );
        $stmt->execute([
            ':id' => $referralId,
            ':aid' => $assessmentId,
            ':pid' => $assessment['patient_id'],
            ':pname' => $assessment['full_name'],
            ':dob' => $assessment['date_of_birth'] ?: null,
            ':age' => $assessment['age'],
            ':sex' => $assessment['sex'],
            ':enc' => $assessment['encounter_at'],
            ':rdate' => $referralDate,
            ':doctor' => $doctor,
            ':reason' => $reason,
            ':snapshot' => json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            ':status' => 'Awaiting Diagnostic Tests',
            ':cby' => $u['id'] ?? null,
            ':cbyname' => user_display_name($u),
            ':created' => $now,
            ':updated' => $now,
        ]);

        $insReq = $pdo->prepare(
            'INSERT INTO diagnostic_test_requests
             (id, referral_id, test_code, test_name, test_category, clinical_note, status,
              result_status, requested_at)
             VALUES (:id, :rid, :code, :name, :cat, :note, :status, :rstatus, :req)'
        );
        foreach ($cleanTests as $t) {
            $insReq->execute([
                ':id' => new_id('REQ'),
                ':rid' => $referralId,
                ':code' => $t['code'],
                ':name' => $t['name'],
                ':cat' => $t['category'],
                ':note' => $t['note'],
                ':status' => 'pending',
                ':rstatus' => 'pending',
                ':req' => $now,
            ]);
        }
        $pdo->commit();
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        respond(['ok' => false, 'message' => 'Could not save the referral: ' . $e->getMessage()], 500);
    }

    log_activity($pdo, $u['id'] ?? null, user_display_name($u), 'Created diagnostic test referral for ' . ($assessment['full_name'] ?: $assessment['patient_id']), 'diagnostics');

    $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
    $stmt->execute([':id' => $referralId]);
    respond(['ok' => true, 'referral' => serialize_referral($pdo, $stmt->fetch(), true)]);
}

/* --------------------------- shared referral load --------------------------- */
function load_referral_or_fail($pdo, $referralId) {
    if (!$referralId) respond(['ok' => false, 'message' => 'Missing referral id.'], 400);
    $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
    $stmt->execute([':id' => $referralId]);
    $row = $stmt->fetch();
    if (!$row) respond(['ok' => false, 'message' => 'Referral not found.'], 404);
    return $row;
}

if ($action === 'authorize') {
    $approver = require_any_role(['Physician', 'Administrator']);
    $row = load_referral_or_fail($pdo, trim($d['referralId'] ?? ''));
    if (!empty($row['authorized_at'])) {
        respond(['ok' => true, 'message' => 'Referral is already authorized.', 'referral' => serialize_referral($pdo, $row, true)]);
    }
    $signature = trim((string)($d['signature'] ?? ''));
    if ($signature === '') $signature = user_display_name($approver);
    $now = date('Y-m-d H:i:s');
    $stmt = $pdo->prepare(
        'UPDATE diagnostic_referrals
         SET authorized_by = :by, authorized_by_name = :byname, authorized_at = :at,
             referring_doctor = :doctor, updated_at = :updated
         WHERE id = :id'
    );
    $stmt->execute([
        ':by' => $approver['id'] ?? null,
        ':byname' => user_display_name($approver),
        ':at' => $now,
        ':doctor' => mb_substr($signature, 0, 120),
        ':updated' => $now,
        ':id' => $row['id'],
    ]);
    log_activity($pdo, $approver['id'] ?? null, user_display_name($approver), 'Authorized diagnostic referral ' . $row['id'], 'diagnostics');
    $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
    $stmt->execute([':id' => $row['id']]);
    respond(['ok' => true, 'referral' => serialize_referral($pdo, $stmt->fetch(), true)]);
}

if ($action === 'cancel-test') {
    $approver = require_any_role(['Physician', 'Administrator']);
    $requestId = trim($d['requestId'] ?? '');
    if ($requestId === '') respond(['ok' => false, 'message' => 'Missing test request id.'], 400);
    $reason = trim((string)($d['reason'] ?? ''));
    if (mb_strlen($reason) < 5) respond(['ok' => false, 'message' => 'Document the reason (at least 5 characters) for cancelling or marking the test not applicable.'], 400);
    $kind = trim($d['kind'] ?? 'cancelled');
    if (!in_array($kind, ['cancelled', 'not_applicable'], true)) $kind = 'cancelled';

    $stmt = $pdo->prepare(
        'SELECT q.*, r.authorized_at, r.id AS referral_pk
         FROM diagnostic_test_requests q
         JOIN diagnostic_referrals r ON r.id = q.referral_id
         WHERE q.id = :id'
    );
    $stmt->execute([':id' => $requestId]);
    $req = $stmt->fetch();
    if (!$req) respond(['ok' => false, 'message' => 'Test request not found.'], 404);
    if ($req['status'] === 'completed' || $req['result_status'] === 'completed') {
        respond(['ok' => false, 'message' => 'A completed result cannot be cancelled. Edit the result instead.'], 409);
    }

    $now = date('Y-m-d H:i:s');
    $stmt = $pdo->prepare(
        'UPDATE diagnostic_test_requests
         SET status = :status, result_status = :rstatus, cancel_reason = :reason,
             cancelled_by = :by, cancelled_by_name = :byname, cancelled_at = :at
         WHERE id = :id'
    );
    $stmt->execute([
        ':status' => $kind,
        ':rstatus' => $kind,
        ':reason' => mb_substr($reason, 0, 2000),
        ':by' => $approver['id'] ?? null,
        ':byname' => user_display_name($approver),
        ':at' => $now,
        ':id' => $requestId,
    ]);

    $audit = $pdo->prepare(
        'INSERT INTO diagnostic_result_audit (id, result_id, request_id, action, changed_by, changed_by_name, old_json, new_json, created_at)
         VALUES (:id, NULL, :req, :action, :by, :byname, :old, :new, :at)'
    );
    $audit->execute([
        ':id' => new_id('AUD'),
        ':req' => $requestId,
        ':action' => $kind,
        ':by' => $approver['id'] ?? null,
        ':byname' => user_display_name($approver),
        ':old' => json_encode(['status' => $req['status'], 'result_status' => $req['result_status']]),
        ':new' => json_encode(['status' => $kind, 'reason' => $reason]),
        ':at' => $now,
    ]);

    invalidate_workflow_after_result_change(
        $pdo,
        $req['referral_id'],
        'A requested test was ' . ($kind === 'cancelled' ? 'cancelled' : 'marked not applicable') . ' after the previous review.'
    );
    recompute_referral_status($pdo, $req['referral_id']);
    log_activity($pdo, $approver['id'] ?? null, user_display_name($approver), 'Marked test ' . $req['test_name'] . ' as ' . str_replace('_', ' ', $kind), 'diagnostics');

    $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
    $stmt->execute([':id' => $req['referral_id']]);
    respond(['ok' => true, 'referral' => serialize_referral($pdo, $stmt->fetch(), true)]);
}

if ($action === 'review') {
    $approver = require_any_role(['Physician', 'Administrator']);
    $row = load_referral_or_fail($pdo, trim($d['referralId'] ?? ''));
    if (empty($row['authorized_at'])) {
        respond(['ok' => false, 'message' => 'Authorize the referral before reviewing results.'], 409);
    }

    $requests = get_requests($pdo, $row['id']);
    if (!$requests) respond(['ok' => false, 'message' => 'No diagnostic tests are attached to this referral.'], 409);
    $pending = array_filter($requests, function ($q) {
        return !in_array($q['status'], ['completed', 'cancelled', 'not_applicable'], true);
    });
    if ($pending) {
        respond(['ok' => false, 'message' => 'All requested tests must be completed, cancelled, or marked not applicable before review.'], 409);
    }

    $note = trim((string)($d['reviewNote'] ?? ''));
    $now = date('Y-m-d H:i:s');
    $stmt = $pdo->prepare('SELECT id FROM diagnostic_reviews WHERE referral_id = :rid LIMIT 1');
    $stmt->execute([':rid' => $row['id']]);
    $existing = $stmt->fetch();
    if ($existing) {
        $stmt = $pdo->prepare(
            'UPDATE diagnostic_reviews
             SET reviewed_by = :by, reviewed_by_name = :byname, review_note = :note, reviewed_at = :at,
                 invalidated_at = NULL, invalidated_reason = NULL
             WHERE id = :id'
        );
        $stmt->execute([
            ':by' => $approver['id'] ?? null,
            ':byname' => user_display_name($approver),
            ':note' => $note !== '' ? mb_substr($note, 0, 4000) : null,
            ':at' => $now,
            ':id' => $existing['id'],
        ]);
    } else {
        $stmt = $pdo->prepare(
            'INSERT INTO diagnostic_reviews (id, referral_id, reviewed_by, reviewed_by_name, review_note, reviewed_at)
             VALUES (:id, :rid, :by, :byname, :note, :at)'
        );
        $stmt->execute([
            ':id' => new_id('REV'),
            ':rid' => $row['id'],
            ':by' => $approver['id'] ?? null,
            ':byname' => user_display_name($approver),
            ':note' => $note !== '' ? mb_substr($note, 0, 4000) : null,
            ':at' => $now,
        ]);
    }

    recompute_referral_status($pdo, $row['id']);
    log_activity($pdo, $approver['id'] ?? null, user_display_name($approver), 'Reviewed diagnostic results for referral ' . $row['id'], 'diagnostics');

    $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
    $stmt->execute([':id' => $row['id']]);
    respond(['ok' => true, 'referral' => serialize_referral($pdo, $stmt->fetch(), true)]);
}

if ($action === 'add-visit') {
    $clinician = require_any_role(['Physician', 'Administrator', 'Nurse']);
    $row = load_referral_or_fail($pdo, trim($d['referralId'] ?? ''));
    $notes = trim((string)($d['notes'] ?? ''));
    if ($notes === '') respond(['ok' => false, 'message' => 'Enter follow-up notes.'], 400);

    $stmt = $pdo->prepare(
        'INSERT INTO follow_up_visits (id, referral_id, visit_date, notes, doctor_name, created_at)
         VALUES (:id, :rid, :date, :notes, :doctor, :created)'
    );
    $stmt->execute([
        ':id' => new_id('VIS'),
        ':rid' => $row['id'],
        ':date' => to_mysql_datetime($d['visitDate'] ?? null),
        ':notes' => mb_substr($notes, 0, 4000),
        ':doctor' => user_display_name($clinician),
        ':created' => date('Y-m-d H:i:s'),
    ]);
    log_activity($pdo, $clinician['id'] ?? null, user_display_name($clinician), 'Recorded follow-up visit for referral ' . $row['id'], 'diagnostics');

    $stmt = $pdo->prepare('SELECT * FROM diagnostic_referrals WHERE id = :id');
    $stmt->execute([':id' => $row['id']]);
    respond(['ok' => true, 'referral' => serialize_referral($pdo, $stmt->fetch(), true)]);
}

respond(['ok' => false, 'message' => 'Unknown action.'], 400);
