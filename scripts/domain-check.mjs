#!/usr/bin/env node
// Live checks on the waseemilyas.uk domain itself, which no build of the site can see.
// Changes nothing; exits 1 listing every failure. Run after each release and daily
// (.github/workflows/domain.yml).
//
//   caa     the apex publishes CAA records that let exactly the CAs in ALLOWED_CAS issue
//           certificates for it and its subdomains, and no CA issue a wildcard. Without
//           them any publicly trusted CA may issue. Cloudflare adds its own CAs to any
//           CAA set while the zone's Universal SSL is on, so that stays off: no record in
//           the zone is proxied, so nothing uses Cloudflare's certificate.
//   cert    the apex and www serve a certificate from a CA the CAA allows, with at least
//           MIN_DAYS left. If GitHub Pages moved to another CA, the CAA would block its next
//           renewal; this fails weeks before visitors would see an expired certificate.
//   dnssec  Cloudflare's and Google's validating resolvers both mark the apex answer as
//           authenticated (AD), so a forged DNS answer cannot redirect the site.
//   https   plain http:// on the apex and www answers with a permanent redirect to https://.
//   https-rr  the apex publishes a DNSSEC-signed HTTPS record (RFC 9460) in service mode for
//           the apex itself, advertising only protocols GitHub Pages serves. GitHub Pages sends
//           no Strict-Transport-Security header, so without it a visit to http://waseemilyas.uk
//           goes out in plaintext and someone on the network can answer it instead of GitHub.
//           Browsers that read the record (Chromium, and Firefox with DNS over HTTPS, 21 Nov
//           2026) switch to https:// before sending anything and must not fall back. Address
//           hints are refused: they would go stale when GitHub changes its addresses.
//   ingest  the live home page routes browser errors through the shared capped tunnel. A
//           real error event from the site's origin must be accepted, and one from another
//           origin must be refused. The accepted probe is stored as "domain-check origin probe";
//           it is the check, not a visitor's error.
//   security-txt  /.well-known/security.txt follows RFC 9116 and does not expire within
//           MIN_DAYS. Each release renews it (scripts/security-txt.mjs).
//   pages   the domain cannot be taken over through GitHub Pages. GitHub's Pages API (read
//           with the workflow's token, `pages: read`) reports the site bound to the domain,
//           the domain verified on the owner's account, no verification lapsing and HTTPS
//           enforced. The owner's DNSSEC-signed _github-pages-challenge TXT record stays
//           published (GitHub: "keep the TXT record ... to make sure your custom domain
//           remains verified"). The apex points only at the addresses the owner's github.io name
//           resolves to (GitHub Pages' own, so none are written here), www is a
//           CNAME to the owner's github.io name, and the zone has no wildcard record, which
//           GitHub says is an immediate takeover risk even on a verified domain.
//
// The www name is a CNAME to GitHub, so GitHub's own CAA records govern it; its
// certificate is the apex's (one certificate covers both names).
//
// Usage: GITHUB_TOKEN=... node scripts/domain-check.mjs [--domain waseemilyas.uk] [--repo owner/name]
// (GH_TOKEN works too; the token needs only read access to the repository's Pages.)

import { randomUUID } from "node:crypto";
import { connect } from "node:tls";
import { parseArgs } from "node:util";

import { PATH as SECURITY_TXT, securityTxtProblems } from "./security-txt.mjs";

/** CAA issuer domain → the certificate issuer organisation it signs as. */
export const ALLOWED_CAS = { "letsencrypt.org": "Let's Encrypt" };
export const MIN_DAYS = 21;
/** An origin that no page can be served from (RFC 6761), for the refused-report probe. */
export const FOREIGN_ORIGIN = "https://origin-probe.invalid";
/** An ordinary browser. A crawler user agent is filtered before the origin rule and answers 200. */
export const PROBE_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** ALPN protocols GitHub Pages answers on 443 (no HTTP/3: it sends no Alt-Svc). */
export const SERVED_ALPN = ["h2", "http/1.1"];
/** The repository whose GitHub Pages site serves the domain. */
export const PAGES_REPO = "Waseemilyas/personal-portfolio";
const RESOLVERS = {
  cloudflare: "https://cloudflare-dns.com/dns-query",
  google: "https://dns.google/resolve",
};

