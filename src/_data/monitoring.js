// Browser error reporting to Sentry, served entirely from this site.
//
// The Sentry SDK is a pinned copy in vendor/, published as /assets/js/<file>, and
// the page downloads it only after an error. Nothing third-party loads on a normal
// visit, and no Sentry dashboard setting can change the code visitors run (the
// remote loader script could switch on session replay or tracing). Error reports
// still go to Sentry's ingest origin, which the Content Security Policy allows.
//
// To update the SDK: download https://browser.sentry-cdn.com/<version>/bundle.min.js
// into vendor/sentry-<version>.min.js unchanged, and set SDK_FILE and SDK_SHA384
// (openssl dgst -sha384 -binary <file> | base64). The build refuses a copy whose
// bytes do not match the pinned hash.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const SDK_FILE = "sentry-11.15.0.min.js";
/** SHA-384 of the unmodified Sentry CDN bundle (errors only, no tracing or replay). */
const SDK_SHA384 = "SzpENTjXtQl/KFJppXwxLjfM8evCxeloFISBU8TIBU8gxYBPhhfDcXcj9P+wL541";

const sdkBytes = readFileSync(new URL(`../../vendor/${SDK_FILE}`, import.meta.url));
const actual = createHash("sha384").update(sdkBytes).digest("base64");
if (actual !== SDK_SHA384) {
  throw new Error(`vendor/${SDK_FILE} does not match its pinned SHA-384; restore the unmodified Sentry bundle`);
}

// The public key is deliberately a placeholder. The shared report tunnel owns the
// real project key and enforces its per-network, per-app and estate caps.
let dsn = "https://00000000000000000000000000000000@report.automancer.uk/0";
let tunnel = "https://report.automancer.uk/e/waseemilyas-portfolio";

// Development only: `pnpm run dev:sentry` (sentry local run) sets SENTRY_SPOTLIGHT to
// its local receiver. Reports then go there and nowhere else. The pinned SDK bundle
// has no spotlightBrowserIntegration, so the receiver URL becomes the tunnel, as
// Sentry documents for Workers. Unset (every real build), nothing here changes.
const spotlight = process.env.SENTRY_SPOTLIGHT;
if (spotlight) {
  const receiver = URL.parse(spotlight);
  const loopback = receiver && /^https?:$/.test(receiver.protocol) &&
    (receiver.hostname === "localhost" || receiver.hostname === "[::1]" || receiver.hostname.startsWith("127."));
  if (!receiver || !loopback) {
    throw new Error("SENTRY_SPOTLIGHT must be the URL of a receiver on this machine (run pnpm run dev:sentry)");
  }
  dsn = "https://local@localhost/0";
  tunnel = receiver.href;
}

let sentrySdkUrl = "";
let sentrySdkIntegrity = "";
let sentryDsnJson = "";
/** Origins the page needs for Sentry, listed in the Content Security Policy. */
const dsnUrl = new URL(dsn);
sentrySdkUrl = `/assets/js/${SDK_FILE}`;
sentrySdkIntegrity = `sha384-${SDK_SHA384}`;
sentryDsnJson = JSON.stringify(dsnUrl.href);
const cspConnectOrigins = [new URL(tunnel).origin];

// Default export only: Eleventy exposes a data file with named exports as its module namespace.
export default { sdkFile: SDK_FILE, sentrySdkUrl, sentrySdkIntegrity, sentryDsnJson, sentryTunnel: tunnel, cspConnectOrigins };
