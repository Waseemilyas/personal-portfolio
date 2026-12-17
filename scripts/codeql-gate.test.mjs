// The code scanning job passes only on this script's word (scripts/codeql-gate.mjs). A
// gate that misread CodeQL's output would let a security finding merge unseen; fail here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { annotation, verdict } from "./codeql-gate.mjs";

const extracted = (/** @type {string} */ id, /** @type {string} */ uri) =>
  ({ descriptor: { id }, locations: [{ physicalLocation: { artifactLocation: { uri } } }] });
const clean = {
  runs: [{
    results: [],
    invocations: [{ toolExecutionNotifications: [
      extracted("js/diagnostics/successfully-extracted-files", "src/assets/js/site.js"),
      extracted("actions/diagnostics/successfully-extracted-files", ".github/workflows/ci.yml"),
      extracted("js/baseline/expected-extracted-files", "src/assets/js/site.js"),
    ] }],
  }],
};
const finding = {
  ruleId: "js/xss",
  message: { text: "Cross-site scripting" },
  locations: [{ physicalLocation: { artifactLocation: { uri: "src/assets/js/site.js" }, region: { startLine: 7 } } }],
};

test("estate-checks at exactly v1 is the one unpinned tag allowed (t39853)", () => {
  const unpinned = (/** @type {string} */ action, /** @type {string} */ ref) => ({
    ruleId: "actions/unpinned-tag",
    message: { text: `Unpinned 3rd party Action 'CI' step [Uses Step](1) uses '${action}' with ref '${ref}', not a pinned commit hash` },
    locations: finding.locations,
  });
  const scan = (/** @type {object[]} */ results) => verdict([{ runs: [{ ...clean.runs[0], results }] }], ["js", "actions"]).problems.length;
  assert.equal(scan([
    unpinned("Automancer-Ltd/estate-checks", "v1"),
    unpinned("Automancer-Ltd/estate-checks/tier", "v1"),
    unpinned("Automancer-Ltd/estate-checks/disk-ready", "v1"),
  ]), 0);
  assert.equal(scan([unpinned("Automancer-Ltd/estate-checks", "v2")]), 1);
  assert.equal(scan([unpinned("Automancer-Ltd/estate-checks-fork", "v1")]), 1);
  assert.equal(scan([unpinned("someone/action", "v1")]), 1);
});

test("a clean scan of every named language passes", () => {
  const { problems, scanned } = verdict([clean], ["js", "actions"]);
  assert.deepEqual(problems, []);
  assert.deepEqual([...scanned], [["js", 1], ["actions", 1]]);
});

test("any finding, unreadable file or language with nothing scanned fails", () => {
  const withFinding = { runs: [{ ...clean.runs[0], results: [finding] }] };
  assert.deepEqual(verdict([withFinding], ["js", "actions"]).problems,
    [{ file: "src/assets/js/site.js", line: 7, title: "CodeQL js/xss", text: "Cross-site scripting" }]);

  const unreadable = { runs: [{ invocations: [{ toolExecutionNotifications: [
    ...clean.runs[0].invocations[0].toolExecutionNotifications,
    { ...extracted("js/diagnostics/extraction-errors", "src/404.njk"), message: { text: "Unexpected token" } },
  ] }] }] };
  assert.equal(verdict([unreadable], ["js", "actions"]).problems[0]?.title, "CodeQL could not read this file");

  assert.equal(verdict([clean], ["js", "actions", "python"]).problems[0]?.title, "CodeQL scanned no python files");
  assert.equal(verdict([], ["js"]).problems.length, 1, "no result files at all is not a pass");
});

test("a finding marked as suppressed in the SARIF still fails", () => {
  const suppressed = { runs: [{ ...clean.runs[0], results: [{ ...finding, suppressions: [{ kind: "inSource" }] }] }] };
  assert.equal(verdict([suppressed], ["js", "actions"]).problems.length, 1);
});

test("annotations escape the characters GitHub's workflow commands reserve", () => {
  assert.equal(annotation({ file: "a,b:c.js", line: 3, title: "CodeQL js/x", text: "50% of\nlines" }),
    "::error file=a%2Cb%3Ac.js,line=3,title=CodeQL js/x::50%25 of%0Alines");
});
