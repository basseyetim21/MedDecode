const form = document.getElementById("translate-form");
const input = document.getElementById("medical-input");
const countLabel = document.getElementById("transcribe-word-count");
const submitButton = document.getElementById("explain-btn");
const stopButton = document.getElementById("stop-transcribe-btn");
const status = document.getElementById("ollama-status");
const output = document.getElementById("explanation-output");
const outputCountLabel = document.getElementById("explanation-word-count");
const maxWords = 250;
let activeController = null;

function countWords(value) {
  return value.trim() ? value.trim().split(/\s+/u).length : 0;
}

function setOutput(value) {
  const words = value.trim() ? value.trim().split(/\s+/u) : [];
  const limitedText = words.slice(0, maxWords).join(" ");
  if (output) output.textContent = limitedText;
  if (outputCountLabel) outputCountLabel.textContent = `${Math.min(words.length, maxWords)} / ${maxWords} words`;
}

function updateWordCount() {
  const count = countWords(input?.value || "");
  if (countLabel) {
    countLabel.textContent = `${count} / ${maxWords} words`;
    countLabel.classList.toggle("limit-reached", count > maxWords);
  }
  if (input) input.setAttribute("aria-describedby", "transcribe-word-count");
}

function setStatus(message, type = "info") {
  if (!status) return;
  status.textContent = message;
  status.className = `status-msg ${type}`;
}

function extractLabelText(record) {
  const fields = [
    ["Medication", record.openfda?.brand_name?.[0] || record.openfda?.generic_name?.[0]],
    ["Generic name", record.openfda?.generic_name?.[0]],
    ["Purpose", record.purpose],
    ["Uses", record.indications_and_usage],
    ["Warnings", record.warnings || record.warnings_and_cautions],
    ["Common adverse reactions", record.adverse_reactions]
  ];
  return fields
    .filter(([, value]) => Array.isArray(value) ? value.length : Boolean(value))
    .map(([label, value]) => `${label}: ${Array.isArray(value) ? value.join(" ") : value}`)
    .join("\n\n");
}

async function findMedicationLabel(term, signal) {
  const safeTerm = term.replace(/["\\]/g, " ").trim();
  for (const field of ["openfda.generic_name", "openfda.brand_name"]) {
    const search = `${field}:"${safeTerm}"`;
    const url = `https://api.fda.gov/drug/label.json?${new URLSearchParams({ search, limit: "1" })}`;
    const response = await fetch(url, { signal });
    if (!response.ok) continue;
    const data = await response.json();
    const record = data.results?.[0];
    if (record) return { text: extractLabelText(record), url };
  }
  return null;
}

async function getExplanation(term, controller) {
  const baseUrl = "http://localhost:11434";
  const model = "llama3.2";
  let label = null;
  let sourceNote = "No matching FDA label was found; this is a general explanation, not product-specific advice.";

  setStatus("Searching medication information…");
  try {
    label = await findMedicationLabel(term, controller.signal);
    if (label?.text) sourceNote = `FDA medication label: ${label.url}`;
  } catch (error) {
    if (controller.signal.aborted) throw error;
    sourceNote = "FDA medication information could not be reached; this is a general explanation, not product-specific advice.";
  }

  const system = "Write a short, plain-language educational note of 3 to 5 sentences. If medication label text is supplied, use only details supported by that text and say when it does not identify a fact. Do not diagnose, recommend taking or changing medication, or give personal dosing advice. Remind the user to confirm instructions with a doctor or pharmacist.";
  const prompt = label?.text
    ? `The user entered: ${term}\n\nExplain this medication label briefly:\n\n${label.text}`
    : `Give a cautious general explanation of this medication name or medical text: ${term}. Do not guess product-specific uses, risks, or dosing.`;

  setStatus("Preparing your transcription…");
  let answer = "";
  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt }
        ]
      }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
    answer = (await response.json()).message?.content?.trim() || "";
  } catch (error) {
    if (controller.signal.aborted) throw error;
    setStatus("Trying an alternate processing method…");
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, stream: false, system, prompt }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
    answer = (await response.json()).response?.trim() || "";
  }

  if (!answer) throw new Error("The processing service returned an empty response.");
  return `${answer}\n\n${sourceNote}`;
}

input?.addEventListener("input", updateWordCount);
updateWordCount();

document.addEventListener("submit", async (event) => {
  if (event.target !== form) return;
  event.preventDefault();
  event.stopImmediatePropagation();

  const wordCount = countWords(input?.value || "");
  if (wordCount > maxWords) {
    setStatus(`Please shorten your text to ${maxWords} words or fewer.`, "error");
    input?.focus();
    return;
  }
  if (!input?.value.trim()) {
    setStatus("Enter a medication name or medical text first.", "error");
    input?.focus();
    return;
  }

  activeController = new AbortController();
  if (submitButton) submitButton.disabled = true;
  if (stopButton) stopButton.disabled = false;
  setOutput("Preparing your transcription…");

  try {
    const result = await getExplanation(input.value.trim(), activeController);
    setOutput(result);
    setStatus("Transcription ready. Confirm medical instructions with a doctor or pharmacist.", "success");
  } catch (error) {
    if (activeController.signal.aborted) {
      setOutput("Transcription stopped.");
      setStatus("Transcription stopped.");
    } else {
      setOutput("Your transcription could not be completed.");
      setStatus(`Could not process this text. Check the local connection and try again. ${error.message}`, "error");
    }
  } finally {
    activeController = null;
    if (submitButton) submitButton.disabled = false;
    if (stopButton) stopButton.disabled = true;
  }
}, true);

stopButton?.addEventListener("click", () => {
  if (activeController) {
    stopButton.disabled = true;
    activeController.abort();
  }
});
