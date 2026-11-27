export type GeminiErrorKind = 'invalid_key' | 'rate_limit' | 'safety' | 'truncated' | 'network' | 'bad_request' | 'server' | 'aborted';

export class GeminiError extends Error {
  constructor(
    public kind: GeminiErrorKind,
    public raw?: unknown,
    public status?: number,
    /** Text/usage received before the failure, so partial calls can still be billed and kept. */
    public partial?: unknown,
  ) {
    super(friendlyMessage(kind));
  }
}

export function friendlyMessage(kind: GeminiErrorKind): string {
  switch (kind) {
    case 'invalid_key':
      return 'Your Gemini API key was rejected. Check it in the extension options.';
    case 'rate_limit':
      return 'Gemini says you are sending too many requests or have used up your quota. Wait a minute and retry.';
    case 'safety':
      return 'Gemini declined to write this article because the content tripped a safety filter.';
    case 'truncated':
      return 'The article was cut off because it hit the maximum length. You can keep the partial text and continue it.';
    case 'network':
      return 'Could not reach Gemini. Check your internet connection and retry.';
    case 'bad_request':
      return 'Gemini could not process this request (for example the video is too long or not accessible). See the console for details.';
    case 'server':
      return 'Gemini had a temporary problem. Please retry in a moment.';
    case 'aborted':
      return 'Generation was stopped.';
  }
}

/** Map an HTTP error response to a GeminiError kind. */
export function classifyHttpError(status: number, body: any): GeminiErrorKind {
  const msg = String(body?.error?.message ?? '').toLowerCase();
  const reason = JSON.stringify(body?.error?.details ?? '').toLowerCase();
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'invalid_key';
  if (status === 400 && (msg.includes('api key') || reason.includes('api_key_invalid'))) return 'invalid_key';
  if (status >= 500) return 'server';
  return 'bad_request';
}

export const SAFETY_FINISH_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY']);
