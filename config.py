import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    # Twitter/X API
    TWITTER_API_KEY = os.getenv("TWITTER_API_KEY", "")
    TWITTER_API_SECRET = os.getenv("TWITTER_API_SECRET", "")
    TWITTER_ACCESS_TOKEN = os.getenv("TWITTER_ACCESS_TOKEN", "")
    TWITTER_ACCESS_SECRET = os.getenv("TWITTER_ACCESS_SECRET", "")
    TWITTER_BEARER_TOKEN = os.getenv("TWITTER_BEARER_TOKEN", "")

    # Claude API
    ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")

    # Competitors
    COMPETITOR_ACCOUNTS = [
        a.strip()
        for a in os.getenv("COMPETITOR_ACCOUNTS", "").split(",")
        if a.strip()
    ]

    # Schedule
    POST_TIMES = [
        t.strip()
        for t in os.getenv("POST_TIMES", "08:00,12:00,18:00,21:00").split(",")
        if t.strip()
    ]

    # Topics
    TARGET_TOPICS = [
        t.strip()
        for t in os.getenv("TARGET_TOPICS", "").split(",")
        if t.strip()
    ]

    MAX_POSTS_PER_DAY = int(os.getenv("MAX_POSTS_PER_DAY", "4"))

    # Dry-run mode (set programmatically via CLI --dry-run)
    DRY_RUN = False

    # Paths
    DB_PATH = os.path.join(os.path.dirname(__file__), "data", "buzz.db")
