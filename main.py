"""Buzz Predictor – Main Orchestrator

Automated social media pipeline with learning loop:
  ① Market Research  →  ② Analysis  →  ③ Post Generation
  →  ④ Auto-posting  →  ⑤ Metrics  →  ⑥ Improvement
  →  Back to ① (learning loop)
"""

import argparse
import logging
import sys
import time
from datetime import datetime

import schedule

import db
from config import Config
from src.research import run_research
from src.analysis import run_analysis
from src.generator import run_generation
from src.poster import run_posting
from src.metrics import run_metrics
from src.improvement import run_improvement

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("data/buzz.log", encoding="utf-8"),
    ],
)
logger = logging.getLogger("buzz-predictor")


# ── Full Pipeline Cycle ─────────────────────────────────

def run_full_cycle():
    """Execute one complete cycle: ①→②→③→④→⑤→⑥ → loop back."""
    cycle = db.get_current_cycle()
    logger.info("========================================")
    logger.info("  Starting Cycle #%d", cycle)
    logger.info("========================================")

    # ① Market Research
    logger.info("[1/6] Market Research")
    research_data = run_research()

    # ② Market & Competitor Analysis
    logger.info("[2/6] Market Analysis")
    analysis_data = run_analysis(research_data)

    # ③ Post Generation
    logger.info("[3/6] Post Generation")
    generated = run_generation(research_data, analysis_data)
    logger.info("Generated %d posts", len(generated))

    # ④ Auto-posting
    logger.info("[4/6] Auto-posting")
    posted = run_posting()
    logger.info("Posted %d tweets", len(posted))

    # ⑤ Performance Measurement (measure previous posts)
    logger.info("[5/6] Performance Measurement")
    metrics = run_metrics()
    logger.info("Measured %d posts", len(metrics))

    # ⑥ Improvement Analysis
    logger.info("[6/6] Improvement Analysis")
    improvements = run_improvement()

    logger.info("========================================")
    logger.info("  Cycle #%d Complete", cycle)
    logger.info("  Summary: %s", improvements.get("summary", "N/A"))
    logger.info("========================================")

    return {
        "cycle": cycle,
        "research": research_data,
        "analysis": analysis_data,
        "generated": generated,
        "posted": posted,
        "metrics": metrics,
        "improvements": improvements,
    }


# ── Individual Stage Runners ────────────────────────────

def run_generate_and_post():
    """Quick cycle: research → analyze → generate → post."""
    research_data = run_research()
    analysis_data = run_analysis(research_data)
    generated = run_generation(research_data, analysis_data)
    posted = run_posting()
    return {"generated": len(generated), "posted": len(posted)}


def run_measure_and_improve():
    """Quick cycle: measure metrics → run improvement analysis."""
    metrics = run_metrics()
    improvements = run_improvement()
    return {"measured": len(metrics), "improvements": improvements}


# ── Scheduler ───────────────────────────────────────────

def start_scheduler():
    """Run the full loop on a schedule.

    Default schedule:
    - Full cycle: once daily at 07:00
    - Post queue: at configured POST_TIMES
    - Metrics collection: every 6 hours
    - Improvement analysis: once daily at 23:00
    """
    logger.info("Starting scheduler...")
    logger.info("Post times: %s", Config.POST_TIMES)

    # Daily full cycle
    schedule.every().day.at("07:00").do(run_full_cycle)

    # Post at configured times
    for post_time in Config.POST_TIMES:
        schedule.every().day.at(post_time).do(run_posting)

    # Metrics collection every 6 hours
    schedule.every(6).hours.do(run_metrics)

    # Nightly improvement analysis
    schedule.every().day.at("23:00").do(run_measure_and_improve)

    logger.info("Scheduler started. Waiting for scheduled tasks...")
    while True:
        schedule.run_pending()
        time.sleep(60)


# ── CLI ─────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Buzz Predictor - X automation pipeline")
    parser.add_argument("--dry-run", action="store_true", help="Run with mock data (no API calls)")
    sub = parser.add_subparsers(dest="command")

    sub.add_parser("cycle", help="Run one full cycle (①→⑥)")
    sub.add_parser("research", help="① Market research only")
    sub.add_parser("analyze", help="① Research + ② Analysis")
    sub.add_parser("generate", help="①②③ Research → Analyze → Generate")
    sub.add_parser("post", help="④ Post queued tweets")
    sub.add_parser("metrics", help="⑤ Collect metrics")
    sub.add_parser("improve", help="⑤⑥ Metrics + Improvement")
    sub.add_parser("schedule", help="Start scheduled automation loop")
    sub.add_parser("init", help="Initialize database")

    args = parser.parse_args()

    if args.dry_run:
        Config.DRY_RUN = True
        logger.info("*** DRY RUN MODE — using mock data, no API calls ***")

    # Always ensure DB exists
    db.init_db()

    if args.command == "cycle":
        run_full_cycle()
    elif args.command == "research":
        data = run_research()
        logger.info("Trends: %d, Competitor posts: %d", len(data["trends"]), len(data["competitor_posts"]))
    elif args.command == "analyze":
        research = run_research()
        analysis = run_analysis(research)
        logger.info("Recommended: syntax=%s, emotion=%s", analysis["recommended_syntax"], analysis["recommended_emotion"])
    elif args.command == "generate":
        research = run_research()
        analysis = run_analysis(research)
        posts = run_generation(research, analysis)
        for p in posts:
            logger.info("  → %s", p["content"])
    elif args.command == "post":
        posted = run_posting()
        logger.info("Posted %d tweets", len(posted))
    elif args.command == "metrics":
        metrics = run_metrics()
        for m in metrics:
            logger.info("  → #%s: imp=%d, likes=%d", m["post_id"], m["impressions"], m["likes"])
    elif args.command == "improve":
        result = run_measure_and_improve()
        logger.info("Summary: %s", result["improvements"].get("summary", "N/A"))
    elif args.command == "schedule":
        start_scheduler()
    elif args.command == "init":
        logger.info("Database initialized at %s", Config.DB_PATH)
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
