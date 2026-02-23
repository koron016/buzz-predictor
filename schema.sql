-- Buzz Predictor D1 Schema

CREATE TABLE IF NOT EXISTS trends (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  keyword    TEXT NOT NULL,
  volume     INTEGER DEFAULT 0,
  source     TEXT DEFAULT 'twitter',
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  author       TEXT NOT NULL,
  tweet_id     TEXT UNIQUE,
  content      TEXT NOT NULL,
  impressions  INTEGER DEFAULT 0,
  likes        INTEGER DEFAULT 0,
  reposts      INTEGER DEFAULT 0,
  syntax_type  TEXT,
  emotion_type TEXT,
  fetched_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  content                TEXT NOT NULL,
  tweet_id               TEXT UNIQUE,
  hypothesis_impressions INTEGER DEFAULT 0,
  hypothesis_likes       INTEGER DEFAULT 0,
  target_emotion         TEXT,
  target_syntax          TEXT,
  cta_type               TEXT,
  trend_keywords         TEXT,
  posted_at              TEXT,
  created_at             TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS metrics (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id        INTEGER NOT NULL REFERENCES posts(id),
  impressions    INTEGER DEFAULT 0,
  likes          INTEGER DEFAULT 0,
  reposts        INTEGER DEFAULT 0,
  replies        INTEGER DEFAULT 0,
  profile_clicks INTEGER DEFAULT 0,
  measured_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analysis_history (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_number INTEGER NOT NULL,
  insights     TEXT NOT NULL,
  improvements TEXT NOT NULL,
  discarded    TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
