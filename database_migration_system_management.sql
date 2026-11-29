USE osmun_htn;

-- Add account status to users (reuse existing table)
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active' AFTER role;

-- Activity logs table
CREATE TABLE IF NOT EXISTS activity_logs (
  id VARCHAR(40) PRIMARY KEY,
  user_id VARCHAR(40) NULL,
  user_name VARCHAR(120) NULL,
  activity VARCHAR(255) NOT NULL,
  activity_type VARCHAR(60) NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'success',
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);