# Quality Pulse

A lightweight, **100% on-device** Chrome extension (Manifest V3) for **Intercom** that helps customer support agents catch sensitive data, compliance risks, accidental internal links, and duplicate open tickets in real time—with zero external backend or telemetry.

> Built as an internal support QA tool and adopted across most agents on a distributed support team, **reducing compliance-related QA deductions by 43%**.

## Key Features

- **On-device PII & health-keyword highlighting:** Automatically flags sensitive customer details (emails, phone numbers, SSNs, credit cards, street addresses, order/transaction IDs, IP addresses, IBANs, and health-related keywords) directly inside Intercom conversations using local pattern matching.
- **Custom word lists:** Add, manage, and toggle team-specific terms directly from the toolbar popup or dashboard, with **JSON / CSV import and export** and quick Undo support.
- **Internal link leak check:** Alerts agents before sending when internal hosts (`atlassian.net`, `slack.com`, plus any extra custom hosts) appear in agent messages.
- **Duplicate ticket nudge:** Notifies agents when a customer has duplicate open or pending tickets.
- **Scoped message scanning:** Choose whether highlighting scans **Agent**, **Customer**, or **Both** message roles.
- **Customizable highlighting:** Configure highlight colors and intensity per category from the settings dashboard.

## Privacy & Permissions

All scanning and storage run locally in the browser:

- **Permissions:** `storage`, `activeTab`, `scripting`
- **Host permissions:** `https://app.intercom.com/*` only
- **No external network calls:** Conversation content never leaves the agent's browser.

*(This repository is a clean, sanitized public showcase copy of the extension.)*

## Installation (Unpacked in Chrome)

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
- `popup.html` / `popup.js` / `popup.css` — Quick toggles, message-scope selector, and word entry
- `dashboard.html` / `dashboard.js` / `dashboard.css` — Full settings, custom hosts, colors, and JSON/CSV import/export
- `background.js` / `notifications.js` — Service worker and helper notifications

---

Built by [Kais Jawadi](https://github.com/kaisjawadi) · [LinkedIn](https://linkedin.com/in/kaisjawadi)
