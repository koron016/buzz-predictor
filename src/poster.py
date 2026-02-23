"""④ Auto-posting – Post to X with no human intervention."""

import logging
import time

import tweepy

from config import Config
import db

logger = logging.getLogger(__name__)


def _get_client() -> tweepy.Client:
    return tweepy.Client(
        bearer_token=Config.TWITTER_BEARER_TOKEN,
        consumer_key=Config.TWITTER_API_KEY,
        consumer_secret=Config.TWITTER_API_SECRET,
        access_token=Config.TWITTER_ACCESS_TOKEN,
        access_token_secret=Config.TWITTER_ACCESS_SECRET,
        wait_on_rate_limit=True,
    )


def post_tweet(post: dict) -> str | None:
    """Post a single tweet. Returns the tweet ID or None on failure."""
    content = post["content"]

    if Config.DRY_RUN:
        import random
        tweet_id = f"dry_{random.randint(1000000000, 9999999999)}"
        db.mark_posted(post["id"], tweet_id)
        logger.info("[DRY RUN] Simulated tweet %s: %s...", tweet_id, content[:40])
        return tweet_id

    client = _get_client()
    try:
        resp = client.create_tweet(text=content)
        tweet_id = str(resp.data["id"])
        db.mark_posted(post["id"], tweet_id)
        logger.info("Posted tweet %s: %s...", tweet_id, content[:40])
        return tweet_id
    except Exception as e:
        logger.error("Failed to post tweet: %s", e)
        return None


def post_next() -> dict | None:
    """Post the next unposted tweet from the queue."""
    unposted = db.get_unposted()
    if not unposted:
        logger.info("No unposted tweets in queue")
        return None

    post = unposted[0]
    tweet_id = post_tweet(post)
    if tweet_id:
        return {**post, "tweet_id": tweet_id}
    return None


def post_all_scheduled() -> list[dict]:
    """Post all queued tweets with a delay between each."""
    unposted = db.get_unposted()
    posted = []

    for i, post in enumerate(unposted):
        if i >= Config.MAX_POSTS_PER_DAY:
            break
        tweet_id = post_tweet(post)
        if tweet_id:
            posted.append({**post, "tweet_id": tweet_id})
        # Rate limit protection: wait between posts
        if not Config.DRY_RUN and i < len(unposted) - 1:
            time.sleep(60)

    logger.info("Posted %d/%d tweets", len(posted), len(unposted))
    return posted


def run_posting() -> list[dict]:
    """Execute auto-posting for queued posts."""
    logger.info("=== Starting Auto-posting ===")
    return post_all_scheduled()
