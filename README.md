# Quality Pulse

A lightweight, **100% on-device** Chrome extension (Manifest V3) for **Intercom** that marks sensitive data, internal links and duplicate open tickets in the conversation an agent is looking at. There is no backend and no telemetry.

It highlights messages that are already in the conversation. It does not scan the reply box or internal notes, and it never blocks a message from being sent.

> Built as an internal support QA tool and adopted across most agents on a distributed support team, **reducing compliance-related QA deductions by 43%**.

## Key Features

- **On-device PII & health-keyword highlighting:** Marks sensitive details in **customer messages** (emails, phone numbers, SSNs, credit cards, street addresses, order/transaction IDs, IP addresses, IBANs, and health-related keywords) using local pattern matching.
- **Custom word lists:** Add, manage, and toggle team-specific terms directly from the toolbar popup or dashboard, with **JSON / CSV import and export** and quick Undo support.
- **Internal link check:** Marks links to internal hosts (`atlassian.net`, `slack.com`, plus any hosts you add) in **agent messages** that have been sent, so they can be spotted and followed up.
- **Duplicate ticket nudge:** Points out when a customer has other open or pending tickets.
- **Scope for custom words:** Choose whether your custom words are marked in **Agent** messages, **Customer** messages, or **Both**.
- **Customizable highlighting:** Configure highlight colors and intensity per category from the settings dashboard.

## Privacy & Permissions

All scanning and storage run locally in the browser:

- **Permissions:** `storage`, `activeTab`, `scripting`
- **Host permissions:** `https://app.intercom.com/*` only
- **No external network calls:** Conversation content never leaves the agent's browser.

*(This repository is a clean, sanitized public showcase copy of the extension.)*

## Installation

**[Install Quality Pulse from the Chrome Web Store](https://chromewebstore.google.com/detail/quality-pulse-by-kais/eliobaacpbbgehedpbpaaompplmobiok)**

Or load this copy unpacked:

1. Download or clone this repository.
2. Open `chrome://extensions/` in Google Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select this repository folder.
5. Open Intercom (`https://app.intercom.com`) and configure your toggles from the Quality Pulse toolbar popup or **Dashboard**.

## Project Structure

- `manifest.json` — Chrome Manifest V3 configuration
- `content.js` / `styles.css` — Real-time Intercom DOM scanner and highlight rendering
- `page-nav-bridge.js` — Main-world SPA navigation listener for Intercom
- `healthKeywords.js` — Local health-keyword dictionary
- `popup.html` / `popup.js` / `popup.css` — Quick toggles, custom-word scope selector, and word entry
- `dashboard.html` / `dashboard.js` / `dashboard.css` — Full settings, custom hosts, colors, and JSON/CSV import/export
- `background.js` / `notifications.js` — Service worker and helper notifications

---

Built by [Kais Jawadi](https://github.com/kaisjawadi) · [kaisjawadi.com](https://kaisjawadi.com) · [LinkedIn](https://linkedin.com/in/kaisjawadi)
