import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { firebaseAuth, signOutCurrentUser } from "./auth.js";

const authButton = document.getElementById("auth-toggle-btn");

if (firebaseAuth) {
  onAuthStateChanged(firebaseAuth, (user) => {
    document.body.classList.toggle("is-authenticated", Boolean(user));
    if (!authButton) return;

    authButton.dataset.signedIn = user ? "true" : "false";
    authButton.textContent = user ? "Log Out" : "Log In";
    authButton.href = user ? "#logout" : "index.html";
    authButton.setAttribute("aria-label", user ? "Log out" : "Log in");
  });
}

authButton?.addEventListener("click", async (event) => {
  if (authButton.dataset.signedIn !== "true") return;

  event.preventDefault();
  authButton.setAttribute("aria-busy", "true");
  authButton.textContent = "Logging Out…";
  try {
    await signOutCurrentUser();
  } catch (error) {
    authButton.removeAttribute("aria-busy");
    authButton.textContent = "Log Out";
    const status = document.getElementById("auth-status") || document.getElementById("ollama-status");
    if (status) status.textContent = `Could not log out: ${error.message}`;
  }
});
