# buzz-predictor

X(Twitter) 自動投稿 & バズ予測パイプライン

## Architecture

```
① 市場調査 → ② 分析 → ③ 投稿生成 → ④ 自動投稿 → ⑤ 効果測定 → ⑥ 改善分析 → ①へ戻る
```

| Stage | Module | Description |
|-------|--------|-------------|
| ① 市場調査 | `src/research.py` | Xトレンド取得、競合投稿収集、検索意図分析 |
| ② 分析 | `src/analysis.py` | 構文・感情・情報粒度・タイミング分析 (Claude) |
| ③ 投稿生成 | `src/generator.py` | 140字投稿生成、CTA付き、仮説imp付き (Claude) |
| ④ 自動投稿 | `src/poster.py` | Twitter API v2 で自動投稿 |
| ⑤ 効果測定 | `src/metrics.py` | impressions, likes, reposts, profile_clicks 取得 |
| ⑥ 改善分析 | `src/improvement.py` | 何が刺さったか / 捨てるか / 強化ポイント (Claude) |

## Setup

```bash
pip install -r requirements.txt
cp .env.example .env   # Edit with your API keys
python main.py init     # Initialize database
```

## Usage

```bash
# Run one full cycle (①→⑥)
python main.py cycle

# Individual stages
python main.py research   # ① Market research
python main.py analyze    # ①② Research + Analysis
python main.py generate   # ①②③ Research → Analyze → Generate
python main.py post       # ④ Post queued tweets
python main.py metrics    # ⑤ Collect metrics
python main.py improve    # ⑤⑥ Metrics + Improvement

# Automated scheduler (runs continuously)
python main.py schedule
```

## Required API Keys

- **Twitter/X API v2**: API Key, Secret, Access Token, Bearer Token (write access required)
- **Anthropic Claude API**: For post generation and analysis