/**
 * @typedef {{ flags: number, tag: string, value: string }} Caa
 * @typedef {{ resolver: string, ad: boolean, caa: string[], caaAd: boolean, https: string[], httpsAd: boolean }} DnsFacts
 * @typedef {{ priority: number, target: string, params: Map<string, string> }} HttpsRecord
 * @typedef {{ host: string, issuer: string, validTo: Date }} CertFacts
 * @typedef {{ url: string, status: number, location: string }} RedirectFacts
 * @typedef {{ page: string, tunnel: boolean, own?: number, foreign?: number }} IngestFacts
 * @typedef {{ url: string, status: number, text: string }} SecurityTxtFacts
 * @typedef {{ status: string | null, cname: string | null, protected_domain_state?: string | null, pending_domain_unverified_at?: string | null, https_enforced?: boolean }} PagesSite
 * @typedef {{ repo: string, api: number, site?: PagesSite, apex: string[], apexV6: string[], githubA: string[], githubAAAA: string[], www: string[], challenge: string[], challengeAd: boolean, wildcard: string[] }} PagesFacts
 * @typedef {{ domain: string, now: Date, dns: DnsFacts[], certs: CertFacts[], redirects: RedirectFacts[], ingest: IngestFacts, securityTxt: SecurityTxtFacts, pages: PagesFacts }} Facts
 */

/** Parses one CAA answer as resolvers print it: `0 issue "letsencrypt.org"`. */
export function parseCaa(/** @type {string} */ data) {
  const m = /^(\d+)\s+([A-Za-z0-9]+)\s+"(.*)"$/.exec(data.trim());
  if (!m) throw new Error(`unreadable CAA record: ${data}`);
  return { flags: Number(m[1]), tag: m[2].toLowerCase(), value: m[3] };
}

/** Parses one HTTPS record as resolvers print it: `1 . alpn=h2` or `1 . alpn="h2,http/1.1"`. */
export function parseHttps(/** @type {string} */ data) {
  const m = /^(\d+)\s+(\S+)((?:\s+[a-z0-9-]+(?:=(?:"[^"]*"|[^\s"]*))?)*)\s*$/.exec(data.trim());
  if (!m) throw new Error(`unreadable HTTPS record: ${data}`);
  /** @type {Map<string, string>} */
  const params = new Map();
  for (const [, key, value = ""] of m[3].matchAll(/([a-z0-9-]+)(?:=("[^"]*"|[^\s"]*))?/g)) params.set(key, value.replace(/^"|"$/g, ""));
  return { priority: Number(m[1]), target: m[2], params };
}

/** Every reason the apex's HTTPS records fail to send browsers straight to https://. */
function httpsRecordProblems(/** @type {string} */ domain, /** @type {string[]} */ data) {
  if (!data.length) return ["publishes no HTTPS record, so a visit to http:// goes out in plaintext before GitHub redirects it"];
  /** @type {HttpsRecord[]} */
  let records;
  try {
    records = data.map(parseHttps);
  } catch (error) {
    return [/** @type {Error} */ (error).message];
  }
  const problems = [];
  if (records.some((r) => r.priority === 0)) problems.push("has an alias-mode HTTPS record; publish a service-mode one (priority 1) for the apex itself");
  const self = [".", domain, `${domain}.`];
  for (const r of records.filter((x) => x.priority > 0)) {
    const at = `"${r.priority} ${r.target}"`;
    if (!self.includes(r.target)) problems.push(`HTTPS record ${at} sends browsers to ${r.target}; use "." so they connect to the apex as now`);
    const extra = [...r.params.keys()].filter((k) => k !== "alpn");
    if (extra.length) problems.push(`HTTPS record ${at} carries ${extra.join(", ")}; keep only alpn, since hints and ECH keys go stale when GitHub changes its servers`);
    const alpn = (r.params.get("alpn") ?? "").split(",").filter(Boolean);
    const unserved = alpn.filter((p) => !SERVED_ALPN.includes(p));
    if (unserved.length) problems.push(`HTTPS record ${at} advertises ${unserved.join(", ")}, which GitHub Pages does not serve`);
  }
  return problems;
}

/** The TXT name that proves the account `owner` controls `domain` for GitHub Pages. */
export const challengeName = (/** @type {string} */ owner, /** @type {string} */ domain) =>
  `_github-pages-challenge-${owner.toLowerCase()}.${domain}`;

