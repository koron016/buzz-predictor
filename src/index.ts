/**
 * Buzz Predictor — Cloudflare Worker
 *
 * Endpoints:
 *   GET  /              — Dashboard status
 *   POST /cycle         — Run full cycle ①→⑥
 *   POST /research      — ① Market research
 *   POST /generate      — ①②③ Research → Analyze → Generate
 *   POST /post          — ④ Post queued tweets
 *   POST /metrics       — ⑤ Collect metrics
 *   POST /improve       — ⑤⑥ Metrics + Improvement
 *
 * Query params:
 *   ?dry_run=1          — Use mock data (no API calls)
 *
 * Cron triggers:
 *   Configured in wrangler.toml for automated loop
 */
import { Hono } from 'hono';
import type { Env } from './types';
import { createContext, runFullCycle, runGenerateAndPost, runMeasureAndImprove } from './pipeline';
import { runResearch } from './research';
import { runAnalysis } from './analysis';
import { runPosting } from './poster';
import { runMetrics } from './metrics';
import { getPostsWithMetrics, getRecentTrends, getLatestAnalysis } from './db';

type Bindings = Env;
const app = new Hono<{ Bindings: Bindings }>();

function isDryRun(c: any): boolean {
  return c.req.query('dry_run') === '1';
}

// ── Dashboard ─────────────────────────────────────

app.get('/', async (c) => {
  const db = c.env.DB;
  const [posts, trends, analysis] = await Promise.all([
    getPostsWithMetrics(db, 10),
    getRecentTrends(db, 10),
    getLatestAnalysis(db),
  ]);
  return c.json({
    status: 'ok',
    pipeline: '① Research → ② Analysis → ③ Generation → ④ Posting → ⑤ Metrics → ⑥ Improvement → ①',
    recent_trends: trends.map(t => `${t.keyword} (${t.volume})`),
    latest_analysis: analysis ? {
      cycle: analysis.cycle_number,
      insights: analysis.insights,
      improvements: analysis.improvements,
    } : null,
    recent_posts: posts.map(p => ({
      id: p.id,
      content: (p.content || '').slice(0, 60) + '...',
      syntax: p.target_syntax,
      emotion: p.target_emotion,
      hypothesis: { imp: p.hypothesis_impressions, likes: p.hypothesis_likes },
      actual: { imp: p.impressions, likes: p.likes, rp: p.reposts },
    })),
  });
});

// ── Pipeline Endpoints ────────────────────────────

app.post('/cycle', async (c) => {
  const ctx = createContext(c.env, isDryRun(c));
  const result = await runFullCycle(ctx);
  return c.json(result);
});

app.get('/cycle', async (c) => {
  // Also allow GET for easy testing
  const ctx = createContext(c.env, isDryRun(c));
  const result = await runFullCycle(ctx);
  return c.json(result);
});

app.post('/research', async (c) => {
  const ctx = createContext(c.env, isDryRun(c));
  const data = await runResearch(ctx);
  return c.json({ ...data, logs: ctx.logs });
});

app.post('/generate', async (c) => {
  const ctx = createContext(c.env, isDryRun(c));
  const result = await runGenerateAndPost(ctx);
  return c.json(result);
});

app.post('/post', async (c) => {
  const ctx = createContext(c.env, isDryRun(c));
  const posted = await runPosting(ctx);
  return c.json({ posted: posted.length, logs: ctx.logs });
});

app.post('/metrics', async (c) => {
  const ctx = createContext(c.env, isDryRun(c));
  const metrics = await runMetrics(ctx);
  return c.json({ measured: metrics.length, logs: ctx.logs });
});

app.post('/improve', async (c) => {
  const ctx = createContext(c.env, isDryRun(c));
  const result = await runMeasureAndImprove(ctx);
  return c.json(result);
});

// ── Export ─────────────────────────────────────────

export default {
  fetch: app.fetch,

  // Cron trigger handler — automated learning loop
  async scheduled(event: ScheduledEvent, env: Env, _execCtx: ExecutionContext) {
    const ctx = createContext(env, false);

    switch (event.cron) {
      case '0 22 * * *':
        // 07:00 JST — full cycle
        ctx.log('CRON', 'Running full cycle (07:00 JST)');
        await runFullCycle(ctx);
        break;

      case '3 3 * * *':
        // 12:00 JST — post queued tweets
        ctx.log('CRON', 'Posting queued tweets (12:00 JST)');
        await runPosting(ctx);
        break;

      case '9 * * *':
        // Every 6h — collect metrics
        ctx.log('CRON', 'Collecting metrics');
        await runMetrics(ctx);
        break;

      case '0 14 * * *':
        // 23:00 JST — improvement analysis
        ctx.log('CRON', 'Running improvement analysis (23:00 JST)');
        await runMeasureAndImprove(ctx);
        break;
    }
  },
};
