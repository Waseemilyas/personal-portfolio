#!/usr/bin/env node
// Contract checks for the built site in `_site/`. Read-only; exits 1 listing every violation.
//
//   revision    revision.txt is exactly the build SHA plus a newline; every page's
//               <meta name="waseemilyas-revision"> carries it
//   security    .well-known/security.txt follows RFC 9116, names the site's email and
//               expires within a year (scripts/security-txt.mjs)
//   headings    one <h1> per page, no skipped levels
//   metadata    one description, one canonical (= the page's own URL) and one of each
//               og:title/description/url/type/image/image:width/height; og:url = canonical
//   jsonld      every application/ld+json block parses and has an @context
//   links       every same-site href/src resolves to a built file (a directory to its index.html)
//   text        no TODO/FIXME/lorem/[object Object]; no empty <h1-h3> or <p>
//   og-image    the og:image PNG header reports 1200x630, matching og:image:width/height
//   social      every page has og:image:alt; each note and case study shares its own card
//               (scripts/og-cards.mjs) whose text and, once this build has drawn the card,
//               whose PNG bytes still match the page; notes are
//               og:type article with a BlogPosting block whose headline is the <h1>
//   xml         sitemap.xml (urlset) and notes/feed.xml (Atom) parse as XML with the right root
//   sitemap     built pages and sitemap URLs match both ways (404.html is not listed)
//   drafts      a `draft: true` post has no built page and no sitemap/feed reference
//   artifact    the upload contains only public assets, checked pages and their share cards;
//               symbolic links, hard links and other special files are rejected
//   privacy     every built text file passes AGENTS.md §1 content guardrails (no internal
//               paths, IPs, private hosts, commercial figures, non-allowlisted emails or keys)
//   csp         one Content Security Policy meta, first after <meta charset>, default-src 'none',
//               no 'unsafe-*', allowing only this page's script and style hashes,
//               each external script's integrity matching its bytes, and no workers;
//               no inline handlers or style attributes (the policy would block them); a
//               Referrer-Policy meta; the stylesheet inlined, never a render-blocking link;
//               Trusted Types required for scripts, allowing exactly the policies the page's
//               inline scripts create ('none' when there are none), never 'default' or duplicates
//
// Usage: node scripts/site-check.mjs [--site-dir _site] [--posts-dir src/notes/posts]
//        [--site-url https://waseemilyas.uk] [--revision <sha>]

import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

import { BINARY_EXTENSIONS, checkContent } from "./content-guard.mjs";
import { inlineScripts, inlineStyles, scriptHash, scriptIntegrity, trustedTypePolicies } from "./csp.mjs";
import { siteScriptFile } from "./minify-js.mjs";
import { cardAlt, cardImage, cardText, keptCard } from "./og-cards.mjs";
import { publicAssets } from "./public-assets.mjs";
import { revision as buildRevision } from "./revision.mjs";
import { PATH as SECURITY_TXT, securityTxtProblems } from "./security-txt.mjs";
import site from "../src/_data/site.json" with { type: "json" };
import monitoring from "../src/_data/monitoring.js";

const OG_SIZE = { width: 1200, height: 630 };
const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const ATOM_NS = "http://www.w3.org/2005/Atom";
const REQUIRED_FILES = [
  ...Object.values(publicAssets),
  "assets/img/og-card.png",
  "notes/feed.xml",
  "revision.txt",
  SECURITY_TXT,
  "sitemap.xml",
];

/** @param {string} file built path, e.g. "work/index.html" */
const urlPath = (file) =>
  file === "index.html" ? "/" : file.endsWith("/index.html") ? `/${file.slice(0, -10)}` : `/${file}`;

/** PNG width and height from the IHDR header; null when it is not a PNG. @param {Buffer} b */
function pngSize(b) {
  const isPng = b.length >= 24 && b.toString("latin1", 1, 4) === "PNG" && b.toString("latin1", 12, 16) === "IHDR";
  return isPng ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null;
}

/** Parse XML strictly: malformed input throws. @param {string} xml */
const parseXml = (xml) => new JSDOM(xml, { contentType: "application/xml" }).window.document;

/**
 * @param {object} options
 * @param {string} options.revision
 * @param {string} [options.siteDir]
 * @param {string} [options.postsDir]
 * @param {string} [options.siteUrl]
 * @param {string} [options.cardCache] the folder of cards this build drew; omit it to check size and text only
 * @returns {string[]} one line per violation, "check: file: message"
 */
