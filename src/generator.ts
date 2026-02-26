/**
 * ③ Post Generation — 140-char posts with CTA and engagement hypothesis
 */
import type { PipelineContext, ResearchData, AnalysisResult, GeneratedPost } from './types';
import { savePost } from './db';

const MOCK_POSTS: GeneratedPost[] = [
  {
    content: 'AIで副業始めて3ヶ月。月収が本業超えた。\n\nやったことはシンプル\n・毎日1時間だけAIに触る\n・売れてる型をパクる\n・改善を回し続ける\n\n保存して今日から始めよう',
    cta_type: 'save', target_emotion: 'expectation', target_syntax: 'bullet',
    trend_keywords: ['#AI副業', '収益化'], hypothesis_impressions: 15000, hypothesis_likes: 280,
    reasoning: '具体的な成功体験+再現可能なステップで共感と期待を喚起',
  },
  {
    content: '【知らないと損】ChatGPTのプロンプト、9割の人が間違えてる。\n\n「○○して」じゃなくて「あなたは○○の専門家です」から始めるだけで出力が激変する。\n\nフォローで最新AI活用術を配信中',
    cta_type: 'follow', target_emotion: 'urgency', target_syntax: 'provocative',
    trend_keywords: ['#ChatGPT', 'プロンプト'], hypothesis_impressions: 22000, hypothesis_likes: 410,
    reasoning: '9割が間違いという煽り+すぐ使えるTipsで保存・フォロー誘導',
  },
  {
    content: 'SNS自動化したら人生変わった話。\n\n以前:毎日2時間かけて投稿作成\n今:AIが分析→生成→投稿まで全自動\n\n空いた時間で新しい事業を始められた。\n\nどう思う？リプで教えて',
    cta_type: 'reply', target_emotion: 'empathy', target_syntax: 'storytelling',
    trend_keywords: ['自動化', '#SNS運用'], hypothesis_impressions: 12000, hypothesis_likes: 195,
    reasoning: 'ビフォーアフター形式+問いかけでエンゲージメント誘導',
  },
  {
    content: '生成AIを使いこなせる人と使えない人の差、どんどん広がってる。\n\n今から始めても遅くない。でも来年だと手遅れかも。\n\n始め方をまとめたので保存推奨です',
    cta_type: 'save', target_emotion: 'anxiety', target_syntax: 'declarative',
    trend_keywords: ['#生成AI', '#AI副業'], hypothesis_impressions: 18000, hypothesis_likes: 340,
    reasoning: '危機感を煽りつつ希望を示す構文で行動を促す',
  },
];

export async function runGeneration(
  ctx: PipelineContext, research: ResearchData, analysis: AnalysisResult
): Promise<GeneratedPost[]> {
  ctx.log('③', '=== Post Generation ===');

  const count = parseInt(ctx.env.MAX_POSTS_PER_DAY || '4');

  if (ctx.dryRun) {
    ctx.log('③', 'Using mock generated posts');
    const saved: GeneratedPost[] = [];
    for (const post of MOCK_POSTS.slice(0, count)) {
      const id = await savePost(ctx.db, post);
      saved.push({ ...post, id });
      ctx.log('③', `Generated post #${id}: ${post.content.slice(0, 40)}...`);
    }
    ctx.log('③', `Generated ${saved.length} valid posts`);
    return saved;
  }

  // Build Claude prompt
  const trendKw = research.trends.slice(0, 10).map(t => t.keyword).join(', ');
  const hotTopics = JSON.stringify(analysis.hot_topics.slice(0, 3));
  const compExamples = analysis.competitor.analyzed_posts.slice(0, 5)
    .map(p => `- [${p.likes}いいね] ${p.content.slice(0, 80)}`).join('\n');
  const prevImprovements = analysis.previous_improvements.length
    ? '\n前回の改善ポイント:\n' + analysis.previous_improvements.map(i => `- ${i}`).join('\n')
    : '';

  const prompt = `あなたはX(Twitter)でバズる投稿を生成する専門家です。

## 条件
- 各投稿は必ず140文字以内
- 日本語で書く
- 各投稿に行動喚起(CTA)を含める
- 構文スタイル: ${analysis.recommended_syntax}
- 感情: ${analysis.recommended_emotion}

## トレンドキーワード
${trendKw || '(なし)'}

## 話題のトピック
${hotTopics || '(なし)'}

## 競合の伸び投稿例
${compExamples || '(データなし)'}
${prevImprovements}

## 出力
${count}個の投稿をJSON配列で出力してください。各要素:
{
  "content": "投稿テキスト(140字以内)",
  "cta_type": "save|follow|think|reply|repost",
  "target_emotion": "使った感情タイプ",
  "target_syntax": "使った構文タイプ",
  "trend_keywords": ["使ったキーワード"],
  "hypothesis_impressions": 予測インプレッション数,
  "hypothesis_likes": 予測いいね数,
  "reasoning": "根拠(1文)"
}

JSON配列のみ出力:`;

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
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const data = await resp.json() as any;
    const text = data.content?.[0]?.text || '';
    const match = text.match(/\[[\s\S]*\]/);
    if (!match) {
      ctx.log('③', 'No JSON array in Claude response');
      return [];
    }

    const posts: GeneratedPost[] = JSON.parse(match[0]);
    const saved: GeneratedPost[] = [];

    for (const post of posts) {
      if (!post.content || post.content.length > 140) continue;
      const id = await savePost(ctx.db, post);
      saved.push({ ...post, id });
      ctx.log('③', `Generated post #${id}: ${post.content.slice(0, 40)}...`);
    }

    ctx.log('③', `Generated ${saved.length} valid posts`);
    return saved;
  } catch (e: any) {
    ctx.log('③', `Post generation failed: ${e.message}`);
    return [];
  }
}
