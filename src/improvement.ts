/**
 * ⑥ Improvement Analysis — what worked, what to discard, next improvements
 */
import type { PipelineContext, ImprovementResult } from './types';
import { getPostsWithMetrics, getCurrentCycle, saveAnalysis, getLatestAnalysis } from './db';

function buildReport(posts: any[]): string {
  return posts.map(p => {
    const hypImp = p.hypothesis_impressions || 0;
    const hypLikes = p.hypothesis_likes || 0;
    const impRatio = hypImp > 0 ? ((p.impressions / hypImp) * 100).toFixed(0) : '0';
    const likeRatio = hypLikes > 0 ? ((p.likes / hypLikes) * 100).toFixed(0) : '0';

    return `[Post #${p.id}] syntax=${p.target_syntax || '?'} | emotion=${p.target_emotion || '?'} | CTA=${p.cta_type || '?'}
  内容: ${(p.content || '').slice(0, 80)}...
  予測: imp=${hypImp}, likes=${hypLikes}
  実績: imp=${p.impressions}, likes=${p.likes}, rp=${p.reposts}, clicks=${p.profile_clicks}
  達成率: imp=${impRatio}%, likes=${likeRatio}%`;
  }).join('\n\n');
}

const MOCK_RESULT: ImprovementResult = {
  insights: [
    '煽り系の構文（provocative）が最もインプレッションが高い',
    '箇条書き＋保存CTA の組み合わせがいいね率トップ',
    '#ChatGPT, #AI副業 のキーワードが安定して伸びる',
  ],
  discarded: [
    '長文ストーリー形式はエンゲージメント率が低い',
    'ハッシュタグ3個以上はリーチが下がる傾向',
  ],
  improvements: [
    '煽り+箇条書きのハイブリッド構文を試す',
    'プロンプト系TipsとAI副業ネタを重点的に投稿',
    '保存CTAを全投稿に入れる',
    '投稿タイミングを12:00と21:00に集中させる',
  ],
  best_syntax: 'provocative',
  best_emotion: 'urgency',
  best_cta: 'save',
  summary: '煽り構文+保存CTAが最も効果的。ChatGPT/AI副業キーワードを軸に、具体的なTips型投稿を強化する。',
};

export async function runImprovement(ctx: PipelineContext): Promise<ImprovementResult> {
  ctx.log('⑥', '=== Improvement Analysis ===');

  const posts = await getPostsWithMetrics(ctx.db, 30);
  const cycle = await getCurrentCycle(ctx.db);

  if (posts.length === 0) {
    ctx.log('⑥', 'No performance data yet — skipping');
    return { insights: [], discarded: [], improvements: [] };
  }

  if (ctx.dryRun) {
    ctx.log('⑥', 'Using mock improvement analysis');
    await saveAnalysis(ctx.db, cycle, MOCK_RESULT.insights, MOCK_RESULT.improvements, MOCK_RESULT.discarded);
    ctx.log('⑥', `Cycle #${cycle} complete`);
    return MOCK_RESULT;
  }

  const report = buildReport(posts);
  const prev = await getLatestAnalysis(ctx.db);
  let prevContext = '';
  if (prev) {
    prevContext = `
前回の分析 (サイクル #${prev.cycle_number}):
- 発見: ${JSON.stringify(prev.insights)}
- 改善点: ${JSON.stringify(prev.improvements)}
- 捨てたもの: ${JSON.stringify(prev.discarded)}
`;
  }

  const prompt = `あなたはX(Twitter)マーケティングの分析専門家です。
以下の投稿パフォーマンスデータを分析し、次のサイクルの戦略を立ててください。

## パフォーマンスデータ
${report}
${prevContext}

## 分析項目
1. **何が刺さったか** (insights)
2. **何を捨てるか** (discarded)
3. **次回強化ポイント** (improvements)

## 出力 (JSON)
{
  "insights": ["..."],
  "discarded": ["..."],
  "improvements": ["..."],
  "best_syntax": "...",
  "best_emotion": "...",
  "best_cta": "...",
  "summary": "総括(1-2文)"
}

JSONのみ出力:`;

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ctx.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1500,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const data = await resp.json() as any;
    const text = data.content?.[0]?.text || '';
    const match = text.match(/\{[\s\S]*\}/);
    const result: ImprovementResult = match ? JSON.parse(match[0]) : MOCK_RESULT;

    await saveAnalysis(ctx.db, cycle, result.insights, result.improvements, result.discarded);
    ctx.log('⑥', `Cycle #${cycle} complete — ${result.summary || ''}`);
    return result;
  } catch (e: any) {
    ctx.log('⑥', `Analysis failed: ${e.message}`);
    return { insights: [], discarded: [], improvements: [] };
  }
}
