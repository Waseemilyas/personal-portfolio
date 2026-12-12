// The domain check is the only thing that notices a weakened CAA policy or a certificate
// renewal it blocks, so each rule gets one red case against the known-good live state.
import test from "node:test";
import assert from "node:assert/strict";

import { PROBE_USER_AGENT, challengeName, evaluate, hasReportTunnel, parseCaa, parseHttps, probeEnvelope } from "./domain-check.mjs";
import { expiresFor } from "./security-txt.mjs";

const now = new Date("2026-11-20T00:00:00Z");
const STRICT = ['0 issue "letsencrypt.org"', '0 issuewild ";"'];
const HTTPS_RR = ["1 . alpn=h2"];
const TXT_URL = "https://example.test/.well-known/security.txt";
const securityTxt = (expires = expiresFor(now), extra = "") => ({
  url: TXT_URL,
  status: 200,
  text: `# x\nContact: mailto:a@example.test\nExpires: ${expires}\nCanonical: ${TXT_URL}\n${extra}`,
});
// Documentation addresses (RFC 5737, RFC 3849) stand in for what owner.github.io resolves to.
const GITHUB_A = ["192.0.2.1", "192.0.2.2"];
const GITHUB_AAAA = ["2001:db8::1", "2001:db8::2"];
/** @type {import("./domain-check.mjs").PagesFacts} */
const PAGES = {
  repo: "Owner/site",
  api: 200,
  site: { status: "built", cname: "example.test", protected_domain_state: "verified", pending_domain_unverified_at: null, https_enforced: true },
  apex: [...GITHUB_A].reverse(),
  apexV6: [],
  githubA: GITHUB_A,
  githubAAAA: GITHUB_AAAA,
  www: ["owner.github.io."],
  challenge: ["0123abcd"],
  challengeAd: true,
  wildcard: [],
};
/** @param {Partial<import("./domain-check.mjs").Facts>} change */
const facts = (change = {}) => ({
  domain: "example.test",
  now,
  dns: [{ resolver: "r", ad: true, caaAd: true, caa: STRICT, httpsAd: true, https: HTTPS_RR }],
  certs: [{ host: "example.test", issuer: "Let's Encrypt", validTo: new Date("2027-01-20T00:00:00Z") }],
  redirects: [{ url: "http://example.test/", status: 301, location: "https://example.test/" }],
  ingest: { page: "https://example.test/", tunnel: true, own: 200, foreign: 403 },
  securityTxt: securityTxt(),
  pages: PAGES,
  ...change,
});
const dnsWith = (/** @type {Partial<import("./domain-check.mjs").DnsFacts>} */ change) =>
  facts({ dns: [{ resolver: "r", ad: true, caaAd: true, caa: STRICT, httpsAd: true, https: HTTPS_RR, ...change }] });
const fails = (/** @type {import("./domain-check.mjs").Facts} */ f, /** @type {RegExp} */ pattern) => {
  const failures = evaluate(f);
  assert.ok(failures.some((x) => pattern.test(x)), `expected ${pattern} in ${JSON.stringify(failures)}`);
};

test("the live policy passes", () => assert.deepEqual(evaluate(facts()), []));

test("parses resolver CAA text, parameters included", () => {
  assert.deepEqual(parseCaa('128 issue "letsencrypt.org; validationmethods=http-01"'),
    { flags: 128, tag: "issue", value: "letsencrypt.org; validationmethods=http-01" });
});

test("CAA rules", () => {
  fails(dnsWith({ caa: [] }), /no CAA records, so any CA/);
  // What Cloudflare publishes while Universal SSL is on.
  fails(dnsWith({ caa: [...STRICT, '0 issue "pki.goog; cansignhttpexchanges=yes"', '0 issue "ssl.com"'] }),
    /also lets pki\.goog, ssl\.com issue/);
  fails(dnsWith({ caa: ['0 issue "digicert.com"', '0 issuewild ";"'] }), /does not let letsencrypt\.org issue/);
  fails(dnsWith({ caa: ['0 issue "letsencrypt.org"'] }), /forbid wildcard/);
  fails(dnsWith({ caa: [...STRICT, '0 issuewild "letsencrypt.org"'] }), /forbid wildcard/);
  fails(dnsWith({ caa: [...STRICT, '128 tbs "x"'] }), /critical tbs/);
  fails(dnsWith({ caa: ["garbage"] }), /unreadable CAA/);
});

