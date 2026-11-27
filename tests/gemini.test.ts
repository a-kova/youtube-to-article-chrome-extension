import { describe, expect, it } from 'vitest';
import { classifyHttpError } from '../src/lib/errors';
import { applyEvent, buildRequestBody, classifyResult, SseParser, type StreamResult } from '../src/lib/gemini';

const fresh = (): StreamResult => ({ text: '', usage: null, finishReason: null, blockReason: null });

describe('request body', () => {
  const body: any = buildRequestBody({ systemPrompt: 'sys', turns: [{ role: 'user', parts: [{ text: 'hi' }] }], lowMediaResolution: false });
  it('uses thinkingLevel low and never thinkingBudget', () => {
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(JSON.stringify(body)).not.toContain('thinkingBudget');
    expect(JSON.stringify(body)).not.toContain('minimal');
    expect(body.generationConfig.mediaResolution).toBeUndefined();
  });
  it('path E sends fileData and low media resolution', () => {
    const e: any = buildRequestBody({ systemPrompt: 's', turns: [{ role: 'user', parts: [{ fileUri: 'https://www.youtube.com/watch?v=x' }, { text: 't' }] }], lowMediaResolution: true });
    expect(e.contents[0].parts[0]).toEqual({ fileData: { fileUri: 'https://www.youtube.com/watch?v=x' } });
    expect(e.generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_LOW');
  });
});

describe('SseParser', () => {
  it('handles events split across chunks and CRLF', () => {
    const p = new SseParser();
    expect(p.push('data: {"a":1}\n\ndata: {"b"')).toEqual(['{"a":1}']);
    expect(p.push(':2}\r\n\r\n')).toEqual(['{"b":2}']);
    expect(p.push('data: {"c":3}')).toEqual([]);
    expect(p.flush()).toEqual(['{"c":3}']);
  });
});

describe('applyEvent', () => {
  it('accumulates text, skips thought parts, keeps last usage', () => {
    const r = fresh();
    applyEvent(r, { candidates: [{ content: { parts: [{ text: 'secret', thought: true }, { text: 'Hello ' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 1 } });
    applyEvent(r, { candidates: [{ content: { parts: [{ text: 'world' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 7 } });
    expect(r.text).toBe('Hello world');
    expect(r.usage).toEqual({ promptTokens: 10, outputTokens: 5, thoughtsTokens: 7 });
    expect(r.finishReason).toBe('STOP');
  });
});

describe('classification', () => {
  it('results', () => {
    expect(classifyResult({ ...fresh(), text: 'x', finishReason: 'STOP' })).toBe('ok');
    expect(classifyResult({ ...fresh(), text: 'x', finishReason: 'MAX_TOKENS' })).toBe('truncated');
    expect(classifyResult({ ...fresh(), blockReason: 'SAFETY' })).toBe('safety');
    expect(classifyResult({ ...fresh(), finishReason: 'SAFETY' })).toBe('safety');
    expect(classifyResult({ ...fresh(), finishReason: 'PROHIBITED_CONTENT' })).toBe('safety');
  });
  it('http errors', () => {
    expect(classifyHttpError(429, {})).toBe('rate_limit');
    expect(classifyHttpError(400, { error: { message: 'API key not valid. Please pass a valid API key.' } })).toBe('invalid_key');
    expect(classifyHttpError(403, {})).toBe('invalid_key');
    expect(classifyHttpError(503, {})).toBe('server');
    expect(classifyHttpError(400, { error: { message: 'bad video' } })).toBe('bad_request');
  });
});
