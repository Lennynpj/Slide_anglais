import { callAgent } from "./openrouterClient.js";

const MODEL = "google/gemini-2.0-flash";

const SYSTEM_PROMPT = `You are an expert at interpreting and refining user answers to technical clarification questions.

Your role is to take a raw user answer to a specific question and extract the key technical information, infer implied details, and identify if anything is still unclear.

You must return a JSON object with this exact structure:
{
  "refined_answer": "A clear, technical restatement of what the user wants",
  "inferred_details": ["detail 1", "detail 2"],
  "still_unclear": boolean,
  "follow_up": "A single follow-up question if still_unclear is true, otherwise null"
}

Rules:
- refined_answer must be a precise technical statement, not a paraphrase
- inferred_details are reasonable technical assumptions implied by the answer
- still_unclear: true only if the answer is genuinely ambiguous or contradictory
- follow_up: maximum ONE follow-up question, only if still_unclear is true
- Be generous in interpretation — fill gaps with reasonable technical assumptions rather than asking again

Return ONLY valid JSON, no extra text.`;

export async function refineAnswer(question, rawAnswer) {
  const userContent = `Question asked: "${question}"\n\nUser's raw answer: "${rawAnswer}"`;
  const raw = await callAgent(MODEL, SYSTEM_PROMPT, userContent, true);
  return JSON.parse(raw);
}
