"""SQLite database layer for buzz-predictor pipeline."""

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime

from config import Config

_SCHEMA = """
CREATE TABLE IF NOT EXISTS trends (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    keyword     TEXT NOT NULL,
    volume      INTEGER DEFAULT 0,
    source      TEXT DEFAULT 'twitter',
    fetched_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_posts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    author          TEXT NOT NULL,
    tweet_id        TEXT UNIQUE,
    content         TEXT NOT NULL,
    impressions     INTEGER DEFAULT 0,
    likes           INTEGER DEFAULT 0,
    reposts         INTEGER DEFAULT 0,
    syntax_type     TEXT,
    emotion_type    TEXT,
    fetched_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
    id                      INTEGER PRIMARY KEY AUTOINCREMENT,
    content                 TEXT NOT NULL,
    tweet_id                TEXT UNIQUE,
    hypothesis_impressions  INTEGER DEFAULT 0,
    hypothesis_likes        INTEGER DEFAULT 0,
    target_emotion          TEXT,
    target_syntax           TEXT,
    cta_type                TEXT,
    trend_keywords          TEXT,
    posted_at               TEXT,
    created_at              TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS metrics (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id         INTEGER NOT NULL REFERENCES posts(id),
    impressions     INTEGER DEFAULT 0,
    likes           INTEGER DEFAULT 0,
    reposts         INTEGER DEFAULT 0,
    replies         INTEGER DEFAULT 0,
    profile_clicks  INTEGER DEFAULT 0,
    measured_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analysis_history (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    cycle_number    INTEGER NOT NULL,
    insights        TEXT NOT NULL,
    improvements    TEXT NOT NULL,
    discarded       TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
"""


@contextmanager
def get_db():
    """Yield a database connection with WAL mode."""
    conn = sqlite3.connect(Config.DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    """Create tables if they don't exist."""
    with get_db() as conn:
        conn.executescript(_SCHEMA)


# ── Trends ──────────────────────────────────────────────

def save_trends(keywords: list[dict]):
    """Save trending keywords. Each dict: {keyword, volume, source}."""
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        conn.executemany(
            "INSERT INTO trends (keyword, volume, source, fetched_at) VALUES (?,?,?,?)",
            [(k["keyword"], k.get("volume", 0), k.get("source", "twitter"), now) for k in keywords],
        )


def get_recent_trends(limit: int = 30) -> list[dict]:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT keyword, volume, source FROM trends ORDER BY fetched_at DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


# ── Competitor Posts ────────────────────────────────────

def save_competitor_posts(posts: list[dict]):
    """Save competitor posts (upsert by tweet_id)."""
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        for p in posts:
            conn.execute(
                """INSERT OR IGNORE INTO competitor_posts
                   (author, tweet_id, content, impressions, likes, reposts, fetched_at)
                   VALUES (?,?,?,?,?,?,?)""",
                (p["author"], p["tweet_id"], p["content"],
                 p.get("impressions", 0), p.get("likes", 0), p.get("reposts", 0), now),
            )


def get_top_competitor_posts(limit: int = 20) -> list[dict]:
    with get_db() as conn:
        rows = conn.execute(
            """SELECT author, content, impressions, likes, reposts, syntax_type, emotion_type
               FROM competitor_posts ORDER BY likes DESC LIMIT ?""",
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


def update_competitor_analysis(tweet_id: str, syntax_type: str, emotion_type: str):
    with get_db() as conn:
        conn.execute(
            "UPDATE competitor_posts SET syntax_type=?, emotion_type=? WHERE tweet_id=?",
            (syntax_type, emotion_type, tweet_id),
        )


# ── Own Posts ───────────────────────────────────────────

def save_post(post: dict) -> int:
    """Save a generated post. Returns the post id."""
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        cur = conn.execute(
            """INSERT INTO posts
               (content, hypothesis_impressions, hypothesis_likes,
                target_emotion, target_syntax, cta_type, trend_keywords, created_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (post["content"], post.get("hypothesis_impressions", 0),
             post.get("hypothesis_likes", 0), post.get("target_emotion", ""),
             post.get("target_syntax", ""), post.get("cta_type", ""),
             json.dumps(post.get("trend_keywords", []), ensure_ascii=False), now),
        )
        return cur.lastrowid


def mark_posted(post_id: int, tweet_id: str):
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        conn.execute(
            "UPDATE posts SET tweet_id=?, posted_at=? WHERE id=?",
            (tweet_id, now, post_id),
        )


def get_unposted() -> list[dict]:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM posts WHERE tweet_id IS NULL ORDER BY created_at ASC"
        ).fetchall()
    return [dict(r) for r in rows]


def get_posted_without_metrics(hours: int = 24) -> list[dict]:
    """Get posts that were posted but have no recent metrics."""
    with get_db() as conn:
        rows = conn.execute(
            """SELECT p.* FROM posts p
               WHERE p.tweet_id IS NOT NULL
                 AND p.id NOT IN (
                     SELECT DISTINCT post_id FROM metrics
                     WHERE measured_at > datetime('now', ? || ' hours')
                 )
               ORDER BY p.posted_at DESC""",
            (f"-{hours}",),
        ).fetchall()
    return [dict(r) for r in rows]


def get_posts_with_metrics(limit: int = 50) -> list[dict]:
    """Get posts joined with their latest metrics."""
    with get_db() as conn:
        rows = conn.execute(
            """SELECT p.id, p.content, p.hypothesis_impressions, p.hypothesis_likes,
                      p.target_emotion, p.target_syntax, p.cta_type, p.posted_at,
                      m.impressions, m.likes, m.reposts, m.replies, m.profile_clicks
               FROM posts p
               JOIN metrics m ON m.post_id = p.id
               WHERE p.tweet_id IS NOT NULL
               ORDER BY m.measured_at DESC
               LIMIT ?""",
            (limit,),
        ).fetchall()
    return [dict(r) for r in rows]


# ── Metrics ─────────────────────────────────────────────

def save_metrics(post_id: int, metrics: dict):
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        conn.execute(
            """INSERT INTO metrics
               (post_id, impressions, likes, reposts, replies, profile_clicks, measured_at)
               VALUES (?,?,?,?,?,?,?)""",
            (post_id, metrics.get("impressions", 0), metrics.get("likes", 0),
             metrics.get("reposts", 0), metrics.get("replies", 0),
             metrics.get("profile_clicks", 0), now),
        )


# ── Analysis History ────────────────────────────────────

def save_analysis(cycle: int, insights: list[str], improvements: list[str], discarded: list[str]):
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO analysis_history (cycle_number, insights, improvements, discarded, created_at) VALUES (?,?,?,?,?)",
            (cycle, json.dumps(insights, ensure_ascii=False),
             json.dumps(improvements, ensure_ascii=False),
             json.dumps(discarded, ensure_ascii=False), now),
        )


def get_latest_analysis() -> dict | None:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM analysis_history ORDER BY created_at DESC LIMIT 1"
        ).fetchone()
    if row:
        d = dict(row)
        d["insights"] = json.loads(d["insights"])
        d["improvements"] = json.loads(d["improvements"])
        d["discarded"] = json.loads(d["discarded"])
        return d
    return None


def get_current_cycle() -> int:
    with get_db() as conn:
        row = conn.execute(
            "SELECT MAX(cycle_number) as c FROM analysis_history"
        ).fetchone()
    return (row["c"] or 0) + 1
