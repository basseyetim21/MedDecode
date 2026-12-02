import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInAnonymously,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const authForm = document.getElementById("auth-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("login-btn");
const signupBtn = document.getElementById("signup-btn");
const guestBtn = document.getElementById("guest-btn");
const authStatus = document.getElementById("auth-status");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function setStatus(message, type = "info") {
  if (!authStatus) return;
  authStatus.textContent = message;
  authStatus.className = `status-msg ${type}`;
}

function isValidEmail(email) {
  return EMAIL_REGEX.test(email.trim());
}

function hasPlaceholderConfig(cfg) {
  if (!cfg || typeof cfg !== "object") return true;
  const values = [cfg.apiKey, cfg.authDomain, cfg.projectId, cfg.appId];
  return values.some(
    (val) => !val || typeof val !== "string" || val.includes("YOUR_") || val.includes("PASTE_")
  );
}

function goToPage(pageName, { replace = false } = {}) {
  const targetUrl = new URL(pageName, window.location.href).href;
  if (replace) {
    window.location.replace(targetUrl);
  } else {
    window.location.href = targetUrl;
  }
}

let auth = null;
let db = null;

if (!hasPlaceholderConfig(firebaseConfig)) {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} else {
  setStatus(
    "Firebase config has placeholder values. Add your real Firebase web config in js/firebase-config.js to enable sign-in and account creation.",
    "info"
  );
}

export { auth as firebaseAuth };

export async function signOutCurrentUser() {
  if (auth) await signOut(auth);
  goToPage("index.html", { replace: true });
}

async function recordUserProfile(user, mode) {
  if (!db || !user) return;
  try {
    const userRef = doc(db, "users", user.uid);
    const payload = {
      uid: user.uid,
      email: user.email || "",
      isAnonymous: Boolean(user.isAnonymous),
      lastLogin: serverTimestamp()
    };
    if (mode === "signup") {
      payload.createdAt = serverTimestamp();
    }
    await setDoc(userRef, payload, { merge: true });
  } catch (err) {
    console.warn("Could not save user profile to Firestore:", err);
  }
}

function getFriendlyAuthError(err) {
  const code = err?.code || "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address with an @ symbol and domain (e.g., user@email.com).";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try clicking Log In instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/user-not-found":
    case "auth/invalid-credential":
      return "No matching account found or incorrect email/password.";
    case "auth/wrong-password":
      return "Incorrect password. Please try again.";
    case "auth/network-request-failed":
      return "Network error while contacting Firebase. Check your internet connection.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}

function validateInputs(email, password) {
  if (!email) {
    setStatus("Please enter an email address (e.g., user@email.com).", "error");
    emailInput?.focus();
    return false;
  }
  if (!isValidEmail(email)) {
    setStatus("Please enter a valid email format with @ and a domain (e.g., user@email.com).", "error");
    emailInput?.focus();
    return false;
  }
  if (!password || password.length < 6) {
    setStatus("Please enter a password with at least 6 characters.", "error");
    passwordInput?.focus();
    return false;
  }
  return true;
}

function setButtonsDisabled(disabled) {
  if (loginBtn) loginBtn.disabled = disabled;
  if (signupBtn) signupBtn.disabled = disabled;
  if (guestBtn) guestBtn.disabled = disabled;
}

async function handleAuth(mode) {
  if (!auth) {
    setStatus(
      "Firebase Authentication is not configured yet. Update js/firebase-config.js first.",
      "error"
    );
    return;
  }

  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  if (!validateInputs(email, password)) return;

  setButtonsDisabled(true);
  setStatus(mode === "signup" ? "Creating your account..." : "Signing you in...", "info");

  try {
    const credential =
      mode === "signup"
        ? await createUserWithEmailAndPassword(auth, email, password)
        : await signInWithEmailAndPassword(auth, email, password);

    // Authentication is the required step; Firestore profile writes are optional.
    await recordUserProfile(credential.user, mode);

    setStatus(
      mode === "signup"
        ? "Account created! Opening Transcriber..."
        : "Signed in! Opening Transcriber...",
      "info"
    );
      goToPage("transcriber.html");
  } catch (err) {
    setStatus(
      err.code === "auth/admin-restricted-operation"
        ? "Firebase is blocking this sign-in method. Enable Email/Password sign-in in Firebase Console → Authentication → Sign-in method, then try again."
        : getFriendlyAuthError(err),
      "error"
    );
  } finally {
    setButtonsDisabled(false);
  }
}

if (authForm) {
  authForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleAuth("login");
  });
}

if (signupBtn) {
  signupBtn.addEventListener("click", () => {
    handleAuth("signup");
  });
}

if (guestBtn) {
  guestBtn.addEventListener("click", async () => {
    if (!auth) {
      setStatus(
        "Firebase Authentication is not configured yet. Update js/firebase-config.js first.",
        "error"
      );
      return;
    }

    setButtonsDisabled(true);
    setStatus("Starting your guest session...", "info");
    try {
      await signInAnonymously(auth);
      setStatus("Guest session ready. Opening Transcriber...", "info");
      goToPage("transcriber.html");
    } catch (err) {
      setStatus(
        err.code === "auth/admin-restricted-operation"
          ? "Firebase is blocking guest sign-in. Enable Anonymous sign-in in Firebase Console → Authentication → Sign-in method, then try again."
          : getFriendlyAuthError(err),
        "error"
      );
    } finally {
      setButtonsDisabled(false);
    }
  });
}

if (auth) {
  onAuthStateChanged(auth, (user) => {
    if (user && window.location.pathname.endsWith("index.html")) {
      const label = user.isAnonymous ? "Guest session" : user.email || "your account";
      setStatus(`Signed in as ${label}. Opening Transcriber...`, "info");
    }
  });
}
