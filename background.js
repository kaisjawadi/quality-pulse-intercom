"use strict";
(() => {
  // src/constants/index.ts
  var DEFAULT_COLOR = "#F67575";
  var DEFAULT_CUSTOM_WORDS_COLOR = "#FFA726";
  var DEFAULT_INTERNAL_LINK_COLOR = "#DC2626";
  var DEFAULT_INTENSITY = 0.8;

  // src/background/index.ts
  chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.sync.get(["enabled", "customWordsHighlightEnabled", "defaultColor", "customWordsColor", "internalLinkColor", "colorIntensity", "duplicateAlertsEnabled", "autoExpandDuplicates", "internalLinkScanEnabled"], (result) => {
      const updates = {};
      if (result.enabled === void 0) {
        updates.enabled = true;
      }
      if (result.customWordsHighlightEnabled === void 0) {
        updates.customWordsHighlightEnabled = true;
      }
      if (!result.defaultColor) {
        updates.defaultColor = DEFAULT_COLOR;
      }
      if (!result.customWordsColor) {
        updates.customWordsColor = DEFAULT_CUSTOM_WORDS_COLOR;
      }
      if (!result.internalLinkColor) {
        updates.internalLinkColor = DEFAULT_INTERNAL_LINK_COLOR;
      }
      if (result.colorIntensity === void 0) {
        updates.colorIntensity = DEFAULT_INTENSITY;
      }
      if (result.duplicateAlertsEnabled === void 0) {
        updates.duplicateAlertsEnabled = true;
      }
      if (result.autoExpandDuplicates === void 0) {
        updates.autoExpandDuplicates = true;
      }
      if (result.internalLinkScanEnabled === void 0) {
        updates.internalLinkScanEnabled = true;
      }
      if (Object.keys(updates).length > 0) {
        chrome.storage.sync.set(updates);
      }
    });
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status !== "complete" || !tab.url?.includes("intercom.com")) return;
    chrome.storage.sync.get(
      ["enabled", "customWordsHighlightEnabled", "defaultColor", "customWordsColor", "internalLinkColor", "colorIntensity", "duplicateAlertsEnabled", "autoExpandDuplicates", "internalLinkScanEnabled"],
      (result) => {
        chrome.tabs.sendMessage(tabId, {
          action: "pageUpdated",
          enabled: result.enabled !== false,
          customWordsHighlightEnabled: result.customWordsHighlightEnabled !== false,
          defaultColor: result.defaultColor || DEFAULT_COLOR,
          customWordsColor: result.customWordsColor || DEFAULT_CUSTOM_WORDS_COLOR,
          internalLinkColor: result.internalLinkColor || DEFAULT_INTERNAL_LINK_COLOR,
          colorIntensity: result.colorIntensity !== void 0 ? result.colorIntensity : DEFAULT_INTENSITY,
          duplicateAlertsEnabled: result.duplicateAlertsEnabled !== false,
          autoExpandDuplicates: result.autoExpandDuplicates !== false,
          internalLinkScanEnabled: result.internalLinkScanEnabled !== false
        }, (response) => {
          if (chrome.runtime.lastError) {
            console.warn("Quality Pulse: pageUpdated message failed, content script may not be ready:", chrome.runtime.lastError.message);
          }
        });
      }
    );
  });
})();
//# sourceMappingURL=background.js.map
