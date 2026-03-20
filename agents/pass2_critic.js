import { callAgent } from "./openrouterClient.js";

const MODEL = "anthropic/claude-sonnet-4-5";

const SYSTEM_PROMPT = `You are a senior software developer reviewing a prompt intended for Claude Code.

Your role is to critically review the provided XML prompt and improve it based on a strict checklist.

Checklist to evaluate:
1. Are the instructions precise enough and logically ordered?
2. Are the acceptance_criteria concretely verifiable (not vague)?
3. Are there residual ambiguities in <context>?
4. Do the constraints cover regression risks?
5. Is the scope realistic for a single Claude Code session?

Your output must be:
1. An improved XML prompt (same 5-tag structure) with all issues fixed
2. Followed by a special marker and a JSON summary

Format your response EXACTLY like this:

[IMPROVED XML PROMPT HERE - same structure with <prompt>, <objective>, <context>, <instructions>, <acceptance_criteria>, <constraints>]

---CHANGES---
{
  "changes_made": [
    "Description of change 1",
    "Description of change 2"
  ]
}

Rules:
- Keep the same 5-tag XML structure
- Make concrete improvements, not cosmetic ones
- If a criterion is vague ("it works"), make it specific ("returns HTTP 200 with expected JSON structure")
- Split overly broad instructions into smaller steps
- Add missing regression safeguards in constraints
- The XML must come BEFORE the ---CHANGES--- marker
- Output raw XML (no markdown code blocks)`;

export async function critiqueAndImprove(pass1Xml) {
  const userContent = `Review and improve this Claude Code prompt:\n\n${pass1Xml}`;
  const raw = await callAgent(MODEL, SYSTEM_PROMPT, userContent, false);

  // Parse the response: split on ---CHANGES---
  const parts = raw.split("---CHANGES---");
  const improvedXml = parts[0].trim();
  let changesMade = [];

  if (parts[1]) {
    try {
      const parsed = JSON.parse(parts[1].trim());
      changesMade = parsed.changes_made || [];
    } catch {
      changesMade = ["Unable to parse changes summary"];
    }
  }

  return { improvedXml, changesMade };
}
