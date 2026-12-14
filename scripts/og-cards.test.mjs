// A normal build must publish a new or retitled article with its matching preview,
// and must never turn a draft into a public image. Exercise the real build path.
import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { JSDOM } from "jsdom";
import { scriptIntegrity } from "./csp.mjs";
import { runSiteChecks } from "./site-check.mjs";

test("a normal build creates and refreshes share cards without publishing drafts", { timeout: 300_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), "portfolio-cards-"));
  const input = join(root, "src"), output = join(root, "_site");
  const note = join(input, "notes/posts/build-probe.md");
  const command = resolve("node_modules/@11ty/eleventy/cmd.cjs");
  const config = resolve("eleventy.config.js");
  const cardCache = join(root, "share-cards");
  let buildLog = "";
  const built = () => runSiteChecks({
    revision: "a".repeat(40), siteDir: output, postsDir: join(input, "notes/posts"),
    siteUrl: "https://waseemilyas.uk", cardCache,
  });
  const build = (...args) => {
    const run = spawnSync(process.execPath, [command, `--config=${config}`, ...args], {
      cwd: root, env: { ...process.env, SITE_REVISION: "a".repeat(40), SHARE_CARD_CACHE: cardCache }, encoding: "utf8", timeout: 120_000,
    });
    buildLog = run.stdout + run.stderr;
    assert.equal(run.status, 0, buildLog);
  };
  const text = (title, draft = false) => `---\ntitle: '${title}'\ndate: 2026-08-08\nsummary: Build fixture.\ndraft: ${draft}\n---\nBuild fixture.\n`;
  const metadata = () => new JSDOM(readFileSync(join(output, "notes/build-probe/index.html"), "utf8")).window.document;
  const checkScript = (page) => {
    const script = new JSDOM(readFileSync(page, "utf8")).window.document.querySelector("script[src]");
    assert.ok(script, page);
    const path = new URL(script.getAttribute("src"), "https://example.test").pathname;
    assert.equal(scriptIntegrity(readFileSync(join(output, path))), script.getAttribute("integrity"), `${page} must load its own script`);
    return path;
  };
  try {
    // Use the normal src/ and _site/ paths in an isolated working directory.
    cpSync("package.json", join(root, "package.json"));
    cpSync("src", input, { recursive: true });
    cpSync("vendor", join(root, "vendor"), { recursive: true });
    writeFileSync(note, text("A new note"));
    writeFileSync(join(input, "notes/posts/draft-probe.md"), text("Never publish this draft", true));
    build();
    const image = join(output, "assets/img/og/notes-build-probe.png");
    assert.ok(existsSync(image), "a new note needs its own generated image after one build\n" + buildLog);
    const before = readFileSync(image);
    assert.equal(before.readUInt32BE(16), 1200);
    assert.equal(before.readUInt32BE(20), 630);
    assert.equal(metadata().querySelector('meta[property="og:image:alt"]').content, "Note · 8 AUG 2026. A new note.");
    assert.ok(!existsSync(join(output, "assets/img/og/notes-draft-probe.png")), "draft text must not become a public card");
    writeFileSync(note, text('A renamed note & "quoted" title'));
    const withdrawn = join(input, "notes/posts/withdrawn-probe.md");
    writeFileSync(withdrawn, text("A note to remove"));
    build();
    const doc = metadata();
    assert.equal(doc.querySelector('meta[property="og:image:alt"]').content, 'Note · 8 AUG 2026. A renamed note & "quoted" title.');
    assert.equal(doc.querySelector('meta[name="twitter:image:alt"]').content, doc.querySelector('meta[property="og:image:alt"]').content);
    assert.ok(doc.querySelector('meta[property="og:image"]').content.endsWith("/assets/img/og/notes-build-probe.png"));
    assert.notDeepEqual(readFileSync(image), before, "retitling must refresh image pixels as well as metadata");
    const probe = built().filter((line) => line.includes("build-probe") || line.includes("share card"));
    assert.deepEqual(probe, [], `a freshly built card must match its page\n${buildLog}`);
    const kept = join(root, "kept-card.png");
    const swapped = join(root, "previous-card.png");
    writeFileSync(kept, readFileSync(image));
    writeFileSync(swapped, before);
    const staleCard = () => {
      writeFileSync(image, readFileSync(swapped));
      return built();
    };
    const stale = staleCard();
    assert.ok(stale.some((line) => line.includes("notes/build-probe") && line.includes("picture no longer matches")),
      `a leftover picture must fail while the page stays: ${stale.join("\n")}`);
    assert.ok(existsSync(join(output, "index.html")), "a stale card must not remove the other pages");
    writeFileSync(image, readFileSync(kept));

    const withdrawnPage = join(output, "notes/withdrawn-probe/index.html");
    const withdrawnCard = join(output, "assets/img/og/notes-withdrawn-probe.png");
    assert.ok(existsSync(withdrawnPage), "the second note was published before removal");
    const published = readFileSync(image);
    const previousCard = readFileSync(withdrawnCard);
    const previousScript = checkScript(withdrawnPage);
    const scripts = join(output, "assets/js");
    const previousFiles = readdirSync(scripts).sort();
    writeFileSync(note, text("A title that must stay in the source"));
    appendFileSync(join(input, "assets/js/site.js"), '\nwindow.dispatchEvent(new Event("build-probe"));\n');
    for (const flag of ["--dryrun", "--to=json"]) {
      build(flag);
      assert.ok(readFileSync(image).equals(published), `${flag} must leave the published card's pixels alone`);
      assert.equal(metadata().querySelector('meta[property="og:image:alt"]').content, 'Note · 8 AUG 2026. A renamed note & "quoted" title.');
      assert.deepEqual(readdirSync(scripts).sort(), previousFiles, `${flag} must leave the script directory alone`);
      assert.equal(checkScript(withdrawnPage), previousScript);
    }
    for (const flag of ["--input=src/contact.njk", "--formats=njk", "--incremental=src/contact.njk"]) {
      build(flag);
      assert.ok(existsSync(withdrawnPage), `${flag} must leave previously built pages in place`);
      assert.ok(existsSync(withdrawnCard), `${flag} must leave previously built cards in place`);
      assert.deepEqual(readFileSync(withdrawnCard), previousCard);
      assert.equal(checkScript(withdrawnPage), previousScript);
      assert.notEqual(checkScript(join(output, "contact/index.html")), previousScript);
    }
    writeFileSync(note, text("A note returned to draft", true));
    unlinkSync(withdrawn);
    build();
    const obsoleteRoutes = ["build-probe", "withdrawn-probe"].filter((slug) => existsSync(join(output, "notes", slug)));
    assert.deepEqual(obsoleteRoutes, [], "a rebuild must remove previously published routes for drafted and deleted notes");
    assert.ok(!existsSync(image), "a note returned to draft must also lose its share card");
    assert.ok(!existsSync(withdrawnCard), "a deleted note must also lose its share card");
    assert.ok(existsSync(join(output, "notes/index.html")), "the Notes index must remain available");
    assert.equal(checkScript(join(output, "index.html")), checkScript(join(output, "contact/index.html")));
    assert.ok(!existsSync(join(output, previousScript)), "a complete build removes the script no page uses");
    assert.ok(!existsSync(join(output, `${previousScript}.map`)), "a complete build removes its source map");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
