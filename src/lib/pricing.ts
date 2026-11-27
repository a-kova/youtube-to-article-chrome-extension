import { GEMINI_MODEL } from './constants';
import type { PriceSnapshot, TokenUsage } from './types';

export interface PriceRow {
  model: string;
  /** Inclusive, UTC date `YYYY-MM-DD`. */
  effectiveFrom: string;
  inputPer1M: number;
  outputPer1M: number;
}

/** Date the table below was last verified against Google's published pricing. */
export const PRICING_LAST_UPDATED = '2026-11-27';

export const PRICE_TABLE: PriceRow[] = [
  { model: 'gemini-3.8-flash', effectiveFrom: '1970-01-01', inputPer1M: 0.75, outputPer1M: 3.75 },
  { model: 'gemini-3.8-flash', effectiveFrom: '2027-01-01', inputPer1M: 1.5, outputPer1M: 7.5 },
];

export function utcDate(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Price row in force on `ts` (UTC date) for `model`; latest effectiveFrom <= date wins. */
export function priceFor(
  ts: number,
  model: string = GEMINI_MODEL,
  override: { inputPer1M: number; outputPer1M: number } | null = null,
  table: PriceRow[] = PRICE_TABLE,
): PriceSnapshot {
  if (override) {
    return { ...override, effectiveFrom: 'override', overridden: true };
  }
  const date = utcDate(ts);
  const rows = table.filter((r) => r.model === model).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let chosen = rows[0];
  for (const r of rows) if (r.effectiveFrom <= date) chosen = r;
  if (!chosen) throw new Error(`No pricing for model ${model}`);
  return { inputPer1M: chosen.inputPer1M, outputPer1M: chosen.outputPer1M, effectiveFrom: chosen.effectiveFrom, overridden: false };
}

/** Thinking tokens are billed at the output rate. */
export function computeCost(usage: TokenUsage, price: Pick<PriceSnapshot, 'inputPer1M' | 'outputPer1M'>): number {
  return (usage.promptTokens * price.inputPer1M + (usage.outputTokens + usage.thoughtsTokens) * price.outputPer1M) / 1_000_000;
}

export function formatUsd(amount: number): string {
  return amount < 0.01 ? `$${amount.toFixed(4)}` : `$${amount.toFixed(2)}`;
}
