'use strict';

const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

// Store the SQLite file alongside the server files, as before.
// Do not delete wordbank.db when updating the code.
const db = new DatabaseSync(path.join(__dirname, 'wordbank.db'));
db.exec('PRAGMA foreign_keys = ON');

// Keep the older token/translation endpoints available. New token records
// do not need a source URL.
db.exec(`
  CREATE TABLE IF NOT EXISTS tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    source_language TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_id INTEGER NOT NULL,
    target_language TEXT NOT NULL,
    translated_text TEXT NOT NULL,
    FOREIGN KEY (token_id) REFERENCES tokens(id)
  );

  CREATE TABLE IF NOT EXISTS wordbank_users (
    google_sub TEXT PRIMARY KEY,
    email TEXT,
    display_name TEXT,
    last_saved_at TEXT
  );

  -- The current extension saves originalText, translatedWord,
  -- definition, language, and savedAt. There is no URL field.
  CREATE TABLE IF NOT EXISTS wordbank_phrases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    google_sub TEXT NOT NULL,
    text TEXT NOT NULL,
    translated_word TEXT NOT NULL DEFAULT '',
    definition TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'Unknown',
    saved_at TEXT NOT NULL,
    FOREIGN KEY (google_sub) REFERENCES wordbank_users(google_sub)
      ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_wordbank_phrases_user
    ON wordbank_phrases(google_sub);
`);

// Existing installations may have an older wordbank_phrases table that
// requires url and lacks newer fields. Add missing fields without deleting
// anyone's saved words. The sync module handles that old URL column safely.
const columns = new Set(
  db.prepare('PRAGMA table_info(wordbank_phrases)')
    .all()
    .map(column => column.name)
);

if (!columns.has('translated_word')) {
  db.exec(
    "ALTER TABLE wordbank_phrases ADD COLUMN translated_word TEXT NOT NULL DEFAULT ''"
  );
}

if (!columns.has('definition')) {
  db.exec(
    "ALTER TABLE wordbank_phrases ADD COLUMN definition TEXT NOT NULL DEFAULT ''"
  );
}

if (!columns.has('language')) {
  db.exec(
    "ALTER TABLE wordbank_phrases ADD COLUMN language TEXT NOT NULL DEFAULT 'Unknown'"
  );
}

module.exports = db;