-- Migration: add full_name to users for dynamic profile display
USE osmun_htn;
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(120) NULL AFTER name;
UPDATE users SET full_name = name WHERE full_name IS NULL OR full_name = '';