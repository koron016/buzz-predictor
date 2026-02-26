/**
 * ④ Auto-posting — post to X with no human intervention
 */
import type { PipelineContext, GeneratedPost } from './types';
import { getUnposted, markPosted } from './db';
import { createTweet } from './twitter';

export async function runPosting(ctx: PipelineContext): Promise<GeneratedPost[]> {
  ctx.log('④', '=== Auto-posting ===');

  const unposted = await getUnposted(ctx.db);
  if (unposted.length === 0) {
    ctx.log('④', 'No unposted tweets in queue');
    return [];
  }

  const maxPosts = parseInt(ctx.env.MAX_POSTS_PER_DAY || '4');
  const posted: GeneratedPost[] = [];

  for (let i = 0; i < Math.min(unposted.length, maxPosts); i++) {
    const post = unposted[i];
    try {
      let tweetId: string;
      if (ctx.dryRun) {
        tweetId = `dry_${Math.floor(Math.random() * 9e9 + 1e9)}`;
        ctx.log('④', `[DRY RUN] Simulated tweet ${tweetId}: ${post.content.slice(0, 40)}...`);
      } else {
        tweetId = await createTweet(ctx.env, post.content);
        ctx.log('④', `Posted tweet ${tweetId}: ${post.content.slice(0, 40)}...`);
      }
      await markPosted(ctx.db, post.id, tweetId);
      posted.push({ ...post, tweet_id: tweetId });
    } catch (e: any) {
      ctx.log('④', `Failed to post: ${e.message}`);
    }
  }

  ctx.log('④', `Posted ${posted.length}/${unposted.length} tweets`);
  return posted;
}
