// ===== STATE MACHINE =====
// States: IDLE → ANALYZING → CLARIFYING → REFINING → GENERATING → DONE

const States = {
  IDLE: "IDLE",
  ANALYZING: "ANALYZING",
  CLARIFYING: "CLARIFYING",
  REFINING: "REFINING",
  GENERATING: "GENERATING",
  DONE: "DONE"
};

let currentState = States.IDLE;

// Session context
let sessionContext = {
  originalRequest: "",
  ambiguities: [],       // from Agent 1
  clarifications: [],    // { question, type, raw_answer, refined_answer, inferred_details }
  currentQuestionIndex: 0,
  followUpMode: false,
  sessionId: null
};

// ===== DOM REFS =====
const stateEls = {
  input: document.getElementById("state-input"),
  clarification: document.getElementById("state-clarification"),
  processing: document.getElementById("state-processing"),
  result: document.getElementById("state-result")
};

const inputEl = document.getElementById("user-input");
const btnOptimize = document.getElementById("btn-optimize");
const inputError = document.getElementById("input-error");

const questionBadge = document.getElementById("question-badge");
const questionType = document.getElementById("question-type");
const questionText = document.getElementById("question-text");
const followupNotice = document.getElementById("followup-notice");
const answerInput = document.getElementById("answer-input");
const btnAnswer = document.getElementById("btn-answer");
const clarificationError = document.getElementById("clarification-error");
const refiningIndicator = document.getElementById("refining-indicator");
const progressDots = document.getElementById("progress-dots");

const timelineItems = {
  analyze: document.getElementById("tl-analyze"),
  clarify: document.getElementById("tl-clarify"),
  pass1: document.getElementById("tl-pass1"),
  pass2: document.getElementById("tl-pass2"),
  pass3: document.getElementById("tl-pass3")
};

const qualityBadge = document.getElementById("quality-badge");
const btnRestart = document.getElementById("btn-restart");
const btnCopy = document.getElementById("btn-copy");
const copyIcon = document.getElementById("copy-icon");

// ===== STATE TRANSITIONS =====
function showState(name) {
  Object.values(stateEls).forEach(el => {
    el.classList.remove("active");
    el.style.display = "none";
  });
  const el = stateEls[name];
  el.style.display = "block";
  el.classList.add("active");
}

// ===== TIMELINE HELPERS =====
function setTimelineStep(step, status) {
  const el = timelineItems[step];
  if (!el) return;
  el.classList.remove("pending", "running", "done");
  el.classList.add(status);
}

function initTimeline() {
  Object.keys(timelineItems).forEach(k => setTimelineStep(k, "pending"));
}

// ===== ANALYZE (Agent 1) =====
async function analyzeRequest() {
  const input = inputEl.value.trim();

  if (!input) {
    showError(inputError, "Veuillez entrer une demande.");
    return;
  }

  hideError(inputError);
  sessionContext.originalRequest = input;
  sessionContext.ambiguities = [];
  sessionContext.clarifications = [];
  sessionContext.currentQuestionIndex = 0;
  sessionContext.sessionId = generateSessionId();

  // Show processing with analyze running
  initTimeline();
  setTimelineStep("analyze", "running");
  showState("processing");

  try {
    const data = await apiPost("/api/analyze", { input });

    setTimelineStep("analyze", "done");

    if (data.is_clear || !data.ambiguities || data.ambiguities.length === 0) {
      // No questions needed → go straight to generation
      setTimelineStep("clarify", "done");
      await generatePrompt();
    } else {
      sessionContext.ambiguities = data.ambiguities;
      showState("clarification");
      showQuestion(0, false);
    }
  } catch (err) {
    showState("input");
    showError(inputError, `Erreur: ${err.message}`);
  }
}

