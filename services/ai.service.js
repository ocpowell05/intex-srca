/**
 * FILE: services/ai.service.js — The one place that talks to Claude
 *
 * PURPOSE: Calls Claude (Anthropic API) for the AI assist features and turns every outcome into either a
 *          result or an AiError with a message staff can read. Callers never see SDK details.
 *   isConfigured()            true when ANTHROPIC_API_KEY is set. Until then every feature runs without AI:
 *                             triage says it's off, replies start from a template, donor updates are assembled
 *                             from the data with plain wording (see the services below).
 *   generateJson(opts)        structured output: the reply is JSON that matches `schema` (JSON Schema), parsed.
 *
 * MODEL: claude-opus-5-5 with server-side refusal fallback (beta `server-side-fallback-2026-07-01`,
 *        `fallbacks: 'default'`): if the model declines on safety grounds, the API retries on a fallback model
 *        in the same call. Effort is set per feature (low for triage, medium for drafting).
 *
 * DATA: inquiry text, contact names, field report figures and story text are sent to Anthropic's API when a
 *       feature runs. Text from the public (inquiry messages) is untrusted: prompts say so, outputs are limited
 *       to a schema, and staff review every result before it changes a record or reaches anyone.
 * USED BY: services/triage.service.js, services/replyDraft.service.js, services/newsletter.service.js
 */

const { Anthropic } = require('@anthropic-ai/sdk');

const MODEL = 'claude-opus-5-5';
let client = null;

class AiError extends Error {}

const isConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

function getClient() {
  if (!client) client = new Anthropic({ timeout: 90 * 1000, maxRetries: 2 }); // reads ANTHROPIC_API_KEY
  return client;
}

// SDK errors → one plain sentence for the page. Most specific first (APIConnectionError extends APIError).
function explain(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'The AI service rejected the API key. An admin needs to check ANTHROPIC_API_KEY.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'This API key isn’t allowed to use the AI model.';
  if (err instanceof Anthropic.RateLimitError) return 'The AI service is busy right now. Try again in a minute.';
  if (err instanceof Anthropic.BadRequestError) return 'The AI service couldn’t accept this request.';
  if (err instanceof Anthropic.APIConnectionError) return 'Couldn’t reach the AI service. Check the connection and try again.';
  if (err instanceof Anthropic.InternalServerError) return 'The AI service had a problem. Try again shortly.';
  if (err instanceof Anthropic.APIError) return `The AI service returned an error (${err.status || 'unknown'}).`;
  return null;
}

/**
 * @param {object} opts
 *   system     string   instructions (stable text)
 *   prompt     string   the request, with any untrusted text clearly marked
 *   schema     object   JSON Schema for the reply (objects need additionalProperties: false and required)
 *   effort     'low' | 'medium' | 'high'
 *   maxTokens  number
 * @returns {Promise<{ data: object, model: string }>}
 */
async function generateJson({ system, prompt, schema, effort = 'medium', maxTokens = 8000 }) {
  if (!isConfigured()) throw new AiError('AI isn’t switched on yet (no ANTHROPIC_API_KEY).');
  let response;
  try {
    response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort, format: { type: 'json_schema', schema } },
    });
  } catch (err) {
    const message = explain(err);
    if (!message) throw err; // not an API error: a bug, let the caller's error handling see it
    console.error('AI request failed:', err.message);
    throw new AiError(message);
  }

  if (response.stop_reason === 'refusal') throw new AiError('The AI declined to write this one. Write it by hand.');
  if (response.stop_reason === 'max_tokens') throw new AiError('The AI’s answer was cut off. Try again, or a shorter period.');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try {
    return { data: JSON.parse(text), model: response.model || MODEL };
  } catch {
    throw new AiError('The AI’s answer couldn’t be read. Try again.');
  }
}

module.exports = { AiError, MODEL, isConfigured, generateJson };
