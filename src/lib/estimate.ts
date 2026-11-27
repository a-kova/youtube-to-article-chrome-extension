import { EXPECTED_OUTPUT_TOKENS, GEMINI_MODEL, MAX_VIDEO_SECONDS, VIDEO_TOKENS_PER_SECOND } from './constants';
import { computeCost, priceFor } from './pricing';

export interface VideoEstimate {
  tooLong: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** Pre-flight estimate for path E (Gemini watches the video). Input = duration x ~100 tok/s. */
export function estimateVideoRun(
  durationSec: number,
  now: number = Date.now(),
  override: { inputPer1M: number; outputPer1M: number } | null = null,
): VideoEstimate {
  const inputTokens = Math.round(durationSec * VIDEO_TOKENS_PER_SECOND) + 500;
  const outputTokens = EXPECTED_OUTPUT_TOKENS;
  const price = priceFor(now, GEMINI_MODEL, override);
  return {
    tooLong: durationSec > MAX_VIDEO_SECONDS,
    inputTokens,
    outputTokens,
    costUsd: computeCost({ promptTokens: inputTokens, outputTokens, thoughtsTokens: 0 }, price),
  };
}