// ===== CLARIFICATION FLOW =====
function showQuestion(index, isFollowUp) {
  const ambiguity = sessionContext.ambiguities[index];
  if (!ambiguity) return;

  sessionContext.followUpMode = isFollowUp;

  const total = sessionContext.ambiguities.length;
  questionBadge.textContent = `Question ${index + 1}/${total}`;
  questionType.textContent = formatType(ambiguity.type);
  questionText.textContent = isFollowUp
    ? (sessionContext.lastFollowUp || ambiguity.question)
    : ambiguity.question;

  if (isFollowUp) {
    followupNotice.classList.remove("hidden");
  } else {
    followupNotice.classList.add("hidden");
  }

  answerInput.value = "";
  answerInput.focus();
  clarificationError.classList.add("hidden");
  refiningIndicator.classList.add("hidden");

  // Update progress dots
  renderProgressDots(index, total);
}

function renderProgressDots(current, total) {
  progressDots.innerHTML = "";
  for (let i = 0; i < total; i++) {
    const dot = document.createElement("div");
    dot.className = "dot";
    if (i < current) dot.classList.add("done");
    else if (i === current) dot.classList.add("active");
    progressDots.appendChild(dot);
  }
}

async function handleAnswer() {
  const rawAnswer = answerInput.value.trim();
  if (!rawAnswer) {
    showError(clarificationError, "Veuillez entrer une réponse.");
    return;
  }

  hideError(clarificationError);
  refiningIndicator.classList.remove("hidden");
  btnAnswer.disabled = true;

  const index = sessionContext.currentQuestionIndex;
  const ambiguity = sessionContext.ambiguities[index];
  const question = sessionContext.followUpMode
    ? (sessionContext.lastFollowUp || ambiguity.question)
    : ambiguity.question;

  try {
    const refined = await apiPost("/api/refine", {
      question,
      raw_answer: rawAnswer
    });

    // Store clarification
    sessionContext.clarifications.push({
      question,
      type: ambiguity.type,
      raw_answer: rawAnswer,
      refined_answer: refined.refined_answer,
      inferred_details: refined.inferred_details || []
    });

    refiningIndicator.classList.add("hidden");
    btnAnswer.disabled = false;

    if (refined.still_unclear && refined.follow_up) {
      // Show follow-up question for the same slot
      sessionContext.lastFollowUp = refined.follow_up;
      showQuestion(index, true);
      return;
    }

    // Move to next question
    const nextIndex = index + 1;
    if (nextIndex < sessionContext.ambiguities.length) {
      sessionContext.currentQuestionIndex = nextIndex;
      sessionContext.followUpMode = false;
      sessionContext.lastFollowUp = null;
      showQuestion(nextIndex, false);
    } else {
      // All questions answered → generate
      await startGeneration();
    }
  } catch (err) {
    refiningIndicator.classList.add("hidden");
    btnAnswer.disabled = false;
    showError(clarificationError, `Erreur: ${err.message}`);
  }
}

// ===== GENERATION PIPELINE =====
async function startGeneration() {
  initTimeline();
  setTimelineStep("analyze", "done");
  setTimelineStep("clarify", "done");
  setTimelineStep("pass1", "running");
  showState("processing");

  // Start SSE listener
  const eventSource = new EventSource(`/api/progress/${sessionContext.sessionId}`);
  eventSource.onmessage = (e) => {
    const data = JSON.parse(e.data);

    if (data.step === "pass1" && data.status === "running") {
      setTimelineStep("pass1", "running");
    } else if (data.step === "pass1" && data.status === "done") {
      setTimelineStep("pass1", "done");
      setTimelineStep("pass2", "running");
    } else if (data.step === "pass2" && data.status === "done") {
      setTimelineStep("pass2", "done");
      setTimelineStep("pass3", "running");
    } else if (data.step === "pass3" && data.status === "done") {
      setTimelineStep("pass3", "done");
    } else if (data.step === "complete") {
      eventSource.close();
    }
  };

  eventSource.onerror = () => eventSource.close();

  await generatePrompt();
}

async function generatePrompt() {
  try {
    const data = await apiPost("/api/generate", {
      originalRequest: sessionContext.originalRequest,
      clarifications: sessionContext.clarifications,
      sessionId: sessionContext.sessionId
    });

    renderResults(data);
    showState("result");
  } catch (err) {
    showState("input");
    showError(inputError, `Erreur de génération: ${err.message}`);
  }
}

