import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PORTAL_FAULT_RECOVERY, portalFaultCopy } from '../lib/portal-fault-isolation.mjs';

const errorPage = readFileSync(new URL('../app/portals/error.tsx', import.meta.url), 'utf8');

test('portal fault copy is Arabic for ar and English otherwise', () => {
  assert.match(portalFaultCopy('ar').title, /بوابة/);
  assert.match(portalFaultCopy('en').title, /portal/i);
  assert.equal(portalFaultCopy('fr').title, portalFaultCopy('en').title);
  assert.equal(portalFaultCopy(undefined).title, portalFaultCopy('en').title);
});

test('portal fault copy promises isolation without developer detail', () => {
  for (const locale of ['ar', 'en']) {
    const copy = portalFaultCopy(locale);
    for (const value of Object.values(copy)) {
      assert.ok(value.length > 0);
      assert.doesNotMatch(value, /stack|digest|exception|undefined|null|TypeError/i);
    }
  }
  assert.match(portalFaultCopy('en').body, /other portals/i);
  assert.match(portalFaultCopy('ar').body, /بقية البوابات/);
});

test('recovery destinations stay inside the app', () => {
  assert.equal(PORTAL_FAULT_RECOVERY.directoryHref, '/portals');
  assert.equal(PORTAL_FAULT_RECOVERY.homeHref, '/');
});

test('portals segment has a client error boundary with retry', () => {
  assert.match(errorPage, /^'use client';/);
  assert.match(errorPage, /reset\(\)/);
  assert.match(errorPage, /PORTAL_FAULT_RECOVERY\.directoryHref/);
  assert.match(errorPage, /PORTAL_FAULT_RECOVERY\.homeHref/);
});

test('error boundary never renders developer information', () => {
  assert.doesNotMatch(errorPage, /error\.message|error\.stack|error\.digest|\{error\}/);
  assert.doesNotMatch(errorPage, /console\.(log|error|warn)/);
});
