import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeterministicProjectRoadmap } from '../lib/link-ideas-fallback.mjs';

const secureScan = {
  host: 'example.test',
  httpStatus: 200,
  reachability: 'reachable',
  https: true,
  securityHeaders: { hsts: true, csp: true, nosniff: true, frameProtection: true },
  app: {
    hasPiSdk: true,
    hasPiInit: true,
    hasPiAuthenticate: true,
    hasPrivacyPolicy: true,
    hasViewport: true
  }
};

test('deterministic fallback identifies concrete passive-scan gaps', () => {
  const result = buildDeterministicProjectRoadmap({
    ...secureScan,
    https: false,
    securityHeaders: { hsts: false, csp: false, nosniff: false, frameProtection: false },
    app: { ...secureScan.app, hasPiSdk: false, hasPiAuthenticate: false, hasPrivacyPolicy: false, hasViewport: false }
  }, 'en');

  assert.ok(result.priorityFixes.some((item) => item.title === 'Enforce HTTPS'));
  assert.ok(result.priorityFixes.some((item) => item.title === 'Define a restrictive Content Security Policy'));
  assert.ok(result.priorityFixes.some((item) => item.title === 'Complete Pi authentication handling'));
  assert.equal(result.caveats.length, 2);
  assert.match(result.caveats[0], /Gemini could not complete/);
});

test('deterministic fallback uses requested supported locale', () => {
  const result = buildDeterministicProjectRoadmap({
    ...secureScan,
    app: { ...secureScan.app, hasPrivacyPolicy: false }
  }, 'ar');

  assert.match(result.executiveSummary, /أظهر الفحص القاعدي/);
  assert.match(result.priorityFixes[0].title, /سياسة خصوصية/);
  assert.match(result.caveats[0], /تعذر على Gemini/);
});

test('deterministic fallback stays useful when no measured gaps are found', () => {
  const result = buildDeterministicProjectRoadmap(secureScan, 'vi');

  assert.equal(result.priorityFixes.length, 1);
  assert.equal(result.priorityFixes[0].priority, 'low');
  assert.equal(result.productIdeas.length, 1);
  assert.match(result.caveats[1], /quét thụ động/);
});

test('unknown locale safely defaults to English and host text is bounded', () => {
  const result = buildDeterministicProjectRoadmap({
    ...secureScan,
    host: 'a'.repeat(400),
    app: { ...secureScan.app, hasPiInit: false }
  }, 'xx');

  assert.match(result.executiveSummary, /^A deterministic review of /);
  assert.ok(result.executiveSummary.length < 900);
});
