"""③ Post Generation – 140-char posts with CTA and engagement hypothesis."""

import json
import logging
import re

import anthropic

from config import Config
import db

logger = logging.getLogger(__name__)

CTA_TYPES = ["save", "follow", "think", "reply", "repost"]


def _get_claude():
    return anthropic.Anthropic(api_key=Config.ANTHROPIC_API_KEY)


def generate_posts(research_data: dict, analysis_data: dict, count: int = 4) -> list[dict]:
    """Generate hypothesis posts based on research and analysis."""
    client = _get_claude()

    trends = research_data.get("trends", [])
    trend_keywords = [t["keyword"] for t in trends[:15]]
    hot_topics = analysis_data.get("hot_topics", [])
    recommended_syntax = analysis_data.get("recommended_syntax", "declarative")
    recommended_emotion = analysis_data.get("recommended_emotion", "empathy")
    previous_improvements = analysis_data.get("previous_improvements", [])

    # Build context for Claude
    competitor_examples = ""
    analyzed = analysis_data.get("competitor", {}).get("analyzed_posts", [])
    for p in analyzed[:5]:
        competitor_examples += f"- [{p.get('likes',0)}いいね] {p['content'][:80]}\n"

    improvement_context = ""
    if previous_improvements:
        improvement_context = f"\n前回の改善ポイント:\n" + "\n".join(f"- {i}" for i in previous_improvements)

    prompt = f"""あなたはX(Twitter)でバズる投稿を生成する専門家です。

## 条件
- 各投稿は必ず140文字以内
- 日本語で書く
- 各投稿に行動喚起(CTA)を含める: 保存/フォロー/思考誘導/リプライ誘導/リポスト誘導
- 構文スタイル: {recommended_syntax} (言い切り/箇条書き/煽り/ストーリー/質問形式)
- 感情: {recommended_emotion} (不安/期待/共感/危機感/ユーモア)

## トレンドキーワード
{', '.join(trend_keywords[:10]) if trend_keywords else '(なし)'}

## 話題のトピック
{json.dumps(hot_topics[:3], ensure_ascii=False) if hot_topics else '(なし)'}

## 競合の伸び投稿例
{competitor_examples if competitor_examples else '(データなし)'}
{improvement_context}

## 出力
{count}個の投稿をJSON配列で出力してください。各要素:
{{
  "content": "投稿テキスト(140字以内)",
  "cta_type": "save|follow|think|reply|repost",
  "target_emotion": "使った感情タイプ",
  "target_syntax": "使った構文タイプ",
  "trend_keywords": ["使ったキーワード"],
  "hypothesis_impressions": 予測インプレッション数(整数),
  "hypothesis_likes": 予測いいね数(整数),
  "reasoning": "なぜバズると予想するかの根拠(1文)"
}}

JSON配列のみ出力:"""

    try:
        resp = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=2000,
            messages=[{"role": "user", "content": prompt}],
        )
        text = resp.content[0].text.strip()
        # Extract JSON array
        match = re.search(r"\[.*\]", text, re.DOTALL)
        if match:
            posts = json.loads(match.group())
        else:
            logger.error("No JSON array found in Claude response")
            return []
    except Exception as e:
        logger.error("Post generation failed: %s", e)
        return []

    # Validate and save
    saved_posts = []
    for post in posts:
        content = post.get("content", "")
        if not content or len(content) > 140:
            logger.warning("Skipping post: length=%d", len(content))
            continue

        post_id = db.save_post({
            "content": content,
            "hypothesis_impressions": post.get("hypothesis_impressions", 0),
            "hypothesis_likes": post.get("hypothesis_likes", 0),
            "target_emotion": post.get("target_emotion", ""),
            "target_syntax": post.get("target_syntax", ""),
            "cta_type": post.get("cta_type", ""),
            "trend_keywords": post.get("trend_keywords", []),
        })
        saved_posts.append({**post, "id": post_id})
        logger.info("Generated post #%d: %s...", post_id, content[:40])

    logger.info("Generated %d valid posts", len(saved_posts))
    return saved_posts


def run_generation(research_data: dict, analysis_data: dict) -> list[dict]:
    """Execute post generation."""
    logger.info("=== Starting Post Generation ===")
    count = Config.MAX_POSTS_PER_DAY
    return generate_posts(research_data, analysis_data, count=count)
