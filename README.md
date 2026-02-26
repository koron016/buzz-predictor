# buzz-predictor

X(Twitter) 自動投稿 & バズ予測パイプライン — Cloudflare Workers + D1

## Architecture

```
① 市場調査 → ② 分析 → ③ 投稿生成 → ④ 自動投稿 → ⑤ 効果測定 → ⑥ 改善分析 → ①へ戻る
```

| Stage | File | Description |
|-------|------|-------------|
| ① 市場調査 | `src/research.ts` | Xトレンド取得、競合投稿収集、検索意図分析 |
| ② 分析 | `src/analysis.ts` | 構文・感情・情報粒度・タイミング分析 (Claude) |
| ③ 投稿生成 | `src/generator.ts` | 140字投稿生成、CTA付き、仮説imp付き (Claude) |
| ④ 自動投稿 | `src/poster.ts` | Twitter API v2 + OAuth 1.0a で自動投稿 |
| ⑤ 効果測定 | `src/metrics.ts` | impressions, likes, reposts, profile_clicks 取得 |
| ⑥ 改善分析 | `src/improvement.ts` | 何が刺さったか / 捨てるか / 強化ポイント (Claude) |

**Infrastructure:**
- **Cloudflare Workers** — serverless compute
- **Cloudflare D1** — SQLite at the edge
- **Cron Triggers** — automated scheduling (no server needed)

## Setup

```bash
npm install

# Create D1 database
wrangler d1 create buzz-db
# → Update database_id in wrangler.toml

# Initialize schema
npm run db:init          # local
npm run db:init:remote   # production

# Set secrets
wrangler secret put TWITTER_API_KEY
wrangler secret put TWITTER_API_SECRET
wrangler secret put TWITTER_ACCESS_TOKEN
wrangler secret put TWITTER_ACCESS_SECRET
wrangler secret put TWITTER_BEARER_TOKEN
wrangler secret put ANTHROPIC_API_KEY
```

## Usage

```bash
# Local development
npm run dev

# Deploy to Cloudflare
npm run deploy
```

### API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Dashboard (trends, posts, analysis) |
| POST/GET | `/cycle?dry_run=1` | Full cycle ①→⑥ |
| POST | `/research` | ① Market research |
| POST | `/generate` | ①②③ Research → Generate |
| POST | `/post` | ④ Post queued tweets |
| POST | `/metrics` | ⑤ Collect metrics |
| POST | `/improve` | ⑤⑥ Metrics + Improvement |

Add `?dry_run=1` to any endpoint to run with mock data.

### Cron Schedule (auto)

| Time (JST) | Action |
|-------------|--------|
| 07:00 | Full cycle ①→⑥ |
| 12:00 | Post queued tweets |
| Every 6h | Collect metrics |
| 23:00 | Improvement analysis |
