import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  generateGeminiContentWithFallback,
  getGeminiErrorStatus,
  getGeminiFallbackModel,
  getGeminiModel,
  getGeminiModelCandidates,
  isRetryableGeminiError,
} from '../lib/gemini-config.mjs';

test('uses the stable Flash model and the documented free-tier Flash Lite fallback by default', () => {
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.8-flash');
  assert.equal(DEFAULT_GEMINI_FALLBACK_MODEL, 'gemini-3.1-flash-lite');
  assert.equal(getGeminiModel({}), 'gemini-3.8-flash');
  assert.equal(getGeminiFallbackModel({}), 'gemini-3.1-flash-lite');
  assert.deepEqual(getGeminiModelCandidates({}), ['gemini-3.8-flash', 'gemini-3.1-flash-lite']);
});

test('allows valid server-side primary and fallback model overrides', () => {
  assert.equal(getGeminiModel({ GEMINI_MODEL: 'gemini-3.1-pro-preview' }), 'gemini-3.1-pro-preview');
  assert.equal(getGeminiModel({ GEMINI_MODEL: '  gemini-3.8-flash  ' }), 'gemini-3.8-flash');
  assert.equal(getGeminiFallbackModel({
    GEMINI_MODEL: 'gemini-3.8-flash',
    GEMINI_FALLBACK_MODEL: 'gemini-3.1-flash-lite',
  }), 'gemini-3.1-flash-lite');
});

test('rejects malformed or blank model overrides and avoids duplicate primary/fallback IDs', () => {
  assert.equal(getGeminiModel({ GEMINI_MODEL: '' }), DEFAULT_GEMINI_MODEL);
  assert.equal(getGeminiModel({ GEMINI_MODEL: 'not-a-model' }), DEFAULT_GEMINI_MODEL);
  assert.equal(getGeminiModel({ GEMINI_MODEL: 'gemini; drop table' }), DEFAULT_GEMINI_MODEL);
  assert.deepEqual(getGeminiModelCandidates({ GEMINI_MODEL: 'gemini-3.1-flash-lite' }), [
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
  ]);
});

test('retries quota and availability failures once using the free-tier fallback', async () => {
  const calls = [];
  const ai = {
    models: {
      async generateContent(request) {
        calls.push(request.model);
        if (calls.length === 1) {
          const error = new Error('quota exceeded');
          error.status = 429;
          throw error;
        }
        return { text: '{"ok":true}' };
      },
    },
  };

  const result = await generateGeminiContentWithFallback(ai, { contents: 'test' });
  assert.deepEqual(calls, ['gemini-3.8-flash', 'gemini-3.1-flash-lite']);
  assert.equal(result.model, 'gemini-3.1-flash-lite');
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.response.text, '{"ok":true}');
});

test('does not retry invalid API keys or permission failures', async () => {
  let calls = 0;
  const error = new Error('permission denied');
  error.status = 403;
  const ai = {
    models: {
      async generateContent() {
        calls += 1;
        throw error;
      },
    },
  };

  await assert.rejects(
    generateGeminiContentWithFallback(ai, { contents: 'test' }),
    (actual) => actual === error,
  );
  assert.equal(calls, 1);
  assert.equal(isRetryableGeminiError(error), false);
});

test('does not retry malformed requests and never makes more than two model attempts', async () => {
  let calls = 0;
  const error = new Error('bad request');
  error.status = 400;
  const ai = {
    models: {
      async generateContent() {
        calls += 1;
        throw error;
      },
    },
  };

  await assert.rejects(generateGeminiContentWithFallback(ai, { contents: 'test' }));
  assert.equal(calls, 1);

  const fallbackError = new Error('fallback quota exceeded');
  fallbackError.status = 429;
  calls = 0;
  const secondAi = {
    models: {
      async generateContent() {
        calls += 1;
        throw fallbackError;
      },
    },
  };
  await assert.rejects(generateGeminiContentWithFallback(secondAi, { contents: 'test' }));
  assert.equal(calls, 2);
});

test('normalizes numeric Gemini API status codes for safe observability', () => {
  assert.equal(getGeminiErrorStatus({ status: 429 }), 429);
  assert.equal(getGeminiErrorStatus({ statusCode: '503' }), 503);
  assert.equal(getGeminiErrorStatus({ code: 403 }), 403);
  assert.equal(getGeminiErrorStatus({ message: 'unknown' }), null);
  assert.equal(isRetryableGeminiError({ code: 'RESOURCE_EXHAUSTED' }), true);
  assert.equal(isRetryableGeminiError({ status: 'UNAVAILABLE' }), true);
});