export function runSiteChecks({
  revision,
  siteDir = "_site",
  postsDir = "src/notes/posts",
  siteUrl = "https://waseemilyas.uk",
  cardCache,
}) {
  /** @type {string[]} */
  const failures = [];
  /** @param {string} check @param {string} file @param {string} message */
  const fail = (check, file, message) => failures.push(`${check}: ${file}: ${message}`);

  if (!lstatSync(resolve(siteDir), { throwIfNoEntry: false })?.isDirectory()) {
    return [`build: ${siteDir}: expected a built site directory, run the build first`];
  }
  /** @type {Set<string>} */
  const files = new Set();
  for (const entry of readdirSync(siteDir, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const path = join(entry.parentPath, entry.name);
    const file = relative(siteDir, path).split(sep).join("/");
    if (entry.isFile() && lstatSync(path).nlink === 1) files.add(file);
    else fail("artifact", file, "expected a regular file with exactly one hard link");
  }
  // Validate the tree before any content check can follow a link outside it.
  if (failures.length) return failures.sort();
  if (!files.has("index.html")) return [`build: ${siteDir}: no built site, run the build first`];
  const expectedFiles = new Set(REQUIRED_FILES);
  for (const file of REQUIRED_FILES) {
    if (!files.has(file)) fail("artifact", file, "required public file is missing");
  }
  /** @param {string} p */
  const exists = (p) => files.has(p);
  const read = (/** @type {string} */ p) => readFileSync(join(siteDir, p), "utf8");
  const origin = new URL(siteUrl).origin;

  if (!exists("revision.txt") || read("revision.txt") !== `${revision}\n`) {
    fail("revision", "revision.txt", `must be exactly ${revision} plus one newline`);
  }
  if (exists(SECURITY_TXT)) {
    const problems = securityTxtProblems(read(SECURITY_TXT), { url: `${siteUrl}/${SECURITY_TXT}`, email: site.email, now: new Date() });
    for (const problem of problems) fail("security", SECURITY_TXT, problem);
  }

  const pages = [...files].filter((file) => file.endsWith(".html")).sort();
  let sharedScript = "";
  for (const page of pages) {
    expectedFiles.add(page);
    const html = read(page);
    const doc = new JSDOM(html).window.document;
    const pagePath = urlPath(page);
    /** @param {string} check @param {string} message */
    const bad = (check, message) => fail(check, page, message);
    /** @param {string} selector */
    const metaContent = (selector) => [...doc.querySelectorAll(selector)].map((m) => m.getAttribute("content")?.trim() ?? "");

    const stamp = metaContent('meta[name="waseemilyas-revision"]');
    if (stamp.length !== 1 || stamp[0] !== revision) bad("revision", "revision meta missing, repeated or not this build");

    const levels = [...doc.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => Number(h.tagName[1]));
    if (levels.filter((l) => l === 1).length !== 1) bad("headings", "expected exactly one <h1>");
    levels.forEach((l, i) => l > (levels[i - 1] ?? 1) + 1 && bad("headings", `heading ${i + 1} jumps to h${l}`));

    const canonical = [...doc.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute("href"));
    if (canonical.length !== 1 || canonical[0] !== siteUrl + pagePath) bad("metadata", `canonical must be ${siteUrl + pagePath}`);
    const once = (/** @type {string} */ selector) => {
      const found = metaContent(selector);
      if (found.length !== 1 || !found[0]) bad("metadata", `expected exactly one non-empty ${selector}`);
      return found[0];
    };
    once('meta[name="description"]');
    for (const p of ["title", "description", "type", "image", "image:width", "image:height"]) once(`meta[property="og:${p}"]`);
    if (once('meta[property="og:url"]') !== canonical[0]) bad("metadata", "og:url differs from canonical");

    const blocks = [...doc.querySelectorAll('script[type="application/ld+json"]')];
    if (!blocks.length) bad("jsonld", "no application/ld+json block");
    for (const block of blocks) {
      try {
        if (!("@context" in JSON.parse(block.textContent ?? ""))) bad("jsonld", "block has no @context");
      } catch {
        bad("jsonld", "block is not valid JSON");
      }
    }

    for (const el of doc.querySelectorAll("[href],[src]")) {
      const target = el.getAttribute("href") ?? el.getAttribute("src") ?? "";
      const url = new URL(target, siteUrl + pagePath);
      if (url.origin !== origin) {
        if (el.matches("a, area") && /^https?:$/.test(url.protocol) && !el.matches('[rel~="noreferrer"]')) {
          bad("privacy", "external links must use rel=noreferrer");
        }
        continue;
      }
      const path = decodeURIComponent(url.pathname).slice(1);
      const found = path === "" || path.endsWith("/") ? exists(`${path}index.html`) : exists(path) || exists(`${path}/index.html`);
      if (!found) {
        bad("links", `"${target}" has no built file`);
      }
    }

    for (const el of doc.querySelectorAll('a[href^="mailto:"]')) {
      if (!new URL(el.getAttribute("href") ?? "").searchParams.get("subject")?.trim()) {
        bad("contact", "an email link has no subject, so mail from the site cannot be told apart: use the mailto filter");
      }
    }

    for (const literal of ["TODO", "FIXME", "[object Object]"]) if (html.includes(literal)) bad("text", `contains "${literal}"`);
    if (/\blorem ipsum\b/i.test(html)) bad("text", 'contains "lorem ipsum"');
    for (const el of doc.querySelectorAll("h1,h2,h3,p")) {
      if (!el.textContent?.trim() && !el.querySelector("img,svg,canvas,picture,video,audio,iframe")) bad("text", `empty <${el.tagName.toLowerCase()}>`);
    }

    const csp = metaContent('meta[http-equiv="Content-Security-Policy"]');
    const policy = csp[0] ?? "";
    /** @param {string} name */
    const directive = (name) => policy.split(";").map((d) => d.trim()).find((d) => d.split(/\s+/, 1)[0]?.toLowerCase() === name) ?? "";
    const scriptSrc = directive("script-src");
    const styleSrc = directive("style-src");
    const headStart = doc.head.firstElementChild;
    if (csp.length !== 1) bad("csp", "expected exactly one Content-Security-Policy meta");
    else if (headStart?.getAttribute("charset") == null || headStart.nextElementSibling?.getAttribute("http-equiv") !== "Content-Security-Policy") {
      bad("csp", "the policy must be the first element after <meta charset>");
    }
    if (!policy.startsWith("default-src 'none';")) bad("csp", "policy must start with default-src 'none'");
    if (/'unsafe-|\*/.test(policy)) bad("csp", "policy must not use 'unsafe-*' or wildcards");
    const scriptSources = scriptSrc.split(/\s+/).slice(1);
    const expectedScriptHashes = new Set(inlineScripts(html).map(scriptHash));
    const siteScripts = doc.querySelectorAll("#site-script");
    if (siteScripts.length !== 1 || !siteScripts[0]?.matches("script[src][defer]")) {
      bad("csp", "expected one deferred site script");
    }
    for (const script of doc.querySelectorAll("script[src]")) {
      const target = script.getAttribute("src") ?? "";
      const url = new URL(target, siteUrl + pagePath);
      const file = decodeURIComponent(url.pathname).slice(1);
      if (url.origin !== origin || !exists(file)) {
        bad("csp", "external scripts must be served from this site's build");
        continue;
      }
      const code = read(file);
      if (script.id === "site-script") {
        if (target !== `/${file}` || !siteScriptFile.test(file) || (sharedScript && sharedScript !== file)) {
          bad("artifact", "every page must use the same versioned site script");
        } else if (!sharedScript) {
          sharedScript = file;
          const map = `${file}.map`;
          expectedFiles.add(file);
          expectedFiles.add(map);
          if (!exists(map) || !code.endsWith(`\n//# sourceMappingURL=${basename(map)}\n`)) {
            bad("artifact", "the site script must point to its published source map");
          }
        }
      }
      const integrity = scriptIntegrity(code);
      if (script.getAttribute("integrity") !== integrity) {
        bad("csp", `integrity for /${file} must match the built script`);
      }
      expectedScriptHashes.add(`'${integrity}'`);
    }
    const created = trustedTypePolicies(html);
    if (created.includes("sdk-loader")) {
      const sdkFile = `assets/js/${monitoring.sdkFile}`;
      if (!exists(sdkFile)) bad("csp", "error reporting needs its pinned SDK in the build");
      else expectedScriptHashes.add(`'${scriptIntegrity(readFileSync(join(siteDir, sdkFile)), "sha384")}'`);
    }
    if (scriptSources.length !== expectedScriptHashes.size || [...expectedScriptHashes].some((hash) => !scriptSources.includes(hash))) {
      bad("csp", "script-src must contain exactly this page's script hashes");
    }
    if (["script-src-elem", "script-src-attr", "style-src-elem", "style-src-attr"].some(directive)) {
      bad("csp", "script and style elements and attributes must use the hash-only policy");
    }
    if (directive("worker-src") !== "worker-src 'none'") {
      bad("csp", "worker-src must block all workers");
    }
    const styleSources = styleSrc.split(/\s+/).slice(1);
    const expectedStyleHashes = new Set(inlineStyles(html).map(scriptHash));
    if (!expectedStyleHashes.size || styleSources.length !== expectedStyleHashes.size ||
        [...expectedStyleHashes].some((hash) => !styleSources.includes(hash))) {
      bad("csp", "style-src must contain exactly the hashes of this page's inlined styles");
    }
    // Without Trusted Types any script on the page could turn a string into markup or code.
    if (directive("require-trusted-types-for") !== "require-trusted-types-for 'script'") {
      bad("csp", "policy must enforce require-trusted-types-for 'script'");
    }
    const allowed = directive("trusted-types").split(" ").slice(1);
    const expected = created.length ? created : ["'none'"];
    if (created.some((name) => name === "default") || allowed.some((name) => /^('allow-duplicates'|default)$/.test(name))) {
      bad("csp", "trusted-types must not allow a default policy or duplicates");
    } else if (allowed.join(" ") !== expected.join(" ")) {
      bad("csp", `trusted-types must allow exactly the page's own policies (${expected.join(" ")}), not "${allowed.join(" ")}"`);
    }
    if (doc.querySelector('link[rel~="stylesheet"]')) bad("csp", "the stylesheet must be inlined (scripts/inline-css.mjs), not linked");
    for (const el of doc.querySelectorAll("*")) {
      for (const a of el.getAttributeNames()) {
        if (a === "style" || /^on[a-z]+$/.test(a)) bad("csp", `<${el.tagName.toLowerCase()} ${a}> would be blocked by the policy`);
      }
    }
    if (once('meta[name="referrer"]') !== "strict-origin" ||
        doc.querySelector('[referrerpolicy]:not([referrerpolicy="strict-origin"], [referrerpolicy="no-referrer"])')) {
      bad("privacy", "use strict-origin so local requests do not repeat the visitor's path or query");
    }

    const alt = metaContent('meta[property="og:image:alt"]');
    if (alt.length !== 1 || !alt[0]) bad("social", "expected exactly one non-empty og:image:alt");
    const card = cardText(html, pagePath);
    const ogImage = metaContent('meta[property="og:image"]')[0];
    const own = card ? cardImage(pagePath) : null;
    if (own) expectedFiles.add(own.slice(1));
    const imagePath = ogImage?.startsWith(`${siteUrl}/`) ? ogImage.slice(siteUrl.length + 1) : "";
    if (!imagePath || !exists(imagePath)) {
      bad(own ? "social" : "og-image", own
        ? "its share card is missing or no longer matches the page: run pnpm build"
        : "og:image is not a built file of this site");
    } else {
      const published = readFileSync(join(siteDir, imagePath));
      const size = pngSize(published);
      const declared = ["width", "height"].map((d) => Number(metaContent(`meta[property="og:image:${d}"]`)[0]));
      if (size?.width !== OG_SIZE.width || size?.height !== OG_SIZE.height || declared[0] !== size.width || declared[1] !== size.height) {
        bad("og-image", `PNG must be ${OG_SIZE.width}x${OG_SIZE.height} and match og:image:width/height`);
      }
      if (card && (ogImage !== siteUrl + cardImage(pagePath) || alt[0] !== cardAlt(card))) {
        bad("social", "its share card is missing or no longer matches the page: run pnpm build");
      } else if (card && cardCache !== undefined) {
        const kept = keptCard(card, cardCache);
        if (!kept || !published.equals(kept)) {
          bad("social", "its share card's picture no longer matches the page: run pnpm build");
        }
      }
    }
    if (/^\/notes\/[^/]+\/$/.test(pagePath)) {
      if (metaContent('meta[property="og:type"]')[0] !== "article") bad("social", "a note must be og:type article");
      if (!metaContent('meta[property="article:published_time"]')[0]) bad("social", "a note needs article:published_time");
      const posting = blocks.map((b) => { try { return JSON.parse(b.textContent ?? ""); } catch { return null; } })
        .find((d) => d?.["@type"] === "BlogPosting");
      if (posting?.headline !== doc.querySelector("h1")?.textContent?.trim() || !posting?.datePublished) {
        bad("social", "a note needs a BlogPosting block with its <h1> as headline and a datePublished");
      }
    }
  }

  const pinnedSdk = `assets/js/${monitoring.sdkFile}`;
  for (const file of [...files].sort()) {
    if (!expectedFiles.has(file)) fail("artifact", file, "file is outside the public site inventory");
    if (!BINARY_EXTENSIONS.has(extname(file).toLowerCase()) && file !== pinnedSdk) {
      for (const v of checkContent(file, read(file))) {
        fail("privacy", file, `[${v.check}] ${v.message}`);
      }
    }
  }

  /** @type {Record<string, string[]>} */
  const referenced = {};
  for (const [file, root, ns, locator] of [
    ["sitemap.xml", "urlset", SITEMAP_NS, "loc"],
    ["notes/feed.xml", "feed", ATOM_NS, "link[href], id"],
  ]) {
    try {
      const doc = parseXml(read(file));
      const el = doc.documentElement;
      if (el.localName !== root || el.namespaceURI !== ns) fail("xml", file, `root must be <${root}> in ${ns}`);
      referenced[file] = [...doc.querySelectorAll(locator)].map((n) => n.getAttribute("href") ?? n.textContent ?? "");
    } catch (err) {
      fail("xml", file, `missing or not well-formed XML (${/** @type {Error} */ (err).message.split("\n")[0]})`);
    }
  }

  const listed = (referenced["sitemap.xml"] ?? []).map((u) => u.replace(origin, ""));
  for (const u of referenced["sitemap.xml"] ?? []) {
    if (!u.startsWith(`${siteUrl}/`)) fail("sitemap", "sitemap.xml", `${u} is outside ${siteUrl}`);
  }
  for (const page of pages) {
    if (page !== "404.html" && !listed.includes(urlPath(page))) fail("sitemap", page, "built page is not in sitemap.xml");
  }
  for (const path of listed) {
    if (!pages.includes(path === "/" ? "index.html" : path.endsWith("/") ? `${path.slice(1)}index.html` : path.slice(1))) {
      fail("sitemap", "sitemap.xml", `${path} has no built page`);
    }
  }

  /** @type {string[]} */
  let drafts = [];
  if (existsSync(postsDir)) {
    drafts = readdirSync(postsDir)
      .filter((f) => f.endsWith(".md") && /^\s*draft:\s*true\s*$/m.test(readFileSync(join(postsDir, f), "utf8").match(/^---\r?\n([^]*?)\r?\n---/)?.[1] ?? ""))
      .map((f) => f.slice(0, -3));
  } else {
    fail("drafts", postsDir, "posts directory not found");
  }
  for (const slug of drafts) {
    const route = `/notes/${slug}/`;
    if (existsSync(join(siteDir, "notes", slug))) fail("drafts", route, "draft has a built page");
    for (const [file, urls] of Object.entries(referenced)) {
      if (urls.some((u) => u.replace(origin, "").replace(/\/$/, "") === route.slice(0, -1))) fail("drafts", file, `references draft ${route}`);
    }
  }
  return failures;
}

function main() {
  const args = process.argv.slice(2);
  const flag = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const failures = runSiteChecks({
    revision: flag("--revision") ?? buildRevision(),
    siteDir: flag("--site-dir"),
    postsDir: flag("--posts-dir"),
    siteUrl: flag("--site-url"),
    cardCache: flag("--card-cache") ?? "node_modules/.cache/share-cards",
  });
  if (failures.length) {
    console.error(`site-check: FAILED, ${failures.length} violation(s)\n\n${failures.map((f) => `  ${f}`).join("\n")}`);
    process.exit(1);
  }
  console.log("site-check: OK");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
