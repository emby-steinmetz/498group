// This script runs inside ordinary web pages.
let translationBox = null;
let previousSelection = "";

// -----------------------------------------
//  TRANSLATION & DICTIONARY LOGIC
// -----------------------------------------


function languageName(code) {
  if (!code) return "Unknown";
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) || code;
  } catch {
    return code;
  }
}




async function translateGoogle(text, targetLang = "en", sourceLang = "auto") {
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", sourceLang);
  url.searchParams.set("tl", targetLang);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const data = await response.json();

  // data[0] = [ ["translated chunk", "original chunk", ...], ... ]
  const parts = (data[0] || [])
    .filter((seg) => Array.isArray(seg) && typeof seg[0] === "string" && seg[0])
    .map((seg) => seg[0]);

  const detectedLang = data[2] || sourceLang;

  return {
    text: parts.join(""),
    detectedLang,
    langName: languageName(detectedLang),
  };
}

async function getDefinition(word) {
  try {
    const defRes = await fetch(`https://api.datamuse.com/words?sp=${word}&md=d&max=1`);
    const defData = await defRes.json();
    
    let definition = "";
    let partOfSpeech = "";
    
    if (defData.length > 0 && defData[0].defs) {
      const rawDef = defData[0].defs[0];
      const parts = rawDef.split("\t");
      partOfSpeech = parts[0]; 
      definition = parts[1] || "";
    } else {
      return null; 
    }

    const synRes = await fetch(`https://api.datamuse.com/words?rel_syn=${word}&max=4`);
    const synData = await synRes.json();
    const synonyms = synData.map(item => item.word);

    const antRes = await fetch(`https://api.datamuse.com/words?rel_ant=${word}&max=4`);
    const antData = await antRes.json();
    const antonyms = antData.map(item => item.word);

    return { partOfSpeech, definition, synonyms, antonyms };
  } catch (e) { 
    return null; 
  }
}

async function isDuplicate(text){
  const textLower = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const stored = await chrome.storage.local.get(null);
  return Object.entries(stored)
    .filter(([key, value]) => key.startsWith("phrase:"))
    .some(([, value]) => {
    const storedLower = (value.originalText || value.text || "").toLowerCase().replace(/\s+/g, ' ').trim();
    return storedLower === textLower;
    });
}


// -----------------------------------------
// MERGED UI AND SAVING LOGIC
// -----------------------------------------

function closeBox() {
  translationBox?.remove();
  translationBox = null;
}

