// NitroSERP Manifest V3 Inspector — runs 100% locally on active tab (zero telemetry)

const AI_BOTS = [
  { bot: "Googlebot", role: "Google Search" },
  { bot: "Bingbot", role: "Bing & Copilot" },
  { bot: "OAI-SearchBot", role: "ChatGPT Search" },
  { bot: "GPTBot", role: "OpenAI Training" },
  { bot: "ChatGPT-User", role: "ChatGPT Fetch" },
  { bot: "ClaudeBot", role: "Anthropic AI" },
  { bot: "PerplexityBot", role: "Perplexity AI" },
  { bot: "Google-Extended", role: "Gemini Training" },
];

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function estimatePixels(text, fontSize) {
  const scale = fontSize / 20;
  let w = 0;
  for (const ch of String(text || "")) {
    if ("ilI|!.,:;`'\" ".includes(ch)) w += 5.2;
    else if ("fjrt()[]{}/\\-".includes(ch)) w += 6.8;
    else if ("mwMW@%".includes(ch)) w += 15.8;
    else if (ch >= "A" && ch <= "Z") w += 12.6;
    else if (ch >= "0" && ch <= "9") w += 10.8;
    else w += 10.2;
  }
  return Math.round(w * scale);
}

function parseRobots(raw) {
  const groups = [];
  const sitemaps = [];
  let cur = null;
  let seenRule = false;
  raw.split(/\r?\n/).forEach((lineRaw, idx) => {
    const clean = lineRaw.replace(/#.*$/, "").trim();
    if (!clean) return;
    const colon = clean.indexOf(":");
    if (colon === -1) return;
    const key = clean.slice(0, colon).trim().toLowerCase();
    const val = clean.slice(colon + 1).trim();
    if (key === "user-agent" && val) {
      if (!cur || seenRule) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
        seenRule = false;
      }
      cur.agents.push(val.toLowerCase());
    } else if ((key === "allow" || key === "disallow") && cur) {
      seenRule = true;
      cur.rules.push({ directive: key, pattern: val, line: idx + 1 });
    } else if (key === "sitemap" && val) {
      sitemaps.push(val);
    }
  });
  return { groups, sitemaps };
}

function evalBot(parsed, botName, path) {
  const target = botName.toLowerCase();
  let bestAgent = null;
  let bestAgentLen = 0;
  for (const g of parsed.groups) {
    for (const a of g.agents) {
      if (a === "*") continue;
      if ((target === a || target.startsWith(a)) && a.length > bestAgentLen) {
        bestAgentLen = a.length;
        bestAgent = a;
      }
    }
  }
  const eff = bestAgent
    ? parsed.groups.filter((g) => g.agents.includes(bestAgent))
    : parsed.groups.filter((g) => g.agents.includes("*"));
  if (!eff.length) return { allowed: true, note: "Allowed (default)" };

  let bestRule = null;
  let bestLen = -1;
  for (const g of eff) {
    for (const r of g.rules) {
      if (r.directive === "disallow" && r.pattern === "") continue;
      if (!r.pattern) continue;
      const anchorEnd = r.pattern.endsWith("$");
      const core = anchorEnd ? r.pattern.slice(0, -1) : r.pattern;
      const re = new RegExp(
        "^" + core.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + (anchorEnd ? "$" : "")
      );
      if (!re.test(path)) continue;
      if (
        r.pattern.length > bestLen ||
        (r.pattern.length === bestLen && r.directive === "allow" && bestRule?.directive === "disallow")
      ) {
        bestLen = r.pattern.length;
        bestRule = r;
      }
    }
  }
  if (!bestRule) return { allowed: true, note: `Allowed (${bestAgent || "*"})` };
  return {
    allowed: bestRule.directive === "allow",
    note: `Line ${bestRule.line}: ${bestRule.directive} ${bestRule.pattern}`,
  };
}

