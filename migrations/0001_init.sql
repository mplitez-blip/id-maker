-- D1 Schema for DepEd Zero-Retention Student ID Maker
-- Note: Zero student PII is stored in D1. Only templates, template assets metadata, and session codes.

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  orientation TEXT NOT NULL CHECK (orientation IN ('portrait', 'landscape')),
  width_mm REAL NOT NULL,
  height_mm REAL NOT NULL,
  front_json TEXT NOT NULL,
  back_json TEXT NOT NULL,
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS session_codes (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  school_year TEXT NOT NULL DEFAULT '2026-2027',
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed a default teacher session code for quick testing (Admin can disable/replace anytime)
INSERT OR IGNORE INTO session_codes (code, label, school_year, is_active)
VALUES ('DEPED2026', 'Default School Session', '2026-2027', 1);
