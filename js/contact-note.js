const sendMessageButton = [...document.querySelectorAll("button")].find(
  (button) => button.textContent.trim().toLowerCase() === "send message"
);

if (sendMessageButton && !document.getElementById("contact-confidential-note")) {
  const note = document.createElement("span");
  note.id = "contact-confidential-note";
  note.className = "contact-confidential-note";
  note.setAttribute("role", "note");
  note.textContent = "Your feedback is confidential";
  sendMessageButton.insertAdjacentElement("afterend", note);
}
