/**
 * Pipeline Orchestrator — ties all 6 stages into the learning loop
 *
 * ① Research → ② Analysis → ③ Generation → ④ Posting → ⑤ Metrics → ⑥ Improvement → ①
 */
import type { Env, PipelineContext, ImprovementResult } from './types';
import { runResearch } from './research';
import { runAnalysis } from './analysis';
import { runGeneration } from './generator';
import { runPosting } from './poster';
import { runMetrics } from './metrics';
import { runImprovement } from './improvement';
import { getCurrentCycle } from './db';

export function createContext(env: Env, dryRun: boolean): PipelineContext {
  const logs: string[] = [];
  return {
    env,
    db: env.DB,
    dryRun,
    logs,
    log(stage: string, msg: string) {
      const line = `[${stage}] ${msg}`;
      logs.push(line);
      console.log(line);
    },
  };
}

/** Full cycle: ①→②→③→④→⑤→⑥ */
export async function runFullCycle(ctx: PipelineContext) {
  const cycle = await getCurrentCycle(ctx.db);
  ctx.log('MAIN', `========== Starting Cycle #${cycle} ==========`);

  // ① Market Research
  ctx.log('MAIN', '[1/6] Market Research');
  const research = await runResearch(ctx);

  // ② Analysis
  ctx.log('MAIN', '[2/6] Market Analysis');
  const analysis = await runAnalysis(ctx, research);

  // ③ Post Generation
  ctx.log('MAIN', '[3/6] Post Generation');
  const generated = await runGeneration(ctx, research, analysis);
  ctx.log('MAIN', `Generated ${generated.length} posts`);

  // ④ Auto-posting
  ctx.log('MAIN', '[4/6] Auto-posting');
  const posted = await runPosting(ctx);
  ctx.log('MAIN', `Posted ${posted.length} tweets`);

  // ⑤ Performance Measurement
  ctx.log('MAIN', '[5/6] Performance Measurement');
  const metrics = await runMetrics(ctx);
  ctx.log('MAIN', `Measured ${metrics.length} posts`);

  // ⑥ Improvement Analysis
  ctx.log('MAIN', '[6/6] Improvement Analysis');
  const improvements = await runImprovement(ctx);

  ctx.log('MAIN', `========== Cycle #${cycle} Complete ==========`);
  ctx.log('MAIN', `Summary: ${improvements.summary || 'N/A'}`);

  return {
    cycle,
    generated: generated.length,
    posted: posted.length,
    measured: metrics.length,
    improvements,
    logs: ctx.logs,
  };
}

/** Quick cycle: research → analyze → generate → post */
export async function runGenerateAndPost(ctx: PipelineContext) {
  const research = await runResearch(ctx);
  const analysis = await runAnalysis(ctx, research);
  const generated = await runGeneration(ctx, research, analysis);
  const posted = await runPosting(ctx);
  return { generated: generated.length, posted: posted.length, logs: ctx.logs };
}

/** Quick cycle: measure → improve */
export async function runMeasureAndImprove(ctx: PipelineContext) {
  const metrics = await runMetrics(ctx);
  const improvements = await runImprovement(ctx);
  return { measured: metrics.length, improvements, logs: ctx.logs };
}