const sameSet = (/** @type {string[]} */ a, /** @type {string[]} */ b) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** Every way another GitHub account could serve the domain, or the binding has drifted. */
function pagesProblems(/** @type {string} */ domain, /** @type {PagesFacts} */ pages) {
  const owner = pages.repo.split("/")[0];
  const problems = [];
  const { api, site } = pages;
  if (api === 0) {
    problems.push(`no GITHUB_TOKEN, so ${pages.repo}'s GitHub Pages settings could not be read; run it with a token that can read Pages`);
  } else if (api !== 200 || !site) {
    problems.push(`GitHub's Pages API answered ${api} for ${pages.repo}, so the site may no longer be published there and another account could claim ${domain}`);
  } else {
    if (site.cname !== domain) problems.push(`${pages.repo} serves ${site.cname ?? "no custom domain"}, not ${domain}`);
    if (site.protected_domain_state !== "verified") {
      problems.push(`${domain} is not verified on ${owner}'s GitHub account (state ${site.protected_domain_state ?? "none"}), so if the Pages link drops another account can serve the domain`);
    }
    if (site.pending_domain_unverified_at) problems.push(`GitHub will unverify ${domain} at ${site.pending_domain_unverified_at}; restore the challenge TXT record`);
    if (site.https_enforced !== true) problems.push(`${pages.repo} does not enforce HTTPS`);
    if (site.status === "errored") problems.push(`${pages.repo}'s last Pages build errored`);
  }
  const challenge = challengeName(owner, domain);
  if (pages.challenge.filter(Boolean).length !== 1) {
    problems.push(`${challenge} has ${pages.challenge.length} TXT records, not GitHub's one challenge value; GitHub keeps ${domain} verified only while it stays published`);
  } else if (!pages.challengeAd) {
    problems.push(`${challenge} answer is not DNSSEC-authenticated`);
  }
  const github = `${owner.toLowerCase()}.github.io`;
  if (!pages.githubA.length) {
    problems.push(`${github} resolves to no address, so GitHub Pages' addresses could not be compared`);
  } else if (!sameSet(pages.apex, pages.githubA)) {
    problems.push(`${domain} A records are ${pages.apex.join(", ") || "missing"}, not exactly ${github}'s ${pages.githubA.join(", ")}`);
  }
  if (pages.apexV6.length && !sameSet(pages.apexV6, pages.githubAAAA)) {
    problems.push(`${domain} AAAA records ${pages.apexV6.join(", ")} are not exactly ${github}'s ${pages.githubAAAA.join(", ") || "(none)"}`);
  }
  const www = `${github}.`;
  if (pages.www.length !== 1 || pages.www[0].toLowerCase() !== www) {
    problems.push(`www.${domain} is ${pages.www.length ? `a CNAME to ${pages.www.join(", ")}` : "not a CNAME"}, not to ${www}`);
  }
  if (pages.wildcard.length) {
    problems.push(`a name nobody published (${pages.wildcard.join(", ")}) resolves, so the zone has a wildcard record; GitHub warns that is an immediate takeover risk`);
  }
  return problems;
}

/** The CA named by an issue/issuewild value ("" when it forbids issuance). */
const caOf = (/** @type {string} */ value) => value.split(";")[0].trim().toLowerCase();

/** Every CAA rule broken at `at`; an unreadable or absent set ends the check there, as before. */
function caaProblems(/** @type {string} */ at, /** @type {boolean} */ caaAd, /** @type {string[]} */ caa) {
  const failures = [];
  if (!caa.length) {
    failures.push(`caa: ${at} publishes no CAA records, so any CA may issue certificates for it`);
    return failures;
  }
  if (!caaAd) failures.push(`dnssec: ${at} CAA answer is not DNSSEC-authenticated`);
  /** @type {Caa[]} */
  let records;
  try {
    records = caa.map(parseCaa);
  } catch (error) {
    failures.push(`caa: ${at} ${/** @type {Error} */ (error).message}`);
    return failures;
  }
  const allowed = Object.keys(ALLOWED_CAS);
  const issue = new Set(records.filter((r) => r.tag === "issue").map((r) => caOf(r.value)).filter(Boolean));
  const extra = [...issue].filter((ca) => !allowed.includes(ca));
  const missing = allowed.filter((ca) => !issue.has(ca));
  if (extra.length) failures.push(`caa: ${at} also lets ${extra.join(", ")} issue; allow only ${allowed.join(", ")}`);
  if (missing.length) failures.push(`caa: ${at} does not let ${missing.join(", ")} issue, so GitHub Pages cannot renew its certificate`);
  const wild = records.filter((r) => r.tag === "issuewild");
  if (!wild.length || wild.some((r) => caOf(r.value))) {
    failures.push(`caa: ${at} must forbid wildcard certificates with a single issuewild ";" record`);
  }
  const unknownCritical = records.filter((r) => r.flags & 128 && !["issue", "issuewild", "iodef"].includes(r.tag));
  if (unknownCritical.length) failures.push(`caa: ${at} has a critical ${unknownCritical[0].tag} record no CA may ignore`);
  return failures;
}

