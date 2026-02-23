"""⑤ Performance Measurement – impressions, likes, reposts, profile_clicks."""

import logging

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


def fetch_tweet_metrics(tweet_id: str) -> dict | None:
    """Fetch public metrics for a single tweet."""
    if Config.DRY_RUN:
        import random
        return {
            "impressions": random.randint(5000, 30000),
            "likes": random.randint(80, 500),
            "reposts": random.randint(20, 150),
            "replies": random.randint(5, 40),
            "profile_clicks": random.randint(10, 80),
        }

    client = _get_client()
    try:
        resp = client.get_tweet(
            id=tweet_id,
            tweet_fields=["public_metrics", "organic_metrics", "non_public_metrics"],
        )
        if not resp.data:
            return None

        pm = resp.data.public_metrics or {}

        # organic_metrics and non_public_metrics require elevated access
        # Fall back to public_metrics for profile_clicks approximation
        return {
            "impressions": pm.get("impression_count", 0),
            "likes": pm.get("like_count", 0),
            "reposts": pm.get("retweet_count", 0),
            "replies": pm.get("reply_count", 0),
            "profile_clicks": pm.get("bookmark_count", 0),  # Proxy: bookmarks as engagement signal
        }
    except Exception as e:
        logger.error("Failed to fetch metrics for tweet %s: %s", tweet_id, e)
        return None


def measure_all_posts() -> list[dict]:
    """Fetch metrics for all posted tweets that need measurement."""
    posts = db.get_posted_without_metrics(hours=6)
    if not posts:
        # Also re-measure recent posts for updated numbers
        with db.get_db() as conn:
            rows = conn.execute(
                """SELECT * FROM posts WHERE tweet_id IS NOT NULL
                   ORDER BY posted_at DESC LIMIT 20"""
            ).fetchall()
        posts = [dict(r) for r in rows]

    results = []
    for post in posts:
        tweet_id = post.get("tweet_id")
        if not tweet_id:
            continue

        metrics = fetch_tweet_metrics(tweet_id)
        if metrics:
            db.save_metrics(post["id"], metrics)
            results.append({
                "post_id": post["id"],
                "content": post["content"][:50],
                **metrics,
            })
            logger.info(
                "Metrics for post #%d: imp=%d, likes=%d, rp=%d",
                post["id"], metrics["impressions"], metrics["likes"], metrics["reposts"],
            )

    logger.info("Measured %d posts", len(results))
    return results


def run_metrics() -> list[dict]:
    """Execute performance measurement."""
    logger.info("=== Starting Performance Measurement ===")
    return measure_all_posts()
