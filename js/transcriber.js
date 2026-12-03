import { signOutCurrentUser } from "./auth.js";
import { countWords, lookupMedicalTerm, simplifyTextWithHuggingFace, wordLimit } from "./transcriber-api.js";

const greetingEl = document.getElementById("user-greeting");
const logoutBtn = document.getElementById("logout-btn");
const form = document.getElementById("translate-form");
const input = document.getElementById("medical-input");
const submitButton = document.getElementById("explain-btn");
const stopButton = document.getElementById("stop-transcribe-btn");
const statusEl = document.getElementById("ollama-status");
const outputEl = document.getElementById("explanation-output");
const outputCountEl = document.getElementById("explanation-word-count");
const hfButton = document.getElementById("hf-simplify-btn");
const hfStatus = document.getElementById("hf-status");
const hfOutput = document.getElementById("hf-output");

let activeController = null;

function setStatus(message, type = "info") {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.className = `status-msg ${type}`;
}

function setOutput(text) {
  const words = text.trim() ? text.trim().split(/\s+/u) : [];
  const limited = words.slice(0, wordLimit).join(" ");
  if (outputEl) outputEl.textContent = limited;
  if (outputCountEl) {
    outputCountEl.textContent = `${Math.min(words.length, wordLimit)} / ${wordLimit} words`;
  }
}

if (greetingEl && (!greetingEl.textContent.trim() || /checking session/i.test(greetingEl.textContent))) {
  greetingEl.textContent = "Local / Guest mode — ready to transcribe medical terms";
}

logoutBtn?.addEventListener("click", async () => {
  logoutBtn.disabled = true;
  try {
    await signOutCurrentUser();
  } catch (error) {
    setStatus(`Could not log out: ${error.message}`, "error");
    logoutBtn.disabled = false;
  }
});

async function askOllama(baseUrl, model, systemPrompt, prompt, signal) {
  try {
    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt }
        ]
      })
    });
    if (chatRes.ok) {
      const chatData = await chatRes.json();
      if (chatData.message?.content?.trim()) {
        return chatData.message.content.trim();
      }
    }
  } catch (err) {
    if (err.name === "AbortError") throw err;
  }

  const genRes = await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model,
      stream: false,
      system: systemPrompt,
      prompt
    })
  });
  if (!genRes.ok) {
    throw new Error(`Ollama returned HTTP ${genRes.status}`);
  }
  const genData = await genRes.json();
  return genData.response?.trim() || "";
}

if (form && form.dataset.meddecodeBound !== "true") {
  form.dataset.meddecodeBound = "true";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const query = input?.value.trim() || "";
    if (!query) {
      setStatus("Enter a prescription abbreviation or medical term first.", "error");
      input?.focus();
      return;
    }

    if (countWords(query) > wordLimit) {
      setStatus(`Please enter no more than ${wordLimit} words.`, "error");
      input?.focus();
      return;
    }

    const urlField = document.getElementById("ollama-url");
    const modelField = document.getElementById("ollama-model");
    const baseUrl = (urlField?.value.trim() || "http://localhost:11434").replace(/\/+$/u, "");
    const model = modelField?.value.trim() || "llama3.2";

    activeController = new AbortController();
    if (submitButton) submitButton.disabled = true;
    if (stopButton) stopButton.disabled = false;
    setOutput("Searching medical references…");

    try {
      const apiMatch = await lookupMedicalTerm(query, activeController.signal, (msg) => {
        setStatus(msg, "info");
      });

      const systemPrompt =
        "You are MedDecode, an educational plain-language medical term and prescription helper. " +
        "Explain terms clearly for a layperson, break down prescription abbreviations (like PO, BID, TID, PRN) if present, " +
        "and list brief questions to ask a doctor or pharmacist. Do not diagnose or change doses.";

      const userPrompt = apiMatch
        ? `User input: ${query}\n\nReference data:\n${apiMatch.summaryText}`
        : `User input: ${query}\n\nNo exact FDA or MedlinePlus match was found. Explain any general abbreviations or terms cautiously without guessing medication uses.`;

      if (apiMatch) {
        setOutput(`${apiMatch.summaryText}\n\n${apiMatch.sourceNote}`);
        setStatus("Official medication reference found. Confirm medication questions with a doctor or pharmacist.", "info");
        return;
      }

      setOutput("No matching medication information was found in the FDA or NLM sources.");
      setStatus("No verified match found. Check the spelling or try the generic or brand name.", "error");
      return;

      setStatus(`Generating plain-language explanation with Ollama (${model})…`, "info");

      try {
        const aiText = await askOllama(baseUrl, model, systemPrompt, userPrompt, activeController.signal);
        const combined = apiMatch
          ? `${aiText}\n\n---\n${apiMatch.summaryText}\n${apiMatch.sourceNote}`
          : aiText;
        setOutput(combined);
        setStatus("Explanation ready. Always confirm instructions with a doctor or pharmacist.", "info");
      } catch (ollamaError) {
        if (ollamaError.name === "AbortError") throw ollamaError;
        if (apiMatch) {
          setOutput(`${apiMatch.summaryText}\n\n${apiMatch.sourceNote}\n\n(Note: Local Ollama was unreachable, so showing reference summary only.)`);
          setStatus("Reference found (local Ollama unavailable).", "info");
        } else {
          throw ollamaError;
        }
      }
    } catch (error) {
      if (error.name === "AbortError") {
        setOutput("Transcription stopped.");
        setStatus("Transcription stopped.", "info");
      } else {
        setOutput("Could not complete the search or explanation.");
        setStatus(`Search error: ${error.message}`, "error");
      }
    } finally {
      activeController = null;
      if (submitButton) submitButton.disabled = false;
      if (stopButton) stopButton.disabled = true;
    }
  });
}

stopButton?.addEventListener("click", () => {
  if (!activeController) return;
  stopButton.disabled = true;
  activeController.abort();
});

hfButton?.addEventListener("click", async () => {
  const currentOutput = outputEl?.textContent.trim() || "";
  const isPlaceholderOrError = !currentOutput
    || currentOutput === "Your plain-language explanation will appear here."
    || /^(?:could not complete|no matching medication information|transcription stopped|preparing your transcription)/i.test(currentOutput);
  const sourceText = isPlaceholderOrError ? input?.value.trim() || "" : currentOutput;

  if (!sourceText) {
    if (hfStatus) {
      hfStatus.textContent = "Enter text or generate an explanation before simplifying it.";
      hfStatus.className = "status-msg error";
    }
    if (hfOutput) hfOutput.textContent = "";
    return;
  }

  if (hfButton) {
    hfButton.disabled = true;
    hfButton.setAttribute("aria-busy", "true");
  }
  if (hfOutput) hfOutput.textContent = "";
  if (hfStatus) {
    hfStatus.textContent = "Loading Hugging Face summarizer…";
    hfStatus.className = "status-msg info";
  }

  try {
    const summary = await simplifyTextWithHuggingFace(sourceText, (message) => {
      if (!hfStatus) return;
      hfStatus.textContent = message;
      hfStatus.className = "status-msg info";
    });
    if (hfOutput) hfOutput.textContent = summary;
    if (hfStatus) {
      hfStatus.textContent = "Summary ready.";
      hfStatus.className = "status-msg info";
    }
  } catch (error) {
    if (hfOutput) hfOutput.textContent = "";
    if (hfStatus) {
      hfStatus.textContent = `Could not simplify the text: ${error.message}`;
      hfStatus.className = "status-msg error";
    }
  } finally {
    if (hfButton) {
      hfButton.disabled = false;
      hfButton.removeAttribute("aria-busy");
    }
  }
});
