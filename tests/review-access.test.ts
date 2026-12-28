import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isReviewEmail } from '../src/lib/validation.ts';

test('only the review address signs in with a password', () => {
  assert.equal(isReviewEmail(' Review@Example.test ', 'review@example.test'), true);
  assert.equal(isReviewEmail('other@example.test', 'review@example.test'), false);
});

test('nobody does when no review address is configured', () => {
  assert.equal(isReviewEmail('', undefined), false);
  assert.equal(isReviewEmail('review@example.test', ''), false);
});
