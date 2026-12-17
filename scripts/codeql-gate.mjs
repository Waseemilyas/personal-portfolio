#!/usr/bin/env node
// Pass or fail the pull request on CodeQL's results (.github/workflows/ci.yml, "code scanning").
//
// The CodeQL action writes one SARIF file per language and uploads nothing here, so
// this script is the verdict. It fails when CodeQL reports any finding, when a file
// could not be read (a file CodeQL cannot parse is a file it cannot check), or when a
// named language scanned no files at all, so a broken configuration cannot pass as a
// clean result. On GitHub Actions each problem is also written as an annotation on
// the pull request's diff. Nothing merges on a reviewer's say-so, so a finding cannot be
// suppressed or dismissed: change the code until CodeQL no longer reports it. The one
// exception is CodeQL's unpinned-tag finding for Automancer's own estate-checks (and its
// tier and disk-ready actions) at exactly @v1, which every repository follows by that tag
// (t39853 (Waseem, 17 Dec 2026): estate-checks follows v1 everywhere). Any other tag,
// including another estate-checks tag, still fails.
//
// Usage: node scripts/codeql-gate.mjs <sarif directory> <extractor>...
//   extractor: the prefix CodeQL gives the language's diagnostics, such as js or actions.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * @typedef {{ artifactLocation?: { uri?: string }, region?: { startLine?: number } }} PhysicalLocation
 * @typedef {{ physicalLocation?: PhysicalLocation }} Location
 * @typedef {{ descriptor?: { id?: string }, message?: { text?: string }, locations?: Location[] }} Notification
 * @typedef {{ ruleId?: string, message?: { text?: string }, locations?: Location[] }} Result
 * @typedef {{ results?: Result[], invocations?: { toolExecutionNotifications?: Notification[] }[] }} Run
 * @typedef {{ runs?: Run[] }} Sarif
 * @typedef {{ file: string, line?: number, title: string, text: string }} Problem
 */

/** CodeQL's message for an estate-checks step at @v1, the one unpinned tag allowed (t39853). */
const ESTATE_V1 = /uses '(?:Automancer-Ltd\/estate-checks(?:\/tier|\/disk-ready)?)' with ref 'v1',/;

/** @param {Result} result */
export const allowed = (result) => result.ruleId === "actions/unpinned-tag" && ESTATE_V1.test(result.message?.text ?? "");

/** @param {Location[] | undefined} locations */
function where(locations) {
  const at = locations?.[0]?.physicalLocation;
  return { file: at?.artifactLocation?.uri ?? "(no file)", line: at?.region?.startLine };
}

/**
 * Every problem in a set of SARIF logs, and how many files each extractor read.
 * @param {Sarif[]} logs
 * @param {string[]} extractors
 */
export function verdict(logs, extractors) {
  /** @type {Problem[]} */
  const problems = [];
  /** @type {Map<string, number>} */
  const scanned = new Map(extractors.map((name) => [name, 0]));
  for (const run of logs.flatMap((log) => log.runs ?? [])) {
    for (const result of run.results ?? []) {
      if (allowed(result)) continue;
      problems.push({ ...where(result.locations), title: `CodeQL ${result.ruleId ?? "finding"}`, text: result.message?.text ?? "" });
    }
    for (const note of (run.invocations ?? []).flatMap((i) => i.toolExecutionNotifications ?? [])) {
      const [extractor, kind, id] = (note.descriptor?.id ?? "").split("/");
      if (kind !== "diagnostics" || !extractor) continue;
      if (id === "successfully-extracted-files") scanned.set(extractor, (scanned.get(extractor) ?? 0) + 1);
      if (id === "extraction-errors") {
        problems.push({ ...where(note.locations), title: "CodeQL could not read this file", text: note.message?.text ?? "" });
      }
    }
  }
  for (const name of extractors) {
    if (!scanned.get(name)) problems.push({ file: "(configuration)", title: `CodeQL scanned no ${name} files`, text: "check the languages in the code scanning job" });
  }
  return { problems, scanned };
}

/** A GitHub Actions annotation; workflow commands need %, CR and LF escaped. */
export const annotation = (/** @type {Problem} */ p) => {
  const esc = (/** @type {string} */ s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const props = [`file=${esc(p.file).replace(/,/g, "%2C").replace(/:/g, "%3A")}`, ...(p.line ? [`line=${p.line}`] : []), `title=${esc(p.title).replace(/,/g, "%2C").replace(/:/g, "%3A")}`];
  return `::error ${props.join(",")}::${esc(p.text)}`;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [dir, ...extractors] = process.argv.slice(2);
  if (!dir || !extractors.length) throw new Error("usage: node scripts/codeql-gate.mjs <sarif directory> <extractor>...");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sarif"));
  /** @type {Sarif[]} */
  const logs = files.map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
  const { problems, scanned } = verdict(logs, extractors);
  const counts = [...scanned].map(([name, n]) => `${name} ${n}`).join(", ");
  for (const p of problems) {
    console.log(process.env.GITHUB_ACTIONS ? annotation(p) : `${p.file}${p.line ? `:${p.line}` : ""}  ${p.title}: ${p.text}`);
  }
  console.log(`CodeQL: ${files.length} result files, files scanned (${counts}), ${problems.length} problem(s).`);
  if (problems.length) process.exit(1);
}
