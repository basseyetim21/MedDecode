const feedbackField = document.querySelector("form textarea");
const wordLimit = 400;

function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/u).length : 0;
}

if (feedbackField) {
  const counter = document.createElement("div");
  counter.id = "feedback-word-count";
  counter.className = "feedback-word-count";
  counter.setAttribute("role", "status");
  counter.setAttribute("aria-live", "polite");
  feedbackField.insertAdjacentElement("afterend", counter);
  feedbackField.setAttribute("aria-describedby", [feedbackField.getAttribute("aria-describedby"), counter.id].filter(Boolean).join(" "));

  const updateCount = () => {
    let count = countWords(feedbackField.value);
    if (count > wordLimit) {
      feedbackField.value = feedbackField.value.trim().split(/\s+/u).slice(0, wordLimit).join(" ");
      count = wordLimit;
      counter.textContent = `${count} / ${wordLimit} words — maximum reached`;
    } else {
      counter.textContent = `${count} / ${wordLimit} words`;
    }
    counter.classList.toggle("limit-reached", count >= wordLimit);
  };

  feedbackField.addEventListener("input", updateCount);
  updateCount();
}
