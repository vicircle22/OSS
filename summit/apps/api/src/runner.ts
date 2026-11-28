import { validateAnalysis } from '@vicircle22/ai-summit-core';
import { AnalyzerError, PROMPT_VERSION, type Analyzer } from './llm.js';
import type { Store } from './store.js';

export interface RunnerLog {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}

/**
 * In-process analysis worker (PRD F-05). Jobs run asynchronously after the HTTP
 * response; `drain()` lets tests and graceful shutdown wait for them.
 */
export class AnalysisRunner {
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly store: Store,
    private readonly pickAnalyzer: () => Analyzer,
    private readonly log: RunnerLog,
    private readonly retryDelayMs = 1000,
  ) {}

  schedule(jobId: string): void {
    const p = this.run(jobId).finally(() => this.running.delete(p));
    this.running.add(p);
  }

  async drain(): Promise<void> {
    while (this.running.size > 0) await Promise.allSettled([...this.running]);
  }

  async run(jobId: string): Promise<void> {
    const analyzer = this.pickAnalyzer();
    const job = await this.store.markJobAnalyzing(jobId, analyzer.provider);
    if (!job) return;
    const started = Date.now();
    const content = await this.store.getContent(job.contentId);
    if (!content || !content.body) {
      if (content) await this.store.failJob(job.id, 'NEEDS_TEXT');
      return;
    }
    let raw: unknown;
    try {
      raw = await this.callWithRetry(analyzer, { title: content.title, body: content.body, sourceUrl: content.sourceUrl });
    } catch (err) {
      const code = err instanceof AnalyzerError ? err.code : 'LLM_UNAVAILABLE';
      this.log.warn({ jobId, code, provider: analyzer.provider }, 'analysis failed');
      await this.store.failJob(job.id, code);
      return;
    }
    const allowedUrls = [content.sourceUrl, ...(content.body.match(/https?:\/\/[^\s)<>"']+/g) ?? [])].filter((u): u is string => !!u);
    const validated = validateAnalysis(raw, { allowedUrls });
    if (!validated.ok) {
      this.log.warn({ jobId, errors: validated.errors }, 'analysis response failed validation');
      await this.store.failJob(job.id, 'INVALID_RESPONSE');
      return;
    }
    const outcome = await this.store.completeJob(job, validated.value, {
      provider: analyzer.provider,
      model: analyzer.model,
      promptVersion: PROMPT_VERSION,
    });
    this.log.info({ jobId, outcome, provider: analyzer.provider, ms: Date.now() - started }, 'analysis finished');
  }

  /** One automatic retry for transient errors (429/5xx/timeout), then manual retry. */
  private async callWithRetry(analyzer: Analyzer, input: Parameters<Analyzer['analyze']>[0]): Promise<unknown> {
    try {
      return await analyzer.analyze(input);
    } catch (err) {
      if (!(err instanceof AnalyzerError) || !err.retryable) throw err;
      await new Promise((r) => setTimeout(r, this.retryDelayMs));
      return analyzer.analyze(input);
    }
  }
}
