import type { Trend, CompetitorPost, GeneratedPost, PostMetrics, PostWithMetrics, ImprovementResult } from './types';

// ── Trends ─────────────────────────────────────────

export async function saveTrends(db: D1Database, trends: Trend[]): Promise<void> {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    'INSERT INTO trends (keyword, volume, source, fetched_at) VALUES (?, ?, ?, ?)'
  );
  await db.batch(trends.map(t => stmt.bind(t.keyword, t.volume, t.source || 'twitter', now)));
}

export async function getRecentTrends(db: D1Database, limit = 30): Promise<Trend[]> {
  const { results } = await db.prepare(
    'SELECT keyword, volume, source FROM trends ORDER BY fetched_at DESC LIMIT ?'
  ).bind(limit).all<Trend>();
  return results;
}

// ── Competitor Posts ───────────────────────────────

export async function saveCompetitorPosts(db: D1Database, posts: CompetitorPost[]): Promise<void> {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO competitor_posts
     (author, tweet_id, content, impressions, likes, reposts, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  await db.batch(posts.map(p =>
    stmt.bind(p.author, p.tweet_id, p.content, p.impressions || 0, p.likes || 0, p.reposts || 0, now)
  ));
}

export async function getTopCompetitorPosts(db: D1Database, limit = 20): Promise<CompetitorPost[]> {
  const { results } = await db.prepare(
    `SELECT author, content, impressions, likes, reposts, syntax_type, emotion_type
     FROM competitor_posts ORDER BY likes DESC LIMIT ?`
  ).bind(limit).all<CompetitorPost>();
  return results;
}

export async function updateCompetitorAnalysis(
  db: D1Database, tweetId: string, syntaxType: string, emotionType: string
): Promise<void> {
  await db.prepare(
    'UPDATE competitor_posts SET syntax_type = ?, emotion_type = ? WHERE tweet_id = ?'
  ).bind(syntaxType, emotionType, tweetId).run();
}

// ── Own Posts ──────────────────────────────────────

export async function savePost(db: D1Database, post: GeneratedPost): Promise<number> {
  const now = new Date().toISOString();
  const result = await db.prepare(
    `INSERT INTO posts
     (content, hypothesis_impressions, hypothesis_likes,
      target_emotion, target_syntax, cta_type, trend_keywords, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    post.content,
    post.hypothesis_impressions || 0,
    post.hypothesis_likes || 0,
    post.target_emotion || '',
    post.target_syntax || '',
    post.cta_type || '',
    JSON.stringify(post.trend_keywords || []),
    now
  ).run();
  return result.meta.last_row_id as number;
}

export async function markPosted(db: D1Database, postId: number, tweetId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare(
    'UPDATE posts SET tweet_id = ?, posted_at = ? WHERE id = ?'
  ).bind(tweetId, now, postId).run();
}

export async function getUnposted(db: D1Database): Promise<(GeneratedPost & { id: number })[]> {
  const { results } = await db.prepare(
    'SELECT * FROM posts WHERE tweet_id IS NULL ORDER BY created_at ASC'
  ).all<GeneratedPost & { id: number }>();
  return results;
}

export async function getPostedForMetrics(db: D1Database): Promise<(GeneratedPost & { id: number })[]> {
  const { results } = await db.prepare(
    `SELECT * FROM posts WHERE tweet_id IS NOT NULL ORDER BY posted_at DESC LIMIT 20`
  ).all<GeneratedPost & { id: number }>();
  return results;
}

export async function getPostsWithMetrics(db: D1Database, limit = 50): Promise<PostWithMetrics[]> {
  const { results } = await db.prepare(
    `SELECT p.id, p.content, p.hypothesis_impressions, p.hypothesis_likes,
            p.target_emotion, p.target_syntax, p.cta_type, p.posted_at,
            m.impressions, m.likes, m.reposts, m.replies, m.profile_clicks
     FROM posts p
     JOIN metrics m ON m.post_id = p.id
     WHERE p.tweet_id IS NOT NULL
     ORDER BY m.measured_at DESC
     LIMIT ?`
  ).bind(limit).all<PostWithMetrics>();
  return results;
}

// ── Metrics ───────────────────────────────────────

export async function saveMetrics(db: D1Database, postId: number, m: PostMetrics): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO metrics
     (post_id, impressions, likes, reposts, replies, profile_clicks, measured_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(postId, m.impressions, m.likes, m.reposts, m.replies, m.profile_clicks, now).run();
}

// ── Analysis History ──────────────────────────────

export async function saveAnalysis(
  db: D1Database, cycle: number, insights: string[], improvements: string[], discarded: string[]
): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare(
    'INSERT INTO analysis_history (cycle_number, insights, improvements, discarded, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(
    cycle,
    JSON.stringify(insights),
    JSON.stringify(improvements),
    JSON.stringify(discarded),
    now
  ).run();
}

export async function getLatestAnalysis(db: D1Database): Promise<ImprovementResult & { cycle_number: number } | null> {
  const row = await db.prepare(
    'SELECT * FROM analysis_history ORDER BY created_at DESC LIMIT 1'
  ).first<{ cycle_number: number; insights: string; improvements: string; discarded: string }>();
  if (!row) return null;
  return {
    cycle_number: row.cycle_number,
    insights: JSON.parse(row.insights),
    improvements: JSON.parse(row.improvements),
    discarded: JSON.parse(row.discarded),
  };
}

export async function getCurrentCycle(db: D1Database): Promise<number> {
  const row = await db.prepare(
    'SELECT MAX(cycle_number) as c FROM analysis_history'
  ).first<{ c: number | null }>();
  return (row?.c || 0) + 1;
}
