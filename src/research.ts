/**
 * ① Market Research — X trends, competitor posts, search intent
 */
import type { PipelineContext, Trend, CompetitorPost, SearchIntent, ResearchData } from './types';
import { saveTrends, saveCompetitorPosts } from './db';
import * as twitter from './twitter';

// ── Mock Data ─────────────────────────────────────

const MOCK_TRENDS: Trend[] = [
  { keyword: '#AI副業', volume: 4820, source: 'twitter' },
  { keyword: '#ChatGPT', volume: 3910, source: 'twitter' },
  { keyword: '自動化', volume: 2750, source: 'twitter' },
  { keyword: '#マーケティング', volume: 2340, source: 'twitter' },
  { keyword: 'プロンプト', volume: 1980, source: 'twitter' },
  { keyword: '#個人開発', volume: 1560, source: 'twitter' },
  { keyword: 'フリーランス', volume: 1420, source: 'twitter' },
  { keyword: '#生成AI', volume: 1350, source: 'twitter' },
  { keyword: '収益化', volume: 1180, source: 'twitter' },
  { keyword: '#SNS運用', volume: 920, source: 'twitter' },
];

const MOCK_COMPETITOR_POSTS: CompetitorPost[] = [
  { author: 'ai_marketer', tweet_id: 'mock_001', content: 'AIで月10万稼ぐ人がやってる3つの習慣\n\n1. 毎朝トレンドチェック\n2. 仮説→投稿→検証を毎日回す\n3. 伸びた投稿を必ず分析する\n\n保存して明日から始めてみて', impressions: 45200, likes: 892, reposts: 234 },
  { author: 'side_biz_pro', tweet_id: 'mock_002', content: '正直に言います。\n\n副業で月5万すら稼げない人は「行動量」じゃなく「方向」が間違ってる。\n\nAIツールを使えば1日30分で十分。\n\nフォローして具体的な方法を受け取ってください', impressions: 38700, likes: 743, reposts: 189 },
  { author: 'tech_nomad', tweet_id: 'mock_003', content: 'ChatGPTに「売れるツイート書いて」って言ってる人、それじゃバズらない。\n\n大事なのはプロンプトの設計。\n\n具体的なプロンプト、リプで配ります', impressions: 31500, likes: 612, reposts: 156 },
  { author: 'ai_marketer', tweet_id: 'mock_004', content: '【悲報】SNS運用を手動でやってる人、まだいるの？\n\nAI自動化で：\n・投稿作成 → 3分\n・分析 → 自動\n・改善 → AI提案\n\n知らないと損してます', impressions: 28900, likes: 534, reposts: 128 },
  { author: 'growth_hack', tweet_id: 'mock_005', content: 'フォロワー0→1000人まで最速ルート\n\n①ジャンル特化\n②毎日4投稿\n③伸びた型を横展開\n\nこの3つだけ。シンプルだけど99%の人がやらない。', impressions: 25400, likes: 467, reposts: 112 },
];

const MOCK_SEARCH_INTENT: SearchIntent[] = [
  { topic: 'AI', query: 'AI とは', tweet_count: 10, total_engagement: 1820 },
  { topic: '副業', query: '副業 やり方', tweet_count: 10, total_engagement: 2450 },
  { topic: 'マーケティング', query: 'マーケティング おすすめ', tweet_count: 8, total_engagement: 980 },
];

// ── Tokenizer ─────────────────────────────────────

