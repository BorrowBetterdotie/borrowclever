import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftWithRetries, validateDraft, DraftRejectedError } from './draft-loop.js';

const good = {
  title: 'ECB Watch',
  slug: 'ecb-watch',
  metaDescription: 'A summary.',
  bodyHtml: '<p>The ECB is expected to raise rates.</p>',
  tags: ['ECB', 'Rates'],
};
const withRate = { ...good, bodyHtml: '<p>Inflation hit 2.5% and the ECB rate is 3 %.</p>' };

const reply = (input, id = 'tu_1', stop_reason = 'tool_use') => ({
  stop_reason,
  content: [{ type: 'tool_use', id, name: 'submit_draft', input }],
});

function fakeClient(replies) {
  const calls = [];
  const createMessage = async (messages) => {
    calls.push(structuredClone(messages));
    return replies.shift();
  };
  return { createMessage, calls };
}

const quiet = { log: () => {} };

test('validateDraft accepts a clean draft', () => {
  assert.equal(validateDraft(good), null);
});

test('validateDraft names the offending percentage figures', () => {
  const problem = validateDraft(withRate);
  assert.match(problem, /"2\.5%"/);
  assert.match(problem, /"3 %"/);
});

test('validateDraft rejects a bad slug', () => {
  assert.match(validateDraft({ ...good, slug: 'Bad Slug' }), /kebab-case/);
});

test('returns the first draft when it passes, with one API call', async () => {
  const { createMessage, calls } = fakeClient([reply(good)]);
  assert.deepEqual(await draftWithRetries(createMessage, 'items', quiet), good);
  assert.equal(calls.length, 1);
});

test('feeds a guardrail failure back as a tool error and accepts the fix', async () => {
  const { createMessage, calls } = fakeClient([reply(withRate, 'tu_1'), reply(good, 'tu_2')]);
  assert.deepEqual(await draftWithRetries(createMessage, 'items', quiet), good);
  assert.equal(calls.length, 2);
  const second = calls[1];
  assert.equal(second.length, 3);
  assert.equal(second[1].role, 'assistant');
  const result = second[2].content[0];
  assert.equal(result.type, 'tool_result');
  assert.equal(result.tool_use_id, 'tu_1');
  assert.equal(result.is_error, true);
  assert.match(result.content, /"2\.5%"/);
});

test('gives up after maxAttempts drafts that all fail', async () => {
  const { createMessage, calls } = fakeClient([reply(withRate, 'a'), reply(withRate, 'b'), reply(withRate, 'c')]);
  await assert.rejects(draftWithRetries(createMessage, 'items', { ...quiet, maxAttempts: 3 }), DraftRejectedError);
  assert.equal(calls.length, 3);
});

test('throws on a truncated response without retrying', async () => {
  const { createMessage, calls } = fakeClient([reply(good, 'x', 'max_tokens')]);
  await assert.rejects(draftWithRetries(createMessage, 'items', quiet), /max_tokens/);
  assert.equal(calls.length, 1);
});