test("parses resolver HTTPS record text, quoted or not", () => {
  const r = parseHttps('1 . alpn="h2,http/1.1" ipv4hint=185.199.108.153');
  assert.equal(r.priority, 1);
  assert.equal(r.target, ".");
  assert.equal(r.params.get("alpn"), "h2,http/1.1");
  assert.equal(r.params.get("ipv4hint"), "185.199.108.153");
  assert.equal(parseHttps("1 . alpn=h2").params.get("alpn"), "h2");
});

test("HTTPS record rules", () => {
  // Without it, Chromium and Firefox send the first request for http:// in plaintext.
  fails(dnsWith({ https: [] }), /no HTTPS record, so a visit to http:\/\/ goes out in plaintext/);
  fails(dnsWith({ httpsAd: false }), /HTTPS record answer is not DNSSEC-authenticated/);
  fails(dnsWith({ https: ["0 waseemilyas.github.io."] }), /alias-mode/);
  fails(dnsWith({ https: ["1 elsewhere.example. alpn=h2"] }), /sends browsers to elsewhere\.example\./);
  fails(dnsWith({ https: ["1 . alpn=h2 ipv4hint=185.199.108.153"] }), /carries ipv4hint; keep only alpn/);
  fails(dnsWith({ https: ['1 . alpn="h3,h2"'] }), /advertises h3, which GitHub Pages does not serve/);
  fails(dnsWith({ https: ["one . alpn=h2"] }), /unreadable HTTPS record/);
  assert.deepEqual(evaluate(dnsWith({ https: ['1 example.test. alpn="h2,http/1.1"'] })), []);
});

test("DNSSEC, certificate and redirect rules", () => {
  fails(dnsWith({ ad: false }), /not DNSSEC-authenticated/);
  fails(dnsWith({ caaAd: false }), /CAA answer is not DNSSEC-authenticated/);
  fails(facts({ certs: [{ host: "example.test", issuer: "Sectigo Limited", validTo: new Date("2027-01-20") }] }),
    /from Sectigo Limited, which the CAA does not allow/);
  fails(facts({ certs: [{ host: "example.test", issuer: "Let's Encrypt", validTo: new Date("2026-12-01T00:00:00Z") }] }),
    /expires in 11 days/);
  fails(facts({ redirects: [{ url: "http://example.test/", status: 200, location: "" }] }), /answered 200, not a permanent/);
  fails(facts({ redirects: [{ url: "http://example.test/", status: 302, location: "https://example.test/" }] }), /answered 302/);
});

test("report tunnel origin rules", () => {
  const ingest = (/** @type {Partial<import("./domain-check.mjs").IngestFacts>} */ change) =>
    facts({ ingest: { page: "https://example.test/", tunnel: true, own: 200, foreign: 403, ...change } });
  fails(ingest({ foreign: 200 }), /report tunnel answered 200 to a report from another website/);
  assert.deepEqual(evaluate(ingest({ foreign: 403 })), []);
  fails(ingest({ own: 403 }), /report tunnel answered 403 to a report from https:\/\/example.test/);
  fails(ingest({ tunnel: false, own: undefined, foreign: undefined }), /does not route browser reports through the shared capped tunnel/);
});

test("recognizes the placeholder DSN and tunnel in the minified error loader", () => {
  assert.equal(hasReportTunnel('<script>Sentry.init({dsn:"https://00000000000000000000000000000000@report.automancer.uk/0",tunnel:"https://report.automancer.uk/e/waseemilyas-portfolio"})</script>'), true);
  assert.equal(hasReportTunnel('<script>fetch("https://example.test/")</script>'), false);
});

