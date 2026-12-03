const wordLimit = 500;

export function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/u).length : 0;
}

export function cleanText(text) {
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function shortText(text, maxWords = 85) {
  const words = cleanText(text).split(/\s+/u).filter(Boolean);
  return words.slice(0, maxWords).join(" ");
}

function extractDrugCandidate(rawInput) {
  const tokens = rawInput
    .trim()
    .split(/\s+/u)
    .map((t) => t.replace(/[^a-zA-Z0-9-]/g, ""))
    .filter(Boolean);

  // Skip common dosage/route words if the first token is a number or dosage word
  const skipWords = new Set(["mg", "mcg", "ml", "g", "po", "bid", "tid", "qid", "prn", "tab", "tabs", "cap", "caps"]);
  for (const token of tokens) {
    if (!/^\d+(\.\d+)?$/.test(token) && !skipWords.has(token.toLowerCase())) {
      return token;
    }
  }
  return tokens[0] || "";
}

async function fixDrugSpelling(term, signal) {
  const url = `https://rxnav.nlm.nih.gov/REST/spellingsuggestions.json?${new URLSearchParams({ name: term })}`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return term;
    const data = await res.json();
    const suggestions = data.suggestionGroup?.suggestionList?.suggestion;
    return suggestions?.length ? suggestions[0] : term;
  } catch (error) {
    if (error.name === "AbortError") throw error;
    return term;
  }
}

function formatFdaRecord(record, fallbackName) {
  const name = record.openfda?.brand_name?.[0] || record.openfda?.generic_name?.[0] || fallbackName;
  const generic = record.openfda?.generic_name?.[0];
  const purpose = record.indications_and_usage?.[0] || record.purpose?.[0] || "No usage summary listed on label.";
  const warnings = record.warnings?.[0] || record.warnings_and_cautions?.[0] || "Confirm precautions with a pharmacist or doctor.";

  const labelText = [
    `Medication: ${name}${generic && generic.toLowerCase() !== name.toLowerCase() ? ` (${generic})` : ""}`,
    `Uses: ${shortText(purpose, 80)}`,
    `Warnings: ${shortText(warnings, 60)}`
  ].join("\n");

  return {
    type: "medication",
    name,
    summaryText: labelText,
    sourceNote: "Source: openFDA Drug Label API"
  };
}

