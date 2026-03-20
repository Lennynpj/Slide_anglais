import "dotenv/config";
import express from "express";
import { analyzeAmbiguities } from "./agents/ambiguityDetector.js";
import { refineAnswer } from "./agents/answerCorrector.js";
import { structurePrompt } from "./agents/pass1_structurer.js";
import { critiqueAndImprove } from "./agents/pass2_critic.js";
import { polishPrompt } from "./agents/pass3_polisher.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static("public"));

// Store for SSE progress updates keyed by session ID
const progressStreams = new Map();

// POST /api/analyze — Agent 1: detect ambiguities
app.post("/api/analyze", async (req, res) => {
  const { input } = req.body;

  if (!input || typeof input !== "string" || input.trim().length === 0) {
    return res.status(400).json({ error: "Input is required" });
  }

  try {
    const result = await analyzeAmbiguities(input.trim());
    res.json(result);
  } catch (err) {
    console.error("Agent 1 error:", err);
    res.status(500).json({ error: "Analysis failed", details: err.message });
  }
});

// POST /api/refine — Agent 2: refine user answer
app.post("/api/refine", async (req, res) => {
  const { question, raw_answer } = req.body;

  if (!question || !raw_answer) {
    return res.status(400).json({ error: "question and raw_answer are required" });
  }

  try {
    const result = await refineAnswer(question, raw_answer);
    res.json(result);
  } catch (err) {
    console.error("Agent 2 error:", err);
    res.status(500).json({ error: "Refinement failed", details: err.message });
  }
});

// GET /api/progress/:sessionId — SSE for real-time progress
app.get("/api/progress/:sessionId", (req, res) => {
  const { sessionId } = req.params;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  progressStreams.set(sessionId, res);

  req.on("close", () => {
    progressStreams.delete(sessionId);
  });
});

function sendProgress(sessionId, step, status, extra = {}) {
  const stream = progressStreams.get(sessionId);
  if (stream) {
    const data = JSON.stringify({ step, status, ...extra });
    stream.write(`data: ${data}\n\n`);
  }
}

// POST /api/generate — Passes 1 + 2 + 3 in sequence
app.post("/api/generate", async (req, res) => {
  const { originalRequest, clarifications, sessionId } = req.body;

  if (!originalRequest) {
    return res.status(400).json({ error: "originalRequest is required" });
  }

  const notify = (step, status, extra = {}) => {
    if (sessionId) sendProgress(sessionId, step, status, extra);
  };

  try {
    // Pass 1 — Structure
    notify("pass1", "running");
    const pass1Xml = await structurePrompt(originalRequest, clarifications || []);
    notify("pass1", "done");

    // Pass 2 — Critique & Improve
    notify("pass2", "running");
    const { improvedXml, changesMade } = await critiqueAndImprove(pass1Xml);
    notify("pass2", "done");

    // Pass 3 — Polish Final
    notify("pass3", "running");
    const { finalXml, qualityScore, improvements } = await polishPrompt(improvedXml);
    notify("pass3", "done");

    // Close the SSE stream for this session
    const stream = progressStreams.get(sessionId);
    if (stream) {
      stream.write("data: {\"step\":\"complete\",\"status\":\"done\"}\n\n");
      stream.end();
      progressStreams.delete(sessionId);
    }

    res.json({
      pass1: pass1Xml,
      pass2: {
        xml: improvedXml,
        changes_made: changesMade
      },
      final: {
        xml: finalXml,
        quality_score: qualityScore,
        improvements
      }
    });
  } catch (err) {
    console.error("Generation pipeline error:", err);
    notify("error", "failed", { message: err.message });
    res.status(500).json({ error: "Generation failed", details: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Prompt Optimizer running on http://localhost:${PORT}`);
});
