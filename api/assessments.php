<?php
require __DIR__ . '/config.php';
require_auth();

$method = $_SERVER['REQUEST_METHOD'];

/* ---------- input sanitisation helpers ---------- */
function assessment_text($value, $max = 255)
{
    if (!is_scalar($value)) return '';
    $value = preg_replace('#<(script|style)\b[^>]*>.*?</\1>#is', '', (string) $value);
    $value = strip_tags($value);
    $value = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $value);
    $value = trim(preg_replace('/[ \t]+/', ' ', $value));
    if (function_exists('mb_substr')) return mb_substr($value, 0, $max);
    return substr($value, 0, $max);
}

function assessment_bool($value)
{
    return $value === true || $value === 1 || $value === '1' || $value === 'true' || $value === 'on';
}

function assessment_number($value)
{
    if ($value === null || $value === '' || is_bool($value) || !is_numeric($value)) return null;
    $n = (float) $value;
    if (!is_finite($n)) return null;
    return floor($n) == $n ? (int) $n : round($n, 2);
}

function assessment_sanitize_input(array $input)
{
    $symptomKeys = [
        'severeHeadache', 'chestPain', 'shortnessOfBreath', 'blurredVision', 'confusion',
        'seizure', 'focalWeakness', 'slurredSpeech', 'dizziness', 'nausea', 'palpitations',
    ];
    $historyKeys = [
        'priorHypertension', 'diabetes', 'ckd', 'previousStroke', 'heartDisease', 'heartFailure',
        'highCholesterol', 'smoking', 'highSodium', 'sedentary', 'obesity', 'alcohol', 'familyHistory',
        'onAntihypertensives', 'medicationNonAdherence', 'bpIncreasingMeds',
    ];
    $detailSchema = [
        'onAntihypertensives' => ['medicationName' => 120, 'dosage' => 80, 'frequency' => 80, 'adherence' => 160],
        'familyHistory' => ['familyMember' => 100, 'conditionType' => 120],
        'smoking' => ['smokingFrequency' => 100, 'yearsSmoking' => 40],
        'alcohol' => ['alcoholFrequency' => 100],
        'previousStroke' => ['strokeDate' => 80, 'strokeNotes' => 300],
    ];

    $clean = [
        'patientId' => assessment_text($input['patientId'] ?? '', 64),
        'fullName' => assessment_text($input['fullName'] ?? '', 160),
        'dateOfBirth' => assessment_text($input['dateOfBirth'] ?? '', 10),
        'age' => assessment_number($input['age'] ?? null),
        'sex' => assessment_text($input['sex'] ?? '', 16),
        'encounterAt' => assessment_text($input['encounterAt'] ?? '', 40),
    ];
    if (!in_array($clean['sex'], ['Male', 'Female'], true)) $clean['sex'] = 'Female';

    foreach ([
        'initialSystolic', 'initialDiastolic', 'systolic', 'diastolic', 'heartRate',
        'respiratoryRate', 'spo2', 'temperature',
    ] as $key) {
        $clean[$key] = assessment_number($input[$key] ?? null);
    }

    $clean['symptoms'] = [];
    $rawSymptoms = isset($input['symptoms']) && is_array($input['symptoms']) ? $input['symptoms'] : [];
    foreach ($symptomKeys as $key) {
        $clean['symptoms'][$key] = assessment_bool($rawSymptoms[$key] ?? false);
    }

    $clean['history'] = [];
    $rawHistory = isset($input['history']) && is_array($input['history']) ? $input['history'] : [];
    foreach ($historyKeys as $key) {
        $clean['history'][$key] = assessment_bool($rawHistory[$key] ?? false);
    }

    $clean['historyDetails'] = [];
    $rawDetails = isset($input['historyDetails']) && is_array($input['historyDetails']) ? $input['historyDetails'] : [];
    foreach ($detailSchema as $parent => $fields) {
        $src = isset($rawDetails[$parent]) && is_array($rawDetails[$parent]) ? $rawDetails[$parent] : [];
        $row = [];
        foreach ($fields as $field => $max) {
            // Optional detail values are only stored while the parent item is selected.
            $row[$field] = $clean['history'][$parent] ? assessment_text($src[$field] ?? '', $max) : '';
        }
        $clean['historyDetails'][$parent] = $row;
    }

    $clean['labs'] = [];
    $rawLabs = isset($input['labs']) && is_array($input['labs']) ? $input['labs'] : [];
    foreach (['creatinine', 'glucose', 'cholesterol', 'egfr', 'potassium', 'sodium', 'acr'] as $key) {
        $clean['labs'][$key] = assessment_number($rawLabs[$key] ?? null);
    }

    return $clean;
}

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

    $rawDob = isset($input['dateOfBirth']) && is_scalar($input['dateOfBirth']) ? trim((string)$input['dateOfBirth']) : '';
    if ($rawDob !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $rawDob)) {
        respond(['ok' => false, 'message' => 'Invalid date of birth format.'], 400);
    }
    if ($rawDob !== '' && $rawDob > date('Y-m-d')) {
        respond(['ok' => false, 'message' => 'Date of birth cannot be in the future.'], 400);
    }

    $input = assessment_sanitize_input($input);
    $dob = $input['dateOfBirth'];

    $id = isset($d['id']) && is_scalar($d['id']) ? assessment_text($d['id'], 120) : '';
    if ($id === '') $id = 'REC-' . uniqid();
    $clinician = assessment_text($d['clinician'] ?? 'Physician', 80);
    if ($clinician === '') $clinician = 'Physician';
    $classification = assessment_text($d['classification'] ?? '', 80);
    $triage = assessment_text($d['triage'] ?? '', 40);
    $riskScore = assessment_number($d['riskScore'] ?? null);
    $confidence = assessment_number($d['confidence'] ?? null);

    $stmt = $pdo->prepare('INSERT INTO assessments (id, patient_id, full_name, date_of_birth, age, sex, encounter_at, clinician, classification, risk_score, confidence, triage, input_json, saved_at)
        VALUES (:id, :patient_id, :full_name, :date_of_birth, :age, :sex, :encounter_at, :clinician, :classification, :risk_score, :confidence, :triage, :input_json, :saved_at)
        ON DUPLICATE KEY UPDATE patient_id=VALUES(patient_id), full_name=VALUES(full_name), input_json=VALUES(input_json), date_of_birth=VALUES(date_of_birth), age=VALUES(age), sex=VALUES(sex), encounter_at=VALUES(encounter_at), clinician=VALUES(clinician), classification=VALUES(classification), risk_score=VALUES(risk_score), confidence=VALUES(confidence), triage=VALUES(triage)');
    $stmt->execute([
        ':id' => $id,
        ':patient_id' => $input['patientId'],
        ':full_name' => $input['fullName'],
        ':date_of_birth' => ($dob === '' ? null : $dob),
        ':age' => $input['age'],
        ':sex' => $input['sex'],
        ':encounter_at' => $input['encounterAt'],
        ':clinician' => $clinician,
        ':classification' => ($classification === '' ? null : $classification),
        ':risk_score' => $riskScore,
        ':confidence' => $confidence,
        ':triage' => ($triage === '' ? null : $triage),
        ':input_json' => json_encode($input, JSON_UNESCAPED_UNICODE),
        ':saved_at' => date('Y-m-d H:i:s'),
    ]);
    $u = current_user();
    if ($u) log_activity($pdo, $u['id'] ?? null, user_display_name($u), 'Submitted patient assessment', 'assessment');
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
