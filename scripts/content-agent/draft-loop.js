/**
 * draft-loop.js
 *
 * Asks Claude for a draft and, when the draft fails validation (missing
 * fields, bad slug, or the guardrail check), sends the problem back as a
 * tool error so the model can fix it, up to maxAttempts tries in all.
 * The guardrail stays exactly as strict: a draft is only accepted once it
 * passes. Kept apart from draft-article.js so it can be tested with a fake
 * client.
 */

import { checkGuardrails, RATE_PATTERN } from './guardrails.js';

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Returns null for a valid draft, otherwise a message for the model.
export function validateDraft(draft) {
  for (const field of ['title', 'slug', 'metaDescription', 'bodyHtml']) {
    if (!draft[field] || typeof draft[field] !== 'string') {
      return `Draft is missing required field: ${field}`;
    }
  }
  if (!Array.isArray(draft.tags) || draft.tags.length === 0 || !draft.tags.every((t) => typeof t === 'string' && t)) {
    return 'Draft is missing required field: tags (non-empty array of strings)';
  }
  if (!SLUG_PATTERN.test(draft.slug)) {
    return `Draft slug is not valid kebab-case: "${draft.slug}"`;
  }
  const guardrail = checkGuardrails(draft.bodyHtml);
  if (!guardrail.ok) {
    const figures = [...new Set(draft.bodyHtml.match(new RegExp(RATE_PATTERN.source, 'g')) || [])];
    return figures.length
      ? `${guardrail.reason} Offending figures: ${figures.map((f) => `"${f}"`).join(', ')}. Rewrite those sentences without any number followed by "%" (describe the move qualitatively) and resubmit the whole draft.`
      : `${guardrail.reason} Fix this and resubmit the whole draft.`;
  }
  return null;
}

/**
 * @param {(messages: object[]) => Promise<object>} createMessage
 *   Sends the conversation so far and returns the API message.
 * @param {string} userContent  The opening user message (the news items).
 * @param {{ maxAttempts?: number, log?: (msg: string) => void }} [opts]
 * @returns {Promise<object>} The accepted draft.
 */
export async function draftWithRetries(createMessage, userContent, { maxAttempts = 3, log = console.log } = {}) {
  const messages = [{ role: 'user', content: userContent }];
  let lastProblem = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const message = await createMessage(messages);

    if (message.stop_reason === 'max_tokens') {
      // A truncated tool call can't be fed back usefully; fail loudly.
      throw new Error('Claude response hit max_tokens — draft is truncated.');
    }
    const toolUse = message.content.find((block) => block.type === 'tool_use');
    if (!toolUse) {
      throw new Error('Claude response did not include a submit_draft tool call.');
    }

    const problem = validateDraft(toolUse.input);
    if (!problem) {
      if (attempt > 1) log(`Draft accepted on attempt ${attempt}.`);
      return toolUse.input;
    }

    lastProblem = problem;
    log(`Attempt ${attempt}/${maxAttempts} rejected: ${problem}`);
    messages.push(
      { role: 'assistant', content: message.content },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUse.id, is_error: true, content: problem }] },
    );
  }

  throw new DraftRejectedError(`Draft rejected after ${maxAttempts} attempts: ${lastProblem}`);
}

export class DraftRejectedError extends Error {}
