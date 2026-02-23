/**
 * ⑤ Performance Measurement — impressions, likes, reposts, profile_clicks
 */
import type { PipelineContext, PostMetrics } from './types';
import { getPostedForMetrics, saveMetrics } from './db';
import { getTweetMetrics } from './twitter';

export async function runMetrics(ctx: PipelineContext): Promise<any[]> {
  ctx.log('⑤', '=== Performance Measurement ===');

  const posts = await getPostedForMetrics(ctx.db);
  const results: any[] = [];

  for (const post of posts) {
    if (!post.tweet_id) continue;

    let m: PostMetrics;
    if (ctx.dryRun) {
      m = {
        impressions: 5000 + Math.floor(Math.random() * 25000),
        likes: 80 + Math.floor(Math.random() * 420),
        reposts: 20 + Math.floor(Math.random() * 130),
        replies: 5 + Math.floor(Math.random() * 35),
        profile_clicks: 10 + Math.floor(Math.random() * 70),
      };
    } else {
      const raw = await getTweetMetrics(ctx.env, post.tweet_id);
      if (!raw) continue;
      m = {
        impressions: raw.impression_count || 0,
        likes: raw.like_count || 0,
        reposts: raw.retweet_count || 0,
        replies: raw.reply_count || 0,
        profile_clicks: raw.bookmark_count || 0,
      };
    }

    await saveMetrics(ctx.db, post.id, m);
    results.push({ post_id: post.id, content: post.content.slice(0, 50), ...m });
    ctx.log('⑤', `Post #${post.id}: imp=${m.impressions}, likes=${m.likes}, rp=${m.reposts}`);
  }

  ctx.log('⑤', `Measured ${results.length} posts`);
  return results;
}