/** Every DNS rule broken by one resolver's answers for `domain`. */
function dnsProblems(/** @type {string} */ domain, /** @type {DnsFacts} */ { resolver, ad, caa, caaAd, https, httpsAd }) {
  const at = `${domain} (${resolver})`;
  const failures = [];
  if (!ad) failures.push(`dnssec: ${at} answer is not DNSSEC-authenticated`);
  for (const problem of httpsRecordProblems(domain, https)) failures.push(`https-rr: ${at} ${problem}`);
  if (https.length && !httpsAd) failures.push(`dnssec: ${at} HTTPS record answer is not DNSSEC-authenticated`);
  failures.push(...caaProblems(at, caaAd, caa));
  return failures;
}

/** Every way a served certificate breaks the CAA policy or is near expiry. */
function certProblems(/** @type {Date} */ now, /** @type {CertFacts[]} */ certs) {
  const issuers = Object.values(ALLOWED_CAS);
  const problems = [];
  for (const { host, issuer, validTo } of certs) {
    if (!issuers.includes(issuer)) {
      problems.push(`${host} certificate is from ${issuer || "an unnamed issuer"}, which the CAA does not allow; its renewal will fail until ALLOWED_CAS and the CAA records name that CA`);
    }
    const days = Math.floor((validTo.getTime() - now.getTime()) / 86_400_000);
    if (days < MIN_DAYS) problems.push(`${host} certificate expires in ${days} days (renewal is overdue; check CAA and GitHub Pages' certificate status)`);
  }
  return problems;
}

/** Every plain-http answer that is not a permanent redirect to https://. */
function redirectProblems(/** @type {RedirectFacts[]} */ redirects) {
  const problems = [];
  for (const { url, status, location } of redirects) {
    if (![301, 308].includes(status) || !location.startsWith("https://")) {
      problems.push(`${url} answered ${status}${location ? ` → ${location}` : ""}, not a permanent redirect to https://`);
    }
  }
  return problems;
}

/** Every way the live home page's error reports fail to route through the tunnel. */
function ingestProblems(/** @type {string} */ domain, /** @type {IngestFacts} */ { page, tunnel, own, foreign }) {
  if (!tunnel) return [`${page} does not route browser reports through the shared capped tunnel`];
  const problems = [];
  if (own !== 200) problems.push(`report tunnel answered ${own} to a report from https://${domain}, so the site's own error reports are refused`);
  if (foreign !== 403) problems.push(`report tunnel answered ${foreign} to a report from another website, so the origin restriction is not active`);
  return problems;
}

/** Every way the published security.txt is missing or breaks RFC 9116. */
function securityTxtFailures(/** @type {Date} */ now, /** @type {SecurityTxtFacts} */ { url, status, text }) {
  if (status !== 200) return [`${url} answered ${status}, so there is no published way to report a security problem`];
  return securityTxtProblems(text, { url, now, minDays: MIN_DAYS }).map((problem) => `${url} ${problem}`);
}

/** Every rule broken by the observed facts, as plain sentences. */
export function evaluate(/** @type {Facts} */ facts) {
  const failures = [];
  for (const entry of facts.dns) failures.push(...dnsProblems(facts.domain, entry));
  for (const problem of certProblems(facts.now, facts.certs)) failures.push(`cert: ${problem}`);
  for (const problem of redirectProblems(facts.redirects)) failures.push(`https: ${problem}`);
  for (const problem of ingestProblems(facts.domain, facts.ingest)) failures.push(`ingest: ${problem}`);
  for (const problem of securityTxtFailures(facts.now, facts.securityTxt)) failures.push(`security-txt: ${problem}`);
  for (const problem of pagesProblems(facts.domain, facts.pages)) failures.push(`pages: ${problem}`);
  return failures;
}