// ===== RESULTS RENDERING =====
function renderResults(data) {
  // Pass 1
  document.getElementById("xml-pass1").innerHTML = highlightXml(data.pass1 || "");

  // Pass 2
  document.getElementById("xml-pass2").innerHTML = highlightXml(data.pass2?.xml || "");
  renderChangesList("changes-pass2", "Améliorations apportées", data.pass2?.changes_made || []);

  // Final
  document.getElementById("xml-final").innerHTML = highlightXml(data.final?.xml || "");
  renderChangesList("changes-final", "Améliorations Passe 3", data.final?.improvements || []);

  // Quality score
  const score = data.final?.quality_score;
  if (score !== null && score !== undefined) {
    qualityBadge.textContent = `✦ Score qualité : ${score}/10`;
    qualityBadge.style.display = "flex";
  } else {
    qualityBadge.style.display = "none";
  }
}

function renderChangesList(elId, title, changes) {
  const el = document.getElementById(elId);
  el.innerHTML = "";

  const titleEl = document.createElement("div");
  titleEl.className = "changes-title";
  titleEl.textContent = title;
  el.appendChild(titleEl);

  if (!changes || changes.length === 0) {
    const item = document.createElement("div");
    item.className = "change-item";
    item.textContent = "Aucune modification notable";
    el.appendChild(item);
    return;
  }

  changes.forEach(change => {
    const item = document.createElement("div");
    item.className = "change-item";
    item.textContent = change;
    el.appendChild(item);
  });
}

function highlightXml(xml) {
  if (!xml) return "";

  // Escape HTML first
  let escaped = xml
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Color XML tags
  escaped = escaped
    .replace(/&lt;(\/?[\w:.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*\/?&gt;/g, (match, tag, attrs) => {
      let attrHtml = attrs.replace(/([\w:.-]+)="([^"]*)"/g,
        '<span class="xml-attr">$1</span>=<span class="xml-value">"$2"</span>');
      return `<span class="xml-tag">&lt;${tag}${attrHtml}&gt;</span>`;
    });

  // Color XML comments
  escaped = escaped.replace(/&lt;!--[\s\S]*?--&gt;/g,
    m => `<span class="xml-comment">${m}</span>`);

  return escaped;
}

// ===== TABS =====
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${tab}`).classList.add("active");
  });
});

// ===== COPY =====
btnCopy.addEventListener("click", async () => {
  const xmlEl = document.getElementById("xml-final");
  const text = xmlEl.innerText || xmlEl.textContent;

  try {
    await navigator.clipboard.writeText(text);
    btnCopy.classList.add("copied");
    copyIcon.textContent = "✓";
    btnCopy.innerHTML = '<span>✓</span> Copié !';
    setTimeout(() => {
      btnCopy.classList.remove("copied");
      btnCopy.innerHTML = '<span id="copy-icon">⧉</span> Copier le prompt final';
    }, 2500);
  } catch {
    // Fallback
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);

    btnCopy.classList.add("copied");
    btnCopy.innerHTML = '<span>✓</span> Copié !';
    setTimeout(() => {
      btnCopy.classList.remove("copied");
      btnCopy.innerHTML = '<span>⧉</span> Copier le prompt final';
    }, 2500);
  }
});

// ===== RESTART =====
btnRestart.addEventListener("click", () => {
  sessionContext = {
    originalRequest: "",
    ambiguities: [],
    clarifications: [],
    currentQuestionIndex: 0,
    followUpMode: false,
    sessionId: null
  };
  inputEl.value = "";
  showState("input");
});

// ===== EVENT LISTENERS =====
btnOptimize.addEventListener("click", analyzeRequest);
btnAnswer.addEventListener("click", handleAnswer);

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    analyzeRequest();
  }
});

answerInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    handleAnswer();
  }
});

// ===== HELPERS =====
async function apiPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Erreur réseau" }));
    throw new Error(err.details || err.error || `HTTP ${res.status}`);
  }

  return res.json();
}

function generateSessionId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove("hidden");
}

function hideError(el) {
  el.classList.add("hidden");
}

function formatType(type) {
  const labels = {
    scope_missing: "Périmètre",
    tech_missing: "Technologie",
    behavior_unclear: "Comportement",
    constraint_missing: "Contrainte"
  };
  return labels[type] || type;
}

// ===== INIT =====
showState("input");
inputEl.focus();
