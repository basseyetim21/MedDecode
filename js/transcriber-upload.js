const uploadButton = document.getElementById("upload-image-btn");
const imageInput = document.getElementById("medical-image-input");
const textInput = document.getElementById("medical-input");
const form = document.getElementById("translate-form");
const submitButton = document.getElementById("explain-btn");
const status = document.getElementById("ollama-status");

function setStatus(message, type = "info") {
  if (!status) return;
  status.textContent = message;
  status.className = `status-msg ${type}`;
}

uploadButton?.addEventListener("click", () => imageInput?.click());

imageInput?.addEventListener("change", async () => {
  const file = imageInput.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    setStatus("Please choose an image file.", "error");
    imageInput.value = "";
    return;
  }

  if (file.size > 15 * 1024 * 1024) {
    setStatus("Choose an image smaller than 15 MB.", "error");
    imageInput.value = "";
    return;
  }

  if (!window.Tesseract?.createWorker) {
    setStatus("Image text reading could not load. Check your internet connection and try again.", "error");
    imageInput.value = "";
    return;
  }

  let worker;
  if (uploadButton) uploadButton.disabled = true;
  setStatus("Reading text from your image…", "info");

  try {
    worker = await window.Tesseract.createWorker("eng");
    const { data } = await worker.recognize(file);
    const recognizedText = data.text.trim();

    if (!recognizedText) {
      setStatus("No readable text was found. Try a clearer, well-lit photo.", "error");
      return;
    }

    if (!textInput || !form) {
      setStatus("The medication search form could not be found.", "error");
      return;
    }

    textInput.value = recognizedText;
    textInput.dispatchEvent(new Event("input", { bubbles: true }));
    setStatus("Text read from image. Searching official medication sources…", "info");
    form.requestSubmit(submitButton || undefined);
  } catch (error) {
    setStatus(`Could not read text from this image: ${error.message}`, "error");
  } finally {
    if (worker) await worker.terminate().catch(() => {});
    if (uploadButton) uploadButton.disabled = false;
    imageInput.value = "";
  }
});