/** Whether the page's error loader routes reports through its shared tunnel. */
export function hasReportTunnel(/** @type {string} */ html) {
  return html.includes('tunnel:"https://report.automancer.uk/e/waseemilyas-portfolio"') &&
    html.includes('dsn:"https://00000000000000000000000000000000@report.automancer.uk/0"');
}

/** Retries a network read once, so one dropped packet does not fail a release. */
async function twice(/** @type {() => Promise<any>} */ read) {
  try {
    return await read();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return read();
  }
}

/** One DNS answer; `absentOk` also accepts NXDOMAIN, for a name that may not exist. */
async function dns(/** @type {string} */ resolver, /** @type {string} */ name, /** @type {string} */ type, absentOk = false) {
  const url = `${RESOLVERS[/** @type {keyof typeof RESOLVERS} */ (resolver)]}?name=${encodeURIComponent(name)}&type=${type}&do=1`;
  return twice(async () => {
    const res = await fetch(url, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`${resolver} answered ${res.status} for ${name} ${type}`);
    const body = await res.json();
    if (body.Status !== 0 && !(absentOk && body.Status === 3)) throw new Error(`${resolver} answered DNS status ${body.Status} for ${name} ${type}`);
    return body;
  });
}

/** @returns {Promise<CertFacts>} */
function certificate(/** @type {string} */ host) {
  return twice(() => new Promise((resolve, reject) => {
    const socket = connect({ host, port: 443, servername: host, timeout: 10_000 }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      if (!socket.authorized) return reject(new Error(`${host}: certificate not trusted (${socket.authorizationError})`));
      resolve({ host, issuer: String(cert.issuer?.O ?? ""), validTo: new Date(cert.valid_to) });
    });
    socket.on("timeout", () => socket.destroy(new Error(`${host}: TLS timeout`)));
    socket.on("error", reject);
  }));
}

/** @returns {Promise<RedirectFacts>} */
function redirect(/** @type {string} */ url) {
  return twice(async () => {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    return { url, status: res.status, location: res.headers.get("location") ?? "" };
  });
}

/**
 * The probe envelope: one error event as the site's error loader would send it, from an
 * ordinary browser. A crawler's user agent is filtered before the origin rule is applied.
 */
export function probeEnvelope(/** @type {string} */ domain, /** @type {Date} */ now = new Date()) {
  const eventId = randomUUID().replaceAll("-", "");
  const event = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: "javascript",
    level: "error",
    environment: "domain-check",
    message: { formatted: "domain-check origin probe" },
    request: { url: `https://${domain}/`, headers: { "User-Agent": PROBE_USER_AGENT } },
  };
  return `${JSON.stringify({ event_id: eventId, sent_at: now.toISOString() })}\n{"type":"event"}\n${JSON.stringify(event)}\n`;
}

