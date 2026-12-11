-- =====================================================================
-- OSMun-XAI / MediGuide-XAI
-- Diagnostic Tests, Referrals, Follow-up Checkups, Final Assessment
-- MySQL / MariaDB migration (XAMPP: osmun_htn)
-- Safe to run more than once.
-- =====================================================================

USE osmun_htn;

-- ---------------------------------------------------------------------
-- 1. Patient demographics: store date of birth; age is computed at save
-- ---------------------------------------------------------------------
ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS date_of_birth DATE NULL AFTER full_name;

-- ---------------------------------------------------------------------
-- 2. Diagnostic referral (one per initial assessment encounter)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_referrals (
  id VARCHAR(40) PRIMARY KEY,
  assessment_id VARCHAR(80) NOT NULL,
  patient_id VARCHAR(60) NOT NULL,
  patient_name VARCHAR(120),
  date_of_birth DATE NULL,
  age INT NULL,
  sex VARCHAR(10) NULL,
  encounter_at DATETIME NULL,
  referral_date DATETIME NOT NULL,
  referring_doctor VARCHAR(120),
  reason TEXT,
  snapshot_json LONGTEXT,
  status VARCHAR(40) NOT NULL DEFAULT 'Awaiting Diagnostic Tests',
  authorized_by VARCHAR(40),
  authorized_by_name VARCHAR(120),
  authorized_at DATETIME NULL,
  created_by VARCHAR(40),
  created_by_name VARCHAR(120),
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  KEY idx_ref_patient (patient_id),
  KEY idx_ref_assessment (assessment_id),
  KEY idx_ref_status (status),
  CONSTRAINT fk_ref_assessment FOREIGN KEY (assessment_id)
    REFERENCES assessments(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing installs: add the referral snapshot column if it is missing.
ALTER TABLE diagnostic_referrals
  ADD COLUMN IF NOT EXISTS snapshot_json LONGTEXT NULL AFTER reason;

-- ---------------------------------------------------------------------
-- 3. Requested diagnostic tests
--    status: pending | completed | cancelled | not_applicable
--    result_status: pending | in_progress | completed
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_test_requests (
  id VARCHAR(40) PRIMARY KEY,
  referral_id VARCHAR(40) NOT NULL,
  test_code VARCHAR(60) NOT NULL,
  test_name VARCHAR(160) NOT NULL,
  test_category VARCHAR(60) NOT NULL,
  clinical_note TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  result_status VARCHAR(30) NOT NULL DEFAULT 'pending',
  requested_at DATETIME NOT NULL,
  cancel_reason TEXT,
  cancelled_by VARCHAR(40),
  cancelled_by_name VARCHAR(120),
  cancelled_at DATETIME NULL,
  KEY idx_req_referral (referral_id),
  KEY idx_req_status (status),
  CONSTRAINT fk_req_referral FOREIGN KEY (referral_id)
    REFERENCES diagnostic_referrals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 4. Encoded diagnostic test results (one current result per request)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_test_results (
  id VARCHAR(40) PRIMARY KEY,
  request_id VARCHAR(40) NOT NULL,
  referral_id VARCHAR(40) NOT NULL,
  test_code VARCHAR(60) NOT NULL,
  result_json LONGTEXT,
  test_date DATE NULL,
  encoded_by VARCHAR(40),
  encoded_by_name VARCHAR(120),
  attachment_path VARCHAR(255),
  attachment_name VARCHAR(255),
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uniq_result_request (request_id),
  KEY idx_result_referral (referral_id),
  CONSTRAINT fk_result_request FOREIGN KEY (request_id)
    REFERENCES diagnostic_test_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_result_referral FOREIGN KEY (referral_id)
    REFERENCES diagnostic_referrals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 5. Audit trail for result encoding / edits
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_result_audit (
  id VARCHAR(40) PRIMARY KEY,
  result_id VARCHAR(40),
  request_id VARCHAR(40) NOT NULL,
  action VARCHAR(30) NOT NULL,
  changed_by VARCHAR(40),
  changed_by_name VARCHAR(120),
  old_json LONGTEXT,
  new_json LONGTEXT,
  created_at DATETIME NOT NULL,
  KEY idx_audit_request (request_id),
  KEY idx_audit_result (result_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 6. Doctor review of encoded results
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_reviews (
  id VARCHAR(40) PRIMARY KEY,
  referral_id VARCHAR(40) NOT NULL,
  reviewed_by VARCHAR(40),
  reviewed_by_name VARCHAR(120),
  review_note TEXT,
  reviewed_at DATETIME NOT NULL,
  invalidated_at DATETIME NULL,
  invalidated_reason VARCHAR(255) NULL,
  KEY idx_review_referral (referral_id),
  CONSTRAINT fk_review_referral FOREIGN KEY (referral_id)
    REFERENCES diagnostic_referrals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing installs: explicit invalidation flags.
ALTER TABLE diagnostic_reviews
  ADD COLUMN IF NOT EXISTS invalidated_at DATETIME NULL AFTER reviewed_at,
  ADD COLUMN IF NOT EXISTS invalidated_reason VARCHAR(255) NULL AFTER invalidated_at;

-- ---------------------------------------------------------------------
-- 7. Follow-up visit notes (multiple visits per referral)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS follow_up_visits (
  id VARCHAR(40) PRIMARY KEY,
  referral_id VARCHAR(40) NOT NULL,
  visit_date DATETIME NOT NULL,
  notes TEXT,
  doctor_name VARCHAR(120),
  created_at DATETIME NOT NULL,
  KEY idx_visit_referral (referral_id),
  CONSTRAINT fk_visit_referral FOREIGN KEY (referral_id)
    REFERENCES diagnostic_referrals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 8. Final clinical assessment (created after doctor review)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS final_assessments (
  id VARCHAR(40) PRIMARY KEY,
  referral_id VARCHAR(40) NOT NULL,
  assessment_id VARCHAR(80) NOT NULL,
  patient_id VARCHAR(60) NOT NULL,
  final_json LONGTEXT,
  clinical_findings TEXT,
  recommendations TEXT,
  reviewed_by VARCHAR(40),
  reviewed_by_name VARCHAR(120),
  final_date DATETIME NOT NULL,
  invalidated_at DATETIME NULL,
  invalidated_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uniq_final_referral (referral_id),
  KEY idx_final_patient (patient_id),
  CONSTRAINT fk_final_referral FOREIGN KEY (referral_id)
    REFERENCES diagnostic_referrals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing installs: explicit invalidation flags.
ALTER TABLE final_assessments
  ADD COLUMN IF NOT EXISTS invalidated_at DATETIME NULL AFTER updated_at,
  ADD COLUMN IF NOT EXISTS invalidated_reason VARCHAR(255) NULL AFTER invalidated_at;
