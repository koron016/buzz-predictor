export interface Env {
  DB: D1Database;
  TWITTER_API_KEY: string;
  TWITTER_API_SECRET: string;
  TWITTER_ACCESS_TOKEN: string;
  TWITTER_ACCESS_SECRET: string;
  TWITTER_BEARER_TOKEN: string;
  ANTHROPIC_API_KEY: string;
  COMPETITOR_ACCOUNTS: string;
  TARGET_TOPICS: string;
  MAX_POSTS_PER_DAY: string;
}

export interface Trend {
  keyword: string;
  volume: number;
  source: string;
}

export interface CompetitorPost {
  author: string;
  tweet_id: string;
  content: string;
  impressions: number;
  likes: number;
  reposts: number;
  syntax_type?: string;
  emotion_type?: string;
}

export interface GeneratedPost {
  id?: number;
  content: string;
  tweet_id?: string;
  hypothesis_impressions: number;
  hypothesis_likes: number;
  target_emotion: string;
  target_syntax: string;
  cta_type: string;
  trend_keywords: string[];
  reasoning?: string;
  posted_at?: string;
}

export interface PostMetrics {
  impressions: number;
  likes: number;
  reposts: number;
  replies: number;
  profile_clicks: number;
}

export interface PostWithMetrics extends GeneratedPost {
  impressions: number;
  likes: number;
  reposts: number;
  replies: number;
  profile_clicks: number;
}

export interface SearchIntent {
  topic: string;
  query: string;
  tweet_count: number;
  total_engagement: number;
}

export interface ResearchData {
  trends: Trend[];
  competitor_posts: CompetitorPost[];
  search_intent: SearchIntent[];
  fetched_at: string;
}

export interface AnalysisResult {
  competitor: {
    analyzed_posts: (CompetitorPost & PostAttributes)[];
    syntax_distribution: Record<string, number>;
    emotion_distribution: Record<string, number>;
    top_syntax: string;
    top_emotion: string;
  };
  hot_topics: SearchIntent[];
  previous_improvements: string[];
  recommended_syntax: string;
  recommended_emotion: string;
}

export interface PostAttributes {
  syntax_type: string;
  emotion_type: string;
  info_granularity: string;
  has_cta: boolean;
  hook_strength: number;
}

export interface ImprovementResult {
  insights: string[];
  discarded: string[];
  improvements: string[];
  best_syntax?: string;
  best_emotion?: string;
  best_cta?: string;
  summary?: string;
}

export interface CycleResult {
  cycle: number;
  research: ResearchData;
  analysis: AnalysisResult;
  generated: GeneratedPost[];
  posted: GeneratedPost[];
  metrics: { post_id: number; content: string } & PostMetrics[];
  improvements: ImprovementResult;
}

export interface PipelineContext {
  env: Env;
  db: D1Database;
  dryRun: boolean;
  log: (stage: string, msg: string) => void;
  logs: string[];
}