export async function searchFda(term, signal) {
  const candidate = extractDrugCandidate(term);
  if (!candidate) return null;

  const corrected = await fixDrugSpelling(candidate, signal);
  const candidatesToTry = [...new Set([corrected, candidate, term.trim()])]
    .map((t) => t.replace(/["\\]/g, " ").trim())
    .filter(Boolean);

  for (const queryTerm of candidatesToTry) {
    for (const field of ["openfda.generic_name", "openfda.brand_name"]) {
      const search = `${field}:"${queryTerm}"`;
      const url = `https://api.fda.gov/drug/label.json?${new URLSearchParams({ search, limit: "1" })}`;
      try {
        const response = await fetch(url, { signal });
        if (!response.ok) continue;
        const data = await response.json();
        if (data.results?.[0]) {
          const formatted = formatFdaRecord(data.results[0], queryTerm);
          if (corrected.toLowerCase() !== candidate.toLowerCase()) {
            formatted.summaryText = `Spelling checked ("${candidate}" -> "${corrected}")\n\n${formatted.summaryText}`;
          }
          return formatted;
        }
      } catch (error) {
        if (error.name === "AbortError") throw error;
      }
    }
  }
  return null;
}

export async function searchMedlinePlus(term, signal) {
  const url = `https://wsearch.nlm.nih.gov/ws/query?${new URLSearchParams({
    db: "healthTopics",
    term,
    rettype: "brief",
    retmax: "3"
  })}`;

  const response = await fetch(url, { signal });
  if (!response.ok) return null;

  const xml = new DOMParser().parseFromString(await response.text(), "application/xml");
  if (xml.querySelector("parsererror")) return null;

  const documents = [...xml.getElementsByTagName("document")];
  for (const doc of documents) {
    const parts = [...doc.getElementsByTagName("content")];
    const getPart = (name) => parts.find((part) => part.getAttribute("name")?.toLowerCase() === name.toLowerCase());
    const title = cleanText(getPart("title")?.textContent || "");
    const summary = shortText(getPart("fullSummary")?.textContent || getPart("snippet")?.textContent || "", 100);
    const link = doc.getAttribute("url") || "";
    if (title && summary) {
      return {
        type: "healthTopic",
        name: title,
        summaryText: `${title}\n\n${summary}`,
        sourceNote: `Source: MedlinePlus (NLM)${link ? ` — ${link}` : ""}`
      };
    }
  }
  return null;
}

export async function lookupMedicalTerm(term, signal, onProgress) {
  const query = cleanText(term);
  if (!query) return null;

  const fetchJson = async (url) => {
    const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Drug information service returned HTTP ${response.status}`);
    return response.json();
  };

  const extractDrugName = (value) => {
    const cleaned = cleanText(value)
      .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|μg|g|ml|mL|units?)\b.*$/i, "")
      .replace(/\b(?:po|oral|by mouth|bid|tid|qid|prn)\b.*$/i, "")
      .trim();
    return cleaned || extractDrugCandidate(value) || value.trim();
  };

  const drugName = extractDrugName(query);
  onProgress?.("Matching the medication with NLM RxNorm and RxTerms…");

  let rxNormMatch = null;
  let rxTermsMatch = null;
  const rxNormUrl = `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?${new URLSearchParams({
    term: drugName,
    maxEntries: "5",
    option: "1"
  })}`;
  const rxTermsUrl = `https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search?${new URLSearchParams({
    terms: drugName,
    df: "DISPLAY_NAME",
    ef: "SXDG_RXCUI,RXCUIS",
    maxList: "5"
  })}`;

  const matches = await Promise.allSettled([fetchJson(rxNormUrl), fetchJson(rxTermsUrl)]);
  if (matches[0].status === "rejected" && matches[0].reason?.name === "AbortError") throw matches[0].reason;
  if (matches[1].status === "rejected" && matches[1].reason?.name === "AbortError") throw matches[1].reason;

  if (matches[0].status === "fulfilled") {
    const candidates = matches[0].value?.approximateGroup?.candidate || [];
    rxNormMatch = candidates.find((item) => item.source === "RXNORM") || candidates[0] || null;
  }
  if (matches[1].status === "fulfilled") {
    const table = matches[1].value;
    const displayName = table?.[3]?.[0]?.[0] || "";
    const extra = table?.[2] || {};
    const rxcui = extra.SXDG_RXCUI?.[0]?.[0] || extra.RXCUIS?.[0]?.[0] || "";
    if (displayName || rxcui) rxTermsMatch = { name: displayName, rxcui };
  }

  const rxcui = rxNormMatch?.rxcui || rxTermsMatch?.rxcui || "";
  const matchedName = rxNormMatch?.name || rxTermsMatch?.name || drugName;
  const ingredientName = matchedName.split(/\s+/u)[0] || drugName;
  const fdaNameTerms = [...new Set([drugName, matchedName, ingredientName])]
    .filter(Boolean)
    .map((name) => {
      const escaped = name.replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
      return `(openfda.generic_name:"${escaped}" OR openfda.brand_name:"${escaped}")`;
    });
  const fdaNameSearch = fdaNameTerms.join(" OR ");
  let fdaRecord = null;

  onProgress?.("Searching FDA drug labels for the medication’s use…");
  const fdaSearch = rxcui
    ? `openfda.rxcui:"${rxcui}"`
    : fdaNameSearch;
  const fdaUrl = `https://api.fda.gov/drug/label.json?${new URLSearchParams({ search: fdaSearch, limit: "5" })}`;
  try {
    const fdaData = await fetchJson(fdaUrl);
    fdaRecord = fdaData?.results?.[0] || null;
  } catch (error) {
    if (error.name === "AbortError") throw error;
    // Keep going: a missing FDA label should not prevent the NLM lookup.
  }
  if (!fdaRecord && rxcui) {
    // Some FDA labels do not carry an RxCUI, so retry by the matched drug name.
    const nameUrl = `https://api.fda.gov/drug/label.json?${new URLSearchParams({ search: fdaNameSearch, limit: "5" })}`;
    try {
      const nameData = await fetchJson(nameUrl);
      fdaRecord = nameData?.results?.[0] || null;
    } catch (error) {
      if (error.name === "AbortError") throw error;
    }
  }

  onProgress?.("Searching NLM MedlinePlus for patient information…");
  let medlineEntry = null;
  const medlineParams = new URLSearchParams({
    "mainSearchCriteria.v.cs": rxcui ? "2.16.840.1.113883.6.88" : "2.16.840.1.113883.6.69",
    "mainSearchCriteria.v.dn": matchedName,
    "informationRecipient.languageCode.c": "en",
    knowledgeResponseType: "application/json"
  });
  if (rxcui) medlineParams.set("mainSearchCriteria.v.c", rxcui);
  try {
    const medlineData = await fetchJson(`https://connect.medlineplus.gov/service?${medlineParams}`);
    const entry = medlineData?.feed?.entry;
    medlineEntry = Array.isArray(entry) ? entry[0] : entry || null;
  } catch (error) {
    if (error.name === "AbortError") throw error;
  }
  if (!medlineEntry && rxcui) {
    // MedlinePlus may not have an RXCUI mapping; its English service also accepts a drug name.
    const nameParams = new URLSearchParams({
      "mainSearchCriteria.v.cs": "2.16.840.1.113883.6.69",
      "mainSearchCriteria.v.dn": matchedName,
      "informationRecipient.languageCode.c": "en",
      knowledgeResponseType: "application/json"
    });
    try {
      const nameData = await fetchJson(`https://connect.medlineplus.gov/service?${nameParams}`);
      const entry = nameData?.feed?.entry;
      medlineEntry = Array.isArray(entry) ? entry[0] : entry || null;
    } catch (error) {
      if (error.name === "AbortError") throw error;
    }
  }

  if (!fdaRecord && !medlineEntry) {
    // Keep the general MedlinePlus topic search as a final fallback for non-drug terms.
    try {
      const topicInfo = await searchMedlinePlus(drugName, signal);
      if (topicInfo) return topicInfo;
    } catch (error) {
      if (error.name === "AbortError") throw error;
    }
    return null;
  }

  const labelSections = fdaRecord ? [
    fdaRecord.indications_and_usage?.[0] && `FDA label — uses: ${shortText(fdaRecord.indications_and_usage[0], 100)}`,
    fdaRecord.purpose?.[0] && `FDA label — purpose: ${shortText(fdaRecord.purpose[0], 70)}`
  ].filter(Boolean) : [];
  const medlineTitle = medlineEntry?.title?._value || medlineEntry?.title || "";
  const medlineLink = Array.isArray(medlineEntry?.link)
    ? medlineEntry.link.find((item) => item.rel === "alternate")?.href || medlineEntry.link[0]?.href
    : medlineEntry?.link?.href || "";
  const sections = [
    `Medication match: ${matchedName}${rxcui ? ` (RxCUI ${rxcui})` : ""}.`,
    ...labelSections,
    medlineTitle && `MedlinePlus: ${cleanText(medlineTitle)}${medlineLink ? ` — ${medlineLink}` : ""}.`
  ].filter(Boolean);

  if (!sections.length) return null;
  return {
    type: "medication",
    name: matchedName,
    summaryText: sections.join("\n\n"),
    sourceNote: "Sources: NLM RxNorm/RxTerms, FDA drug labeling, and MedlinePlus. Drug matches and label content can vary by product; confirm medication questions with a pharmacist or doctor."
  };
}

let hfSummarizer = null;
let hfSummarizerPromise = null;

function describeHuggingFaceProgress(progress) {
  if (progress?.status === "progress" && Number.isFinite(progress.progress)) {
    const file = progress.file ? ` ${progress.file}` : "";
    return `Downloading Hugging Face model${file} — ${Math.round(progress.progress)}%`;
  }
  if (progress?.status === "done") return "Model file downloaded; preparing the summarizer…";
  if (progress?.status === "ready") return "Hugging Face summarizer is ready.";
  return "Loading Hugging Face summarization model…";
}

async function getHuggingFaceSummarizer(onProgress) {
  if (hfSummarizer) {
    onProgress?.("Hugging Face model is ready (cached). Summarizing…");
    return hfSummarizer;
  }

  if (!hfSummarizerPromise) {
    hfSummarizerPromise = (async () => {
      const { pipeline } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3");
      return pipeline("summarization", "Xenova/distilbart-cnn-6-6", {
        progress_callback: (progress) => onProgress?.(describeHuggingFaceProgress(progress))
      });
    })().then((summarizer) => {
      hfSummarizer = summarizer;
      return summarizer;
    }).catch((error) => {
      hfSummarizerPromise = null;
      throw error;
    });
  }

  onProgress?.("Downloading/loading Hugging Face model. The first run may take a little while…");
  return hfSummarizerPromise;
}

export async function simplifyTextWithHuggingFace(text, onProgress) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("There is no explanation text to summarize yet.");
  }

  const summarizer = await getHuggingFaceSummarizer(onProgress);
  onProgress?.("Summarizing the explanation on this device…");
  const result = await summarizer(text.trim(), {
    max_new_tokens: 90,
    min_length: 20
  });
  const summary = Array.isArray(result) ? result[0]?.summary_text : result?.summary_text;
  if (typeof summary !== "string" || !summary.trim()) {
    throw new Error("The summarizer did not return a summary.");
  }
  return summary.trim();
}

export { wordLimit };
