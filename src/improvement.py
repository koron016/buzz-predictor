"""⑥ Improvement Analysis – what worked, what to discard, next improvements."""

import json
import logging
import re

import anthropic

from config import Config
import db

logger = logging.getLogger(__name__)


def _get_claude():
    return anthropic.Anthropic(api_key=Config.ANTHROPIC_API_KEY)


def build_performance_report() -> str:
    """Build a text report of post performance for Claude to analyze."""
    posts = db.get_posts_with_metrics(limit=30)
    if not posts:
        return ""

    lines = []
    for p in posts:
        hyp_imp = p.get("hypothesis_impressions", 0)
        hyp_likes = p.get("hypothesis_likes", 0)
        act_imp = p.get("impressions", 0)
        act_likes = p.get("likes", 0)
        imp_ratio = (act_imp / hyp_imp * 100) if hyp_imp > 0 else 0
        like_ratio = (act_likes / hyp_likes * 100) if hyp_likes > 0 else 0

        lines.append(
            f"[Post #{p['id']}] "
            f"構文={p.get('target_syntax','?')} | 感情={p.get('target_emotion','?')} | CTA={p.get('cta_type','?')}\n"
            f"  内容: {p['content'][:80]}...\n"
            f"  予測: imp={hyp_imp}, likes={hyp_likes}\n"
            f"  実績: imp={act_imp}, likes={act_likes}, rp={p.get('reposts',0)}, clicks={p.get('profile_clicks',0)}\n"
            f"  達成率: imp={imp_ratio:.0f}%, likes={like_ratio:.0f}%"
        )

    return "\n\n".join(lines)


def run_improvement() -> dict:
    """Execute improvement analysis using Claude."""
    logger.info("=== Starting Improvement Analysis ===")

    report = build_performance_report()
    if not report:
        logger.info("No performance data yet — skipping analysis")
        return {"insights": [], "improvements": [], "discarded": []}

    prev = db.get_latest_analysis()
    prev_context = ""
    if prev:
        prev_context = f"""
前回の分析 (サイクル #{prev['cycle_number']}):
- 発見: {json.dumps(prev['insights'], ensure_ascii=False)}
- 改善点: {json.dumps(prev['improvements'], ensure_ascii=False)}
- 捨てたもの: {json.dumps(prev['discarded'], ensure_ascii=False)}
"""

    if Config.DRY_RUN:
        logger.info("[DRY RUN] Using mock improvement analysis")
        result = {
            "insights": [
                "煽り系の構文（provocative）が最もインプレッションが高い",
                "箇条書き＋保存CTA の組み合わせがいいね率トップ",
                "#ChatGPT, #AI副業 のキーワードが安定して伸びる",
            ],
            "discarded": [
                "長文ストーリー形式はエンゲージメント率が低い",
                "ハッシュタグ3個以上はリーチが下がる傾向",
            ],
            "improvements": [
                "煽り+箇条書きのハイブリッド構文を試す",
                "プロンプト系TipsとAI副業ネタを重点的に投稿",
                "保存CTAを全投稿に入れる",
                "投稿タイミングを12:00と21:00に集中させる",
            ],
            "best_syntax": "provocative",
            "best_emotion": "urgency",
            "best_cta": "save",
            "summary": "煽り構文+保存CTAが最も効果的。ChatGPT/AI副業キーワードを軸に、具体的なTips型投稿を強化する。",
        }
        cycle = db.get_current_cycle()
        db.save_analysis(cycle, result["insights"], result["improvements"], result["discarded"])
        logger.info("Improvement analysis complete (cycle #%d)", cycle)
        return result

    client = _get_claude()
    prompt = f"""あなたはX(Twitter)マーケティングの分析専門家です。
以下の投稿パフォーマンスデータを分析し、次のサイクルの戦略を立ててください。

## パフォーマンスデータ
{report}
{prev_context}

## 分析項目
1. **何が刺さったか** (insights): 高パフォーマンスの投稿に共通するパターン
2. **何を捨てるか** (discarded): 低パフォーマンスのアプローチ
3. **次回強化ポイント** (improvements): 次サイクルで試すべき具体的な改善

## 出力 (JSON)
{{
  "insights": ["刺さったポイント1", "刺さったポイント2", ...],
  "discarded": ["捨てるアプローチ1", ...],
  "improvements": ["改善ポイント1", "改善ポイント2", ...],
  "best_syntax": "最もパフォーマンスが良かった構文タイプ",
  "best_emotion": "最もパフォーマンスが良かった感情タイプ",
  "best_cta": "最もパフォーマンスが良かったCTAタイプ",
  "summary": "総括(1-2文)"
}}

JSONのみ出力:"""

    try:
        resp = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
        )
        text = resp.content[0].text.strip()
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            result = json.loads(match.group())
        else:
            logger.error("No JSON found in improvement analysis response")
            result = {"insights": [], "improvements": [], "discarded": []}
    except Exception as e:
        logger.error("Improvement analysis failed: %s", e)
        result = {"insights": [], "improvements": [], "discarded": []}

    # Save to DB
    cycle = db.get_current_cycle()
    db.save_analysis(
        cycle,
        result.get("insights", []),
        result.get("improvements", []),
        result.get("discarded", []),
    )

    logger.info("Improvement analysis complete (cycle #%d)", cycle)
    logger.info("Insights: %s", result.get("insights", []))
    logger.info("Discarded: %s", result.get("discarded", []))
    logger.info("Improvements: %s", result.get("improvements", []))

    return result
