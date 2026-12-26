"use strict";
(() => {
  if (window !== window.top) {
    return;
  }
  // src/constants/index.ts
  var SCAN_THROTTLE = 500;
  var MUTATION_DEBOUNCE = 100;
  var SCAN_DELAY = 50;
  var DEFAULT_COLOR = "#F67575";
  var DEFAULT_CUSTOM_WORDS_COLOR = "#FFA726";
  var DEFAULT_INTENSITY = 0.8;
  var DEFAULT_INTERNAL_LINK_COLOR = "#DC2626";
  // F23: internal hosts that must never reach a customer (locals/workspaces just add more)
  var DEFAULT_INTERNAL_LINK_PATTERNS = ["atlassian.net", "slack.com"];
  var INTERCOM_IGNORE_SELECTORS = [
    // Email metadata - don't highlight in headers
    ".channels__inbox__email-metadata-container",
    '[data-testid="email-metadata-container"]',
    '[data-testid="email-metadata-sender"]',
    '[data-testid="email-metadata-collapsed"]',
    '[data-testid="metadata"]',
    '[data-testid="tags"]',
    '[data-testid="tag-badge"]',
    ".inbox2__ticket-details-header",
    ".line-clamp-1",
    ".inbox2__conversation-details-sidebar-sheet",
    ".inbox2__ticket-details-metadata",
    ".inbox2__navbar",
    ".inbox2__ticket-details-header-attributes",
    ".inbox2__composer-email-header",
    ".intercom-attributes-table",
    ".inbox2__ticket-details-header-subtitle",
    // Reply composer - CRITICAL: don't highlight while user is typing
    ".inbox2__reply-composer",
    ".inbox2__composer__container",
    ".embercom-prosemirror-composer",
    ".ProseMirror",
    ".embercom-prosemirror-composer-editor",
    "[data-conversation-reply-composer]",
    ".inbox2__expandable-composer-wrapper",
    // Suggestions and AI-generated content
    ".inbox2__suggestions__composer",
    ".inbox2__suggestions__container",
    // Link input popover - don't interfere with link editing
    ".prosemirror-composer-popover-container",
    ".embercom-prosemirror-popover",
    ".embercom-prosemirror-composer-editor-box",
    ".embercom-prosemirror-composer-editor-box-input",
    ".embercom-prosemirror-composer-pointer",
    // Command-K / Tagging Modal
    ".js-command-k-modal",
    ".inbox2__command-k-shadow",
    // Action pills & message controls
    '[data-testid*="actions-pill"]',
    // Internal Notes - do not highlight or audit internal notes
    '[class*="bg-notice-container"]',
    ".inbox2__note",
    ".inbox2__internal-note",
    ".conversation__part--note",
    ".inbox2__conversation-part--note",
    '[data-testid*="internal-note"]',
    '[data-testid*="note-content"]',
    '[data-testid="note-container"]',
    '[data-part-type="note"]',
    '[data-is-note="true"]',
    ".intercom-note",
    // Generic composer / editor containers
    '[data-component="composer"]',
    '[data-component*="editor"]'
  ];
  // Target customer and agent messages (Chat & Email)
  var INTERCOM_CUSTOMER_SELECTORS = [
    '[data-copilot-selectable="true"]',
    '[data-testid="user-email-content"]',
    '.inbox2__user-email-content',
    '[data-testid="email-content"]',
    '.inbox2__email-content',
    '[data-testid="content-part-content"]'
  ];
  var INTERCOM_MESSAGE_SELECTORS = [
    '[data-copilot-selectable="true"]',
    '[data-testid="user-email-content"]',
    '.inbox2__user-email-content',
    '[data-testid="email-content"]',
    '.inbox2__email-content',
    '[data-testid*="teammate-email"]',
    '[data-testid="content-part-content"]'
  ];
  var INTERCOM_MESSAGE_SELECTOR_STRING = INTERCOM_MESSAGE_SELECTORS.join(", ");
  var INTERCOM_CUSTOMER_SELECTOR_STRING = INTERCOM_CUSTOMER_SELECTORS.join(", ");
  var INTERCOM_DELETE_SELECTORS = [
    ".delete-conversation-action",
    '[data-action="delete"]',
    '[aria-label*="Delete"]',
    '[title*="Delete"]'
  ];
  var INTERCOM_PART_SELECTORS = [
    ".conversation__part",
    ".inbox2__conversation-part",
    ".inbox2__ticket-details-conversation-part",
    ".inbox2__renderable-part",
    '[data-part-entity-id]',
    '[data-testid^="conversation-part-id-"]',
    '[data-testid="content-part-content"]',
    ".intercom-interblocks"
  ];
  var INTERCOM_IGNORE_SELECTOR_STRING = INTERCOM_IGNORE_SELECTORS.join(", ");
  var INTERCOM_DELETE_SELECTOR_STRING = INTERCOM_DELETE_SELECTORS.join(", ");
  var INTERCOM_PART_SELECTOR_STRING = INTERCOM_PART_SELECTORS.join(", ");
  var CSS_CLASSES = {
    HIGHLIGHTED: "pii-highlighted",
    TEXT_CONTAINER: "pii-text-container",
    INTERNAL_LINK: "qp-internal-link"
  };
  var DATA_ATTRIBUTES = {
    PROCESSED: "data-privacy-processed",
    TOOLTIP: "data-tooltip"
  };

  // src/utils/cache.ts
  var MAX_CACHE_SIZE = 500;
  var partRoleCache = new WeakMap();
  var globalCache = {
    _map: new Map(),
    processedNodes: new WeakSet(),
    get(text) {
      const val = this._map.get(text);
      if (val !== undefined) {
        this._map.delete(text);
        this._map.set(text, val);
        return val;
      }
      return null;
    },
    set(text, matches) {
      if (this._map.has(text)) {
        this._map.delete(text);
      } else if (this._map.size >= MAX_CACHE_SIZE) {
        const oldestKey = this._map.keys().next().value;
        this._map.delete(oldestKey);
      }
      this._map.set(text, matches);
    },
    isNodeProcessed(n) { return this.processedNodes.has(n); },
    markNodeProcessed(n) { this.processedNodes.add(n); },
    clear() { this._map.clear(); this.processedNodes = new WeakSet(); },
    resetProcessedNodes() { this.processedNodes = new WeakSet(); },
    getStats() { return { size: this._map.size, hits: 0, processed: this._map.size }; }
  };

  // src/utils/helpers.ts
  function hexToRgba(hex, alpha) {
    try {
      const a = Number(alpha);
      const safeAlpha = Number.isFinite(a) ? Math.min(1, Math.max(0.35, a)) : DEFAULT_INTENSITY;
      if (!hex || typeof hex !== "string") {
        return `rgba(246, 117, 117, ${safeAlpha})`;
      }
      let cleanHex = hex.startsWith("#") ? hex : `#${hex}`;
      if (!/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(cleanHex)) {
        return `rgba(246, 117, 117, ${safeAlpha})`;
      }
      cleanHex = cleanHex.replace(/^#/, "");
      if (cleanHex.length === 3) {
        cleanHex = cleanHex[0] + cleanHex[0] + cleanHex[1] + cleanHex[1] + cleanHex[2] + cleanHex[2];
      }
      const bigint = parseInt(cleanHex, 16);
      const r = bigint >> 16 & 255;
      const g = bigint >> 8 & 255;
      const b = bigint & 255;
      return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
    } catch (error) {
      console.error("Quality Pulse: Error in hexToRgba", error);
      return `rgba(246, 117, 117, ${DEFAULT_INTENSITY})`;
    }
  }
  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  var complianceEnabled = true;
  var customWordsHighlightEnabled = true;
  var internalLinkScanEnabled = true;
  var isEnabled = true;
  // Settings mirrors for the content-index module. The 2026-10-16 bundle regeneration dropped
  // these declarations (they exist in the 8ea76aa build); assigning them undeclared threw
  // ReferenceErrors in strict mode and killed initialize() before any scan could run.
  var colorIntensity2 = DEFAULT_INTENSITY;
  var defaultColor2 = DEFAULT_COLOR;
  var customWordsColor2 = DEFAULT_CUSTOM_WORDS_COLOR;
  var internalLinkColor2 = DEFAULT_INTERNAL_LINK_COLOR;
  var deleteListenerAdded = false;
  function isHighlightingActive() {
    return complianceEnabled || customWordsHighlightEnabled || internalLinkScanEnabled;
  }
  async function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(
        ["enabled", "customWordsHighlightEnabled", "internalLinkScanEnabled", "defaultColor", "customWordsColor", "internalLinkColor", "colorIntensity", "duplicateAlertsEnabled", "autoExpandDuplicates"],
        (result) => {
          resolve({
            enabled: result.enabled !== false,
            customWordsHighlightEnabled: result.customWordsHighlightEnabled !== false,
            internalLinkScanEnabled: result.internalLinkScanEnabled !== false,
            defaultColor: result.defaultColor || DEFAULT_COLOR,
            customWordsColor: result.customWordsColor || DEFAULT_CUSTOM_WORDS_COLOR,
            internalLinkColor: result.internalLinkColor || DEFAULT_INTERNAL_LINK_COLOR,
            colorIntensity: result.colorIntensity !== void 0 ? parseFloat(result.colorIntensity) : DEFAULT_INTENSITY,
            duplicateAlertsEnabled: result.duplicateAlertsEnabled !== false,
            autoExpandDuplicates: result.autoExpandDuplicates !== false
          });
        }
      );
    });
  }
  function createWordVariationPattern(word) {
    const w = (word || "").trim();
    return w ? escapeRegex(w) : "";
  }
  function createLooseBoundaryRegex(patternSource) {
    return new RegExp(`(?<![A-Za-z0-9_])(${patternSource})(?![A-Za-z0-9_])`, "gi");
  }

  // src/utils/pii-detector.ts
  var PII_PATTERN_SOURCES = {
    email: "[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}",
    phone: "(?:\\+\\d{1,4}[-.\\s]?)?\\(?\\d{2,4}\\)?[-.\\s]?\\d{2,5}[-.\\s]?\\d{2,5}",
    ssn: "\\d{3}[-]?\\d{2}[-]?\\d{4}",
    creditCard: "(?:\\d{4}[- ]?\\d{4}[- ]?\\d{4}[- ]?\\d{4}|3[47]\\d{2}[- ]?\\d{6}[- ]?\\d{5}|\\d{15,16})",
    address: "\\d+\\s+(?:[NSEW]\\.?\\s+)?[A-Za-z\\d\\s,]+\\b(?:Street|st|avenue|ave|road|rd|highway|hwy|square|sq|trail|trl|drive|dr|court|ct|parkway|pkwy|circle|cir|boulevard|blvd)",
    orderId: "([a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})",
    transactionId: "[A-Z]*[0-9]+[A-Z0-9]{16,}",
    ipAddress: "(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])|(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,7}:|:(?::[0-9a-fA-F]{1,4}){1,7}",
    iban: "[A-Z]{2}\\d{2}[- ]?(?:[A-Z0-9]{4}[- ]?){2,7}[A-Z0-9]{1,4}"
  };
  var COMPILED_PII_REGEX = /* @__PURE__ */ new Map();
  (function initCompiledPiiRegex() {
    for (const type of Object.keys(PII_PATTERN_SOURCES)) {
      const source = PII_PATTERN_SOURCES[type];
      COMPILED_PII_REGEX.set(type, createLooseBoundaryRegex(source));
    }
  })();
  var excludedWords = [];
  var cachedExcludedExactSet = new Set();
  var cachedExcludedRegex = null;

  function updateExcludedRegex() {
    cachedExcludedExactSet.clear();
    const patterns = [];
    for (const item of excludedWords) {
      const clean = (item || "").trim().toLowerCase();
      if (!clean) continue;
      cachedExcludedExactSet.add(clean);
      patterns.push(escapeRegex(clean));
    }
    if (patterns.length > 0) {
      patterns.sort((a, b) => b.length - a.length);
      cachedExcludedRegex = new RegExp(`(^|[^a-zA-Z0-9_])(?:${patterns.join("|")})($|[^a-zA-Z0-9_])`, "i");
    } else {
      cachedExcludedRegex = null;
    }
  }
  var customWords = [];
  var healthKeywords = [];
  var wordColors = {};
  var cachedHealthIndex = null;
  var cachedHealthFallbackRegex = null;
  var lastHealthKeywordsRef = null;
  var cachedCustomerCustomRegex = null;
  var cachedAgentCustomRegex = null;
  var cachedInternalLinkRegex = null;
  var customInternalLinkPatterns = [];
  var lastCustomWords = [];
  var TOOLTIPS = {
    email: "Email Address detected",
    phone: "Phone Number detected",
    ssn: "Social Security Number detected",
    creditCard: "Credit Card Number detected",
    address: "Physical Address detected",
    health: "Health-related information detected",
    orderId: "Order ID detected",
    transactionId: "Transaction ID detected",
    ipAddress: "IP Address detected",
    iban: "Bank Account Number (IBAN) detected",
    custom: "Custom Word detected",
    "internal-link": "Internal link detected - suggested: confirm it should be shared"
  };

  function isValidLuhn(numberStr) {
    const digits = (numberStr || "").replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19) return false;
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let digit = parseInt(digits.charAt(i), 10);
      if (isNaN(digit)) return false;
      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  function isValidIban(ibanStr) {
    const clean = (ibanStr || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (clean.length < 15 || clean.length > 34) return false;
    const rearranged = clean.slice(4) + clean.slice(0, 4);
    let numericString = "";
    for (let i = 0; i < rearranged.length; i++) {
      const code = rearranged.charCodeAt(i);
      if (code >= 65 && code <= 90) {
        numericString += (code - 55).toString();
      } else if (code >= 48 && code <= 57) {
        numericString += rearranged[i];
      } else {
        return false;
      }
    }
    let remainder = 0;
    for (let i = 0; i < numericString.length; i += 7) {
      const block = remainder.toString() + numericString.substring(i, i + 7);
      remainder = parseInt(block, 10) % 97;
    }
    return remainder === 1;
  }

  function isValidIpAddress(ipStr) {
    const str = (ipStr || "").trim();
    if (!str) return false;
    if (str.includes(".")) {
      const parts = str.split(".");
      if (parts.length !== 4) return false;
      for (const part of parts) {
        if (!/^\d{1,3}$/.test(part)) return false;
        const num = parseInt(part, 10);
        if (num < 0 || num > 255) return false;
        if (part.length > 1 && part.startsWith("0")) return false;
      }
      return true;
    }
    if (str.includes(":")) {
      return /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^([0-9a-fA-F]{1,4}:){1,7}:$|^:(:[0-9a-fA-F]{1,4}){1,7}$|^([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}$/.test(str);
    }
    return false;
  }

  function isExcluded(text) {
    const lowerText = (text || "").trim().toLowerCase();
    if (!lowerText || cachedExcludedExactSet.size === 0) return false;
    if (cachedExcludedExactSet.has(lowerText)) return true;
    if (!cachedExcludedRegex) return false;
    cachedExcludedRegex.lastIndex = 0;
    return cachedExcludedRegex.test(lowerText);
  }
  function isWordCharCode(c) {
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95;
  }
  function updateActiveKeywords() {
    const nextKeywords = Array.isArray(window.healthKeywords)
      ? window.healthKeywords
      : (Array.isArray(window.englishKeywords) ? window.englishKeywords : []);
    if (nextKeywords === lastHealthKeywordsRef && (cachedHealthIndex !== null || cachedHealthFallbackRegex !== null)) {
      return;
    }
    lastHealthKeywordsRef = nextKeywords;
    healthKeywords = nextKeywords;
    if (healthKeywords.length === 0) {
      cachedHealthIndex = null;
      cachedHealthFallbackRegex = null;
      return;
    }
    const buckets = new Map();
    const fallbackPatterns = [];
    for (let i = 0; i < healthKeywords.length; i++) {
      const clean = (healthKeywords[i] || "").trim().toLowerCase();
      if (!clean) continue;
      let tokEnd = 0;
      while (tokEnd < clean.length && isWordCharCode(clean.charCodeAt(tokEnd))) {
        tokEnd++;
      }
      if (tokEnd === 0) {
        fallbackPatterns.push(escapeRegex(clean));
        continue;
      }
      const firstTok = clean.slice(0, tokEnd);
      let bucket = buckets.get(firstTok);
      if (!bucket) {
        bucket = [];
        buckets.set(firstTok, bucket);
      }
      if (!bucket.includes(clean)) {
        bucket.push(clean);
      }
    }
    const index = new Map();
    for (const [tok, list] of buckets) {
      if (list.length === 1 && list[0] === tok) {
        index.set(tok, tok);
      } else {
        list.sort((a, b) => b.length - a.length);
        index.set(tok, list);
      }
    }
    cachedHealthIndex = index.size > 0 ? index : null;
    if (fallbackPatterns.length > 0) {
      fallbackPatterns.sort((a, b) => b.length - a.length);
      cachedHealthFallbackRegex = createLooseBoundaryRegex(fallbackPatterns.join("|"));
    } else {
      cachedHealthFallbackRegex = null;
    }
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

  function updateCustomWordsRegex() {
    const validWords = (customWords || []).map(normalizeCustomWord).filter(w => Boolean(w.word && w.word.length >= 2));
    if (validWords.length === 0) {
      cachedCustomerCustomRegex = null;
      cachedAgentCustomRegex = null;
      return;
    }

    const customerWords = validWords.filter(w => w.target === "customer" || w.target === "both").map(w => w.word);
    const agentWords = validWords.filter(w => w.target === "agent" || w.target === "both").map(w => w.word);

    const customerPatterns = customerWords.map(createWordVariationPattern).filter(Boolean).sort((a, b) => b.length - a.length);
    cachedCustomerCustomRegex = customerPatterns.length > 0 ? createLooseBoundaryRegex(customerPatterns.join("|")) : null;

    const agentPatterns = agentWords.map(createWordVariationPattern).filter(Boolean).sort((a, b) => b.length - a.length);
    cachedAgentCustomRegex = agentPatterns.length > 0 ? createLooseBoundaryRegex(agentPatterns.join("|")) : null;
  }

  // F23: shipped internal-link defaults plus user-added hosts, compiled into one alternation
  function updateInternalLinkRegex() {
    const extraPatterns = (customInternalLinkPatterns || []).map((p) => String(p || "").trim()).filter(Boolean);
    const patternSources = DEFAULT_INTERNAL_LINK_PATTERNS.concat(extraPatterns).map(escapeRegex);
    cachedInternalLinkRegex = patternSources.length > 0 ? createLooseBoundaryRegex(patternSources.join("|")) : null;
  }

  function detectPII(text) {
    if (!text || text.length < 3) return [];
    const hasAt = text.includes("@");
    const hasDigits = /\d/.test(text);
    if (!hasAt && !hasDigits) return [];

    const matches = [];
    for (const type of Object.keys(PII_PATTERN_SOURCES)) {
      if (type === "email" && !hasAt) continue;
      if (type !== "email" && !hasDigits) continue;

      const pattern = COMPILED_PII_REGEX.get(type);
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const matchedText = match[0];
        if (type === "creditCard" && !isValidLuhn(matchedText)) {
          continue;
        }
        if (type === "iban" && !isValidIban(matchedText)) {
          continue;
        }
        if (type === "ipAddress" && !isValidIpAddress(matchedText)) {
          continue;
        }
        if (!isExcluded(matchedText)) {
          matches.push({
            type,
            text: matchedText,
            index: match.index,
            length: matchedText.length
          });
        }
      }
    }
    return matches;
  }

  function detectHealthData(text) {
    if (!text || text.length < 2) return [];
    if (cachedHealthIndex === null && cachedHealthFallbackRegex === null) {
      updateActiveKeywords();
    }
    if (cachedHealthIndex === null && cachedHealthFallbackRegex === null) return [];
    const matches = [];
    if (cachedHealthIndex) {
      let lower = text.toLowerCase();
      const len = text.length;
      if (lower.length !== len) {
        // Preserve 1-to-1 code-unit indices for rare chars like Turkish dotted I
        let safeLower = "";
        for (let k = 0; k < len; k++) {
          const lc = text[k].toLowerCase();
          safeLower += lc.length === 1 ? lc : text[k];
        }
        lower = safeLower;
      }
      let i = 0;
      while (i < len) {
        if (!isWordCharCode(text.charCodeAt(i))) {
          i++;
          continue;
        }
        let tokEnd = i + 1;
        while (tokEnd < len && isWordCharCode(text.charCodeAt(tokEnd))) {
          tokEnd++;
        }
        const entry = cachedHealthIndex.get(lower.slice(i, tokEnd));
        if (entry !== undefined) {
          if (typeof entry === "string") {
            const matchedText = text.slice(i, tokEnd);
            if (!isExcluded(matchedText)) {
              matches.push({
                type: "health",
                text: matchedText,
                index: i,
                length: tokEnd - i
              });
            }
            i = tokEnd;
            continue;
          }
          let matchedLen = 0;
          const tokLen = tokEnd - i;
          for (let c = 0; c < entry.length; c++) {
            const cand = entry[c];
            const candLen = cand.length;
            const endPos = i + candLen;
            if (endPos <= len && (endPos === len || !isWordCharCode(text.charCodeAt(endPos)))) {
              if (candLen === tokLen || lower.startsWith(cand, i)) {
                matchedLen = candLen;
                break;
              }
            }
          }
          if (matchedLen > 0) {
            const matchedText = text.slice(i, i + matchedLen);
            if (!isExcluded(matchedText)) {
              matches.push({
                type: "health",
                text: matchedText,
                index: i,
                length: matchedLen
              });
            }
            i += matchedLen;
            continue;
          }
        }
        i = tokEnd;
      }
    }
    if (cachedHealthFallbackRegex) {
      cachedHealthFallbackRegex.lastIndex = 0;
      let match;
      while ((match = cachedHealthFallbackRegex.exec(text)) !== null) {
        if (!isExcluded(match[0])) {
          matches.push({
            type: "health",
            text: match[0],
            index: match.index,
            length: match[0].length
          });
        }
      }
    }
    return matches;
  }

  function detectCustomWords(text, role = "customer") {
    const regex = role === "agent" ? cachedAgentCustomRegex : cachedCustomerCustomRegex;
    if (!regex) return [];
    const matches = [];
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (!isExcluded(match[0])) {
        matches.push({
          type: "custom",
          text: match[0],
          index: match.index,
          length: match[0].length,
          target: role
        });
      }
    }
    return matches;
  }

  // F23: internal links are matched on the visible host (bare, subdomain or full URL); the match
  // extends over adjacent host characters so "your-team.atlassian.net" flags as a whole.
  function detectInternalLinks(text) {
    const matches = [];
    if (!cachedInternalLinkRegex) return matches;
    cachedInternalLinkRegex.lastIndex = 0;
    let match;
    while ((match = cachedInternalLinkRegex.exec(text)) !== null) {
      let start = match.index;
      let end = match.index + match[0].length;
      while (start > 0 && /[A-Za-z0-9.\-]/.test(text[start - 1])) start--;
      while (end < text.length && /[A-Za-z0-9.\-]/.test(text[end])) end++;
      while (end > start && /[.\-]/.test(text[end - 1])) end--;
      const matchedText = text.slice(start, end);
      if (matchedText && !isExcluded(matchedText)) {
        matches.push({
          type: "internal-link",
          text: matchedText,
          index: start,
          length: end - start
        });
      }
    }
    return matches;
  }

  function detectMatches(text, role = "customer") {
    const cacheKey = `${role}:${complianceEnabled ? 1 : 0}:${customWordsHighlightEnabled ? 1 : 0}:${internalLinkScanEnabled ? 1 : 0}:${text}`;
    const cached = globalCache.get(cacheKey);
    if (cached !== null) return cached;

    let matches = [];
    if (role === "customer") {
      // Customer messages: compliance (PII + Health) if complianceEnabled; custom words if customWordsHighlightEnabled
      if (complianceEnabled) {
        matches.push(...detectPII(text), ...detectHealthData(text));
      }
      if (customWordsHighlightEnabled) {
        matches.push(...detectCustomWords(text, "customer"));
      }
    } else if (role === "agent") {
      // Agent messages: custom words scoped to agent or both, plus the F23 internal-link scan
      if (customWordsHighlightEnabled) {
        matches.push(...detectCustomWords(text, "agent"));
      }
      if (internalLinkScanEnabled) {
        matches.push(...detectInternalLinks(text));
      }
    }

    matches.sort((a, b) => a.index - b.index);
    globalCache.set(cacheKey, matches);
    return matches;
  }

  function detectAll(text, role = "customer") {
    return detectMatches(text, role);
  }

  function getTooltipText(type, target = null) {
    if (type === "custom") {
      if (target === "agent") return "Custom Word (Agent) detected";
      if (target === "customer") return "Custom Word (Customer) detected";
      return "Custom Word detected";
    }
    return TOOLTIPS[type] || "Sensitive information detected";
  }

  function updateLists() {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(
        ["customWords", "customHealthWords", "excludedWords", "wordColors", "internalLinkPatterns"],
        (result) => {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
            return;
          }
          if (Array.isArray(result.customWords)) {
            customWords = result.customWords.map(normalizeCustomWord);
            updateCustomWordsRegex();
          } else if (Array.isArray(result.customHealthWords)) {
            customWords = result.customHealthWords.map(w => normalizeCustomWord(w));
            updateCustomWordsRegex();
          }
          if (Array.isArray(result.excludedWords)) {
            excludedWords = result.excludedWords;
          }
          updateExcludedRegex();
          if (result.wordColors) {
            wordColors = result.wordColors;
          }
          if (Array.isArray(result.internalLinkPatterns)) {
            customInternalLinkPatterns = result.internalLinkPatterns.map((p) => String(p || "").trim()).filter(Boolean);
          }
          updateInternalLinkRegex();
          globalCache.clear();
          resolve();
        }
      );
    });
  }

  // src/content/highlighter.ts
  var defaultColor = "#F67575";
  var customWordsColor = DEFAULT_CUSTOM_WORDS_COLOR;
  var internalLinkColor = DEFAULT_INTERNAL_LINK_COLOR;
  var colorIntensity = 0.8;
  function syncRootHighlightColors() {
    const rootStyle = document.documentElement?.style;
    if (!rootStyle) return;
    rootStyle.setProperty("--qp-pii-color", hexToRgba(defaultColor, colorIntensity));
    rootStyle.setProperty("--qp-custom-color", hexToRgba(customWordsColor, colorIntensity));
    rootStyle.setProperty("--qp-internal-link-color", hexToRgba(internalLinkColor, colorIntensity));
    rootStyle.setProperty("--qp-internal-link-text", getReadableTextColor(internalLinkColor, colorIntensity));
  }
  function recolorPerWordOverrides() {
    const updateRoot = (root) => {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll(`.${CSS_CLASSES.HIGHLIGHTED}[data-pp-color]`).forEach((el) => {
        const override = el.dataset.ppColor;
        if (!override) return;
        const c = override.startsWith("#") ? hexToRgba(override, colorIntensity) : override;
        el.style.setProperty("--pii-highlight-color", c);
      });
    };
    updateRoot(document);
    for (const sr of shadowRoots) updateRoot(sr);
  }
  function updateColorSettings(color, intensity, customColor, internalColor) {
    defaultColor = color;
    colorIntensity = intensity;
    if (customColor) {
      customWordsColor = customColor;
    }
    if (internalColor) {
      internalLinkColor = internalColor;
    }
    syncRootHighlightColors();
  }
  // Internal-link text color flips with the chosen background so it stays readable.
  // Uses the effective background: the hex blended toward white by the intensity slider.
  function getReadableTextColor(hexColor, intensity) {
    const hex = String(hexColor || "").replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(hex)) return "#FFFFFF";
    const mix = typeof intensity === "number" && !isNaN(intensity) ? Math.min(1, Math.max(0, intensity)) : 1;
    const r = parseInt(hex.slice(0, 2), 16) * mix + 255 * (1 - mix);
    const g = parseInt(hex.slice(2, 4), 16) * mix + 255 * (1 - mix);
    const b = parseInt(hex.slice(4, 6), 16) * mix + 255 * (1 - mix);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6 ? "#1F2937" : "#FFFFFF";
  }
  var ignoredMemo = new WeakMap();
  function isIntercomIgnoredElement(element) {
    if (!element || !element.closest) return false;
    const hit = ignoredMemo.get(element);
    if (hit !== undefined) return hit;
    const result = Boolean(element.closest(INTERCOM_IGNORE_SELECTOR_STRING));
    ignoredMemo.set(element, result);
    return result;
  }
  // Memoize the role and ignored decisions per element for the duration of one
  // pass (an observer callback or a scan). Most text nodes in a part walk the
  // same ancestor chain, so the closest() calls run once per element instead of
  // once per node. The caches are dropped between passes: a role depends on
  // descendant markup the page can add after an element is inserted, so an
  // element read while still empty must not freeze its early answer.
  var roleMemo = new WeakMap();
  function resetRoleMemo() {
    roleMemo = new WeakMap();
    ignoredMemo = new WeakMap();
  }
  function isAgentMessage(el) {
    if (!el) return false;
    const hit = roleMemo.get(el);
    if (hit !== undefined) return hit;
    const result = isAgentMessageUncached(el);
    roleMemo.set(el, result);
    return result;
  }
  function isAgentMessageUncached(el) {
    if (!el) return false;
    if (isIntercomIgnoredElement(el)) return false;

    // 1. Definitively Customer email
    if (el.matches && (el.matches('[data-testid="user-email-content"], .inbox2__user-email-content') ||
        el.closest('[data-testid="user-email-content"], .inbox2__user-email-content'))) {
      return false;
    }
    const authorType = el.closest ? el.closest('[data-author-type]')?.getAttribute('data-author-type') : null;
    if (authorType === 'user') return false;
    if (authorType === 'admin' || authorType === 'bot') return true;

    // 2. Outbound / teammate emails (email-content or teammate-email-reply-part but NOT user-email-content)
    if (el.matches && (
        el.matches('[data-testid="email-content"], .inbox2__email-content, [data-testid*="teammate-email"]') ||
        el.closest('[data-testid="email-content"], .inbox2__email-content, [data-testid*="teammate-email"]')
    )) {
      if (!el.closest('[data-testid="user-email-content"], .inbox2__user-email-content')) {
        return true;
      }
    }

    // 3. Chat bubble classes for outbound/teammate messages
    if (el.classList?.contains('bg-beta-container') ||
        (el.closest && el.closest('.bg-beta-container, [class*="bg-beta-container"]'))) {
      return true;
    }

    const contentPart = el.matches && el.matches('[data-testid="content-part-content"]') ? el : (el.closest ? el.closest('[data-testid="content-part-content"]') : null);
    if (contentPart) {
      if (contentPart.classList?.contains('bg-beta-container') ||
          contentPart.classList?.contains('rounded-br-none')) {
        return true;
      }
      const partRow = contentPart.closest ? contentPart.closest('.justify-end, [class*="justify-end"]') : null;
      if (partRow) return true;
    }

    // 4. Part-level metadata: teammate/admin markers or justify-end row (memoized per part)
    const part = el.closest ? el.closest('[data-testid^="conversation-part-id-"], .inbox2__conversation-part, .conversation__part') : null;
    if (part) {
      if (partRoleCache.has(part)) {
        return partRoleCache.get(part);
      }
      let isAgent = false;
      if (part.classList?.contains('justify-end') ||
          (part.matches && part.matches('.justify-end, [class*="justify-end"]')) ||
          (part.querySelector && part.querySelector('.justify-end'))) {
        isAgent = true;
      } else if (part.querySelector && part.querySelector('[data-testid*="admin"], [data-testid*="teammate"], [data-admin-id]')) {
        isAgent = true;
      }
      partRoleCache.set(part, isAgent);
      return isAgent;
    }

    return false;
  }

  function isCustomerMessage(el) {
    if (!el || isIntercomIgnoredElement(el)) return false;
    return !isAgentMessage(el);
  }

  function getMessageContainer(node) {
    if (!node) return null;
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element || !element.closest) return null;
    if (isIntercomIgnoredElement(element)) return null;
    // Fast path: one combined closest, then the ordered per-selector walk only
    // when something actually matched. Results are identical to walking each
    // selector unconditionally.
    if (!element.closest(INTERCOM_MESSAGE_SELECTOR_STRING)) return null;
    for (const selector of INTERCOM_MESSAGE_SELECTORS) {
      try {
        if (element.matches && element.matches(selector)) {
          return isIntercomIgnoredElement(element) ? null : element;
        }
        const closest = element.closest(selector);
        if (closest) {
          return isIntercomIgnoredElement(closest) ? null : closest;
        }
      } catch (e) {}
    }
    return null;
  }

  function getCustomerContainer(node) {
    const container = getMessageContainer(node);
    if (!container || isAgentMessage(container)) return null;
    return container;
  }

  function isIntercomContent(element) {
    return Boolean(getMessageContainer(element));
  }

  function getIntercomScanRoots(rootElement = document) {
    if (!rootElement) return [];
    const roots = [];
    const seen = /* @__PURE__ */ new Set();
    function hasSameRoleAncestorInSeen(element) {
      let p = element.parentElement;
      while (p) {
        if (seen.has(p) && isAgentMessage(p) === isAgentMessage(element)) {
          return true;
        }
        if (p === rootElement) break;
        p = p.parentElement;
      }
      return false;
    }
    function addRoot(element) {
      if (element && !seen.has(element) && !isIntercomIgnoredElement(element) && !hasSameRoleAncestorInSeen(element)) {
        roots.push(element);
        seen.add(element);
      }
    }
    // If rootElement itself is or is inside a message container
    const directMsg = getMessageContainer(rootElement);
    if (directMsg) {
      addRoot(directMsg);
    }
    // Find message containers nested inside rootElement (one traversal for
    // every selector instead of one traversal per selector)
    if (rootElement.querySelectorAll) {
      try {
        rootElement.querySelectorAll(INTERCOM_MESSAGE_SELECTOR_STRING).forEach((el) => {
          addRoot(el);
        });
      } catch (e) {}
    }
    return roots;
  }

  function createHighlightSpan(match) {
    const span = document.createElement("span");
    span.className = CSS_CLASSES.HIGHLIGHTED;
    const customWordOverride = wordColors && (wordColors[match.text.toLowerCase()] || wordColors[match.text]);
    const isInternalLink = match.type === "internal-link";
    if (isInternalLink) {
      span.classList.add(CSS_CLASSES.INTERNAL_LINK);
    }
    span.dataset.type = isInternalLink ? "internal-link" : match.type === "custom" ? "custom" : "pii";
    // Category colors inherit from :root CSS custom properties (--qp-pii-color,
    // --qp-custom-color, --qp-internal-link-color). Only a per-word override is
    // pinned inline on the element.
    if (!isInternalLink && customWordOverride) {
      span.dataset.ppColor = customWordOverride;
      const overrideColor = customWordOverride.startsWith("#") ? hexToRgba(customWordOverride, colorIntensity) : customWordOverride;
      span.style.setProperty("--pii-highlight-color", overrideColor);
    }
    span.textContent = match.text;
    const tooltipText = getTooltipText(match.type, match.target);
    span.setAttribute("title", tooltipText);
    span.setAttribute(DATA_ATTRIBUTES.TOOLTIP, tooltipText);
    return span;
  }

  function processTextNode(textNode, role = "customer") {
    try {
      const text = textNode.textContent;
      if (!text || !text.trim()) return;
      const allMatches = detectMatches(text, role);
      if (allMatches.length === 0) return;
      const wrapper = document.createElement("span");
      wrapper.className = CSS_CLASSES.TEXT_CONTAINER;
      let lastIndex = 0;
      const fragments = [];
      for (const match of allMatches) {
        if (match.index < lastIndex) {
          continue;
        }
        if (match.index > lastIndex) {
          fragments.push(
            document.createTextNode(text.slice(lastIndex, match.index))
          );
        }
        fragments.push(createHighlightSpan(match));
        lastIndex = match.index + match.length;
      }
      if (lastIndex < text.length) {
        fragments.push(document.createTextNode(text.slice(lastIndex)));
      }
      fragments.forEach((fragment) => wrapper.appendChild(fragment));
      if (textNode.parentNode) {
        textNode.parentNode.replaceChild(wrapper, textNode);
        wrapper.__originalTextNode = textNode;
      }
    } catch (error) {
      console.error("Quality Pulse: Error processing text node", error);
    }
  }
  function applyHighlightToElement(element, match) {
    if (!element || element.classList.contains(CSS_CLASSES.HIGHLIGHTED)) return;
    const customWordOverride = match.text && wordColors && (wordColors[match.text.toLowerCase()] || wordColors[match.text]);
    const isInternalLink = match.type === "internal-link";
    const tooltipText = getTooltipText(match.type);
    element.classList.add(CSS_CLASSES.HIGHLIGHTED);
    element.dataset.type = isInternalLink ? "internal-link" : match.type === "custom" ? "custom" : "pii";
    if (!isInternalLink && customWordOverride) {
      element.dataset.ppColor = customWordOverride;
      const overrideColor = customWordOverride.startsWith("#") ? hexToRgba(customWordOverride, colorIntensity) : customWordOverride;
      element.style.setProperty("--pii-highlight-color", overrideColor);
    }
    if (isInternalLink) {
      element.classList.add(CSS_CLASSES.INTERNAL_LINK);
    }
    element.setAttribute("title", tooltipText);
    element.setAttribute(DATA_ATTRIBUTES.TOOLTIP, tooltipText);
  }
  function getEmailFromMailto(href) {
    if (!href || !href.toLowerCase().startsWith("mailto:")) return "";
    return href.slice(7).split("?")[0].trim();
  }
  function processStructuredPII(rootElement) {
    if (!rootElement || !rootElement.querySelectorAll) return;
    if (isAgentMessage(rootElement)) return;
    const links = [];
    if (rootElement instanceof HTMLAnchorElement && rootElement.href.toLowerCase().startsWith("mailto:")) {
      if (!isAgentMessage(rootElement)) links.push(rootElement);
    }
    rootElement.querySelectorAll('a[href^="mailto:"]').forEach((link) => {
      if (!isAgentMessage(link)) links.push(link);
    });
    isMutatingHighlightDOM = true;
    try {
      const emailRegex = COMPILED_PII_REGEX.get("email");
      for (const link of links) {
        if (isIntercomIgnoredElement(link) || isAgentMessage(link)) continue;
        const email = getEmailFromMailto(link.getAttribute("href")) || link.textContent?.trim() || "";
        if (!email || !emailRegex) continue;
        emailRegex.lastIndex = 0;
        const match = emailRegex.exec(email);
        if (match && !isExcluded(match[0])) {
          applyHighlightToElement(link, {
            type: "email",
            text: match[0],
            index: match.index,
            length: match[0].length
          });
        }
      }
    } finally {
      isMutatingHighlightDOM = false;
    }
  }
  // F23: anchors whose href points internally but whose visible text masks it ("click here").
  // Runs after text-node processing, so URL-visible links are already handled and skipped.
  function isInternalLinkMatch(text) {
    if (!text || !cachedInternalLinkRegex) return false;
    cachedInternalLinkRegex.lastIndex = 0;
    return cachedInternalLinkRegex.test(text);
  }
  function safeDecodeURI(value) {
    try {
      return decodeURIComponent(value);
    } catch (e) {
      return value;
    }
  }
  function processInternalLinks(rootElement) {
    if (!rootElement || !rootElement.querySelectorAll || !internalLinkScanEnabled || !cachedInternalLinkRegex) return;
    const links = [];
    if (rootElement instanceof HTMLAnchorElement) {
      links.push(rootElement);
    }
    rootElement.querySelectorAll("a[href]").forEach((link) => links.push(link));
    isMutatingHighlightDOM = true;
    try {
      for (const link of links) {
        if (isIntercomIgnoredElement(link)) continue;
        if (link.querySelector(`.${CSS_CLASSES.HIGHLIGHTED}`)) continue;
        const href = link.getAttribute("href") || "";
        const hrefIsInternal = isInternalLinkMatch(href) || isInternalLinkMatch(safeDecodeURI(href));
        const textIsInternal = isInternalLinkMatch(link.textContent || "");
        if (!hrefIsInternal && !textIsInternal) continue;
        applyHighlightToElement(link, {
          type: "internal-link",
          text: (link.textContent || "").trim() || href
        });
      }
    } finally {
      isMutatingHighlightDOM = false;
    }
  }
  function removeHighlights(container = document.body) {
    isMutatingHighlightDOM = true;
    try {
      const wrappers = container.querySelectorAll(`.${CSS_CLASSES.TEXT_CONTAINER}`);
      wrappers.forEach((wrapper) => {
        if (wrapper.__originalTextNode) {
          wrapper.parentNode?.replaceChild(wrapper.__originalTextNode, wrapper);
        } else {
          const text = wrapper.textContent || "";
          const textNode = document.createTextNode(text);
          wrapper.parentNode?.replaceChild(textNode, wrapper);
        }
      });
      globalCache.resetProcessedNodes();
      container.querySelectorAll(`[${DATA_ATTRIBUTES.PROCESSED}="true"]`).forEach((el) => {
        el.removeAttribute(DATA_ATTRIBUTES.PROCESSED);
      });
      container.querySelectorAll(`a.${CSS_CLASSES.HIGHLIGHTED}`).forEach((el) => {
        el.classList.remove(CSS_CLASSES.HIGHLIGHTED);
        el.classList.remove(CSS_CLASSES.INTERNAL_LINK);
        delete el.dataset.type;
        delete el.dataset.ppColor;
        el.style.removeProperty("--pii-highlight-color");
        el.style.removeProperty("--qp-internal-link-text");
        el.style.removeProperty("background");
        el.style.removeProperty("background-color");
        el.style.removeProperty("box-shadow");
        el.removeAttribute("title");
        el.removeAttribute(DATA_ATTRIBUTES.TOOLTIP);
      });
    } catch (error) {
      console.error("Quality Pulse: Error removing highlights", error);
    } finally {
      isMutatingHighlightDOM = false;
    }
  }
  function cleanupHighlightsInContainer(container) {
    if (!container) return;
    isMutatingHighlightDOM = true;
    try {
      const wrappers = container.querySelectorAll(`.${CSS_CLASSES.TEXT_CONTAINER}`);
      wrappers.forEach((wrapper) => {
        if (wrapper.__originalTextNode) {
          wrapper.parentNode?.replaceChild(wrapper.__originalTextNode, wrapper);
        } else {
          const text = wrapper.textContent || "";
          const textNode = document.createTextNode(text);
          wrapper.parentNode?.replaceChild(textNode, wrapper);
        }
      });
      if (container.hasAttribute(DATA_ATTRIBUTES.PROCESSED)) {
        container.removeAttribute(DATA_ATTRIBUTES.PROCESSED);
      }
      container.querySelectorAll(`a.${CSS_CLASSES.HIGHLIGHTED}`).forEach((el) => {
        el.classList.remove(CSS_CLASSES.HIGHLIGHTED);
        el.classList.remove(CSS_CLASSES.INTERNAL_LINK);
        delete el.dataset.type;
        delete el.dataset.ppColor;
        el.style.removeProperty("--pii-highlight-color");
        el.style.removeProperty("--qp-internal-link-text");
        el.style.removeProperty("background");
        el.style.removeProperty("background-color");
        el.style.removeProperty("box-shadow");
        el.removeAttribute("title");
        el.removeAttribute(DATA_ATTRIBUTES.TOOLTIP);
      });
    } catch (error) {
      console.error("Quality Pulse: Error cleaning up highlights", error);
    } finally {
      isMutatingHighlightDOM = false;
    }
  }
  function handleDeleteAction(event) {
    const deleteButton = event.target.closest(INTERCOM_DELETE_SELECTOR_STRING);
    if (!deleteButton) return;
    const conversationPart = deleteButton.closest(INTERCOM_PART_SELECTOR_STRING);
    if (!conversationPart) return;
    cleanupHighlightsInContainer(conversationPart);
  }

  // src/content/observer.ts
  var isMutatingHighlightDOM = false;
  var observerActive = false;
  var scanTimeout = null;
  var lastScanTime = 0;
  var mainObserver = null;
  var shadowRoots = new Set();
  var shadowObservers = new Map();

  var pendingMutations = /* @__PURE__ */ new Set();
  var isProcessing = false;
  function scanAndHighlight(rootElement) {
    if (!rootElement || !isHighlightingActive()) return;
    resetRoleMemo();
    try {
      const scanRoots = getIntercomScanRoots(rootElement);
      for (const scanRoot of scanRoots) {
        if (isIntercomIgnoredElement(scanRoot)) {
          continue;
        }
        const isAgent = isAgentMessage(scanRoot);
        const role = isAgent ? "agent" : "customer";
        if (!isAgent && complianceEnabled) {
          processStructuredPII(scanRoot);
        }
        processTextNodes(scanRoot, role);
        if (isAgent && internalLinkScanEnabled) {
          processInternalLinks(scanRoot);
        }
      }
    } catch (error) {
      console.error("Quality Pulse: Error in scanAndHighlight", error);
    }
  }
  function processTextNodes(rootElement, role = null) {
    const effectiveRole = role || (isAgentMessage(rootElement) ? "agent" : "customer");
    const walker = document.createTreeWalker(
      rootElement,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: (node2) => {
          if (globalCache.isNodeProcessed(node2)) return NodeFilter.FILTER_REJECT;
          const text = node2.textContent;
          if (!text || !text.trim()) return NodeFilter.FILTER_REJECT;
          if (text.length > 15e3) return NodeFilter.FILTER_REJECT;
          const parent = node2.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (parent.classList.contains(CSS_CLASSES.HIGHLIGHTED) || parent.classList.contains(CSS_CLASSES.TEXT_CONTAINER)) {
            return NodeFilter.FILTER_REJECT;
          }
          const tagName = parent.tagName;
          if (tagName === "SCRIPT" || tagName === "STYLE" || tagName === "NOSCRIPT") return NodeFilter.FILTER_REJECT;
          if (isIntercomIgnoredElement(parent)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );
    const textNodes = [];
    let node;
    while (node = walker.nextNode()) {
      textNodes.push(node);
    }
    isMutatingHighlightDOM = true;
    try {
      for (const textNode of textNodes) {
        if (textNode.isConnected && textNode.parentNode) {
          const nodeRole = isAgentMessage(textNode.parentElement) ? "agent" : effectiveRole;
          processTextNode(textNode, nodeRole);
          globalCache.markNodeProcessed(textNode);
        }
      }
    } finally {
      isMutatingHighlightDOM = false;
    }
    return textNodes.length;
  }
  var pendingThrottleTimer = null;
  function processPendingMutations() {
    if (pendingMutations.size === 0) {
      isProcessing = false;
      return;
    }
    const now = Date.now();
    if (now - lastScanTime < SCAN_THROTTLE) {
      if (!pendingThrottleTimer) {
        pendingThrottleTimer = setTimeout(() => {
          pendingThrottleTimer = null;
          processPendingMutations();
        }, SCAN_THROTTLE);
      }
      return;
    }
    isProcessing = true;
    try {
      if (pendingMutations.size > 50) {
        pendingMutations.clear();
        scanAndHighlightDocument();
      } else {
        const nodesToProcess = Array.from(pendingMutations);
        pendingMutations.clear();
        for (const node of nodesToProcess) {
          if (node.isConnected && node instanceof Element) {
            scanAndHighlight(node);
          }
        }
      }
    } finally {
      isProcessing = false;
      lastScanTime = Date.now();
    }
  }
  // Observer-gate selectors shared by the main and shadow observers.
  var CONVERSATION_TAG_SELECTOR = '[data-testid*="teammate-email"], [data-testid="email-content"], [data-testid="content-part-content"]';
  var CONVERSATION_MATCH_SELECTOR = '[data-testid*="teammate-email"], [data-testid="email-content"], [data-testid="content-part-content"], [data-testid*="conversation"], [data-part-entity-id]';
  var SIDEBAR_MATCH_SELECTOR = '[data-sidebar-section-header="latest-conversations"], [data-testid="latest-conversations-list"], [data-testid^="latest-conversation-row-"]';
  var SIDEBAR_QUERY_SELECTOR = '[data-sidebar-section-header="latest-conversations"], [data-testid="latest-conversations-list"]';
  function setupObserver(enabled) {
    if (!enabled) {
      disconnectObservers();
      return;
    }
    disconnectObservers();
    mainObserver = new MutationObserver((mutations) => {
      if (!enabled || isMutatingHighlightDOM) return;
      resetRoleMemo();
      let hasConversationMutation = false;
      let hasSidebarMutation = false;
      // One container resolution per node drives every flag below; the flags
      // only gate debounced work scheduled after this callback returns.
      for (let mIdx = 0; mIdx < mutations.length; mIdx++) {
        const mutation = mutations[mIdx];
        const added = mutation.addedNodes;
        for (let nIdx = 0; nIdx < added.length; nIdx++) {
          const node = added[nIdx];
          if (node.nodeType === Node.ELEMENT_NODE) {
            const cl = node.classList;
            if (
              cl?.contains("pp-merge-nudge-pill") ||
              cl?.contains("pp-duplicate-header-badge") ||
              cl?.contains(CSS_CLASSES.TEXT_CONTAINER) ||
              cl?.contains(CSS_CLASSES.HIGHLIGHTED)
            ) {
              continue;
            }
            const hasChildren = node.childElementCount > 0;
            if (
              hasChildren &&
              typeof node.querySelector === "function" &&
              node.querySelector(`.${CSS_CLASSES.TEXT_CONTAINER}, .${CSS_CLASSES.HIGHLIGHTED}`)
            ) {
              continue;
            }
            if (
              !hasSidebarMutation && (
                (typeof node.matches === "function" && node.matches(SIDEBAR_MATCH_SELECTOR)) ||
                (hasChildren && typeof node.querySelector === "function" && node.querySelector(SIDEBAR_QUERY_SELECTOR))
              )
            ) {
              hasSidebarMutation = true;
            }
            // Fast bailout for ignored subtrees (reply composer typing, internal notes, headers)
            if (isIntercomIgnoredElement(node)) {
              if (node.shadowRoot) setupShadowRoot(node.shadowRoot);
              continue;
            }
            const msgContainer = getMessageContainer(node);
            if (msgContainer) {
              pendingMutations.add(msgContainer);
              hasConversationMutation = true;
            } else if (hasChildren && node.querySelectorAll) {
              try {
                const nested = node.querySelectorAll(INTERCOM_MESSAGE_SELECTOR_STRING);
                if (nested.length > 0) {
                  for (let k = 0; k < nested.length; k++) pendingMutations.add(nested[k]);
                  hasConversationMutation = true;
                }
              } catch (e) {}
            }
            // Broader gate: a part container can match `conversation` /
            // `data-part-entity-id` before any message container exists inside it.
            if (
              !hasConversationMutation && (
                (typeof node.matches === "function" && node.matches(CONVERSATION_MATCH_SELECTOR)) ||
                (hasChildren && typeof node.querySelector === "function" && node.querySelector(CONVERSATION_TAG_SELECTOR))
              )
            ) {
              hasConversationMutation = true;
            }
            if (node.shadowRoot || hasChildren) {
              findShadowHostsInNode(node, 0);
            }
          } else if (node.nodeType === Node.TEXT_NODE && node.parentElement) {
            const parent = node.parentElement;
            if (
              parent.classList?.contains(CSS_CLASSES.TEXT_CONTAINER) ||
              parent.classList?.contains(CSS_CLASSES.HIGHLIGHTED) ||
              isIntercomIgnoredElement(parent)
            ) {
              continue;
            }
            const msgContainer = getMessageContainer(parent);
            if (msgContainer) {
              pendingMutations.add(msgContainer);
              hasConversationMutation = true;
            } else if (!hasConversationMutation && parent.closest(CONVERSATION_TAG_SELECTOR)) {
              hasConversationMutation = true;
            }
          }
        }
        if (mutation.type === "characterData" && mutation.target.parentElement) {
          const parent = mutation.target.parentElement;
          if (
            parent.classList?.contains(CSS_CLASSES.TEXT_CONTAINER) ||
            parent.classList?.contains(CSS_CLASSES.HIGHLIGHTED) ||
            isIntercomIgnoredElement(parent)
          ) {
            continue;
          }
          const msgContainer = getMessageContainer(parent);
          if (msgContainer) {
            globalCache.processedNodes.delete(mutation.target);
            pendingMutations.add(msgContainer);
            hasConversationMutation = true;
          } else if (!hasConversationMutation && parent.closest(CONVERSATION_TAG_SELECTOR)) {
            hasConversationMutation = true;
          }
        }
      }
      if (hasSidebarMutation && typeof scheduleDuplicateScan === "function") {
        scheduleDuplicateScan(250);
      }

      if (hasConversationMutation) {
        if (scanTimeout) clearTimeout(scanTimeout);
        scanTimeout = setTimeout(() => {
          if (!isProcessing) processPendingMutations();
        }, MUTATION_DEBOUNCE);
      }
    });
    mainObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
    observerActive = true;
  }
  function cleanupDisconnectedShadowRoots() {
    for (const sr of shadowRoots) {
      if (!sr.host || !sr.host.isConnected) {
        const obs = shadowObservers.get(sr);
        if (obs) {
          try { obs.disconnect(); } catch (e) {}
          shadowObservers.delete(sr);
        }
        shadowRoots.delete(sr);
      }
    }
  }

  function disconnectObservers() {
    if (mainObserver) { mainObserver.disconnect(); mainObserver = null; }
    for (const obs of shadowObservers.values()) {
      try { obs.disconnect(); } catch (e) {}
    }
    shadowObservers.clear();
    shadowRoots.clear();
    observerActive = false;
  }

  function setupShadowRoot(sr) {
    if (shadowRoots.has(sr)) return;
    shadowRoots.add(sr);
    if (!sr.querySelector('[data-pp-styles]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = chrome.runtime.getURL('styles.css');
      link.setAttribute('data-pp-styles', '');
      sr.prepend(link);
    }
    scanAndHighlight(sr);

    if (typeof scheduleDuplicateScan === "function") {
      scheduleDuplicateScan(300);
    }

    let shadowTimeout = null;
    let shadowThrottleTimer = null;
    let lastShadowScanTime = 0;
    const shadowPending = new Set();
    const flushShadowPending = () => {
      if (!isHighlightingActive()) {
        shadowPending.clear();
        return;
      }
      const now = Date.now();
      if (now - lastShadowScanTime < SCAN_THROTTLE) {
        if (!shadowThrottleTimer) {
          shadowThrottleTimer = setTimeout(() => {
            shadowThrottleTimer = null;
            flushShadowPending();
          }, SCAN_THROTTLE);
        }
        return;
      }
      lastShadowScanTime = now;
      if (shadowPending.size === 0 || shadowPending.size > 50) {
        shadowPending.clear();
        scanAndHighlight(sr);
      } else {
        const nodes = Array.from(shadowPending);
        shadowPending.clear();
        for (const node of nodes) {
          if (node.isConnected && node instanceof Element) {
            scanAndHighlight(node);
          }
        }
      }
    };
    const obs = new MutationObserver((mutations) => {
      if (isMutatingHighlightDOM) return;
      resetRoleMemo();
      let hasSidebarMutation = false;
      let hasConversationMutation = false;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType === Node.ELEMENT_NODE) {
            const cl = n.classList;
            if (
              cl?.contains("pp-merge-nudge-pill") ||
              cl?.contains("pp-duplicate-header-badge") ||
              cl?.contains(CSS_CLASSES.TEXT_CONTAINER) ||
              cl?.contains(CSS_CLASSES.HIGHLIGHTED)
            ) {
              continue;
            }
            const hasChildren = n.childElementCount > 0;
            if (
              hasChildren &&
              typeof n.querySelector === "function" &&
              n.querySelector(`.${CSS_CLASSES.TEXT_CONTAINER}, .${CSS_CLASSES.HIGHLIGHTED}`)
            ) {
              continue;
            }
            if (
              !hasSidebarMutation && (
                (typeof n.matches === "function" && n.matches(SIDEBAR_MATCH_SELECTOR)) ||
                (hasChildren && typeof n.querySelector === "function" && n.querySelector(SIDEBAR_QUERY_SELECTOR))
              )
            ) {
              hasSidebarMutation = true;
            }
            if (isIntercomIgnoredElement(n)) continue;
            const msgContainer = getMessageContainer(n);
            if (msgContainer) {
              shadowPending.add(msgContainer);
              hasConversationMutation = true;
            } else if (hasChildren && n.querySelectorAll) {
              try {
                const nested = n.querySelectorAll(INTERCOM_MESSAGE_SELECTOR_STRING);
                if (nested.length > 0) {
                  for (let k = 0; k < nested.length; k++) shadowPending.add(nested[k]);
                  hasConversationMutation = true;
                }
              } catch (e) {}
            }
            if (
              !hasConversationMutation && (
                (typeof n.matches === "function" && n.matches(CONVERSATION_MATCH_SELECTOR)) ||
                (hasChildren && typeof n.querySelector === "function" && n.querySelector(CONVERSATION_TAG_SELECTOR))
              )
            ) {
              hasConversationMutation = true;
            }
          } else if (n.nodeType === Node.TEXT_NODE && n.parentElement) {
            const parent = n.parentElement;
            if (
              parent.classList?.contains(CSS_CLASSES.TEXT_CONTAINER) ||
              parent.classList?.contains(CSS_CLASSES.HIGHLIGHTED) ||
              isIntercomIgnoredElement(parent)
            ) {
              continue;
            }
            const msgContainer = getMessageContainer(parent);
            if (msgContainer) {
              shadowPending.add(msgContainer);
              hasConversationMutation = true;
            } else if (!hasConversationMutation && parent.closest(CONVERSATION_TAG_SELECTOR)) {
              hasConversationMutation = true;
            }
          }
        }
        if (m.type === "characterData" && m.target?.parentElement) {
          const parent = m.target.parentElement;
          if (
            parent.classList?.contains(CSS_CLASSES.TEXT_CONTAINER) ||
            parent.classList?.contains(CSS_CLASSES.HIGHLIGHTED) ||
            isIntercomIgnoredElement(parent)
          ) {
            continue;
          }
          const msgContainer = getMessageContainer(parent);
          if (msgContainer) {
            globalCache.processedNodes.delete(m.target);
            shadowPending.add(msgContainer);
            hasConversationMutation = true;
          } else if (!hasConversationMutation && parent.closest(CONVERSATION_TAG_SELECTOR)) {
            hasConversationMutation = true;
          }
        }
      }
      if (hasSidebarMutation && typeof scheduleDuplicateScan === "function") {
        scheduleDuplicateScan(250);
      }

      if (!hasConversationMutation) return;

      if (shadowTimeout) clearTimeout(shadowTimeout);
      shadowTimeout = setTimeout(flushShadowPending, MUTATION_DEBOUNCE);
    });
    obs.observe(sr, { childList: true, subtree: true, characterData: true });
    shadowObservers.set(sr, obs);
  }

  function findShadowHostsInNode(node, depth) {
    if ((depth || 0) > 10) return;
    if (node.shadowRoot) setupShadowRoot(node.shadowRoot);
    for (let i = 0; i < node.children.length; i++) {
      findShadowHostsInNode(node.children[i], (depth || 0) + 1);
    }
  }

  function setupExistingShadowRoots() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    let node;
    while (node = walker.nextNode()) {
      if (node.shadowRoot) setupShadowRoot(node.shadowRoot);
    }
  }

  function scanAndHighlightDocument() {
    if (!isHighlightingActive()) return;
    scanAndHighlight(document.body);
    for (const sr of shadowRoots) scanAndHighlight(sr);
  }

  function removeAllHighlights() {
    removeHighlights(document.body);
    for (const sr of shadowRoots) { try { removeHighlights(sr); } catch (e) {} }
  }

  // src/content/duplicate-detector.ts
  var duplicateAlertsEnabled = true;
  var autoExpandDuplicates = true;
  var lastDuplicateTrackedUrl = "";
  var duplicateScanTimer = null;
  var hasAutoExpandedCurrentConv = false;

  // Root traversal helper: traverses document and all active/nested ShadowRoots
  function getAllRoots() {
    cleanupDisconnectedShadowRoots();
    const roots = [document];
    for (const sr of shadowRoots) {
      if (sr && sr.host && sr.host.isConnected && !roots.includes(sr)) {
        roots.push(sr);
      }
    }
    return roots;
  }

  function findInRoots(selector) {
    const roots = getAllRoots();
    for (const root of roots) {
      try {
        const el = root.querySelector(selector);
        if (el) return el;
      } catch (e) {}
    }
    return null;
  }

  function findAllInRoots(selector) {
    const roots = getAllRoots();
    const results = [];
    for (const root of roots) {
      try {
        const els = root.querySelectorAll(selector);
        if (els && els.length > 0) results.push(...els);
      } catch (e) {}
    }
    return results;
  }

  function expandRecentConversations(headerBtn) {
    if (!headerBtn) return;
    const isClosed = headerBtn.getAttribute("data-state") === "closed" ||
                     headerBtn.getAttribute("aria-expanded") === "false" ||
                     Boolean(headerBtn.closest && headerBtn.closest('[data-state="closed"]'));
    if (!isClosed) return;

    console.log("[Quality Pulse] Automatically expanding Recent Conversations section...");
    try {
      headerBtn.focus();
      headerBtn.click();
    } catch (e) {}

    // Fallback: verify after 150ms if it expanded; if still closed, dispatch click
    setTimeout(() => {
      const stillClosed = headerBtn.getAttribute("data-state") === "closed" ||
                          headerBtn.getAttribute("aria-expanded") === "false";
      if (stillClosed) {
        try {
          const opts = { bubbles: true, cancelable: true, view: window, composed: true };
          headerBtn.dispatchEvent(new MouseEvent("click", opts));
        } catch (e) {}
      }
    }, 150);
  }

  function collapseLinkedTicketsSection() {
    const linkedBtn = findInRoots('button[data-sidebar-section-header="linked-tickets"], button[data-test-sidebar-section-header="linked-tickets"]');
    if (!linkedBtn) return false;
    const isClosed = linkedBtn.getAttribute("data-state") === "closed" ||
                     linkedBtn.getAttribute("aria-expanded") === "false" ||
                     Boolean(linkedBtn.closest && linkedBtn.closest('[data-state="closed"]'));
    if (!isClosed) {
      try {
        linkedBtn.focus();
        linkedBtn.click();
      } catch (e) {}
    }
    return true;
  }

  function getCurrentConversationId() {
    try {
      const pathname = window.location.pathname;
      const search = window.location.search;
      const hash = window.location.hash;

      // 1. /conversation/12345 or /conversations/12345
      let match = pathname.match(/\/conversations?\/([0-9]+)/i) || hash.match(/\/conversations?\/([0-9]+)/i);
      if (match) return match[1];

      // 2. /ticket/12345 or /tickets/12345
      match = pathname.match(/\/tickets?\/([0-9]+)/i) || hash.match(/\/tickets?\/([0-9]+)/i);
      if (match) return match[1];

      // 3. Query param ?conversation_id=12345 or ?ticket_id=12345
      match = search.match(/[?&](?:conversation|conversation_id|ticket|ticket_id|id)=([0-9]+)/i);
      if (match) return match[1];

      // 4. Large ID sequence at end of path (Intercom standard ID pattern)
      match = pathname.match(/\/([0-9]{8,})/);
      if (match) return match[1];

      // 5. Active conversation DOM element
      const selectedRow = findInRoots('[data-testid^="conversation-row-"][aria-selected="true"], [data-testid^="conversation-row-"].selected, [data-conversation-id]');
      if (selectedRow) {
        const rowMatch = (selectedRow.getAttribute("data-testid") || "").match(/conversation-row-([0-9]+)/) ||
                         selectedRow.getAttribute("data-conversation-id");
        if (rowMatch) return typeof rowMatch === "string" ? rowMatch : rowMatch[1];
      }
    } catch (e) {}
    return null;
  }

  function scheduleDuplicateScan(delay = 250) {
    if (duplicateScanTimer) clearTimeout(duplicateScanTimer);
    duplicateScanTimer = setTimeout(() => {
      scanForDuplicateTickets();
    }, delay);
  }

  function clearDuplicateNudges() {
    const highlightedHeaders = findAllInRoots(".pp-header-has-duplicate");
    highlightedHeaders.forEach((headerBtn) => {
      headerBtn.classList.remove("pp-header-has-duplicate");
    });

    const headerBadges = findAllInRoots(".pp-duplicate-header-badge");
    headerBadges.forEach((badge) => {
      try { badge.remove(); } catch (e) {}
    });

    const rows = findAllInRoots(".pp-duplicate-ticket-row");
    rows.forEach((row) => row.classList.remove("pp-duplicate-ticket-row"));

    const pills = findAllInRoots(".pp-merge-nudge-pill");
    pills.forEach((pill) => pill.remove());
  }

  function findRecentConversationsHeader() {
    const direct = findInRoots(
      'button[data-sidebar-section-header="latest-conversations"], button[data-test-sidebar-section-header="latest-conversations"], [data-sidebar-section-header="latest-conversations"], [data-test-sidebar-section-header="latest-conversations"]'
    );
    if (direct) {
      return direct.tagName === "BUTTON" ? direct : (direct.querySelector("button") || direct);
    }

    const countEl = findInRoots('[aria-label="Conversations count"]');
    if (countEl) {
      const btn = countEl.closest ? countEl.closest("button") : null;
      if (btn) return btn;
    }

    // Scoped fallback: only search buttons inside the sidebar container, never the entire page
    const sidebar = findInRoots('[data-testid="ticket-sidebar"], .inbox2__sidebar, [data-sidebar-section-container]');
    if (!sidebar) return null;

    const sidebarButtons = sidebar.querySelectorAll("button");
    for (const btn of sidebarButtons) {
      const text = (btn.textContent || "").toLowerCase();
      if ((text.includes("recent conversations") || text.includes("conversaciones recientes")) && btn.getAttribute("aria-controls")) {
        return btn;
      }
    }

    return null;
  }

  function findConversationRows(headerBtn) {
    // 1. Direct search across all roots
    let rows = findAllInRoots('button[data-testid^="latest-conversation-row-"]');
    if (rows.length > 0) return rows;

    // 2. Controlled region via aria-controls
    if (headerBtn) {
      const controlsId = headerBtn.getAttribute("aria-controls");
      if (controlsId) {
        const roots = getAllRoots();
        for (const r of roots) {
          const region = r.getElementById ? r.getElementById(controlsId) : r.querySelector(`#${controlsId}`);
          if (region) {
            rows = Array.from(region.querySelectorAll('button[data-testid^="latest-conversation-row-"]'));
            if (rows.length > 0) return rows;
          }
        }
      }
    }

    // 3. Fallback: latest-conversations-list
    const list = findInRoots('ul[data-testid="latest-conversations-list"]');
    if (list) {
      return Array.from(list.querySelectorAll('button[data-testid^="latest-conversation-row-"]'));
    }

    return [];
  }

  var autoExpandAttemptCount = 0;

  var hasCollapsedLinkedTickets = false;

  function resetPerConversationDuplicateState() {
    hasAutoExpandedCurrentConv = false;
    autoExpandAttemptCount = 0;
    hasCollapsedLinkedTickets = false;
  }

  function scanForDuplicateTickets() {
    if (!duplicateAlertsEnabled) {
      clearDuplicateNudges();
      return;
    }
    const currentConvId = getCurrentConversationId();

    // Reset auto-expand and clear stale duplicate nudges on navigation
    if (window.location.href !== lastDuplicateTrackedUrl) {
      lastDuplicateTrackedUrl = window.location.href;
      resetPerConversationDuplicateState();
      clearDuplicateNudges();
    }

    // Collapse the unused linked-tickets ("Links") section once per conversation.
    // collapseLinkedTicketsSection only returns true when the section exists, so
    // retry on later scans until it has rendered.
    if (!hasCollapsedLinkedTickets && collapseLinkedTicketsSection()) {
      hasCollapsedLinkedTickets = true;
    }

    const headerBtn = findRecentConversationsHeader();

    // Check count badge in the header: <span aria-label="Conversations count"...>1</span>
    let totalCount = NaN;
    if (headerBtn) {
      const countSpan = headerBtn.querySelector('[aria-label="Conversations count"]') ||
                        headerBtn.querySelector('.bg-neutral-container');
      if (countSpan) {
        totalCount = parseInt(countSpan.textContent.trim(), 10);
        if (totalCount === 0) {
          clearDuplicateNudges();
          return;
        }
      }
    }

    const isClosed = headerBtn && (
      headerBtn.getAttribute("data-state") === "closed" ||
      headerBtn.getAttribute("aria-expanded") === "false" ||
      Boolean(headerBtn.closest && headerBtn.closest('[data-state="closed"]'))
    );

    // If section is closed and rows are not yet rendered in DOM, auto-expand to load them!
    if (headerBtn && isClosed && autoExpandDuplicates && autoExpandAttemptCount < 3) {
      if (isNaN(totalCount) || totalCount > 0) {
        autoExpandAttemptCount++;
        hasAutoExpandedCurrentConv = true;
        expandRecentConversations(headerBtn);
        setTimeout(scanForDuplicateTickets, 350);
        return;
      }
    }

    // Find all ticket rows
    let rows = findConversationRows(headerBtn);

    if (rows.length === 0) {
      return;
    }

    let activeDuplicateCount = 0;

    rows.forEach((row) => {
      const testId = row.getAttribute("data-testid") || "";
      const match = testId.match(/latest-conversation-row-([0-9]+)/);
      const ticketId = match ? match[1] : null;

      // Skip current active conversation
      if (ticketId && currentConvId && ticketId === currentConvId) {
        row.classList.remove("pp-duplicate-ticket-row");
        const pill = row.querySelector(".pp-merge-nudge-pill");
        if (pill) pill.remove();
        return;
      }

      const badge = row.querySelector('[data-testid="badge"]');
      const badgeText = (badge?.textContent || "").trim().toLowerCase();
      const badgeClass = badge ? (badge.className || "") : "";
      const isPending = badgeText.includes("pending") || badgeClass.includes("bg-error-container");
      const isOpen = badgeText.includes("open") || badgeClass.includes("bg-accent-container");

      if (isOpen || isPending) {
        activeDuplicateCount++;

        // Highlight duplicate row with animated pulsing outline border
        row.classList.add("pp-duplicate-ticket-row");
        const pill = row.querySelector(".pp-merge-nudge-pill");
        if (pill) pill.remove();
      } else {
        row.classList.remove("pp-duplicate-ticket-row");
        const pill = row.querySelector(".pp-merge-nudge-pill");
        if (pill) pill.remove();
      }
    });

    if (activeDuplicateCount > 0) {
      console.log(`[Quality Pulse] Found ${activeDuplicateCount} active duplicate ticket(s).`);

      // Sidebar section header highlight & auto-expand if closed
      if (headerBtn) {
        applySidebarHeaderAlert(headerBtn);
        if (isClosed && autoExpandDuplicates) {
          expandRecentConversations(headerBtn);
        }
      }
    } else {
      clearDuplicateNudges();
    }
  }

  function applySidebarHeaderAlert(headerBtn) {
    if (!headerBtn) return;
    headerBtn.classList.add("pp-header-has-duplicate");
    const badge = headerBtn.querySelector(".pp-duplicate-header-badge");
    if (badge) badge.remove();
  }

  // URL-change watcher without polling. page-nav-bridge.js runs in the page's
  // own world and re-signals pushState/replaceState here; popstate/hashchange
  // cover back-forward and hash navigation directly. The scan itself re-checks
  // the URL and dedupes, so an occasional redundant schedule is harmless.
  function onUrlChanged() {
    if (!duplicateAlertsEnabled) return;
    if (location.href !== lastDuplicateTrackedUrl) {
      lastDuplicateTrackedUrl = location.href;
      resetPerConversationDuplicateState();
      scheduleDuplicateScan(250);
    }
  }
  window.addEventListener("qp:locationchange", onUrlChanged);
  window.addEventListener("popstate", onUrlChanged);
  window.addEventListener("hashchange", onUrlChanged);

  // Re-scan on user click interactions within inbox/sidebar (scoped, non-capture)
  document.addEventListener("click", (e) => {
    const target = e.target;
    if (target && target.closest && (
      target.closest('[data-testid*="conversation"]') ||
      target.closest('[data-sidebar-section-header]') ||
      target.closest('[data-testid^="latest-conversation-row-"]') ||
      target.closest('[data-testid*="inbox"]')
    )) {
      if (duplicateAlertsEnabled) scheduleDuplicateScan(350);
    }
  }, false);


  var hasInitialized = false;
  var lastInitTime = 0;
  var lastPageUpdatedUrl = "";

  async function initialize() {
    try {
      // Both storage reads in parallel; settings and word lists are independent.
      const [settings] = await Promise.all([loadSettings(), updateLists()]);
      complianceEnabled = settings.enabled !== false;
      isEnabled = complianceEnabled;
      customWordsHighlightEnabled = settings.customWordsHighlightEnabled !== false;
      internalLinkScanEnabled = settings.internalLinkScanEnabled !== false;
      colorIntensity2 = settings.colorIntensity;
      defaultColor2 = settings.defaultColor;
      customWordsColor2 = settings.customWordsColor || DEFAULT_CUSTOM_WORDS_COLOR;
      internalLinkColor2 = settings.internalLinkColor || DEFAULT_INTERNAL_LINK_COLOR;
      duplicateAlertsEnabled = settings.duplicateAlertsEnabled !== false;
      autoExpandDuplicates = settings.autoExpandDuplicates !== false;
      updateColorSettings(defaultColor2, colorIntensity2, customWordsColor2, internalLinkColor2);
      setupDeleteListeners();
      hasInitialized = true;
      lastInitTime = Date.now();
      lastPageUpdatedUrl = window.location.href;
      if (isHighlightingActive()) {
        setupObserver(true);
        setupExistingShadowRoots();
        if (typeof window.requestIdleCallback === "function") {
          requestIdleCallback(() => { scanAndHighlightDocument(); }, { timeout: 1e3 });
        } else {
          setTimeout(() => { scanAndHighlightDocument(); }, SCAN_DELAY);
        }
        // Deferred rescan for async shadow roots / hydrated messages that appear
        // shortly after initial load (already-processed nodes are skipped in O(1)).
        setTimeout(() => {
          if (isHighlightingActive()) {
            setupExistingShadowRoots();
            scanAndHighlightDocument();
          }
        }, 1500);
      } else if (duplicateAlertsEnabled) {
        setupObserver(true);
      }
      if (duplicateAlertsEnabled) {
        scheduleDuplicateScan(500);
        setTimeout(() => {
          if (duplicateAlertsEnabled && !findInRoots(".pp-duplicate-ticket-row")) {
            scanForDuplicateTickets();
          }
        }, 1500);
      }
    } catch (error) {
      console.error("Quality Pulse: Error during initialization", error);
    }
  }
  function setupDeleteListeners() {
    if (deleteListenerAdded) return;
    document.addEventListener("click", (event) => {
      handleDeleteAction(event);
    }, true);
    deleteListenerAdded = true;
  }
  function handleMessage(request, _sender, sendResponse) {
    try {
      switch (request.action) {
        case "toggleHighlighting": {
          const msg = request;
          handleToggle(msg.enabled, sendResponse);
          break;
        }
        case "toggleCustomWords": {
          const msg = request;
          handleToggleCustomWords(msg.enabled, sendResponse);
          break;
        }
        case "toggleInternalLinkScan": {
          const msg = request;
          handleToggleInternalLinkScan(msg.enabled, sendResponse);
          break;
        }
        case "updateWordLists":
          handleUpdateWordLists(sendResponse);
          return true;
        // Async response
        case "updateSettings": {
          const msg = request;
          handleUpdateSettings(msg, sendResponse);
          break;
        }
        case "getColorSettings":
          sendResponse({
            status: "success",
            defaultColor: defaultColor2,
            customWordsColor: customWordsColor2,
            internalLinkColor: internalLinkColor2,
            colorIntensity: colorIntensity2
          });
          break;
        case "pageUpdated": {
          const msg = request;
          handlePageUpdated(msg, sendResponse);
          break;
        }
        case "getCacheStats":
          const stats = globalCache.getStats();
          sendResponse({
            status: "success",
            cacheSize: stats.size,
            processed: stats.processed,
            cacheHits: stats.hits
          });
          break;
        case "refreshScan":
          globalCache.clear();
          removeAllHighlights();
          if (isHighlightingActive()) {
            scanAndHighlightDocument();
          }
          sendResponse({ status: "success" });
          break;
        case "toggleDuplicateAlerts": {
          duplicateAlertsEnabled = request.enabled !== false;
          autoExpandDuplicates = duplicateAlertsEnabled;
          if (!duplicateAlertsEnabled) {
            clearDuplicateNudges();
          } else {
            scheduleDuplicateScan(100);
          }
          sendResponse({ status: "success" });
          break;
        }
        case "toggleAutoExpandDuplicates": {
          autoExpandDuplicates = request.enabled !== false;
          sendResponse({ status: "success" });
          break;
        }
        default:
          sendResponse({ status: "error", message: "Unknown action" });
      }
    } catch (error) {
      console.error("Quality Pulse: Error processing message", error);
      sendResponse({
        status: "error",
        message: error instanceof Error ? error.message : "Unknown error"
      });
    }
    return true;
  }
  function handleToggle(enabled, sendResponse) {
    complianceEnabled = enabled !== false;
    isEnabled = complianceEnabled;
    globalCache.clear();
    removeAllHighlights();
    if (isHighlightingActive()) {
      if (!observerActive) {
        setupObserver(true);
      }
      setupExistingShadowRoots();
      scanAndHighlightDocument();
    } else {
      if (!duplicateAlertsEnabled) {
        disconnectObservers();
      }
    }
    sendResponse({ status: "success" });
  }
  function handleToggleCustomWords(enabled, sendResponse) {
    customWordsHighlightEnabled = enabled !== false;
    globalCache.clear();
    removeAllHighlights();
    if (isHighlightingActive()) {
      if (!observerActive) {
        setupObserver(true);
      }
      setupExistingShadowRoots();
      scanAndHighlightDocument();
    } else {
      if (!duplicateAlertsEnabled) {
        disconnectObservers();
      }
    }
    sendResponse({ status: "success" });
  }
  function handleToggleInternalLinkScan(enabled, sendResponse) {
    internalLinkScanEnabled = enabled !== false;
    globalCache.clear();
    removeAllHighlights();
    if (isHighlightingActive()) {
      if (!observerActive) {
        setupObserver(true);
      }
      setupExistingShadowRoots();
      scanAndHighlightDocument();
    } else {
      if (!duplicateAlertsEnabled) {
        disconnectObservers();
      }
    }
    sendResponse({ status: "success" });
  }
  async function handleUpdateWordLists(sendResponse) {
    try {
      globalCache.clear();
      await updateLists();
      removeAllHighlights();
      if (isHighlightingActive()) {
        scanAndHighlightDocument();
      }
      sendResponse({ status: "updated" });
    } catch (error) {
      console.error("Quality Pulse: Failed to update lists:", error);
      sendResponse({
        status: "error",
        message: error instanceof Error ? error.message : "Failed to update"
      });
    }
  }
  function handleUpdateSettings(request, sendResponse) {
    if (request.colorIntensity !== void 0) {
      const newIntensity = parseFloat(String(request.colorIntensity));
      if (!isNaN(newIntensity)) {
        colorIntensity2 = newIntensity;
      }
    }
    if (request.defaultColor !== void 0 && request.defaultColor.trim()) {
      defaultColor2 = request.defaultColor;
    }
    if (request.customWordsColor !== void 0 && request.customWordsColor.trim()) {
      customWordsColor2 = request.customWordsColor;
    }
    if (request.internalLinkColor !== void 0 && request.internalLinkColor.trim()) {
      internalLinkColor2 = request.internalLinkColor;
    }
    // O(1) category color update via :root CSS custom properties (inherits into shadow DOM),
    // plus updating only elements that carry a per-word color override.
    updateColorSettings(defaultColor2, colorIntensity2, customWordsColor2, internalLinkColor2);
    recolorPerWordOverrides();
    sendResponse({
      status: "updated",
      color: defaultColor2,
      customWordsColor: customWordsColor2,
      internalLinkColor: internalLinkColor2,
      intensity: colorIntensity2
    });
  }
  async function handlePageUpdated(request, sendResponse) {
    const prevCompliance = complianceEnabled;
    const prevCustom = customWordsHighlightEnabled;
    const prevInternal = internalLinkScanEnabled;
    const prevDefaultColor = defaultColor2;
    const prevCustomColor = customWordsColor2;
    const prevInternalColor = internalLinkColor2;
    const prevIntensity = colorIntensity2;

    if (request.enabled !== void 0) {
      complianceEnabled = request.enabled !== false;
      isEnabled = complianceEnabled;
    }
    if (request.customWordsHighlightEnabled !== void 0) {
      customWordsHighlightEnabled = request.customWordsHighlightEnabled !== false;
    }
    if (request.internalLinkScanEnabled !== void 0) {
      internalLinkScanEnabled = request.internalLinkScanEnabled !== false;
    }
    if (request.defaultColor) {
      defaultColor2 = request.defaultColor;
    }
    if (request.customWordsColor) {
      customWordsColor2 = request.customWordsColor;
    }
    if (request.internalLinkColor) {
      internalLinkColor2 = request.internalLinkColor;
    }
    if (request.colorIntensity !== void 0) {
      colorIntensity2 = parseFloat(String(request.colorIntensity));
    }
    if (request.duplicateAlertsEnabled !== void 0) {
      duplicateAlertsEnabled = request.duplicateAlertsEnabled !== false;
    }
    if (request.autoExpandDuplicates !== void 0) {
      autoExpandDuplicates = request.autoExpandDuplicates !== false;
    }

    const togglesChanged =
      prevCompliance !== complianceEnabled ||
      prevCustom !== customWordsHighlightEnabled ||
      prevInternal !== internalLinkScanEnabled;
    const colorsChanged =
      prevDefaultColor !== defaultColor2 ||
      prevCustomColor !== customWordsColor2 ||
      prevInternalColor !== internalLinkColor2 ||
      prevIntensity !== colorIntensity2;
    const urlChanged = window.location.href !== lastPageUpdatedUrl;

    if (colorsChanged || !hasInitialized) {
      updateColorSettings(defaultColor2, colorIntensity2, customWordsColor2, internalLinkColor2);
      if (colorsChanged) recolorPerWordOverrides();
    }

    try {
      // Skip redundant full teardown/rescan when background.js fires status:"complete"
      // right after initialize() already scanned the same URL with identical settings.
      if (!togglesChanged && !urlChanged && hasInitialized && Date.now() - lastInitTime < 3000) {
        if ((isHighlightingActive() || duplicateAlertsEnabled) && !observerActive) {
          setupObserver(true);
        }
        sendResponse({ status: "skipped-redundant" });
        return;
      }

      lastPageUpdatedUrl = window.location.href;
      if (togglesChanged) {
        globalCache.clear();
        removeAllHighlights();
      }
      if (isHighlightingActive()) {
        if (!observerActive) {
          setupObserver(true);
        }
        setupExistingShadowRoots();
        scanAndHighlightDocument();
      } else if (!duplicateAlertsEnabled) {
        disconnectObservers();
      }
      if (duplicateAlertsEnabled) {
        scheduleDuplicateScan(400);
      } else {
        clearDuplicateNudges();
      }
    } catch (error) {
      console.error("Quality Pulse: Error updating on page change", error);
    }
    sendResponse({ status: "processing" });
  }

  updateExcludedRegex();
  chrome.runtime.onMessage.addListener(handleMessage);
  // Content scripts with run_at: "document_end" execute AFTER DOMContentLoaded
  // has already fired, so addEventListener("DOMContentLoaded") would never trigger.
  // Check readyState and call initialize() directly when the DOM is already ready.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initialize();
    });
  } else {
    initialize();
  }
})();
//# sourceMappingURL=content.js.map
