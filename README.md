**Live App:** https://meddecode-444e4.web.app
# MedDecode — Prescription & Medical Term Transcriber

**Author:** Bassey Etim

## Project Overview & Problem Solved
MedDecode is a three-page web application (`index.html`, `transcriber.html`, and `contact.html`) designed to help users understand confusing prescription text, medication names, and medical terminology in plain language. Prescriptions and clinical terms often include abbreviations, shorthand, or unfamiliar drug and condition names; MedDecode translates them into clearer, easier-to-read explanations alongside an educational disclaimer reminding users to verify medication instructions, dosages, and interactions with a doctor or pharmacist.

## Multi-Page Structure
 **Login / Sign-In Page (`index.html`):** Handles user sign-in, account creation, and guest access via Firebase Authentication (`js/auth.js`, `js/auth-ui.js`) and saves authenticated user profile records in Firebase Firestore.
 **Prescription & Medical Term Transcriber (`transcriber.html`):** Main workspace featuring a 500-word input box, transcription controls (`Click to Transcribe` / `Stop Transcribe`), and plain-language output backed by `js/transcriber.js`, `js/transcriber-api.js`, `js/transcriber-controls.js`, and `js/transcriber-ui.js`
 **Contact Page (`contact.html`):** Supports user outreach and feedback with modular scripts (`js/contact.js`, `js/contact-note.js`, `js/contact-word-limit.js`)

## Tools & Technologies Used
 **Frontend:** HTML5, CSS3 (`css/styles.css`), and modular JavaScript
**Authentication & Database:** Firebase Authentication (Email/Password and Anonymous guest sign-in) and Firebase Firestore
**Free Online Medical APIs:** openFDA (drug labeling and warnings), NLM RxNorm (spelling normalization), and NLM MedlinePlus (medical condition and medication information)
 **AI Logo Generation:** Gemini (free AI image/logo generation)
**Coding Assistant & Version Control:** Codex (step-by-step development prompts), Git, and GitHub (`https://github.com/basseyetim21/MedDecode`)

## Hugging Face Feature
**Hugging Face Browser Summarization (`transcriber.html`, `js/transcriber-api.js`, `js/transcriber-controls.js`):**
**Prompt:** *"Add a client-side Hugging Face summarization feature (`@huggingface/transformers`, `Xenova/distilbart-cnn-6-6`) with a 'Simplify Summary button, live download progress status, and summary output container alongside the existing openFDA, RxNorm, and MedlinePlus lookups."*
**What changed:** Added lazy-loaded browser summarization with download progress feedback and wired the button and output area into the transcriber workflow.
Added an **Upload File** button so users can choose a file from their device or open their phone camera to take a picture

## AI Logo Generation Prompt (Gemini)
**Generated / Reference Prompt:** *"Create a clean, modern flat vector medical app logo on a white rounded-square badge for 'MedDecode', a prescription and medical term transcriber app. Combine a minimal stethoscope line icon and subtle medical emblem in vibrant royal blue with crisp dark-blue accents, high contrast for a small navigation bar, no text, flat UI icon style."*

## Codex Development Prompts & Changes Made
1. **Authentication & Navigation (`js/auth.js`, `index.html`):**
    **Prompt:** *"Set up Firebase Email/Password and Guest authentication for MedDecode, save authenticated user details (user ID, email, and login timestamps, never passwords) to Firestore, and route users cleanly between index.html and transcriber.html."*
    **What changed:** Connected Firebase Auth and Firestore user profile recording, and updated navigation and redirect paths to `transcriber.html`
2. **Transcriber UI & Free API Lookup Pipeline (`transcriber.html`, `js/transcriber*.js`):**
    **Prompt:** *"Build the Prescription & Medical Term Transcriber page with a 500-word input limit, Click to Transcribe and Stop Transcribe controls, an educational disclaimer, and a JavaScript lookup pipeline using free online medical APIs (openFDA, RxNorm, and MedlinePlus) to return plain-language explanations."*
    **What changed:** Created the transcriber interface, word-count/control handlers, and API lookup helpers (`searchFda`, `searchMedlinePlus`, `fixDrugSpelling`) to return readable explanations and warnings.
3. **Styling & Contact Page (`css/styles.css`, `contact.html`, `js/contact*.js`):**
    **Prompt:** *"Refine css/styles.css for MedDecode with a high-contrast header, clear button states (hover, active, disabled, focus), readable cards, and responsive spacing across index.html, transcriber.html, and contact.html, and build contact.html with contact.js, contact-note.js, and contact-word-limit.js for user messages and word-count limits."*
   - **What changed:** Improved button/control states, layout styling, background presentation, and contact page functionality[cite: 7, 8].

## Problems Encountered & How They Were Solved
 **404 Errors After Renaming `translator.html` to `transcriber.html`:** Renaming the page and serving from different folder paths (`localhost:5500` vs. `localhost:5500/MedDecode/`) caused `404` errors on links and redirects. Fixed by updating links to `transcriber.html` and resolving redirects relative to `window.location.href` with the `URL` constructor.
 **Git Working Directory & `-m` Flag Errors:** Running `git remote -v` outside `MedDecode` failed because `.git` lived inside `MedDecode`, and running `git commit -m` without a message returned an error. Solved by `cd`ing into `MedDecode` and providing a quoted message after `-m`
 **Repository Secret Hygiene:** Configured `.gitignore` to exclude `.env` files, keys, tokens, and local OS/editor files so no sensitive credentials are pushed to GitHub.

## Ollama & n8n Notes
 **Ollama:** Ollama was tested locally, but it did not give the output needed for this workflow, so MedDecode uses free online medical APIs (openFDA, RxNorm, and MedlinePlus) instead of a local AI model
 **n8n:** No optional n8n automation workflow was included in this project[cite: 2].

## How to Run the Project Locally
1. Clone the public repository:
   ```bash
   git clone [https://github.com/basseyetim21/MedDecode.git](https://github.com/basseyetim21/MedDecode.git)
   cd MedDecode