function tokenizeJa(text: string): string[] {
  const tokens: string[] = [];
  for (const m of text.matchAll(/#\w+/g)) tokens.push(m[0]);
  for (const m of text.matchAll(/[\u30A0-\u30FF]{3,}/g)) tokens.push(m[0]);
  for (const m of text.matchAll(/[\u4E00-\u9FFF]{2,}/g)) tokens.push(m[0]);
  return tokens;
}

// ── Fetch Functions ───────────────────────────────

async function fetchTrends(ctx: PipelineContext): Promise<Trend[]> {
  if (ctx.dryRun) {
    ctx.log('①', 'Using mock trend data');
    await saveTrends(ctx.db, MOCK_TRENDS);
    return MOCK_TRENDS;
  }

  const topics = ctx.env.TARGET_TOPICS.split(',').filter(Boolean);
  const queryPart = topics.length ? topics.join(' OR ') : 'lang:ja';
  const query = `(${queryPart}) lang:ja -is:retweet`;

  try {
    const tweets = await twitter.searchRecentTweets(ctx.env, query, 100);
    const scores: Record<string, number> = {};

    for (const tw of tweets) {
      const likes = tw.public_metrics?.like_count || 0;
      if (likes < 5) continue;
      for (const token of tokenizeJa(tw.text)) {
        scores[token] = (scores[token] || 0) + likes;
      }
    }

    const sorted = Object.entries(scores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30);

    const trends: Trend[] = sorted.map(([kw, vol]) => ({
      keyword: kw, volume: vol, source: 'twitter',
    }));

    await saveTrends(ctx.db, trends);
    ctx.log('①', `Fetched ${trends.length} trending keywords`);
    return trends;
  } catch (e: any) {
    ctx.log('①', `Trend fetch failed: ${e.message}`);
    return [];
  }
}

async function fetchCompetitorPosts(ctx: PipelineContext): Promise<CompetitorPost[]> {
  if (ctx.dryRun) {
    ctx.log('①', 'Using mock competitor data');
    await saveCompetitorPosts(ctx.db, MOCK_COMPETITOR_POSTS);
    return MOCK_COMPETITOR_POSTS;
  }

  const accounts = ctx.env.COMPETITOR_ACCOUNTS.split(',').filter(Boolean);
  const all: CompetitorPost[] = [];

  for (const handle of accounts) {
    const username = handle.replace(/^@/, '').trim();
    try {
      const user = await twitter.getUser(ctx.env, username);
      if (!user) continue;

      const tweets = await twitter.getUserTweets(ctx.env, user.id, 20);
      const posts: CompetitorPost[] = tweets.map((tw: any) => ({
        author: username,
        tweet_id: tw.id,
        content: tw.text,
        impressions: tw.public_metrics?.impression_count || 0,
        likes: tw.public_metrics?.like_count || 0,
        reposts: tw.public_metrics?.retweet_count || 0,
      }));
      await saveCompetitorPosts(ctx.db, posts);
      all.push(...posts);
      ctx.log('①', `Fetched ${posts.length} posts from @${username}`);
    } catch (e: any) {
      ctx.log('①', `Failed @${username}: ${e.message}`);
    }
  }
  return all;
}

async function fetchSearchIntent(ctx: PipelineContext): Promise<SearchIntent[]> {
  if (ctx.dryRun) {
    ctx.log('①', 'Using mock search intent data');
    return MOCK_SEARCH_INTENT;
  }

  const topics = ctx.env.TARGET_TOPICS.split(',').filter(Boolean);
  const results: SearchIntent[] = [];

  for (const topic of topics) {
    for (const suffix of ['とは', 'やり方', 'おすすめ']) {
      try {
        const q = `"${topic} ${suffix}" lang:ja -is:retweet`;
        const tweets = await twitter.searchRecentTweets(ctx.env, q, 10);
        if (tweets.length > 0) {
          const eng = tweets.reduce((s: number, t: any) => s + (t.public_metrics?.like_count || 0), 0);
          results.push({ topic, query: q, tweet_count: tweets.length, total_engagement: eng });
        }
      } catch { /* skip */ }
    }
  }

  ctx.log('①', `Collected ${results.length} search intent signals`);
  return results;
}

// ── Public ────────────────────────────────────────

export async function runResearch(ctx: PipelineContext): Promise<ResearchData> {
  ctx.log('①', '=== Market Research ===');
  const [trends, competitor_posts, search_intent] = await Promise.all([
    fetchTrends(ctx),
    fetchCompetitorPosts(ctx),
    fetchSearchIntent(ctx),
  ]);
  return { trends, competitor_posts, search_intent, fetched_at: new Date().toISOString() };
}