/** Posts the probe event to the shared tunnel as a browser on `origin` would. */
function report(/** @type {string} */ tunnel, /** @type {string} */ domain, /** @type {string} */ origin) {
  return twice(async () => {
    const res = await fetch(tunnel, {
      method: "POST",
      headers: { origin, "user-agent": PROBE_USER_AGENT, "content-type": "text/plain;charset=UTF-8" },
      body: probeEnvelope(domain),
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel();
    if (res.status >= 500) throw new Error(`Sentry ingest answered ${res.status}`);
    return res.status;
  });
}

/** @returns {Promise<IngestFacts>} */
async function ingest(/** @type {string} */ domain) {
  const page = `https://${domain}/`;
  const html = await twice(async () => {
    const res = await fetch(page, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`${page} answered ${res.status}`);
    return res.text();
  });
  const tunnel = hasReportTunnel(html) ? "https://report.automancer.uk/e/waseemilyas-portfolio" : null;
  if (!tunnel) return { page, tunnel: false };
  const own = await report(tunnel, domain, `https://${domain}`);
  const foreign = await report(tunnel, domain, FOREIGN_ORIGIN);
  return { page, tunnel: true, own, foreign };
}

/** @returns {Promise<SecurityTxtFacts>} */
function securityTxt(/** @type {string} */ domain) {
  const url = `https://${domain}/${SECURITY_TXT}`;
  return twice(async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return { url, status: res.status, text: await res.text() };
  });
}

/** @type {(body: any, type: number) => string[]} The record data of `type` in a resolver answer. */
const answers = (body, type) =>
  (body.Answer ?? []).filter((/** @type {{ type: number }} */ r) => r.type === type).map((/** @type {{ data: string }} */ r) => r.data);

/** @returns {Promise<PagesFacts>} */
async function pages(/** @type {string} */ domain, /** @type {string} */ repo) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  /** @type {{ api: number, site?: PagesSite }} */
  const read = !token ? { api: 0 } : await twice(async () => {
    const res = await fetch(`https://api.github.com/repos/${repo}/pages`, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status >= 500) throw new Error(`GitHub's Pages API answered ${res.status}`);
    return res.ok ? { api: res.status, site: await res.json() } : (await res.body?.cancel(), { api: res.status });
  });
  const owner = repo.split("/")[0];
  // Cloudflare answers a name that does not exist with NOERROR and no records (compact denial).
  const unpublished = `pages-probe-${randomUUID().slice(0, 8)}.${domain}`;
  const github = `${owner.toLowerCase()}.github.io`;
  const [a, aaaa, githubA, githubAAAA, www, challenge, wildcard] = await Promise.all([
    dns("cloudflare", domain, "A"),
    dns("cloudflare", domain, "AAAA"),
    dns("cloudflare", github, "A"),
    dns("cloudflare", github, "AAAA"),
    dns("cloudflare", `www.${domain}`, "CNAME"),
    dns("cloudflare", challengeName(owner, domain), "TXT", true),
    dns("cloudflare", unpublished, "A", true),
  ]);
  return {
    repo,
    ...read,
    apex: answers(a, 1),
    apexV6: answers(aaaa, 28),
    githubA: answers(githubA, 1),
    githubAAAA: answers(githubAAAA, 28),
    www: answers(www, 5),
    challenge: answers(challenge, 16).map((t) => t.replace(/^"|"$/g, "")),
    challengeAd: challenge.AD === true,
    wildcard: [...answers(wildcard, 1), ...answers(wildcard, 5)],
  };
}

/** Reads the live facts for `domain`, served by the GitHub Pages site of `repo`. */
export async function gather(/** @type {string} */ domain, /** @type {string} */ repo = PAGES_REPO) {
  const dnsFacts = await Promise.all(Object.keys(RESOLVERS).map(async (resolver) => {
    const [a, caa, https] = await Promise.all([dns(resolver, domain, "A"), dns(resolver, domain, "CAA"), dns(resolver, domain, "HTTPS")]);
    return { resolver, ad: a.AD === true, caaAd: caa.AD === true, caa: answers(caa, 257), httpsAd: https.AD === true, https: answers(https, 65) };
  }));
  const hosts = [domain, `www.${domain}`];
  return {
    domain,
    now: new Date(),
    dns: dnsFacts,
    certs: await Promise.all(hosts.map(certificate)),
    redirects: await Promise.all(hosts.map((host) => redirect(`http://${host}/`))),
    ingest: await ingest(domain),
    securityTxt: await securityTxt(domain),
    pages: await pages(domain, repo),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { domain: { type: "string", default: "waseemilyas.uk" }, repo: { type: "string", default: PAGES_REPO } } });
  const facts = await gather(String(values.domain), String(values.repo));
  const failures = evaluate(facts);
  for (const { resolver, caa, https } of facts.dns) {
    console.log(`[domain] ${resolver} CAA: ${caa.join(" | ") || "none"}; HTTPS: ${https.join(" | ") || "none"}`);
  }
  for (const { host, issuer, validTo } of facts.certs) console.log(`[domain] ${host}: ${issuer}, valid to ${validTo.toISOString().slice(0, 10)}`);
  const { own, foreign } = facts.ingest;
  if (facts.ingest.tunnel) {
    console.log(`[domain] report tunnel: own origin ${own}, another website ${foreign}`);
  }
  const site = facts.pages.site;
  console.log(`[domain] GitHub Pages: API ${facts.pages.api}, domain ${site?.cname ?? "none"} ${site?.protected_domain_state ?? "unverified"}, challenge TXT records ${facts.pages.challenge.length}, www → ${facts.pages.www.join(", ") || "none"}`);
  if (failures.length) {
    for (const failure of failures) console.error(`✗ ${failure}`);
    process.exit(1);
  }
  console.log(`[domain] ${values.domain}: CAA, certificates, DNSSEC, HTTPS redirects and record, error-report origins, security.txt and GitHub Pages binding all pass`);
}
