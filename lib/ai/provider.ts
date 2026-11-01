import type { AiFeatureCode } from '@/lib/ai/rules';

/**
 * AI provider interface (AI Features Spec §0.1.3 fail-safe + §0.5).
 *
 * Local Mode never calls a model: `runAiJson` falls back to the
 * deterministic text supplied by the feature. Live Mode registers a
 * real provider once per session; identical requests are cached and
 * a slow (>timeout) provider is treated as down.
 */

export interface AiJsonRequest {
  feature: AiFeatureCode;
  language: 'ar' | 'en';
  system: string;
  userJson: unknown;
  temperature?: number;
  timeoutMs?: number;
}

export interface AiOutcome {
  text: string | null;
  model: string;
  status: 'ok' | 'error' | 'fallback';
  latencyMs: number;
}

export type AiProvider = (req: AiJsonRequest) => Promise<AiOutcome>;

/** The Local Mode provider: always "down", always fall back. */
export const noProvider: AiProvider = async () => ({
  text: null,
  model: 'rules',
  status: 'fallback',
  latencyMs: 0,
});

let activeProvider: AiProvider = noProvider;

/** Live Mode bootstrapping calls this once when credentials exist. */
export function setActiveProvider(provider: AiProvider | null): void {
  activeProvider = provider ?? noProvider;
}

export function hasAiProvider(): boolean {
  return activeProvider !== noProvider;
}

interface CacheEntry {
  outcome: AiOutcome;
  at: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX = 100;
const cache = new Map<string, CacheEntry>();

function cacheKey(req: AiJsonRequest): string {
  return `${req.feature}|${req.language}|${req.system}|${JSON.stringify(req.userJson)}`;
}

/**
 * Run an AI text task with the spec guarantees: structured input,
 * temperature kept low by the caller, hard timeout, cache of identical
 * requests, deterministic fallback whenever the model is absent,
 * fails or returns nothing.
 */
export async function runAiJson(
  req: AiJsonRequest,
  fallbackText: () => string
): Promise<{ text: string; outcome: AiOutcome }> {
  const key = cacheKey(req);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS && cached.outcome.text) {
    return { text: cached.outcome.text, outcome: cached.outcome };
  }

  const started = Date.now();
  const timeoutMs = req.timeoutMs ?? 5000;
  let outcome: AiOutcome;
  try {
    outcome = await withTimeout(
      activeProvider({ ...req, timeoutMs }),
      timeoutMs
    );
  } catch {
    outcome = {
      text: null,
      model: 'unknown',
      status: 'fallback',
      latencyMs: Date.now() - started,
    };
  }

  if (outcome.status !== 'ok' || !outcome.text) {
    if (outcome.status === 'ok') outcome = { ...outcome, status: 'fallback' };
    return { text: fallbackText(), outcome };
  }

  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { outcome, at: Date.now() });
  return { text: outcome.text, outcome };
}

function withTimeout(promise: Promise<AiOutcome>, ms: number): Promise<AiOutcome> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('ai_timeout')), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err: unknown) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/** Test seam: drop memoized outcomes between cases. */
export function clearAiCache(): void {
  cache.clear();
}
