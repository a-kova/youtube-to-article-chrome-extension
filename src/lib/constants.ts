/** Single place the Gemini model is pinned. Change here (and add pricing rows) to upgrade. */
export const GEMINI_MODEL = 'gemini-3.8-flash';
export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta';

export const WORDS_PER_MINUTE = 230;
export const CJK_CHARS_PER_MINUTE = 500;

export const DESCRIPTION_MAX_CHARS = 2000;
export const BLOCK_TARGET_SECONDS = 25;

/** Path E: Gemini ingests YouTube video natively at ~100 tokens/s with media_resolution low. */
export const VIDEO_TOKENS_PER_SECOND = 100;
export const MAX_VIDEO_SECONDS = 3 * 60 * 60;
/** Expected output + thinking tokens used for the path E pre-flight estimate. */
export const EXPECTED_OUTPUT_TOKENS = 3500;
export const MAX_OUTPUT_TOKENS = 16384;
