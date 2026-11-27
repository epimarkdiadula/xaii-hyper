<?php
require __DIR__ . '/config.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok' => false, 'message' => 'Method not allowed'], 405);
$payload = json_input();
$ch = curl_init('http://127.0.0.1:8000/predict');
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
curl_setopt($ch, CURLOPT_TIMEOUT, 15);
$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$err = curl_error($ch);
curl_close($ch);
if ($response === false) {
    respond(['ok' => false, 'message' => 'ML service unavailable: ' . $err], 503);
}
$data = json_decode($response, true);
if ($httpCode >= 400 || !is_array($data)) {
    respond(['ok' => false, 'message' => 'ML service error', 'details' => $response], 502);
}
respond(['ok' => true, 'result' => $data]);
