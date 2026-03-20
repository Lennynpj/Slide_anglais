import { callAgent } from "./openrouterClient.js";

const MODEL = "anthropic/claude-opus-4-5";

const SYSTEM_PROMPT = `You are a world-class prompt engineer specializing in Claude Code prompts.

Your role is to perform a final polish pass on an XML prompt to make it perfect for Claude Code execution.

Actions to perform:
1. Rewrite each instruction in direct imperative form, clear and unambiguous
2. Add these missing Claude Code directives to <instructions> if not already present:
   - "Read all relevant files before any edit"
   - "Write tests before implementation (TDD)"
   - "Do not delete existing tests"
   - "If unsure about a file, open and read it first"
3. Ensure XML is valid, clean, and well-indented
4. Strengthen acceptance criteria to be fully verifiable
5. Ensure the objective is a single, precise sentence

Your output must follow this EXACT format:

[FINAL XML PROMPT - same 5-tag structure, polished and complete]

---META---
{
  "quality_score": 8.5,
  "improvements": [
    "Description of improvement 1",
    "Description of improvement 2"
  ]
}

Rules:
- quality_score is a float from 1.0 to 10.0 reflecting the final prompt quality
- improvements lists what you changed/added in this pass
- The XML must come BEFORE the ---META--- marker
- Output raw XML (no markdown code blocks)
- The final prompt must be noticeably better than the input`;

export async function polishPrompt(pass2Xml) {
  const userContent = `Perform final polish on this Claude Code prompt:\n\n${pass2Xml}`;
  const raw = await callAgent(MODEL, SYSTEM_PROMPT, userContent, false);

  // Parse the response: split on ---META---
  const parts = raw.split("---META---");
  const finalXml = parts[0].trim();
  let qualityScore = null;
  let improvements = [];

  if (parts[1]) {
    try {
      const parsed = JSON.parse(parts[1].trim());
      qualityScore = parsed.quality_score || null;
      improvements = parsed.improvements || [];
    } catch {
      improvements = ["Unable to parse meta summary"];
    }
  }

  return { finalXml, qualityScore, improvements };
}
