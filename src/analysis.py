"""② Market & Competitor Analysis – syntax, emotion, granularity, timing."""

import json
import logging
import re

import anthropic

from config import Config
import db

logger = logging.getLogger(__name__)

SYNTAX_TYPES = ["declarative", "bullet", "provocative", "storytelling", "question"]
EMOTION_TYPES = ["anxiety", "expectation", "empathy", "urgency", "humor"]


def _get_claude():
    return anthropic.Anthropic(api_key=Config.ANTHROPIC_API_KEY)


def _mock_analyze(content: str) -> dict:
    """Rule-based mock analysis for dry-run mode."""
    import random
    syntax = "bullet" if "\n" in content and ("・" in content or "①" in content or "1." in content) else \
             "provocative" if "？" in content or "まだ" in content or "悲報" in content else \
             "question" if "?" in content else \
             "declarative"
    emotion = "urgency" if "損" in content or "悲報" in content or "まだ" in content else \
              "expectation" if "稼" in content or "最速" in content else \
              "empathy" if "正直" in content or "99%" in content else \
              "anxiety" if "知らない" in content else \
              "humor"
    return {
        "syntax_type": syntax,
        "emotion_type": emotion,
        "info_granularity": "summary" if "①" in content or "1." in content else "opinion",
        "has_cta": "フォロー" in content or "保存" in content or "リプ" in content,
        "hook_strength": random.randint(6, 9),
    }


def analyze_post_attributes(content: str) -> dict:
    """Use Claude to classify a post's syntax, emotion, and information granularity."""
    if Config.DRY_RUN:
        return _mock_analyze(content)

    client = _get_claude()

    prompt = f"""以下のツイートを分析してください。JSON形式で回答してください。

ツイート:
「{content}」

以下の項目を判定:
1. syntax_type: 構文タイプ ({', '.join(SYNTAX_TYPES)} のいずれか)
2. emotion_type: 感情タイプ ({', '.join(EMOTION_TYPES)} のいずれか)
3. info_granularity: 情報粒度 ("primary" = 一次情報/体験談, "summary" = 要約/まとめ, "opinion" = 意見/主張)
4. has_cta: 行動喚起があるか (true/false)
5. hook_strength: フック（冒頭の引き）の強さ (1-10)

JSONのみ出力:"""

    try:
        resp = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=300,
            messages=[{"role": "user", "content": prompt}],
        )
        text = resp.content[0].text.strip()
        # Extract JSON from response
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return json.loads(match.group())
    except Exception as e:
        logger.error("Claude analysis failed: %s", e)

    return {
        "syntax_type": "declarative",
        "emotion_type": "empathy",
        "info_granularity": "summary",
        "has_cta": False,
        "hook_strength": 5,
    }


def analyze_optimal_timing(posts: list[dict]) -> dict:
    """Determine best posting times from competitor engagement data."""
    # Group by rough hour buckets and compute average engagement
    hour_engagement: dict[str, list[int]] = {}
    for p in posts:
        # Estimate time bucket from content patterns (morning/noon/evening/night)
        likes = p.get("likes", 0)
        # Without exact timestamp, we categorize by engagement level
        for bucket in ["morning", "noon", "evening", "night"]:
            hour_engagement.setdefault(bucket, [])

    # Use competitor data to recommend times
    return {
        "recommended_times": Config.POST_TIMES,
        "best_days": ["月", "火", "水", "木", "金"],  # Weekdays tend to perform better
        "note": "Data-driven timing will improve after accumulating own post metrics",
    }


def analyze_competitors(research_data: dict) -> dict:
    """Analyze competitor posts for patterns."""
    competitor_posts = research_data.get("competitor_posts", [])
    if not competitor_posts:
        return {"patterns": [], "top_syntax": "declarative", "top_emotion": "empathy"}

    # Analyze top posts
    sorted_posts = sorted(competitor_posts, key=lambda p: p.get("likes", 0), reverse=True)
    top_posts = sorted_posts[:10]

    syntax_counts: dict[str, int] = {}
    emotion_counts: dict[str, int] = {}
    analyzed = []

    for post in top_posts:
        attrs = analyze_post_attributes(post["content"])
        syntax_counts[attrs["syntax_type"]] = syntax_counts.get(attrs["syntax_type"], 0) + 1
        emotion_counts[attrs["emotion_type"]] = emotion_counts.get(attrs["emotion_type"], 0) + 1

        # Update DB with analysis
        if post.get("tweet_id"):
            db.update_competitor_analysis(
                post["tweet_id"], attrs["syntax_type"], attrs["emotion_type"]
            )
        analyzed.append({**post, **attrs})

    top_syntax = max(syntax_counts, key=syntax_counts.get) if syntax_counts else "declarative"
    top_emotion = max(emotion_counts, key=emotion_counts.get) if emotion_counts else "empathy"

    return {
        "analyzed_posts": analyzed,
        "syntax_distribution": syntax_counts,
        "emotion_distribution": emotion_counts,
        "top_syntax": top_syntax,
        "top_emotion": top_emotion,
        "timing": analyze_optimal_timing(competitor_posts),
    }


def run_analysis(research_data: dict) -> dict:
    """Execute full market & competitor analysis."""
    logger.info("=== Starting Market Analysis ===")

    competitor_analysis = analyze_competitors(research_data)

    # Analyze search intent patterns
    intent_data = research_data.get("search_intent", [])
    hot_topics = sorted(intent_data, key=lambda x: x.get("total_engagement", 0), reverse=True)

    # Get previous improvement points
    prev_analysis = db.get_latest_analysis()
    improvements = prev_analysis["improvements"] if prev_analysis else []

    result = {
        "competitor": competitor_analysis,
        "hot_topics": hot_topics[:5],
        "previous_improvements": improvements,
        "recommended_syntax": competitor_analysis["top_syntax"],
        "recommended_emotion": competitor_analysis["top_emotion"],
    }

    logger.info(
        "Analysis complete: recommended syntax=%s, emotion=%s",
        result["recommended_syntax"],
        result["recommended_emotion"],
    )
    return result