test("the ingest probe is an ordinary browser error, not a crawler", () => {
  // A crawler's user agent is filtered before the origin rule, so Sentry answers 200 to it
  // from another website and the check reports a leak that is not there. An empty client
  // report does the same. An ordinary error event is refused with 403.
  const [header, item, payload] = probeEnvelope("example.test").trimEnd().split("\n").map((l) => JSON.parse(l));
  assert.equal(item.type, "event");
  assert.equal(payload.event_id, header.event_id);
  assert.equal(payload.level, "error");
  assert.doesNotMatch(payload.request.headers["User-Agent"], /bot|crawler|spider/i);
  assert.equal(payload.request.headers["User-Agent"], PROBE_USER_AGENT);
});

test("security.txt rules", () => {
  fails(facts({ securityTxt: { url: TXT_URL, status: 404, text: "" } }), /answered 404, so there is no published way/);
  fails(facts({ securityTxt: securityTxt("2026-12-01T00:00:00Z") }), /Expires in 11 days; release the site/);
  fails(facts({ securityTxt: securityTxt("2028-01-01T00:00:00Z") }), /less than a year/);
  fails(facts({ securityTxt: { ...securityTxt(), text: securityTxt().text.replace(/Contact.*\n/, "") } }), /no Contact/);
  fails(facts({ securityTxt: securityTxt(undefined, "Expires: 2027-01-01T00:00:00Z\n") }), /exactly one Expires/);
});

test("GitHub Pages takeover rules", () => {
  const pages = (/** @type {Partial<import("./domain-check.mjs").PagesFacts>} */ change) => facts({ pages: { ...PAGES, ...change } });
  const site = (/** @type {Partial<import("./domain-check.mjs").PagesSite>} */ change) => pages({ site: { ...PAGES.site, status: "built", cname: "example.test", ...change } });
  assert.equal(challengeName("Owner", "example.test"), "_github-pages-challenge-owner.example.test");
  // Verification is what stops another GitHub account attaching the domain to its own site.
  fails(site({ protected_domain_state: null }), /example\.test is not verified on Owner's GitHub account/);
  fails(site({ protected_domain_state: "unverified" }), /not verified on Owner's GitHub account \(state unverified\)/);
  fails(site({ pending_domain_unverified_at: "2026-12-20T00:00:00Z" }), /will unverify example\.test at 2026-12-20/);
  fails(site({ cname: null }), /serves no custom domain, not example\.test/);
  fails(site({ https_enforced: false }), /does not enforce HTTPS/);
  fails(site({ status: "errored" }), /last Pages build errored/);
  assert.deepEqual(evaluate(site({ status: "building" })), []);
  fails(pages({ api: 404, site: undefined }), /Pages API answered 404/);
  fails(pages({ api: 0, site: undefined }), /no GITHUB_TOKEN/);
  fails(pages({ challenge: [] }), /_github-pages-challenge-owner\.example\.test has 0 TXT records/);
  fails(pages({ challenge: ["a", "b"] }), /has 2 TXT records/);
  fails(pages({ challengeAd: false }), /challenge-owner\.example\.test answer is not DNSSEC-authenticated/);
  // An extra address sends some visitors to a server GitHub does not run.
  fails(pages({ apex: [...GITHUB_A, "203.0.113.9"] }), /A records are .*203\.0\.113\.9, not exactly owner\.github\.io's/);
  fails(pages({ apex: [] }), /A records are missing/);
  fails(pages({ githubA: [] }), /owner\.github\.io resolves to no address/);
  fails(pages({ apexV6: ["2001:db8::9"] }), /AAAA records 2001:db8::9 are not exactly owner\.github\.io's/);
  assert.deepEqual(evaluate(pages({ apexV6: GITHUB_AAAA })), []);
  fails(pages({ www: ["someone-else.github.io."] }), /www\.example\.test is a CNAME to someone-else\.github\.io\., not to owner\.github\.io\./);
  fails(pages({ www: [] }), /www\.example\.test is not a CNAME/);
  assert.deepEqual(evaluate(pages({ www: ["Owner.github.io."] })), []);
  fails(pages({ wildcard: ["185.199.108.153"] }), /wildcard record/);
});
