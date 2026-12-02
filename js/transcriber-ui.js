const status = document.getElementById("ollama-status");

if (status) {
  const cleanStatus = () => {
    const original = status.textContent;
    if (!/ollama|https?:\/\/localhost(?::\d+)?/i.test(original)) return;

    const cleaned = original
      .replace(/Could not get an explanation from Ollama\.[^]*?(?=\s+[^\s]+$|$)/i, "Could not process this text. Check the local service connection and try again.")
      .replace(/Connecting to Ollama and preparing an explanation…/gi, "Preparing your transcription…")
      .replace(/Generating explanation with Ollama…/gi, "Processing your text…")
      .replace(/Chat endpoint unavailable; trying Ollama generate…/gi, "Trying an alternate processing method…")
      .replace(/Ollama (?:chat|generate) returned HTTP \d+/gi, "The processing service returned an error")
      .replace(/Ollama returned an empty response/gi, "The processing service returned an empty response")
      .replace(/https?:\/\/localhost(?::\d+)?/gi, "local service")
      .replace(/Ollama/gi, "the processing service");

    if (cleaned !== original) status.textContent = cleaned;
  };

  new MutationObserver(cleanStatus).observe(status, {
    childList: true,
    characterData: true,
    subtree: true
  });
  cleanStatus();
}
