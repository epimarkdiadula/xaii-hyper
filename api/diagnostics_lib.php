<?php
/**
 * api/diagnostics_lib.php
 * Shared workflow helpers for diagnostics, follow-up results and final review.
 * No output, no authentication - included by the API endpoints.
 */

/**
 * A doctor review only covers the results that existed when it was signed.
 * When a result is edited, added, or cancelled afterwards the review row is
 * explicitly invalidated, which is deterministic even within the same second.
 */
function referral_review_valid($pdo, $referralId) {
    $stmt = $pdo->prepare(
        'SELECT reviewed_at, invalidated_at FROM diagnostic_reviews
         WHERE referral_id = :rid ORDER BY reviewed_at DESC LIMIT 1'
    );
    $stmt->execute([':rid' => $referralId]);
    $review = $stmt->fetch();
    if (!$review) return false;
    return empty($review['invalidated_at']);
}

/**
 * A final assessment is current only while it has not been invalidated by a
 * later result change. Signing a new review does not refresh the final record.
 */
function referral_final_valid($pdo, $referralId) {
    $stmt = $pdo->prepare('SELECT invalidated_at FROM final_assessments WHERE referral_id = :rid LIMIT 1');
    $stmt->execute([':rid' => $referralId]);
    $final = $stmt->fetch();
    if (!$final) return false;
    return empty($final['invalidated_at']);
}

/**
 * Flag any signed review and final assessment as invalid after the diagnostic
 * results change. The historical rows are kept so the audit trail is intact;
 * the workflow status drops back to "Awaiting Doctor Review".
 */
function invalidate_workflow_after_result_change($pdo, $referralId, $reason) {
    $now = date('Y-m-d H:i:s');
    $reason = mb_substr(trim((string)$reason), 0, 255);

    $stmt = $pdo->prepare(
        'UPDATE diagnostic_reviews
         SET invalidated_at = :at, invalidated_reason = :reason
         WHERE referral_id = :rid AND invalidated_at IS NULL'
    );
    $stmt->execute([':at' => $now, ':reason' => $reason, ':rid' => $referralId]);

    $stmt = $pdo->prepare(
        'UPDATE final_assessments
         SET invalidated_at = :at, invalidated_reason = :reason, updated_at = :updated
         WHERE referral_id = :rid AND invalidated_at IS NULL'
    );
    $stmt->execute([':at' => $now, ':reason' => $reason, ':updated' => $now, ':rid' => $referralId]);
}

/**
 * Derive and persist the follow-up status from the request states.
 *   no progress                         -> Awaiting Diagnostic Tests
 *   some tests done                     -> Partially Completed
 *   every test completed/cancelled/NA   -> Awaiting Doctor Review
 *   current doctor review signed        -> Results Complete
 *   current review + current final      -> Assessment Completed
 */
function recompute_referral_status($pdo, $referralId) {
    $stmt = $pdo->prepare('SELECT status FROM diagnostic_test_requests WHERE referral_id = :rid');
    $stmt->execute([':rid' => $referralId]);
    $statuses = array_column($stmt->fetchAll(), 'status');
    $total = count($statuses);
    $done = 0;
    $any = 0;
    foreach ($statuses as $s) {
        if (in_array($s, ['completed', 'cancelled', 'not_applicable'], true)) $done++;
        if ($s !== 'pending') $any++;
    }

    $hasReview = referral_review_valid($pdo, $referralId);
    $hasFinal = referral_final_valid($pdo, $referralId);

    if ($hasFinal && $hasReview) $status = 'Assessment Completed';
    elseif ($hasReview) $status = 'Results Complete';
    elseif ($total > 0 && $done === $total) $status = 'Awaiting Doctor Review';
    elseif ($any > 0) $status = 'Partially Completed';
    else $status = 'Awaiting Diagnostic Tests';

    $stmt = $pdo->prepare('UPDATE diagnostic_referrals SET status = :s, updated_at = :u WHERE id = :id');
    $stmt->execute([':s' => $status, ':u' => date('Y-m-d H:i:s'), ':id' => $referralId]);
    return $status;
}