function inspectSchemaBlocks(rawBlocks) {
  const entities = [];
  const issues = [];
  let sameAsCount = 0;

  rawBlocks.forEach((raw, idx) => {
    const blockNum = idx + 1;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      issues.push({ level: "fail", msg: `Block #${blockNum} JSON syntax error: ${e.message}` });
      return;
    }
    const visit = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(visit);
        return;
      }
      if (Array.isArray(node["@graph"])) {
        node["@graph"].forEach(visit);
        return;
      }
      const types = Array.isArray(node["@type"])
        ? node["@type"]
        : node["@type"]
          ? [String(node["@type"])]
          : [];
      if (!types.length) {
        issues.push({ level: "fail", msg: `Block #${blockNum} missing "@type".` });
      }
      if (node.sameAs) {
        sameAsCount += Array.isArray(node.sameAs) ? node.sameAs.length : 1;
      }
      entities.push({
        block: blockNum,
        type: types.join(", ") || "Unknown",
        name: node.name || node.headline || "",
      });
      if (types.includes("BreadcrumbList") && Array.isArray(node.itemListElement)) {
        node.itemListElement.forEach((it, i) => {
          const isLast = i === node.itemListElement.length - 1;
          if (!isLast && !it?.item) {
            issues.push({
              level: "fail",
              msg: `BreadcrumbList item #${i + 1} missing required "item" URL.`,
            });
          }
        });
      }
      if (types.some((t) => ["Article", "BlogPosting", "NewsArticle"].includes(t))) {
        if (!node.author) {
          issues.push({ level: "warn", msg: `${types[0]} missing "author" for E-E-A-T.` });
        }
        if (!node.datePublished) {
          issues.push({ level: "warn", msg: `${types[0]} missing "datePublished".` });
        }
      }
    };
    visit(parsed);
  });

  return { entities, issues, sameAsCount };
}

function collectDomDataInPage() {
  const getMeta = (sel) => document.querySelector(sel)?.getAttribute("content")?.trim() || "";
  const title = document.title.trim();
  const description = getMeta('meta[name="description"]');
  const robots = getMeta('meta[name="robots"]');
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href")?.trim() || "";
  const ogTitle = getMeta('meta[property="og:title"]');
  const ogImage = getMeta('meta[property="og:image"]');
  const twitterCard = getMeta('meta[name="twitter:card"]') || getMeta('meta[property="twitter:card"]');
  const htmlLang = document.documentElement.getAttribute("lang") || "";
  const h1s = Array.from(document.querySelectorAll("h1")).map((el) => el.textContent.trim()).filter(Boolean);
  const h2Count = document.querySelectorAll("h2").length;
  const hreflangs = Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]')).map((el) => ({
    lang: el.getAttribute("hreflang") || "",
    href: el.getAttribute("href") || "",
  }));
  const jsonLdBlocks = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
    (s) => s.textContent.trim()
  );
  const imgs = Array.from(document.querySelectorAll("img"));
  const imgMissingAlt = imgs.filter((img) => !img.hasAttribute("alt")).length;
  const links = Array.from(document.querySelectorAll("a[href]"));
  let internalLinks = 0;
  let externalLinks = 0;
  for (const a of links) {
    try {
      const u = new URL(a.getAttribute("href"), location.href);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      if (u.hostname === location.hostname) internalLinks++;
      else externalLinks++;
    } catch {
      // ignore invalid hrefs
    }
  }
  return {
    url: location.href,
    origin: location.origin,
    path: location.pathname + location.search,
    title,
    description,
    robots,
    canonical,
    ogTitle,
    ogImage,
    twitterCard,
    htmlLang,
    h1s,
    h2Count,
    hreflangs,
    jsonLdBlocks,
    imgTotal: imgs.length,
    imgMissingAlt,
    internalLinks,
    externalLinks,
  };
}

let latestMarkdown = "";

