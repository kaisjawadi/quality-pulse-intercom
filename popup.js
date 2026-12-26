"use strict";
(() => {
  // State
  let toggle;
  let lastAction = null;
  let undoTimeout = null;
  let selectedTarget = "both";

  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.getElementById("highlightToggle");
    initializeDashboardButton();
    initializeToggle();
    initializeCustomWordsToggle();
    initializeDuplicateToggle();
    initializeInternalLinkToggle();
    initializeContextPanel();
    initializeTargetPills();
    initializeWordInputs();
    initializeUndoButton();
    listenForStorageChanges();
    loadInitialState();
  });

  function loadInitialState() {
    chrome.storage.sync.get(
      [
        "enabled",
        "customWordsHighlightEnabled",
        "duplicateAlertsEnabled",
        "internalLinkScanEnabled",
        "customWords",
        "customHealthWords"
      ],
      (result) => {
        if (toggle) {
          toggle.checked = result.enabled !== false;
        }
        const customToggle = document.getElementById("customWordsToggle");
        if (customToggle) {
          customToggle.checked = result.customWordsHighlightEnabled !== false;
        }
        const dupToggle = document.getElementById("duplicateAlertsToggle");
        if (dupToggle) {
          dupToggle.checked = result.duplicateAlertsEnabled !== false;
        }
        const internalToggle = document.getElementById("internalLinkToggle");
        if (internalToggle) {
          internalToggle.checked = result.internalLinkScanEnabled !== false;
        }
        let healthWords = [];
        if (Array.isArray(result.customWords)) {
          healthWords = result.customWords.map(normalizeCustomWord);
        } else if (Array.isArray(result.customHealthWords)) {
          healthWords = result.customHealthWords.map((w) => normalizeCustomWord(w));
        }
        updateWordCount("healthWordsCount", healthWords.length);
        updateRecentWords("healthRecentList", healthWords);
      }
    );
  }

  // Context Panel - Check if current page is Intercom
  function initializeContextPanel() {
    const statusDot = document.getElementById("statusDot");
    const statusText = document.getElementById("statusText");

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentTab = tabs[0];
      const isIntercom = currentTab?.url?.includes("intercom.com");

      if (isIntercom) {
        statusDot.classList.remove("inactive");
        statusDot.classList.add("active");
        statusText.innerHTML = '<strong>Active</strong> on Intercom';
      } else {
        statusDot.classList.remove("active");
        statusDot.classList.add("inactive");
        statusText.innerHTML = '<strong>Inactive</strong> — Not an Intercom page';
      }
    });
  }

  function initializeDashboardButton() {
    const dashboardBtn = document.getElementById("openDashboard");
    if (!dashboardBtn) return;
    dashboardBtn.addEventListener("click", () => {
      const dashboardUrl = chrome.runtime.getURL("dashboard.html");
      chrome.tabs.query({}, (tabs) => {
        const existingTab = tabs.find((tab) => tab.url === dashboardUrl);
        if (existingTab?.id) {
          chrome.tabs.update(existingTab.id, { active: true });
          if (existingTab.windowId) {
            chrome.windows.update(existingTab.windowId, { focused: true });
          }
        } else {
          chrome.tabs.create({ url: dashboardUrl });
        }
      });
    });
  }

  function initializeToggle() {
    if (!toggle) return;
    toggle.addEventListener("change", () => {
      const enabled = toggle.checked;
      chrome.storage.sync.set({ enabled });
      sendToIntercomTabs({
        action: "toggleHighlighting",
        enabled
      });
    });
  }

  function initializeCustomWordsToggle() {
    const customToggle = document.getElementById("customWordsToggle");
    if (!customToggle) return;
    customToggle.addEventListener("change", () => {
      const enabled = customToggle.checked;
      chrome.storage.sync.set({ customWordsHighlightEnabled: enabled });
      sendToIntercomTabs({
        action: "toggleCustomWords",
        enabled
      });
    });
  }

  function initializeDuplicateToggle() {
    const dupToggle = document.getElementById("duplicateAlertsToggle");
    if (!dupToggle) return;
    dupToggle.addEventListener("change", () => {
      const enabled = dupToggle.checked;
      chrome.storage.sync.set({
        duplicateAlertsEnabled: enabled,
        autoExpandDuplicates: enabled
      });
      sendToIntercomTabs({
        action: "toggleDuplicateAlerts",
        enabled
      });
    });
  }

  function initializeInternalLinkToggle() {
    const internalToggle = document.getElementById("internalLinkToggle");
    if (!internalToggle) return;
    internalToggle.addEventListener("change", () => {
      const enabled = internalToggle.checked;
      chrome.storage.sync.set({ internalLinkScanEnabled: enabled });
      sendToIntercomTabs({
        action: "toggleInternalLinkScan",
        enabled
      });
    });
  }

  function initializeWordInputs() {
    const healthWordBtn = document.getElementById("addHealthWord");
    const healthWordInput = document.getElementById("healthWordInput");
    if (healthWordBtn && healthWordInput) {
      healthWordBtn.addEventListener("click", () => addHealthWord(healthWordInput));
      healthWordInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addHealthWord(healthWordInput);
        }
      });
    }
  }

  function initializeTargetPills() {
    const pills = document.querySelectorAll("#popupTargetPills .target-pill");
    pills.forEach((pill) => {
      pill.addEventListener("click", () => {
        pills.forEach((p) => {
          p.classList.remove("active");
          p.setAttribute("aria-checked", "false");
        });
        pill.classList.add("active");
        pill.setAttribute("aria-checked", "true");
        selectedTarget = pill.dataset.target || "both";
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

  function initializeUndoButton() {
    const undoBtn = document.getElementById("undoBtn");
    if (undoBtn) {
      undoBtn.addEventListener("click", performUndo);
    }
  }

  function addHealthWord(input) {
    const word = input.value.trim();
    if (!word) return;

    // Clear any previous warnings
    hideWarning("healthWordWarning");

    chrome.storage.sync.get(["customWords", "customHealthWords"], (result) => {
      let words = [];
      if (Array.isArray(result.customWords)) {
        words = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        words = result.customHealthWords.map((w) => normalizeCustomWord(w));
      }

      // Check for duplicate
      if (words.some((w) => w.word.toLowerCase() === word.toLowerCase())) {
        showWarning("healthWordWarning", `"${word}" already exists`);
        return;
      }

      const target = selectedTarget || "both";
      words.push({ word, target });
      chrome.storage.sync.set({
        customWords: words,
        customHealthWords: words.map((w) => w.word)
      }, () => {
        input.value = "";
        showSuccessMessage("healthWordSuccess", word);
        updateWordCount("healthWordsCount", words.length);
        updateRecentWords("healthRecentList", words);
        notifyContentScript();
      });
    });
  }

  function loadWordLists() {
    chrome.storage.sync.get(["customWords", "customHealthWords"], (result) => {
      let healthWords = [];
      if (Array.isArray(result.customWords)) {
        healthWords = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        healthWords = result.customHealthWords.map((w) => normalizeCustomWord(w));
      }

      updateWordCount("healthWordsCount", healthWords.length);
      updateRecentWords("healthRecentList", healthWords);
    });
  }

  function updateWordCount(elementId, count) {
    const element = document.getElementById(elementId);
    if (element) {
      element.textContent = "";
      element.appendChild(document.createTextNode(`${count} word${count !== 1 ? "s" : ""} in list `));
      const manageLink = document.createElement("span");
      manageLink.className = "manage-link";
      manageLink.textContent = "(manage on dashboard)";
      manageLink.addEventListener("click", openDashboard);
      element.appendChild(manageLink);
    }
  }

  function updateRecentWords(elementId, words) {
    const container = document.getElementById(elementId);
    const parentSection = document.getElementById("healthRecentWords");

    if (!container || !parentSection) return;

    // Show/hide recent words section
    if (words.length === 0) {
      parentSection.style.display = "none";
      return;
    }
    parentSection.style.display = "block";

    // Get last 3 words (most recent)
    const recentWords = words.slice(-3).reverse();

    container.textContent = "";
    const fragment = document.createDocumentFragment();
    recentWords.forEach((item, index) => {
      const wordText = typeof item === "string" ? item : item.word;
      const target = typeof item === "object" && item.target ? item.target : "both";

      const elem = document.createElement("div");
      elem.className = "recent-word-item" + (index === 0 ? " just-added" : "");

      const wordSpan = document.createElement("span");
      wordSpan.textContent = wordText;
      elem.appendChild(wordSpan);

      const badge = document.createElement("span");
      badge.className = `pill-badge pill-${target}`;
      badge.textContent = target === "both" ? "Both" : (target === "agent" ? "Agent" : "Cust");
      badge.title = `Scanned in: ${target === "both" ? "Agent & Customer messages" : (target === "agent" ? "Agent messages only" : "Customer messages only")}`;
      elem.appendChild(badge);

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "delete-btn";
      deleteBtn.title = "Remove";
      deleteBtn.textContent = "\u00d7";
      deleteBtn.addEventListener("click", () => removeWord(wordText));
      elem.appendChild(deleteBtn);

      fragment.appendChild(elem);
    });
    container.appendChild(fragment);
  }

  function showSuccessMessage(elementId, word) {
    const element = document.getElementById(elementId);
    if (!element) return;
    element.textContent = `Added "${word}" successfully!`;
    element.classList.add("show");
    setTimeout(() => {
      element.classList.remove("show");
      setTimeout(() => {
        element.textContent = "";
      }, 300);
    }, 2000);
  }

  function showWarning(elementId, message) {
    const element = document.getElementById(elementId);
    if (!element) return;
    element.textContent = message;
    element.classList.add("show");
    setTimeout(() => {
      element.classList.remove("show");
      setTimeout(() => {
        element.textContent = "";
      }, 300);
    }, 3000);
  }

  function hideWarning(elementId) {
    const element = document.getElementById(elementId);
    if (element) {
      element.classList.remove("show");
      element.textContent = "";
    }
  }

  function removeWord(word) {
    chrome.storage.sync.get(["customWords", "customHealthWords", "wordColors"], (result) => {
      let words = [];
      if (Array.isArray(result.customWords)) {
        words = result.customWords.map(normalizeCustomWord);
      } else if (Array.isArray(result.customHealthWords)) {
        words = result.customHealthWords.map((w) => normalizeCustomWord(w));
      }
      const colors = result.wordColors || {};
      const removedItem = words.find((w) => w.word.toLowerCase() === word.toLowerCase()) || { word, target: "both" };
      const newWords = words.filter((w) => w.word.toLowerCase() !== word.toLowerCase());

      // Store for undo
      lastAction = {
        type: "remove",
        item: removedItem,
        word: word,
        color: colors[word] || null
      };

      delete colors[word];
      chrome.storage.sync.set({
        customWords: newWords,
        customHealthWords: newWords.map((w) => w.word),
        wordColors: colors
      }, () => {
        updateWordCount("healthWordsCount", newWords.length);
        updateRecentWords("healthRecentList", newWords);
        notifyContentScript();
        showUndoToast(`"${word}" removed`);
      });
    });
  }

  function showUndoToast(message) {
    const container = document.getElementById("undoContainer");
    const messageEl = document.getElementById("undoMessage");

    if (!container || !messageEl) return;

    // Clear any existing timeout
    if (undoTimeout) {
      clearTimeout(undoTimeout);
    }

    messageEl.textContent = message;
    container.classList.add("show");

    undoTimeout = setTimeout(() => {
      container.classList.remove("show");
      lastAction = null;
    }, 5000);
  }

  function performUndo() {
    if (!lastAction) return;

    const container = document.getElementById("undoContainer");
    if (container) {
      container.classList.remove("show");
    }

    if (undoTimeout) {
      clearTimeout(undoTimeout);
      undoTimeout = null;
    }

    if (lastAction.type === "remove") {
      chrome.storage.sync.get(["customWords", "customHealthWords", "wordColors"], (result) => {
        let words = [];
        if (Array.isArray(result.customWords)) {
          words = result.customWords.map(normalizeCustomWord);
        } else if (Array.isArray(result.customHealthWords)) {
          words = result.customHealthWords.map((w) => normalizeCustomWord(w));
        }
        const colors = result.wordColors || {};

        // Re-add the item
        words.push(lastAction.item || { word: lastAction.word, target: "both" });

        // Restore color if applicable
        if (lastAction.color) {
          colors[lastAction.word] = lastAction.color;
        }

        chrome.storage.sync.set({
          customWords: words,
          customHealthWords: words.map((w) => w.word),
          wordColors: colors
        }, () => {
          updateWordCount("healthWordsCount", words.length);
          updateRecentWords("healthRecentList", words);
          notifyContentScript();
          lastAction = null;
        });
      });
    }
  }

  function openDashboard() {
    const dashboardUrl = chrome.runtime.getURL("dashboard.html");
    chrome.tabs.create({ url: dashboardUrl });
  }

  function notifyContentScript() {
    sendToIntercomTabs({ action: "updateWordLists" });
  }

  function listenForStorageChanges() {
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace !== "sync") return;
      if (changes.enabled && toggle) {
        toggle.checked = changes.enabled.newValue !== false;
      }
      const customToggle = document.getElementById("customWordsToggle");
      if (changes.customWordsHighlightEnabled && customToggle) {
        customToggle.checked = changes.customWordsHighlightEnabled.newValue !== false;
      }
      const dupToggle = document.getElementById("duplicateAlertsToggle");
      if (changes.duplicateAlertsEnabled && dupToggle) {
        dupToggle.checked = changes.duplicateAlertsEnabled.newValue !== false;
      }
      const internalToggle = document.getElementById("internalLinkToggle");
      if (changes.internalLinkScanEnabled && internalToggle) {
        internalToggle.checked = changes.internalLinkScanEnabled.newValue !== false;
      }
    });
  }

  function sendToIntercomTabs(message) {
    chrome.tabs.query({ url: "*://*.intercom.com/*" }, (tabs) => {
      tabs.forEach((tab) => {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, message, (response) => {
            if (chrome.runtime.lastError) {
              const errMsg = chrome.runtime.lastError.message || "";
              // Content script not injected yet - inject it programmatically
              if (errMsg.includes("Receiving end does not exist") || errMsg.includes("Could not establish connection")) {
                console.warn("Quality Pulse: Content script not ready, injecting into tab", tab.id);
                chrome.scripting.insertCSS({
                  target: { tabId: tab.id },
                  files: ["styles.css"]
                });
                chrome.scripting.executeScript({
                  target: { tabId: tab.id },
                  files: ["healthKeywords.js", "content.js"]
                }, () => {
                  if (chrome.runtime.lastError) {
                    console.error("Quality Pulse: Failed to inject content script:", chrome.runtime.lastError.message);
                    return;
                  }
                  // Retry message after injection
                  setTimeout(() => {
                    chrome.tabs.sendMessage(tab.id, message, () => {
                      if (chrome.runtime.lastError) {
                        console.warn("Quality Pulse: Retry message failed:", chrome.runtime.lastError.message);
                      }
                    });
                  }, 200);
                });
              }
            }
          });
        }
      });
    });
  }
})();
