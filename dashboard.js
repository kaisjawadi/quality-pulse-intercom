"use strict";
(() => {
  // src/constants/index.ts
  var DEFAULT_COLOR = "#F67575";
  var DEFAULT_CUSTOM_WORDS_COLOR = "#FFA726";
  var DEFAULT_INTERNAL_LINK_COLOR = "#DC2626";
  var DEFAULT_INTENSITY = 0.8;

  // src/dashboard/index.ts
  document.addEventListener("DOMContentLoaded", () => {
    try {
      initializeExtensionToggle();
      initializeCustomWords();
      initializeExclusions();
      initializeSettings();
      initializeInternalLinks();
      initializeImportExport();
      enhanceInfoIcons();
      loadInitialDashboardState();
    } catch (error) {
      console.error("Failed to initialize dashboard:", error);
      showNotification("Failed to initialize dashboard. Please reload the page.", "error");
    }
  });

  function updateIntensityUI(value) {
    const numeric = parseFloat(value);
    if (isNaN(numeric)) return;
    const percent = Math.round(numeric * 100);
    const badge = document.getElementById("intensityBadge");
    if (badge) {
      badge.textContent = `${percent}%`;
    }
    const checkpointSteps = document.querySelectorAll(".checkpoint-step");
    checkpointSteps.forEach((step) => {
      const stepVal = parseFloat(step.dataset.value);
      if (Math.abs(stepVal - numeric) < 0.05) {
        step.classList.add("active");
      } else {
        step.classList.remove("active");
      }
    });
  }

  function loadInitialDashboardState() {
    chrome.storage.sync.get(
      [
        "enabled",
        "customWords",
        "customHealthWords",
        "excludedWords",
        "colorIntensity",
        "defaultColor",
        "customWordsColor",
        "internalLinkColor",
        "duplicateAlertsEnabled",
        "customWordsHighlightEnabled",
        "internalLinkScanEnabled",
        "internalLinkPatterns"
      ],
      (result) => {
        if (chrome.runtime.lastError) {
          console.error("Failed to load dashboard settings:", chrome.runtime.lastError);
          showNotification("Failed to load settings", "error");
          return;
        }
        const toggle = document.getElementById("extensionToggle");
        if (toggle) {
          toggle.checked = result.enabled !== false;
        }

        let words = [];
        if (Array.isArray(result.customWords)) {
          words = result.customWords.map(normalizeCustomWord);
        } else if (Array.isArray(result.customHealthWords)) {
          words = result.customHealthWords.map(normalizeCustomWord);
        }
        displayCustomWordList(words);
        displayWordList("exclusionList", result.excludedWords || []);
        displayPatternList(result.internalLinkPatterns || []);

        const colorIntensity = document.getElementById("colorIntensity");
        const defaultColor = document.getElementById("defaultColor");
        const customWordsColor = document.getElementById("customWordsColor");
        const internalLinkColor = document.getElementById("internalLinkColor");
        const customWordsToggle = document.getElementById("customWordsToggle");
        const customWordsCardToggle = document.getElementById("customWordsCardToggle");
        const dupToggle = document.getElementById("duplicateAlertsToggle");
        const internalLinkToggle = document.getElementById("internalLinkToggle");

        if (colorIntensity) {
          const intensityVal = result.colorIntensity !== void 0 ? String(result.colorIntensity) : String(DEFAULT_INTENSITY);
          colorIntensity.value = intensityVal;
          updateIntensityUI(intensityVal);
        }
        if (defaultColor) {
          defaultColor.value = result.defaultColor && /^#[0-9A-F]{6}$/i.test(result.defaultColor) ? result.defaultColor : DEFAULT_COLOR;
        }
        if (customWordsColor) {
          customWordsColor.value = result.customWordsColor && /^#[0-9A-F]{6}$/i.test(result.customWordsColor) ? result.customWordsColor : DEFAULT_CUSTOM_WORDS_COLOR;
        }
        if (internalLinkColor) {
          internalLinkColor.value = result.internalLinkColor && /^#[0-9A-F]{6}$/i.test(result.internalLinkColor) ? result.internalLinkColor : DEFAULT_INTERNAL_LINK_COLOR;
        }
        const customWordsEnabled = result.customWordsHighlightEnabled !== false;
        if (customWordsToggle) customWordsToggle.checked = customWordsEnabled;
        if (customWordsCardToggle) customWordsCardToggle.checked = customWordsEnabled;
        if (dupToggle) dupToggle.checked = result.duplicateAlertsEnabled !== false;
        if (internalLinkToggle) internalLinkToggle.checked = result.internalLinkScanEnabled !== false;
      }
    );
  }
  function initializeExtensionToggle() {
    const toggle = document.getElementById("extensionToggle");
    if (!toggle) {
      console.error("Extension toggle element not found");
      return;
    }
    toggle.addEventListener("change", () => {
      const enabled = toggle.checked;
      chrome.storage.sync.set({ enabled }, () => {
        if (chrome.runtime.lastError) {
          console.error("Failed to save extension state:", chrome.runtime.lastError);
          showNotification("Failed to save settings", "error");
          return;
        }
        notifyExtension("toggleHighlighting", { enabled }).then((response) => {
          if (response?.status === "ok" || response?.status === "success") {
            showNotification(enabled ? "Compliance highlighting enabled" : "Compliance highlighting disabled", "success");
          }
        }).catch((error) => console.error("Failed to notify active tabs:", error));
      });
    });
  }
  function normalizeCustomWord(item) {
    if (!item) return { word: "", target: "both" };
    if (typeof item === "string") {
      return { word: item.trim(), target: "both" };
    }
    const word = String(item.word || "").trim();
    const target = ["agent", "customer", "both"].includes(item.target) ? item.target : "both";
    return { word, target };
  }

  function initializeCustomWords() {
    const addButton = document.getElementById("addWord");
    const input = document.getElementById("newWord");
    const targetSelect = document.getElementById("wordTarget");
    if (!addButton || !input) {
      console.error("Custom words UI elements not found");
      return;
    }
    addButton.addEventListener("click", () => addCustomWord(input, targetSelect));
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addCustomWord(input, targetSelect);
      }
    });
  }
  function addCustomWord(input, targetSelect) {
    const word = input.value.trim();
    if (!word) {
      showNotification("Please enter a word to add", "error");
      return;
    }
    if (word.length < 2) {
      showNotification("Word must be at least 2 characters long", "error");
      return;
    }
    const target = targetSelect ? targetSelect.value : "both";
    chrome.storage.sync.get(["customWords", "customHealthWords"], (result) => {
      let words = [];
      if (Array.isArray(result.customWords)) {
        words = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        words = result.customHealthWords.map(normalizeCustomWord);
      }
      if (words.some((w) => w.word.toLowerCase() === word.toLowerCase())) {
        showNotification("This word is already in the list", "info");
        return;
      }
      words.push({ word, target });
      chrome.storage.sync.set({
        customWords: words,
        customHealthWords: words.map((w) => w.word)
      }, () => {
        displayCustomWordList(words);
        notifyExtension("updateWordLists").then(() => {
          showNotification(`Added custom word: ${word} (${target})`, "success");
        }).catch((err) => console.error("Error updating word lists:", err));
      });
    });
    input.value = "";
    input.focus();
  }
  function loadCustomWords() {
    chrome.storage.sync.get(["customWords", "customHealthWords"], (result) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to load custom words:", chrome.runtime.lastError);
        showNotification("Failed to load custom words", "error");
        return;
      }
      let words = [];
      if (Array.isArray(result.customWords)) {
        words = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        words = result.customHealthWords.map(normalizeCustomWord);
      }
      displayCustomWordList(words);
    });
  }
  function initializeExclusions() {
    const addButton = document.getElementById("addExclusion");
    const input = document.getElementById("newExclusion");
    if (!addButton || !input) {
      console.error("Exclusion UI elements not found");
      return;
    }
    addButton.addEventListener("click", () => addExclusionWord(input));
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addExclusionWord(input);
      }
    });
  }
  function addExclusionWord(input) {
    const word = input.value.trim();
    if (!word) {
      showNotification("Please enter a word to exclude", "error");
      return;
    }
    if (word.length < 2) {
      showNotification("Word must be at least 2 characters long", "error");
      return;
    }
    addWord(word, "excludedWords", "exclusionList");
    input.value = "";
    input.focus();
  }
  function loadExclusions() {
    chrome.storage.sync.get(["excludedWords"], (result) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to load exclusions:", chrome.runtime.lastError);
        showNotification("Failed to load exclusion list", "error");
        return;
      }
      const words = result.excludedWords || [];
      displayWordList("exclusionList", words);
    });
  }
  function initializeSettings() {
    const colorIntensity = document.getElementById("colorIntensity");
    const defaultColor = document.getElementById("defaultColor");
    const customWordsColor = document.getElementById("customWordsColor");
    const internalLinkColor = document.getElementById("internalLinkColor");
    const customWordsToggle = document.getElementById("customWordsToggle");
    const customWordsCardToggle = document.getElementById("customWordsCardToggle");
    if (!colorIntensity || !defaultColor) {
      console.error("Settings UI elements not found");
      return;
    }

    const dupToggle = document.getElementById("duplicateAlertsToggle");
    const internalLinkToggle = document.getElementById("internalLinkToggle");

    function handleCustomWordsToggleChange(e) {
      const enabled = e.target.checked;
      if (customWordsToggle) customWordsToggle.checked = enabled;
      if (customWordsCardToggle) customWordsCardToggle.checked = enabled;
      chrome.storage.sync.set({ customWordsHighlightEnabled: enabled }, () => {
        if (chrome.runtime.lastError) {
          console.error("Failed to save custom words highlight setting:", chrome.runtime.lastError);
          showNotification("Failed to save settings", "error");
          return;
        }
        notifyExtension("toggleCustomWords", { enabled }).catch(() => {});
        showNotification(enabled ? "Custom words highlighting enabled" : "Custom words highlighting disabled", "success");
      });
    }

    if (customWordsToggle) {
      customWordsToggle.addEventListener("change", handleCustomWordsToggleChange);
    }
    if (customWordsCardToggle) {
      customWordsCardToggle.addEventListener("change", handleCustomWordsToggleChange);
    }

    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace !== "sync") return;
      if (changes.customWordsHighlightEnabled) {
        const val = changes.customWordsHighlightEnabled.newValue !== false;
        if (customWordsToggle) customWordsToggle.checked = val;
        if (customWordsCardToggle) customWordsCardToggle.checked = val;
      }
      if (changes.enabled) {
        const extToggle = document.getElementById("extensionToggle");
        if (extToggle) extToggle.checked = changes.enabled.newValue !== false;
      }
      if (changes.duplicateAlertsEnabled && dupToggle) {
        dupToggle.checked = changes.duplicateAlertsEnabled.newValue !== false;
      }
      if (changes.internalLinkScanEnabled && internalLinkToggle) {
        internalLinkToggle.checked = changes.internalLinkScanEnabled.newValue !== false;
      }
      if (changes.colorIntensity && colorIntensity) {
        const newInt = String(changes.colorIntensity.newValue);
        colorIntensity.value = newInt;
        updateIntensityUI(newInt);
      }
    });

    if (dupToggle) {
      dupToggle.addEventListener("change", function() {
        const enabled = this.checked;
        chrome.storage.sync.set({
          duplicateAlertsEnabled: enabled,
          autoExpandDuplicates: enabled
        }, () => {
          if (chrome.runtime.lastError) {
            console.error("Failed to save duplicate alerts setting:", chrome.runtime.lastError);
            showNotification("Failed to save settings", "error");
            return;
          }
          notifyExtension("toggleDuplicateAlerts", { enabled }).catch(() => {});
          showNotification(enabled ? "Duplicate ticket nudges enabled" : "Duplicate ticket nudges disabled", "success");
        });
      });
    }
    let intensityDebounceTimer;
    colorIntensity.addEventListener("input", function() {
      updateIntensityUI(this.value);
      document.documentElement.style.setProperty("--highlight-intensity", this.value);
      clearTimeout(intensityDebounceTimer);
      intensityDebounceTimer = setTimeout(() => saveIntensitySetting(this.value), 300);
    });

    const checkpointButtons = document.querySelectorAll(".checkpoint-step");
    checkpointButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.value;
        if (!val) return;
        colorIntensity.value = val;
        updateIntensityUI(val);
        document.documentElement.style.setProperty("--highlight-intensity", val);
        clearTimeout(intensityDebounceTimer);
        intensityDebounceTimer = setTimeout(() => saveIntensitySetting(val), 300);
      });
    });

    defaultColor.addEventListener("change", function() {
      saveColorSetting(this.value);
    });
    if (customWordsColor) {
      customWordsColor.addEventListener("change", function() {
        saveCustomWordsColorSetting(this.value);
      });
    }
    if (internalLinkColor) {
      internalLinkColor.addEventListener("change", function() {
        saveInternalLinkColorSetting(this.value);
      });
    }
  }
  function saveIntensitySetting(value) {
    const intensity = parseFloat(value);
    if (isNaN(intensity) || intensity < 0.2 || intensity > 1) {
      console.error("Invalid intensity value:", value);
      showNotification("Invalid intensity value", "error");
      return;
    }
    chrome.storage.sync.set({ colorIntensity: intensity }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to save color intensity:", chrome.runtime.lastError);
        showNotification("Failed to save settings", "error");
        return;
      }
      notifyExtension("updateSettings", { colorIntensity: intensity }).then(() => showNotification("Highlighting intensity updated")).catch((error) => {
        console.error("Error saving color intensity:", error);
        showNotification("Failed to update active tabs", "error");
      });
    });
  }
  function saveColorSetting(color) {
    if (!color || !color.trim() || !/^#[0-9A-F]{6}$/i.test(color)) {
      console.error("Invalid color format:", color);
      showNotification("Invalid color format", "error");
      const colorPicker = document.getElementById("defaultColor");
      if (colorPicker) colorPicker.value = DEFAULT_COLOR;
      color = DEFAULT_COLOR;
    }
    chrome.storage.sync.set({ defaultColor: color }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to save default color:", chrome.runtime.lastError);
        showNotification("Failed to save settings", "error");
        return;
      }
      notifyExtension("updateSettings", { defaultColor: color }).then(() => showNotification("Compliance color updated")).catch((error) => {
        console.error("Error saving default color:", error);
        showNotification("Failed to update active tabs", "error");
      });
    });
  }
  function saveCustomWordsColorSetting(color) {
    if (!color || !color.trim() || !/^#[0-9A-F]{6}$/i.test(color)) {
      console.error("Invalid color format:", color);
      showNotification("Invalid color format", "error");
      const colorPicker = document.getElementById("customWordsColor");
      if (colorPicker) colorPicker.value = DEFAULT_CUSTOM_WORDS_COLOR;
      color = DEFAULT_CUSTOM_WORDS_COLOR;
    }
    chrome.storage.sync.set({ customWordsColor: color }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to save custom words color:", chrome.runtime.lastError);
        showNotification("Failed to save settings", "error");
        return;
      }
      notifyExtension("updateSettings", { customWordsColor: color }).then(() => showNotification("Custom words color updated")).catch((error) => {
        console.error("Error saving custom words color:", error);
        showNotification("Failed to update active tabs", "error");
      });
    });
  }
  function saveInternalLinkColorSetting(color) {
    if (!color || !color.trim() || !/^#[0-9A-F]{6}$/i.test(color)) {
      console.error("Invalid color format:", color);
      showNotification("Invalid color format", "error");
      const colorPicker = document.getElementById("internalLinkColor");
      if (colorPicker) colorPicker.value = DEFAULT_INTERNAL_LINK_COLOR;
      color = DEFAULT_INTERNAL_LINK_COLOR;
    }
    chrome.storage.sync.set({ internalLinkColor: color }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to save internal link color:", chrome.runtime.lastError);
        showNotification("Failed to save settings", "error");
        return;
      }
      notifyExtension("updateSettings", { internalLinkColor: color }).then(() => showNotification("Internal link color updated")).catch((error) => {
        console.error("Error saving internal link color:", error);
        showNotification("Failed to update active tabs", "error");
      });
    });
  }

  function displayCustomWordList(words) {
    const container = document.getElementById("customWordList");
    if (!container) return;
    container.innerHTML = "";
    if (!Array.isArray(words) || words.length === 0) {
      const emptyMessage = document.createElement("div");
      emptyMessage.className = "empty-message";
      emptyMessage.textContent = "No custom words added yet";
      emptyMessage.style.cssText = "padding: 10px; color: #666; font-style: italic; text-align: center;";
      container.appendChild(emptyMessage);
      return;
    }
    const fragment = document.createDocumentFragment();
    words.forEach((item) => {
      const wordObj = normalizeCustomWord(item);
      const div = document.createElement("div");
      div.className = "word-item";

      const wordSpan = document.createElement("span");
      wordSpan.textContent = wordObj.word;
      wordSpan.title = wordObj.word;
      div.appendChild(wordSpan);

      const targetSelect = document.createElement("select");
      targetSelect.className = "row-target-select";
      targetSelect.title = "Target messages to scan";
      targetSelect.innerHTML = `
        <option value="both"${wordObj.target === "both" ? " selected" : ""}>Both</option>
        <option value="agent"${wordObj.target === "agent" ? " selected" : ""}>Agent</option>
        <option value="customer"${wordObj.target === "customer" ? " selected" : ""}>Customer</option>
      `;
      targetSelect.addEventListener("change", () => {
        updateCustomWordTarget(wordObj.word, targetSelect.value);
      });
      div.appendChild(targetSelect);

      const deleteButton = document.createElement("button");
      deleteButton.innerHTML = '<svg class="inline-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
      deleteButton.classList.add("delete-btn");
      deleteButton.setAttribute("aria-label", `Delete ${wordObj.word}`);
      deleteButton.title = `Delete ${wordObj.word}`;
      deleteButton.onclick = () => removeCustomWord(wordObj.word);
      div.appendChild(deleteButton);

      fragment.appendChild(div);
    });
    container.appendChild(fragment);
  }

  function updateCustomWordTarget(word, newTarget) {
    chrome.storage.sync.get(["customWords", "customHealthWords"], (result) => {
      let words = [];
      if (Array.isArray(result.customWords)) {
        words = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        words = result.customHealthWords.map(normalizeCustomWord);
      }
      const item = words.find((w) => w.word.toLowerCase() === word.toLowerCase());
      if (item) {
        item.target = newTarget;
        chrome.storage.sync.set({
          customWords: words,
          customHealthWords: words.map((w) => w.word)
        }, () => {
          notifyExtension("updateWordLists").then(() => {
            showNotification(`Updated "${word}" target to ${newTarget}`, "success");
          }).catch(() => {});
        });
      }
    });
  }

  function removeCustomWord(word) {
    chrome.storage.sync.get(["customWords", "customHealthWords"], (result) => {
      let words = [];
      if (Array.isArray(result.customWords)) {
        words = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        words = result.customHealthWords.map(normalizeCustomWord);
      }
      const newWords = words.filter((w) => w.word.toLowerCase() !== word.toLowerCase());
      chrome.storage.sync.set({
        customWords: newWords,
        customHealthWords: newWords.map((w) => w.word)
      }, () => {
        displayCustomWordList(newWords);
        notifyExtension("updateWordLists").then(() => {
          showNotification(`Removed custom word: ${word}`, "success");
        }).catch((err) => console.error("Error updating word lists:", err));
      });
    });
  }

  function displayWordList(containerId, words) {
    const container = document.getElementById(containerId);
    if (!container) {
      console.error(`Container not found: ${containerId}`);
      return;
    }
    container.innerHTML = "";
    if (!Array.isArray(words) || words.length === 0) {
      const emptyMessage = document.createElement("div");
      emptyMessage.className = "empty-message";
      emptyMessage.textContent = "No items added yet";
      emptyMessage.style.cssText = "padding: 10px; color: #666; font-style: italic; text-align: center;";
      container.appendChild(emptyMessage);
      return;
    }
    const fragment = document.createDocumentFragment();
    words.forEach((word) => {
      const div = document.createElement("div");
      div.className = "word-item";
      const wordSpan = document.createElement("span");
      wordSpan.textContent = word;
      wordSpan.title = word;
      div.appendChild(wordSpan);
      const deleteButton = document.createElement("button");
      deleteButton.innerHTML = '<svg class="inline-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
      deleteButton.classList.add("delete-btn");
      deleteButton.setAttribute("aria-label", `Delete ${word}`);
      deleteButton.title = `Delete ${word}`;
      deleteButton.onclick = () => removeWord(word, containerId);
      div.appendChild(deleteButton);
      fragment.appendChild(div);
    });
    container.appendChild(fragment);
  }
  function addWord(word, storageKey, listId) {
    if (!word || word.length < 2) {
      showNotification("Word must be at least 2 characters long", "error");
      return;
    }
    chrome.storage.sync.get([storageKey], (result) => {
      if (chrome.runtime.lastError) {
        console.error(`Failed to get ${storageKey}:`, chrome.runtime.lastError);
        showNotification("Failed to add word", "error");
        return;
      }
      const words = result[storageKey] || [];
      if (words.includes(word)) {
        showNotification("This word is already in the list", "info");
        return;
      }
      words.push(word);
      chrome.storage.sync.set({ [storageKey]: words }, () => {
        if (chrome.runtime.lastError) {
          console.error(`Failed to save ${storageKey}:`, chrome.runtime.lastError);
          showNotification("Failed to save word", "error");
          return;
        }
        displayWordList(listId, words);
        notifyExtension("updateWordLists").then(() => {
          const listType = storageKey === "customHealthWords" ? "custom word" : "exclusion";
          showNotification(`Added ${listType}: ${word}`, "success");
        }).catch((error) => {
          console.error("Error updating word lists:", error);
          showNotification("Failed to update active tabs", "error");
        });
      });
    });
  }
  function removeWord(word, listId) {
    const isCustomWord = listId === "customWordList";
    const storageKey = isCustomWord ? "customHealthWords" : "excludedWords";
    chrome.storage.sync.get([storageKey], (result) => {
      if (chrome.runtime.lastError) {
        console.error(`Failed to get ${storageKey}:`, chrome.runtime.lastError);
        showNotification("Failed to remove word", "error");
        return;
      }
      const words = result[storageKey] || [];
      const newWords = words.filter((w) => w !== word);
      chrome.storage.sync.set({ [storageKey]: newWords }, () => {
        if (chrome.runtime.lastError) {
          console.error(`Failed to save ${storageKey}:`, chrome.runtime.lastError);
          showNotification("Failed to remove word", "error");
          return;
        }
        displayWordList(listId, newWords);
        notifyExtension("updateWordLists").then(() => {
          const listType = isCustomWord ? "custom word" : "exclusion";
          showNotification(`Removed ${listType}: ${word}`, "success");
        }).catch((error) => {
          console.error("Error updating word lists:", error);
          showNotification("Failed to update active tabs", "error");
        });
      });
    });
  }
  function notifyExtension(action, payload = {}) {
    return new Promise((resolve, reject) => {
      chrome.tabs.query({ url: "*://*.intercom.com/*" }, (tabs) => {
        if (chrome.runtime.lastError) {
          console.error("Error querying tabs:", chrome.runtime.lastError);
          reject(new Error("Error querying tabs"));
          return;
        }
        if (tabs.length === 0) {
          console.warn("No active Intercom tabs found. Settings will apply to new tabs.");
          resolve({ status: "no-tabs" });
          return;
        }
        let responses = 0;
        const requiredResponses = tabs.length;
        let successfulResponses = 0;
        let lastResponse = { status: "ok" };
        tabs.forEach((tab) => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { action, ...payload }, (response) => {
              responses++;
              if (chrome.runtime.lastError) {
                console.error("Error sending message to tab:", chrome.runtime.lastError);
              } else if (response) {
                successfulResponses++;
                lastResponse = response;
              }
              if (responses >= requiredResponses) {
                if (successfulResponses > 0) {
                  resolve(lastResponse);
                } else {
                  reject(new Error("Failed to update any tabs"));
                }
              }
            });
          }
        });
        setTimeout(() => {
          if (responses < requiredResponses) {
            console.warn("Not all tabs responded, continuing anyway");
            resolve({ status: "timeout" });
          }
        }, 1e3);
      });
    });
  }

  // F23: internal-link scan toggle + extra host list
  function initializeInternalLinks() {
    const toggle = document.getElementById("internalLinkToggle");
    if (toggle) {
      toggle.addEventListener("change", function() {
        const enabled = this.checked;
        chrome.storage.sync.set({ internalLinkScanEnabled: enabled }, () => {
          if (chrome.runtime.lastError) {
            console.error("Failed to save internal link setting:", chrome.runtime.lastError);
            showNotification("Failed to save settings", "error");
            return;
          }
          notifyExtension("toggleInternalLinkScan", { enabled }).catch(() => {});
          showNotification(enabled ? "Internal link scanning enabled" : "Internal link scanning disabled", "success");
        });
      });
    }
    const addButton = document.getElementById("addInternalPattern");
    const input = document.getElementById("newInternalPattern");
    if (addButton && input) {
      addButton.addEventListener("click", () => addInternalPattern(input));
      input.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addInternalPattern(input);
        }
      });
    }
  }
  function loadInternalPatterns() {
    chrome.storage.sync.get(["internalLinkPatterns"], (result) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to load internal link patterns:", chrome.runtime.lastError);
        return;
      }
      displayPatternList(result.internalLinkPatterns || []);
    });
  }
  function addInternalPattern(input) {
    const pattern = input.value.trim();
    if (!pattern) {
      showNotification("Please enter a host or URL fragment to flag", "error");
      return;
    }
    if (pattern.length < 3) {
      showNotification("Pattern must be at least 3 characters long", "error");
      return;
    }
    chrome.storage.sync.get(["internalLinkPatterns"], (result) => {
      const patterns = result.internalLinkPatterns || [];
      if (patterns.some((p) => String(p).toLowerCase() === pattern.toLowerCase())) {
        showNotification("This pattern is already in the list", "info");
        return;
      }
      patterns.push(pattern);
      chrome.storage.sync.set({ internalLinkPatterns: patterns }, () => {
        displayPatternList(patterns);
        notifyExtension("updateWordLists").then(() => {
          showNotification(`Added internal link pattern: ${pattern}`, "success");
        }).catch((error) => console.error("Error updating internal link patterns:", error));
      });
    });
    input.value = "";
    input.focus();
  }
  function removeInternalPattern(pattern) {
    chrome.storage.sync.get(["internalLinkPatterns"], (result) => {
      const patterns = (result.internalLinkPatterns || []).filter((p) => p !== pattern);
      chrome.storage.sync.set({ internalLinkPatterns: patterns }, () => {
        displayPatternList(patterns);
        notifyExtension("updateWordLists").then(() => {
          showNotification(`Removed internal link pattern: ${pattern}`, "success");
        }).catch((error) => console.error("Error updating internal link patterns:", error));
      });
    });
  }
  function displayPatternList(patterns) {
    const container = document.getElementById("internalPatternList");
    if (!container) return;
    container.innerHTML = "";
    if (!Array.isArray(patterns) || patterns.length === 0) {
      const emptyMessage = document.createElement("div");
      emptyMessage.className = "empty-message";
      emptyMessage.textContent = "No extra hosts yet - built-in atlassian.net and slack.com scanning is always on";
      emptyMessage.style.cssText = "padding: 10px; color: #666; font-style: italic; text-align: center;";
      container.appendChild(emptyMessage);
      return;
    }
    const fragment = document.createDocumentFragment();
    patterns.forEach((pattern) => {
      const div = document.createElement("div");
      div.className = "word-item";
      const patternSpan = document.createElement("span");
      patternSpan.textContent = pattern;
      patternSpan.title = pattern;
      div.appendChild(patternSpan);
      const deleteButton = document.createElement("button");
      deleteButton.innerHTML = '<svg class="inline-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
      deleteButton.classList.add("delete-btn");
      deleteButton.setAttribute("aria-label", `Delete ${pattern}`);
      deleteButton.title = `Delete ${pattern}`;
      deleteButton.onclick = () => removeInternalPattern(pattern);
      div.appendChild(deleteButton);
      fragment.appendChild(div);
    });
    container.appendChild(fragment);
  }

  function initializeImportExport() {
    const exportBtn = document.getElementById("exportWords");
    const exportCsvBtn = document.getElementById("exportWordsCsv");
    const importInput = document.getElementById("importWords");
    if (exportBtn) exportBtn.addEventListener("click", exportWords);
    if (exportCsvBtn) exportCsvBtn.addEventListener("click", exportWordsCsv);
    if (importInput) importInput.addEventListener("change", importWords);
  }
  function exportWords() {
    chrome.storage.sync.get(["customWords", "customHealthWords", "excludedWords"], (items) => {
      const data = {};
      let words = [];
      if (Array.isArray(items.customWords)) {
        words = items.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(items.customHealthWords)) {
        words = items.customHealthWords.map(normalizeCustomWord);
      }
      if (words.length) {
        data.customWords = words;
        data.customHealthWords = words.map((w) => w.word);
      }
      if (items.excludedWords?.length) data.excludedWords = items.excludedWords;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "quality-pulse-words.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }
  function exportWordsCsv() {
    chrome.storage.sync.get(["customWords", "customHealthWords", "excludedWords"], (items) => {
      const rows = ["Category,Word,Target"];
      const escapeCsv = (str) => `"${String(str).replace(/"/g, '""')}"`;
      let words = [];
      if (Array.isArray(items.customWords)) {
        words = items.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(items.customHealthWords)) {
        words = items.customHealthWords.map(normalizeCustomWord);
      }
      words.forEach((w) => {
        rows.push(`Custom,${escapeCsv(w.word)},${w.target}`);
      });
      (items.excludedWords || []).forEach((w) => {
        rows.push(`Exclusion,${escapeCsv(w)},both`);
      });
      const blob = new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "quality-pulse-words.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }
  function parseCsvWords(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const custom = [];
    const excluded = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Skip header line
      if (i === 0 && /^category\s*,\s*word/i.test(line)) continue;
      // Parse CSV line (handling quotes)
      const parts = line.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || line.split(",");
      if (!parts || parts.length === 0) continue;
      const cleanParts = parts.map((p) => p.replace(/^"|"$/g, "").replace(/""/g, '"').trim());
      if (cleanParts.length >= 2) {
        const cat = cleanParts[0].toLowerCase();
        const word = cleanParts[1];
        const rawTarget = cleanParts[2] ? cleanParts[2].toLowerCase() : "both";
        const target = ["both", "agent", "customer"].includes(rawTarget) ? rawTarget : "both";
        if (!word) continue;
        if (cat.startsWith("excl")) {
          excluded.push(word);
        } else {
          custom.push({ word, target });
        }
      } else if (cleanParts.length === 1 && cleanParts[0]) {
        custom.push({ word: cleanParts[0], target: "both" });
      }
    }
    return { custom, excluded };
  }
  function importWords(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const isCsv = file.name.toLowerCase().endsWith(".csv");
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = String(e.target.result || "").trim();
        const updates = {};
        if (isCsv || (!content.startsWith("{") && !content.startsWith("["))) {
          const { custom, excluded } = parseCsvWords(content);
          if (custom.length) updates.customWords = custom;
          if (excluded.length) updates.excludedWords = [...new Set(excluded)];
        } else {
          const data = JSON.parse(content);
          if (Array.isArray(data.customWords)) {
            updates.customWords = data.customWords.map(normalizeCustomWord);
          } else if (Array.isArray(data.customHealthWords)) {
            updates.customWords = data.customHealthWords.map((w) => normalizeCustomWord(w));
          }
          if (Array.isArray(data.excludedWords)) updates.excludedWords = [...new Set(data.excludedWords)];
        }
        if (!Object.keys(updates).length) {
          showNotification("No valid word lists found in file", "error");
          return;
        }
        chrome.storage.sync.get(["customWords", "customHealthWords", "excludedWords"], (current) => {
          const mergedUpdates = {};
          if (updates.customWords) {
            let existing = [];
            if (Array.isArray(current.customWords)) existing = current.customWords.map(normalizeCustomWord);
            else if (Array.isArray(current.customHealthWords)) existing = current.customHealthWords.map(normalizeCustomWord);

            const map = new Map();
            existing.forEach((w) => map.set(w.word.toLowerCase(), w));
            updates.customWords.forEach((w) => map.set(w.word.toLowerCase(), w));
            const mergedCustom = Array.from(map.values());

            mergedUpdates.customWords = mergedCustom;
            mergedUpdates.customHealthWords = mergedCustom.map((w) => w.word);
          }
          if (updates.excludedWords) {
            mergedUpdates.excludedWords = [...new Set([...(current.excludedWords || []), ...updates.excludedWords])];
          }
          chrome.storage.sync.set(mergedUpdates, () => {
            loadCustomWords();
            loadExclusions();
            showNotification("Words imported successfully", "success");
            notifyExtension("updateWordLists").catch(() => {});
          });
        });
      } catch (err) {
        showNotification("Invalid file format. Please provide a valid JSON or CSV file.", "error");
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  function enhanceInfoIcons() {
    const infoIcons = document.querySelectorAll(".info-icon");
    infoIcons.forEach((icon) => {
      icon.setAttribute("tabindex", "0");
      icon.setAttribute("role", "button");
      icon.setAttribute("aria-label", `Info: ${icon.dataset.tooltip}`);
      icon.addEventListener("keydown", function(e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.classList.toggle("tooltip-visible");
        }
      });
      icon.addEventListener("blur", function() {
        this.classList.remove("tooltip-visible");
      });
    });
  }
})();
//# sourceMappingURL=dashboard.js.map