async function runInspector() {
  const urlBar = document.getElementById("url-bar");
  const scorePill = document.getElementById("score-pill");
  const fullLink = document.getElementById("btn-full-report");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
    urlBar.textContent = tab?.url || "Restricted browser page";
    scorePill.textContent = "N/A";
    document.getElementById("panel-onpage").innerHTML =
      '<div class="card"><div class="val">Open any http:// or https:// webpage (including localhost) to inspect its Technical SEO &amp; AI Search signals.</div></div>';
    return;
  }

  urlBar.textContent = tab.url;
  fullLink.href = `https://www.nitroserp.com/tools/technical-seo-audit?url=${encodeURIComponent(tab.url)}`;

  let dom;
  try {
    const injected = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectDomDataInPage,
    });
    dom = injected?.[0]?.result;
  } catch (err) {
    document.getElementById("panel-onpage").innerHTML = `<div class="issue fail">Cannot inspect this tab: ${esc(err.message)}</div>`;
    scorePill.textContent = "Blocked";
    return;
  }

  const titlePx = estimatePixels(dom.title, 20);
  const descPx = estimatePixels(dom.description, 14);
  const schema = inspectSchemaBlocks(dom.jsonLdBlocks);

  // Fetch robots.txt and llms.txt directly from origin
  let robotsText = "";
  let robotsFound = false;
  let llmsFound = false;
  let llmsBytes = 0;

  try {
    const rRes = await fetch(`${dom.origin}/robots.txt`);
    const rCt = (rRes.headers.get("content-type") || "").toLowerCase();
    const rTxt = await rRes.text();
    if (rRes.ok && !rCt.includes("text/html") && !/^<!doctype|^<html/i.test(rTxt.trim())) {
      robotsFound = true;
      robotsText = rTxt;
    }
  } catch {
    // offline or blocked
  }

  try {
    const lRes = await fetch(`${dom.origin}/llms.txt`);
    const lCt = (lRes.headers.get("content-type") || "").toLowerCase();
    const lTxt = await lRes.text();
    if (lRes.ok && lTxt.trim().length >= 40 && !lCt.includes("text/html") && !/^<!doctype|^<html/i.test(lTxt.trim())) {
      llmsFound = true;
      llmsBytes = new Blob([lTxt]).size;
    }
  } catch {
    // missing
  }

  const parsedRobots = parseRobots(robotsText);
  const botResults = AI_BOTS.map((b) => ({
    ...b,
    ...evalBot(parsedRobots, b.bot, dom.path),
  }));

  // Quick 0-100 score
  let score = 0;
  if (dom.title && titlePx <= 610) score += 15;
  else if (dom.title) score += 8;
  if (dom.description && descPx <= 960) score += 15;
  else if (dom.description) score += 8;
  if (dom.h1s.length === 1) score += 10;
  if (dom.canonical) score += 10;
  if (!/noindex/i.test(dom.robots)) score += 10;
  if (dom.ogImage && dom.twitterCard) score += 10;
  if (schema.entities.length > 0 && !schema.issues.some((i) => i.level === "fail")) score += 10;
  const oaiAllowed = botResults.find((b) => b.bot === "OAI-SearchBot")?.allowed !== false;
  const gAllowed = botResults.find((b) => b.bot === "Googlebot")?.allowed !== false;
  if (gAllowed && oaiAllowed) score += 10;
  if (llmsFound) score += 10;

  scorePill.textContent = `Score: ${score}/100`;
  scorePill.className = `score-pill ${score >= 80 ? "ok" : score >= 55 ? "warn" : "fail"}`;

  // Render Panel 1: On-Page & SERP
  const titleBadge = !dom.title
    ? '<span class="badge b-fail">Missing</span>'
    : titlePx > 610
      ? `<span class="badge b-warn">${titlePx}px / 600px</span>`
      : `<span class="badge b-ok">${titlePx}px · ${dom.title.length}ch</span>`;
  const descBadge = !dom.description
    ? '<span class="badge b-fail">Missing</span>'
    : descPx > 960
      ? `<span class="badge b-warn">${descPx}px / 920px</span>`
      : `<span class="badge b-ok">${descPx}px · ${dom.description.length}ch</span>`;
  const canonMatch = dom.canonical && dom.canonical.replace(/\/$/, "") === dom.url.split("#")[0].replace(/\/$/, "");

  document.getElementById("panel-onpage").innerHTML = `
    <div class="card">
      <div class="card-title"><span>&lt;title&gt; Tag</span>${titleBadge}</div>
      <div class="val">${esc(dom.title || "No <title> tag detected")}</div>
    </div>
    <div class="card">
      <div class="card-title"><span>Meta Description</span>${descBadge}</div>
      <div class="val">${esc(dom.description || "No meta description detected")}</div>
    </div>
    <div class="card">
      <div class="card-title">
        <span>Canonical &amp; Indexability</span>
        <span class="badge ${/noindex/i.test(dom.robots) ? "b-fail" : canonMatch ? "b-ok" : "b-warn"}">
          ${/noindex/i.test(dom.robots) ? "NOINDEX" : canonMatch ? "Self-Canonical" : dom.canonical ? "Different URL" : "Missing"}
        </span>
      </div>
      <div class="val mono">${esc(dom.canonical || "No <link rel='canonical'>")}</div>
      <div class="val" style="margin-top:4px;color:var(--muted)">
        Robots: ${esc(dom.robots || "default (index, follow)")} · Lang: ${esc(dom.htmlLang || "missing")}
      </div>
    </div>
    <div class="grid2">
      <div class="kpi"><div class="kpi-lbl">H1 / H2 Headings</div><div class="kpi-num">${dom.h1s.length} / ${dom.h2Count}</div></div>
      <div class="kpi"><div class="kpi-lbl">Hreflang Alternates</div><div class="kpi-num">${dom.hreflangs.length}</div></div>
      <div class="kpi"><div class="kpi-lbl">Links (Int / Ext)</div><div class="kpi-num">${dom.internalLinks} / ${dom.externalLinks}</div></div>
      <div class="kpi"><div class="kpi-lbl">Images Missing Alt</div><div class="kpi-num">${dom.imgMissingAlt} / ${dom.imgTotal}</div></div>
    </div>
    <div class="card">
      <div class="card-title">
        <span>Social &amp; H1 Preview</span>
        <span class="badge ${dom.ogImage && dom.twitterCard ? "b-ok" : "b-warn"}">${dom.twitterCard || "No Twitter Card"}</span>
      </div>
      <div class="val"><strong>H1:</strong> ${esc(dom.h1s[0] || "Missing <h1>")}</div>
      <div class="val mono" style="margin-top:4px;color:var(--muted)">og:image: ${esc(dom.ogImage || "Missing")}</div>
    </div>
  `;

  // Render Panel 2: Schema & E-E-A-T
  document.getElementById("panel-schema").innerHTML = `
    <div class="grid2">
      <div class="kpi"><div class="kpi-lbl">JSON-LD Blocks</div><div class="kpi-num">${dom.jsonLdBlocks.length}</div></div>
      <div class="kpi"><div class="kpi-lbl">sameAs Entity Links</div><div class="kpi-num">${schema.sameAsCount}</div></div>
    </div>
    <div class="card">
      <div class="card-title"><span>Detected @type Entities (${schema.entities.length})</span></div>
      ${
        schema.entities.length
          ? `<ul class="list">${schema.entities
              .map(
                (e) =>
                  `<li><span class="mono" style="color:var(--gold)">${esc(e.type)}</span><span style="color:var(--muted);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px">${esc(e.name || `Block #${e.block}`)}</span></li>`
              )
              .join("")}</ul>`
          : '<div class="val" style="color:var(--muted)">No JSON-LD structured data found on this page.</div>'
      }
    </div>
    <div class="card">
      <div class="card-title"><span>Schema Diagnostics</span></div>
      ${
        schema.issues.length
          ? schema.issues.map((i) => `<div class="issue ${i.level}">${esc(i.msg)}</div>`).join("")
          : dom.jsonLdBlocks.length
            ? '<div class="issue ok">Valid JSON-LD syntax with zero critical Schema.org errors.</div>'
            : '<div class="issue warn">Add Organization, BreadcrumbList, or BlogPosting JSON-LD for richer search &amp; AI grounding.</div>'
      }
    </div>
  `;

  // Render Panel 3: AI Search & Crawlers
  document.getElementById("panel-ai").innerHTML = `
    <div class="grid2">
      <div class="kpi">
        <div class="kpi-lbl">Root /llms.txt</div>
        <div class="kpi-num" style="color:${llmsFound ? "#4ade80" : "#fbbf24"}">
          ${llmsFound ? `${(llmsBytes / 1024).toFixed(1)} KB` : "Missing"}
        </div>
      </div>
      <div class="kpi">
        <div class="kpi-lbl">robots.txt / Sitemaps</div>
        <div class="kpi-num">${robotsFound ? `${parsedRobots.sitemaps.length} Sitemap(s)` : "None/404"}</div>
      </div>
    </div>
    <div class="card">
      <div class="card-title"><span>RFC 9309 Crawler Permissions (${esc(dom.path)})</span></div>
      <ul class="list">
        ${botResults
          .map(
            (b) => `
          <li>
            <div>
              <strong class="mono">${esc(b.bot)}</strong>
              <span style="color:var(--muted);margin-left:6px;font-size:10.5px">${esc(b.role)}</span>
            </div>
            <span class="badge ${b.allowed ? "b-ok" : "b-fail"}" title="${esc(b.note)}">
              ${b.allowed ? "Allowed" : "Blocked"}
            </span>
          </li>`
          )
          .join("")}
      </ul>
    </div>
  `;

  // Build Markdown Summary
  latestMarkdown = [
    `## NitroSERP Technical SEO & AI Audit — ${dom.url}`,
    `- **Score:** ${score}/100`,
    `- **Title:** ${dom.title || "Missing"} (${titlePx}px / ${dom.title.length} chars)`,
    `- **Meta Description:** ${dom.description.length} chars (${descPx}px)`,
    `- **Canonical:** ${dom.canonical || "Missing"} | **Robots:** ${dom.robots || "index, follow"}`,
    `- **H1 Count:** ${dom.h1s.length} | **Hreflang:** ${dom.hreflangs.length} | **Missing Image Alt:** ${dom.imgMissingAlt}/${dom.imgTotal}`,
    `- **JSON-LD Entities:** ${schema.entities.map((e) => e.type).join(", ") || "None"} (${schema.sameAsCount} sameAs)`,
    `- **/llms.txt:** ${llmsFound ? `Valid (${(llmsBytes / 1024).toFixed(1)} KB)` : "Missing"}`,
    `- **AI Crawlers:** ${botResults.map((b) => `${b.bot}: ${b.allowed ? "Allowed" : "Blocked"}`).join(" · ")}`,
    "",
    `> Full 5-pillar audit: https://www.nitroserp.com/tools/technical-seo-audit?url=${encodeURIComponent(dom.url)}`,
  ].join("\n");
}

// Tab switching & Copy Markdown
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t === btn);
      t.setAttribute("aria-selected", t === btn ? "true" : "false");
    });
    document.querySelectorAll(".panel").forEach((p) => {
      p.classList.toggle("active", p.id === `panel-${id}`);
    });
  });
});

document.getElementById("btn-copy-md").addEventListener("click", async (e) => {
  if (!latestMarkdown) return;
  try {
    await navigator.clipboard.writeText(latestMarkdown);
    e.target.textContent = "Copied!";
    setTimeout(() => {
      e.target.textContent = "Copy Markdown";
    }, 1800);
  } catch {
    // ignore
  }
});

void runInspector();
