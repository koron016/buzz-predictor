/**
 * ② Market & Competitor Analysis — syntax, emotion, granularity, timing
 */
import type { PipelineContext, ResearchData, AnalysisResult, PostAttributes, CompetitorPost } from './types';
import { updateCompetitorAnalysis, getLatestAnalysis } from './db';

const SYNTAX_TYPES = ['declarative', 'bullet', 'provocative', 'storytelling', 'question'];
const EMOTION_TYPES = ['anxiety', 'expectation', 'empathy', 'urgency', 'humor'];

// ── Mock Analysis ─────────────────────────────────

function mockAnalyze(content: string): PostAttributes {
  const syntax = content.includes('\n') && (content.includes('・') || content.includes('①') || content.includes('1.'))
    ? 'bullet'
    : content.includes('？') || content.includes('まだ') || content.includes('悲報')
      ? 'provocative'
      : content.includes('?') ? 'question' : 'declarative';

  const emotion = content.includes('損') || content.includes('悲報') || content.includes('まだ')
    ? 'urgency'
    : content.includes('稼') || content.includes('最速')
      ? 'expectation'
      : content.includes('正直') || content.includes('99%')
        ? 'empathy'
        : content.includes('知らない') ? 'anxiety' : 'humor';

  return {
    syntax_type: syntax,
    emotion_type: emotion,
    info_granularity: content.includes('①') || content.includes('1.') ? 'summary' : 'opinion',
    has_cta: ['フォロー', '保存', 'リプ'].some(w => content.includes(w)),
    hook_strength: 6 + Math.floor(Math.random() * 4),
  };
}

// ── Claude Analysis ───────────────────────────────

async function analyzeWithClaude(ctx: PipelineContext, content: string): Promise<PostAttributes> {
  if (ctx.dryRun) return mockAnalyze(content);

  const prompt = `以下のツイートを分析してください。JSON形式で回答してください。

ツイート:
「${content}」

以下の項目を判定:
1. syntax_type: 構文タイプ (${SYNTAX_TYPES.join(', ')} のいずれか)
2. emotion_type: 感情タイプ (${EMOTION_TYPES.join(', ')} のいずれか)
3. info_granularity: 情報粒度 ("primary" = 一次情報, "summary" = 要約, "opinion" = 意見)
4. has_cta: 行動喚起があるか (true/false)
5. hook_strength: フックの強さ (1-10)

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
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const data = await resp.json() as any;
    const text = data.content?.[0]?.text || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
  } catch (e: any) {
    ctx.log('②', `Claude analysis failed: ${e.message}`);
  }

  return mockAnalyze(content);
}

// ── Public ────────────────────────────────────────

export async function runAnalysis(ctx: PipelineContext, research: ResearchData): Promise<AnalysisResult> {
  ctx.log('②', '=== Market Analysis ===');

  const posts = research.competitor_posts;
  const sorted = [...posts].sort((a, b) => b.likes - a.likes).slice(0, 10);

  const syntaxCounts: Record<string, number> = {};
  const emotionCounts: Record<string, number> = {};
  const analyzed: (CompetitorPost & PostAttributes)[] = [];

  for (const post of sorted) {
    const attrs = await analyzeWithClaude(ctx, post.content);
    syntaxCounts[attrs.syntax_type] = (syntaxCounts[attrs.syntax_type] || 0) + 1;
    emotionCounts[attrs.emotion_type] = (emotionCounts[attrs.emotion_type] || 0) + 1;

    if (post.tweet_id) {
      await updateCompetitorAnalysis(ctx.db, post.tweet_id, attrs.syntax_type, attrs.emotion_type);
    }
    analyzed.push({ ...post, ...attrs });
  }

  const topSyntax = Object.entries(syntaxCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'declarative';
  const topEmotion = Object.entries(emotionCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'empathy';

  const hotTopics = [...research.search_intent].sort((a, b) => b.total_engagement - a.total_engagement).slice(0, 5);

  const prev = await getLatestAnalysis(ctx.db);
  const improvements = prev?.improvements || [];

  ctx.log('②', `Analysis complete: syntax=${topSyntax}, emotion=${topEmotion}`);

  return {
    competitor: {
      analyzed_posts: analyzed,
      syntax_distribution: syntaxCounts,
      emotion_distribution: emotionCounts,
      top_syntax: topSyntax,
      top_emotion: topEmotion,
    },
    hot_topics: hotTopics,
    previous_improvements: improvements,
    recommended_syntax: topSyntax,
    recommended_emotion: topEmotion,
  };
}