async function saveSelection() {
  const selection = window.getSelection();
  const text = selection?.toString().trim() ?? "";

  if (!text) {
    closeBox();
    previousSelection = "";
    return;
  }

  const rectangle = selection.getRangeAt(0).getBoundingClientRect();
  closeBox();

  translationBox = document.createElement("div");
  translationBox.setAttribute("role", "dialog");
  translationBox.setAttribute("aria-label", "Translation placeholder");
  Object.assign(translationBox.style, {
    position: "fixed",
    left: `${Math.min(Math.max(8, rectangle.left), Math.max(8, innerWidth - 248))}px`,
    top: `${Math.min(rectangle.bottom + 8, Math.max(8, innerHeight - 118))}px`,
    width: "240px",
    background: "white",
    border: "1px solid #ccc",
    borderRadius: "6px",
    boxSizing: "border-box",
    zIndex: "2147483647",
    padding: "10px",
    fontSize: "14px"
  });

  const closeButton = document.createElement("button");
  closeButton.textContent = "×";
  closeButton.title = "Close";
  closeButton.setAttribute("aria-label", "Close translation box");
  Object.assign(closeButton.style, {
    position: "absolute",
    right: "4px",
    top: "4px",
    cursor: "pointer"
  });
  closeButton.addEventListener("click", () => {
    closeBox();
    window.getSelection()?.removeAllRanges();
    previousSelection = "";
  });

  translationBox.appendChild(closeButton);

  const textDisplay = document.createElement("div");
  textDisplay.style.marginTop = "15px";
  textDisplay.innerHTML = "<em>Loading...</em>";
  translationBox.appendChild(textDisplay);

  const saveButton = document.createElement("button");
  saveButton.textContent = "save to Library";
  Object.assign(saveButton.style, {
    marginTop: "15px",
    padding: "5px 10px",
    cursor: "pointer",
    backgroundColor: "#007bff",
    color: "white",
    border: "none",
    borderRadius: "4px"
  });
  translationBox.appendChild(saveButton);
  document.documentElement.appendChild(translationBox);

  let translatedWord = text; 
  let definitionHtml = "";
  let originLangCode = "unknown";
  let originLang = "Unknown";

try {
    const result = await translateGoogle(text, "en", "auto");
    originLangCode = result.detectedLang || "unknown";
    originLang     = result.langName     || "Unknown";

    // If the source is already English (or Google returned nothing),
    // show the source verbatim — no point "translating" English to English.
    translatedWord = (originLangCode === "en" || !result.text) ? text : result.text;

    // Check the TRANSLATION, not the source — a single Arabic word can
    // translate to a multi-word English phrase, and vice versa.
    const isSingleWord = !translatedWord.trim().includes(" ");

    if (isSingleWord) {
      const cleanEnglishWord = translatedWord.replace(/[^a-zA-Z]/g, "").toLowerCase().trim();

      if (cleanEnglishWord.length > 0) {
        const info = await getDefinition(cleanEnglishWord);

        if (info) {
          let synHtml = "";
          if (info.synonyms.length > 0) {
            synHtml = `<div style="font-size: 12px; margin-top: 6px; color: #28a745;"><strong>Synonyms:</strong> ${info.synonyms.join(", ")}</div>`;
          }
          let antHtml = "";
          if (info.antonyms.length > 0) {
            antHtml = `<div style="font-size: 12px; margin-top: 4px; color: #dc3545;"><strong>Antonyms:</strong> ${info.antonyms.join(", ")}</div>`;
          }
          definitionHtml = `
            <hr style="border: 0; border-top: 1px solid #eee; margin: 8px 0;">
            <span style="color: #007bff; font-size: 12px; font-style: italic;">${info.partOfSpeech}</span>
            <div style="color:#333; font-size:13px; margin-top: 2px;">${info.definition}</div>
            ${synHtml}
            ${antHtml}
          `;
        } else {
          definitionHtml = `<div style="color: red; font-size: 11px;">Could not find definition for "${cleanEnglishWord}"</div>`;
        }
      }
    }

    let originalHtml = "";
    if (text !== translatedWord) {
      originalHtml = `<div style="font-size: 11px; color: #999; margin-top: 10px; text-align: right;">Original: ${text}</div>`;
    }

    textDisplay.innerHTML = `
      <div style="margin-bottom: 5px;">
        <strong style="font-size: 16px;">${translatedWord}</strong>
      </div>

      <div style="font-size: 12px; color: #000000; margin-bottom: 5px;">
      Language: ${originLang}
      </div>

      ${definitionHtml}
      ${originalHtml}
    `;

  } catch (error) {
    console.error("Translation failed:", error);
    // Graceful fallback: show the original text, unknown language, red note.
    textDisplay.innerHTML = `
      <div style="margin-bottom: 5px;">
        <strong style="font-size: 16px;">${text}</strong>
      </div>
      <div style="font-size: 12px; color: #000000; margin-bottom: 5px;">
      Language: Unknown
      </div>
      <div style="color: red; font-size: 11px;">Translation unavailable</div>
    `;
  }

  let isSaved = false;

  saveButton.addEventListener("click", async() =>{
    if (isSaved) return;

    if (!chrome.runtime?.id) {
      saveButton.textContent = "Refresh page!";
      saveButton.style.backgroundColor = "#dc3545"; 
      return;
    }

    try {
      const duplicate = await isDuplicate(text);
      
      if (duplicate) {
        saveButton.textContent = "Already Saved!";
        saveButton.style.backgroundColor = "#ff8c00";
        isSaved = true;
        saveButton.disabled = true;
        return;
      }
    
    const key = `phrase:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const plaindefinition = definitionHtml ? definitionHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : "No definition found.";
    
    await chrome.storage.local.set({
      [key]: {
        originalText : text,
        translatedWord : translatedWord,
        definition : plaindefinition,
        language: originLang,
        savedAt: new Date().toISOString()
      }
    });
    saveButton.textContent = "saved!";
    saveButton.style.backgroundColor = "#28a745";
    isSaved = true;
    saveButton.disabled = true;
    }
    catch (error) {
      console.error("Cannot save phrase:", error);
      saveButton.textContent = "Save failed!";
      saveButton.style.backgroundColor = "#dc3545"; 

      isSaved = false;
      saveButton.disabled = false;
    }
  });
}


// -----------------------------------------
// TEAMMATE'S BACKEND SYNC FUNCTION
// -----------------------------------------
async function saveToWordbank(selectedText) {
  console.log("Wordbank function called:", selectedText);
  const text = selectedText.trim();
  if (!text) return;

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'WORDBANK_SAVE_TOKEN',
      text: text,
      source_language: 'en',
    });

    if (response?.success) {
      console.log('Saved to Wordbank backend!', response.data);
    } else {
      console.error('Wordbank backend error:', response?.error);
    }
  } catch (error) {
    console.error('Could not contact Wordbank:', error);
  }
}


// -----------------------------------------
// EVENT LISTENERS
// -----------------------------------------

document.addEventListener("mouseup", (event) => {
  if (translationBox?.contains(event.target)) return;
  saveSelection();
});

document.addEventListener("keyup", (event) => {
  if (["Shift", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
    saveSelection();
  }
});

document.addEventListener("mousedown", (event) => {
  if (!translationBox?.contains(event.target)) {
    closeBox();
    previousSelection = "";
  }
});