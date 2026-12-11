# NitroSERP — Technical SEO & AI Visibility Inspector (Chrome Extension)

1-click Manifest V3 browser extension for inspecting any live webpage (including `localhost` & staging builds) across **Technical SEO**, **JSON-LD Structured Data**, and **AI Search Visibility (GEO)**.

- **Companion Web Auditor:** [https://www.nitroserp.com/tools/technical-seo-audit](https://www.nitroserp.com/tools/technical-seo-audit)
- **57+ Free Browser SEO Tools:** [https://www.nitroserp.com/](https://www.nitroserp.com/)

## What It Checks in 1 Click (100% Local — Zero Tracking)

1. **On-Page & Google SERP Pixels:** `<title>` (`<= 600px`), `<meta name="description">` (`<= 920px`), `<h1>`/`<h2>` count, self-referencing `canonical`, `meta robots`, `hreflang` alternates, Open Graph / Twitter Cards, internal vs. external links, and missing `img[alt]`.
2. **Schema.org JSON-LD & E-E-A-T:** Extracts every `<script type="application/ld+json">` block from the active DOM, catches JSON syntax errors and `BreadcrumbList` missing `"item"` errors, and counts `sameAs` entity links.
3. **AI Search Crawlers & `/llms.txt`:** Evaluates RFC 9309 `/robots.txt` rules across `Googlebot`, `Bingbot`, `OAI-SearchBot`, `GPTBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, and `Google-Extended`, plus verifies root `/llms.txt` size.
4. **1-Click Markdown Export & Deep Web Report:** Copy a clean Markdown checklist for GitHub PRs, Jira, Linear, or Slack, or open the full 5-pillar web report on NitroSERP.

## Permissions & Privacy

Uses **only** `activeTab` and `scripting` — runs strictly when you click the NitroSERP toolbar icon. Zero background scripts, zero browsing history collection, zero external tracking.

## Load Unpacked Locally (10 Seconds)

1. Open `chrome://extensions/` in Google Chrome, Brave, Arc, or Edge.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this `chrome-extension/` folder.
4. Click the **NitroSERP** icon on any webpage (or `localhost:3000`) to inspect instantly!
