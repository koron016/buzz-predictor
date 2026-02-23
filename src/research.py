"""① Market Research – X trends, competitor posts, search intent."""

import logging
import random
from datetime import datetime, timedelta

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


# ── Mock Data ──────────────────────────────────────────

_MOCK_TRENDS = [
    {"keyword": "#AI副業", "volume": 4820, "source": "twitter"},
    {"keyword": "#ChatGPT", "volume": 3910, "source": "twitter"},
    {"keyword": "自動化", "volume": 2750, "source": "twitter"},
    {"keyword": "#マーケティング", "volume": 2340, "source": "twitter"},
    {"keyword": "プロンプト", "volume": 1980, "source": "twitter"},
    {"keyword": "#個人開発", "volume": 1560, "source": "twitter"},
    {"keyword": "フリーランス", "volume": 1420, "source": "twitter"},
    {"keyword": "#生成AI", "volume": 1350, "source": "twitter"},
    {"keyword": "収益化", "volume": 1180, "source": "twitter"},
    {"keyword": "#SNS運用", "volume": 920, "source": "twitter"},
]

_MOCK_COMPETITOR_POSTS = [
    {"author": "ai_marketer", "tweet_id": "mock_001", "content": "AIで月10万稼ぐ人がやってる3つの習慣\n\n1. 毎朝トレンドチェック\n2. 仮説→投稿→検証を毎日回す\n3. 伸びた投稿を必ず分析する\n\n保存して明日から始めてみて", "impressions": 45200, "likes": 892, "reposts": 234},
    {"author": "side_biz_pro", "tweet_id": "mock_002", "content": "正直に言います。\n\n副業で月5万すら稼げない人は「行動量」じゃなく「方向」が間違ってる。\n\nAIツールを使えば1日30分で十分。\n\nフォローして具体的な方法を受け取ってください", "impressions": 38700, "likes": 743, "reposts": 189},
    {"author": "tech_nomad", "tweet_id": "mock_003", "content": "ChatGPTに「売れるツイート書いて」って言ってる人、それじゃバズらない。\n\n大事なのはプロンプトの設計。\n\n具体的なプロンプト、リプで配ります", "impressions": 31500, "likes": 612, "reposts": 156},
    {"author": "ai_marketer", "tweet_id": "mock_004", "content": "【悲報】SNS運用を手動でやってる人、まだいるの？\n\nAI自動化で：\n・投稿作成 → 3分\n・分析 → 自動\n・改善 → AI提案\n\n知らないと損してます", "impressions": 28900, "likes": 534, "reposts": 128},
    {"author": "growth_hack", "tweet_id": "mock_005", "content": "フォロワー0→1000人まで最速ルート\n\n①ジャンル特化\n②毎日4投稿\n③伸びた型を横展開\n\nこの3つだけ。シンプルだけど99%の人がやらない。", "impressions": 25400, "likes": 467, "reposts": 112},
]

_MOCK_SEARCH_INTENT = [
    {"topic": "AI", "query": "AI とは", "tweet_count": 10, "total_engagement": 1820},
    {"topic": "副業", "query": "副業 やり方", "tweet_count": 10, "total_engagement": 2450},
    {"topic": "マーケティング", "query": "マーケティング おすすめ", "tweet_count": 8, "total_engagement": 980},
]


# ── X Trend Keywords ───────────────────────────────────

def fetch_trending_keywords() -> list[dict]:
    """Fetch recent popular Japanese tweets and extract high-engagement keywords."""
    if Config.DRY_RUN:
        logger.info("[DRY RUN] Using mock trend data")
        db.save_trends(_MOCK_TRENDS)
        return _MOCK_TRENDS

    client = _get_client()
    topics = " OR ".join(Config.TARGET_TOPICS) if Config.TARGET_TOPICS else "lang:ja"
    query = f"({topics}) lang:ja -is:retweet"
    if len(query) > 512:
        query = "lang:ja -is:retweet"

    try:
        resp = client.search_recent_tweets(
            query=query,
            max_results=100,
            tweet_fields=["public_metrics", "created_at"],
        )
    except Exception as e:
        logger.error("Trend fetch failed: %s", e)
        return []

    if not resp.data:
        return []

    # Extract words that appear in high-engagement tweets
    word_scores: dict[str, int] = {}
    for tweet in resp.data:
        likes = tweet.public_metrics.get("like_count", 0)
        if likes < 5:
            continue
        for token in _tokenize_ja(tweet.text):
            word_scores[token] = word_scores.get(token, 0) + likes

    # Top keywords by engagement score
    sorted_words = sorted(word_scores.items(), key=lambda x: x[1], reverse=True)[:30]
    keywords = [{"keyword": w, "volume": s, "source": "twitter"} for w, s in sorted_words]

    db.save_trends(keywords)
    logger.info("Fetched %d trending keywords", len(keywords))
    return keywords


