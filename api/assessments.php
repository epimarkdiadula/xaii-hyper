<?php
require __DIR__ . '/config.php';
require_auth();

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->query('SELECT id, patient_id, full_name, age, sex, encounter_at, clinician, classification, risk_score, confidence, triage, input_json, saved_at FROM assessments ORDER BY saved_at DESC');
    $rows = $stmt->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $out[] = [
            'id' => $r['id'],
            'source' => 'user',
            'savedAt' => $r['saved_at'],
            'clinician' => $r['clinician'],
            'classification' => $r['classification'],
            'riskScore' => (float)$r['risk_score'],
            'confidence' => (float)$r['confidence'],
            'triage' => $r['triage'],
            'input' => json_decode($r['input_json'], true),
        ];
    }
    respond(['ok' => true, 'records' => $out]);
}

if ($method === 'POST') {
    $d = json_input();
    $input = isset($d['input']) && is_array($d['input']) ? $d['input'] : null;
    if (!$input) respond(['ok' => false, 'message' => 'Missing input'], 400);

    $id = isset($d['id']) ? $d['id'] : ('REC-' . uniqid());
    $dob = $input['dateOfBirth'] ?? null;
    if ($dob !== null && $dob !== '' && $dob > date('Y-m-d')) {
        respond(['ok' => false, 'message' => 'Date of birth cannot be in the future.'], 400);
    }
    $stmt = $pdo->prepare('INSERT INTO assessments (id, patient_id, full_name, date_of_birth, age, sex, encounter_at, clinician, classification, risk_score, confidence, triage, input_json, saved_at)
        VALUES (:id, :patient_id, :full_name, :date_of_birth, :age, :sex, :encounter_at, :clinician, :classification, :risk_score, :confidence, :triage, :input_json, :saved_at)
        ON DUPLICATE KEY UPDATE input_json=VALUES(input_json), date_of_birth=VALUES(date_of_birth), age=VALUES(age)');
    $stmt->execute([
        ':id' => $id,
        ':patient_id' => $input['patientId'] ?? null,
        ':full_name' => $input['fullName'] ?? null,
        ':date_of_birth' => ($dob === '' ? null : $dob),
        ':age' => $input['age'] ?? null,
        ':sex' => $input['sex'] ?? null,
        ':encounter_at' => $input['encounterAt'] ?? null,
        ':clinician' => $d['clinician'] ?? 'Physician',
        ':classification' => $d['classification'] ?? null,
        ':risk_score' => $d['riskScore'] ?? null,
        ':confidence' => $d['confidence'] ?? null,
        ':triage' => $d['triage'] ?? null,
        ':input_json' => json_encode($input),
        ':saved_at' => date('Y-m-d H:i:s'),
    ]);
    $u = current_user();
    if ($u) log_activity($pdo, $u['id'] ?? null, $u['name'] ?? $u['full_name'] ?? 'User', 'Submitted patient assessment', 'assessment');
    respond(['ok' => true, 'id' => $id]);
}

if ($method === 'DELETE') {
    $d = json_input();
    $id = $d['id'] ?? null;
    if (!$id) respond(['ok' => false, 'message' => 'Missing id'], 400);
    $stmt = $pdo->prepare('DELETE FROM assessments WHERE id = :id');
    $stmt->execute([':id' => $id]);
    respond(['ok' => true]);
}

respond(['ok' => false, 'message' => 'Method not allowed'], 405);
