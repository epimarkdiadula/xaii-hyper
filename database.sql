-- MediGuide-XAI Hypertension Diagnostic Support — MySQL schema
-- Import this file in phpMyAdmin (Database -> Import) after creating/selecting "osmun_htn".

CREATE DATABASE IF NOT EXISTS osmun_htn CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE osmun_htn;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  full_name VARCHAR(120),
  employee_id VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  role VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id VARCHAR(40) PRIMARY KEY,
  user_id VARCHAR(40),
  user_name VARCHAR(120),
  activity VARCHAR(255) NOT NULL,
  activity_type VARCHAR(60),
  status VARCHAR(40) NOT NULL DEFAULT 'success',
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS assessments (
  id VARCHAR(80) PRIMARY KEY,
  patient_id VARCHAR(60),
  full_name VARCHAR(120),
  date_of_birth DATE,
  age INT,
  sex VARCHAR(10),
  encounter_at DATETIME,
  clinician VARCHAR(80),
  classification VARCHAR(40),
  risk_score DECIMAL(6,4),
  confidence DECIMAL(6,4),
  triage VARCHAR(20),
  input_json LONGTEXT,
  saved_at DATETIME NOT NULL
);