def _tokenize_ja(text: str) -> list[str]:
    """Simple tokenization: extract hashtags and long-ish word chunks."""
    import re
    tokens = []
    # Hashtags
    tokens.extend(re.findall(r"#\w+", text))
    # Katakana words (3+ chars)
    tokens.extend(re.findall(r"[\u30A0-\u30FF]{3,}", text))
    # Kanji compound words (2+ chars)
    tokens.extend(re.findall(r"[\u4E00-\u9FFF]{2,}", text))
    return tokens


# ── Competitor Posts ────────────────────────────────────

def fetch_competitor_posts() -> list[dict]:
    """Fetch recent tweets from competitor accounts."""
    if Config.DRY_RUN:
        logger.info("[DRY RUN] Using mock competitor data")
        db.save_competitor_posts(_MOCK_COMPETITOR_POSTS)
        return _MOCK_COMPETITOR_POSTS

    client = _get_client()
    all_posts = []

    for handle in Config.COMPETITOR_ACCOUNTS:
        username = handle.lstrip("@")
        try:
            user_resp = client.get_user(username=username)
            if not user_resp.data:
                continue
            user_id = user_resp.data.id

            tweets_resp = client.get_users_tweets(
                id=user_id,
                max_results=20,
                tweet_fields=["public_metrics", "created_at"],
                exclude=["retweets", "replies"],
            )
            if not tweets_resp.data:
                continue

            posts = []
            for tweet in tweets_resp.data:
                pm = tweet.public_metrics
                posts.append({
                    "author": username,
                    "tweet_id": str(tweet.id),
                    "content": tweet.text,
                    "impressions": pm.get("impression_count", 0),
                    "likes": pm.get("like_count", 0),
                    "reposts": pm.get("retweet_count", 0),
                })
            db.save_competitor_posts(posts)
            all_posts.extend(posts)
            logger.info("Fetched %d posts from @%s", len(posts), username)

        except Exception as e:
            logger.error("Failed fetching @%s: %s", username, e)

    return all_posts


# ── Google Search Intent (lightweight) ──────────────────

def fetch_search_intent() -> list[dict]:
    """Fetch what people are searching around target topics.

    Uses Twitter search as a proxy for search intent — queries with
    question-style phrasing indicate what people want to know.
    """
    if Config.DRY_RUN:
        logger.info("[DRY RUN] Using mock search intent data")
        return _MOCK_SEARCH_INTENT

    client = _get_client()
    intent_data = []

    for topic in Config.TARGET_TOPICS:
        queries = [
            f'"{topic} とは" lang:ja -is:retweet',
            f'"{topic} やり方" lang:ja -is:retweet',
            f'"{topic} おすすめ" lang:ja -is:retweet',
        ]
        for q in queries:
            try:
                resp = client.search_recent_tweets(
                    query=q, max_results=10,
                    tweet_fields=["public_metrics"],
                )
                if resp.data:
                    total_engagement = sum(
                        t.public_metrics.get("like_count", 0) for t in resp.data
                    )
                    intent_data.append({
                        "topic": topic,
                        "query": q,
                        "tweet_count": len(resp.data),
                        "total_engagement": total_engagement,
                    })
            except Exception as e:
                logger.warning("Search intent query failed: %s", e)

    logger.info("Collected %d search intent signals", len(intent_data))
    return intent_data


# ── Aggregate Research ──────────────────────────────────

def run_research() -> dict:
    """Execute full market research and return aggregated data."""
    logger.info("=== Starting Market Research ===")
    trends = fetch_trending_keywords()
    competitor_posts = fetch_competitor_posts()
    search_intent = fetch_search_intent()

    return {
        "trends": trends,
        "competitor_posts": competitor_posts,
        "search_intent": search_intent,
        "fetched_at": datetime.utcnow().isoformat(),
    }
