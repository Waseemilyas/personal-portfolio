# Portfolio behaviour

Observed specification of the current public site; this does not change its copy or design.
Last verified: 2026-10-16 on Linux; the security policy, share cards and contact links on 2026-11-12; the mobile menu on 2026-11-20.

Visitors read the main pages, open anonymised case studies, browse published notes,
follow the Atom feed, inspect capabilities and find contact links. The source of
page membership is `src/`, navigation is `src/_data/site.json`, and page rendering
is owned by the shared layouts in `src/_includes/`. The feature map beside
[verify-portfolio](.agents/skills/verify-portfolio/SKILL.md) owns the executable journeys.

On Home, Selected work follows the introduction. “Read the work” jumps to its
heading and gives it focus, so the next Tab reaches the first case study even
with scripts disabled. Case-study cards have an inset focus outline.

Home also lists the three newest notes, between Lab and Get in touch, with each
note's date, reading time and summary, and an "All notes" link to the Notes index.
Drafts never appear, and the section is left out while no note is published.

On Work, each case-study row also shows the role, craft and outcome from that case's
datasheet, so the work can be compared before any of it is opened. A click or tap
anywhere on the row opens the case; the link's accessible name is the title. On a page
shorter than the window, the footer sits on the window's bottom edge.

On case studies below 861px, the datasheet sits between “On this page” and the
article text, with its labels and values side by side. Wider screens show it beside the narrative,
under the “On this page” list. With JavaScript, the list and datasheet follow
the article together from 861px wide and 400px high, using the height of the
window below the header. There the datasheet sets each label beside its value
once the column is wide enough, and with a mouse or trackpad the contents links
are 32px tall instead of 44px. Every row then fits beside the story in windows
from 1024 × 768 and 1280 × 720 up. The datasheet scrolls within the sidebar only
in shorter windows, or on a 1024 × 768 touch screen for the longest case study.
A section link near the end lands far enough down the screen to leave the
sidebar available for another jump.
The layout works without JavaScript. In print, the datasheet follows the article text.

GitHub Pages serves `/404.html` at whatever address was asked for. Below its hero,
the page lists every published page (main pages, case studies, notes) from the same
collections as the sitemap, so a visitor with no script can still find the page their
link meant; `scripts/not-found.test.mjs` holds the list equal to the sitemap.
An address that differs from a page only by letter case, trailing punctuation or
quotes, a trailing ellipsis, spaces, doubled slashes or an `.html`/`index.html` ending
opens that page at once (`location.replace`, keeping the query and fragment). A small
inline script at the top of the 404 page's `<head>` (`partials/not-found-redirect.njk`,
built from the same collections) does this from the first bytes of the response, so the
not-found page never paints and never fetches its fonts or script; a mangled link costs
one extra round trip and nothing else. It leaves the normalised address on
`<html data-asked>`. `setupNotFound` in `site.js` reads that address against the
page index and shows "OPENING" if the page has not yet been replaced. Otherwise it offers one
"CLOSEST" card above the actions: the most similar address (a typo, a link cut short,
or a page under the wrong section), else the deepest page the address sits under,
else a section named by its own name or a common other word (blog → Notes, projects →
Work, cv → About, email → Contact). A guess is only offered, never opened, and an
address close to nothing offers nothing. Nothing is sent anywhere.

The site remains static HTML/CSS with progressive JavaScript enhancement. It has
no sign-in, database, submission backend or local persistent user state. Contact
links hand off to the visitor's mail application; verifying them does not send mail.
Every email link is built with the `mailto` filter in `eleventy.config.js`, so it
opens with a subject: "Hello from waseemilyas.uk", or "About your note: <title>" and
"About your case study: <title>" at the end of a note or case study. That makes mail
from the site countable in the inbox with no tracking on the site; `site-check`'s
"contact" rule fails an email link without a subject. Home, Contact and every
note and case study show the email address. Beside it, `setupCopyEmail` shows a
"Copy address" button where the
browser can copy (a mail link does nothing for a visitor with no mail app set up). It
copies the address, reads "Copied ✓" for 2.5 seconds and announces the result in a
status line. If the write is refused, the button gives way to an open manual
copy control with visible instructions and a read-only address field. When the
button had focus, the field gets focus and selects the address. Without
JavaScript or clipboard access, the visitor can open the manual copy control
directly. Both controls show "Copy address" and have the same width, so the row
and the content below it stay put when the script swaps them.
Below the email on every note and case study, "Share this note" or "Share this case
study" shows the page's canonical address (`partials/share-link.njk`), never the
query or fragment the visitor arrived with. Where the browser has a share sheet,
`setupShareLink` shows "Share link", which opens it with the article's title and
that address; closing the sheet changes nothing, and a refused share opens the manual
copy. Where the browser can only copy, the button reads "Copy link", copies the address
and announces "Link copied." With no script or neither API, a "Copy link" disclosure
holds the address in a read-only field, as the email row does. Nothing is sent
anywhere and no outside service is involved. Notes end that section with a link to the
Atom feed, and the Notes index shows "Follow new notes by Atom feed" under its heading.
External links are destinations, not services this repository operates.

Supporting browsers prerender internal pages on link intent using native speculation
rules with `moderate` eagerness. The links to an article that a reader most often
opens next also qualify for an `eager` HTML prefetch: the case-study cards on Home
and Work, the notes on Notes, and the single Next note or Next case study link.
Current Chromium starts it when the link enters the viewport on phones or shortly
after hover on desktop, so the tap needs no network round trip. Older Chromium
can start it on arrival. On a phone this spends up to about 36 KB of HTML on a
listing page whose articles the reader does not open. Both rules are limited to
same-origin links ending in `/` and hashed by the Content Security Policy.
In Firefox, once the current page has loaded, `site.js` starts a low-priority
same-origin request when the pointer enters an article link or it receives
keyboard focus. On devices with a coarse pointer, the fallback waits until the
first article link that is at least half visible has stayed in view for 200 ms.
When that link leaves view, the next visible link can qualify. A single pause
can warm the first article in the HTTP cache without downloading every article
on the screen. The script skips this request in browsers with native speculation
rules and when the browser reports a preference for reduced data. All links still
navigate normally.

Every page carries the site stylesheet inline in its `<head>`, comments and spare
whitespace removed, so the first paint needs no second request and a returning
visitor never waits on a stylesheet revalidation. Each page inlines only the rules
it can use: a rule is left out only when every selector in it needs a class or id
that is not in the page and that no script adds. In production, 13 of the 14 pages
then fit in about 12 KB compressed, inside a new connection's first round trip.
`/assets/css/styles.css` is still published whole, so a page cached from before
inlining keeps its styles.

Home's seven sections below the hero, and the 404 page's index, use
`content-visibility: auto`: the browser skips their style, layout and paint until
they near the viewport, so the first paint lays out the first screen only. A
skipped section stays in the accessibility tree and find in page, and keeps its
real height once drawn. The reveal script reads which blocks start on screen from
an IntersectionObserver instead of measuring them, so it does not force the skipped
sections into layout. A visit that opens on an address with a `#fragment` draws
every section from the start, so the browser lands on the target exactly.

The skip link gives focus to the main landmark, including with scripts disabled.
The document leaves scroll space above focused controls and anchor targets for
the sticky header. After native keyboard focus scrolling, the script checks
whether a control in the main content or footer still sits under the header and
scrolls it to the padded top edge so its outline is visible. A section's reveal
yields while it contains focus.

The mobile drawer is a native popover: `#primary-nav` carries `popover` and the
header toggle `popovertarget`, so a phone visitor can open the menu from first paint,
before `site.js` has arrived, and with JavaScript disabled. The browser closes it on
Escape (focus returns to the toggle) or a tap outside. Closed, the drawer is
`visibility: hidden`, so its links leave the tab order and accessibility tree. On a
short landscape phone the open drawer scrolls. `setupNavigation` in
`src/assets/js/site.js` mirrors `aria-expanded`, closes the drawer when a link is
chosen, focus moves outside the menu and its toggle, or the window widens past the
breakpoint, and in a browser without popovers
removes the attribute and drives the drawer itself (`setDrawer`: open, expanded,
hidden and inert state). Its media query and the stylesheet's mobile query must
agree. At desktop width the links are a row in the bar; a menu opened on a phone
that is then turned wide with no script stays pinned in the row's place until a tap
elsewhere closes it.

The first time the drawer opens on a page, `setupNavigation` starts one low-priority
same-origin request for each menu page other than the current one, so the page the
reader then taps opens from the HTTP cache with no network round trip. Before this,
nothing fetched a menu page ahead of the tap on a phone: Chromium's `moderate`
prerender starts on touch, a round trip too late. A page already in the cache costs
nothing; the others are about 9 KB of compressed HTML each (Home about 17 KB), at
most about 72 KB when the menu opens on an article none of them was visited from. The request is skipped in browsers without a link prefetch hint
(WebKit, which was not shown to reuse it), when the browser reports a preference for
reduced data or Save-Data, and when the window is wider than the drawer breakpoint.

`src/index.njk` renders all capability descriptions from `src/_data/capabilities.json`
with related links resolved from published notes and case studies. Without
JavaScript all five descriptions and their links are available as a list.
`setupCapabilityMap` enhances the list with the interactive map and shows one
panel at a time. Pointer selection and keyboard focus activate a tab. Left/Right
and Home/End move between tabs, and Tab moves to the active panel and its link.
The map and the buttons both use the full capability titles and share the same
selection. Below 31rem of drawing space, the buttons replace the graph so each
target stays at least 44px tall.
With a system contrast theme active, the current header link and selected
capability are underlined, and work rows keep visible dividers. The capability
map and workflow diagrams use the system palette for their labels, shapes and
arrows. The selected map node has a heavier ring.
Main headings are visible from first paint. Supporting blocks in the first
screen enter with CSS alone (`data-cal` slots). `setupReveals` only defers
below-the-fold blocks while they are off-screen. Reduced motion animates nothing.
Entry motion plays only on arrival from outside the site: a click between pages
(same-origin referrer, `.onsite`) shows the first screen at once. In browsers with
cross-document view transitions, the header holds still between pages, the page
cross-fades, and an article title grows out of the card or next-article link that
opened it (`setupPageTransitions`); Back from an article returns it to its card
when that card is on screen.

On a narrow frame the chrome keeps its signposts: a selected-work card's "Read →"
is a full-width row in the signal colour (a phone has no hover to announce the
card as a link), and the footer navigation is two columns of full-width 44px
rows. Inline 44px links — the home contact line and the footer contact lines —
keep the text baseline with their extra height offset, so their lines do not
gap further apart than their neighbours. `scripts/phone-chrome.test.mjs` holds
that cascade; the browser walk owns the rendered proof.

A note opens with its summary, then its date and reading time ("2 min read", from the
Markdown word count at 230 words a minute) on one mono line. The notes index and each
Next note link show the same date and reading time. On the index the whole row opens
the note: the title link stretches over it, so its accessible name stays the title.

Case studies and notes with two or more body headings show an “On this page” list
under the introduction. Case studies list their datasheet first.
Below 861px the list opens from a native disclosure. With JavaScript, the control
stays below the site header as the reader scrolls through the article and names
the current section. The list opens over the article without moving the text.
It opens above the control when the links cannot fit below and there is more
room above. The list scrolls when needed. Choosing a section closes the list and
focuses its heading. Escape closes the list and returns keyboard focus to the
control. Without JavaScript the disclosure and fragment links still work in the
flow of the page.
From 861px the list is a column beside the text. JavaScript opens the native
disclosure so browsers expose its links to assistive technology. Without scripts
the reader can open it directly. On notes it stays in view while the note is
read. On case studies it sits above the datasheet. JavaScript
marks the current link with `aria-current="location"` as its heading approaches the
reading position. The fragment URL can be opened directly. Print keeps the
headings and omits the list.

Each case study and note ends with the contact controls, a "Next case study" or
"Next note" link, and a link back to the index. The next link points to the next
case by `order` or the next older note, wrapping to the first. It works without
JavaScript and never links a draft.

Browser Print / Save as PDF gives notes and case studies a reading edition on the
visitor's chosen paper size. Navigation and next-article cards are omitted; the
complete narrative, original vector diagrams and case datasheet remain. Deferred
reveals are visible without scrolling, and entry animations stop. The datasheet
follows the narrative in compact key/value rows. The edition ends with the author,
email address and canonical page URL, rendered from site data. This source line is
hidden on screen and printing requires no JavaScript.

`src/notes/posts/posts.11tydata.js` suppresses a draft's page permalink and excludes
it from collections. The notes collection also filters drafts in
`eleventy.config.js`. Notes listing, feed and sitemap consume those collections.
Publishing decisions belong to note front matter. After a successful full build
or preview rebuild, Eleventy’s rendered page list determines which HTML files
remain in `_site/`. This removes obsolete HTML and empty route directories from
reused output when a page is drafted, deleted or moved.

Repository and rendered-output privacy scanning (`scripts/content-guard.mjs` across
tracked repository text files, and `scripts/site-check.mjs` across built `_site/`
text files) blocks internal filesystem paths, IPv4/IPv6 addresses, private domains,
unqualified internal host URLs, commercial figures, non-allowlisted emails and
credentials, while narrowing the grandfathered `timeline.json` carve-out to its
single approved sentence. Automated scanning cannot decide whether apparently
anonymised copy identifies a client; `AGENTS.md` owns that judgement.
With the repository's Git hooks installed, the pre-push hook applies the same
privacy rules to changed text in every commit the destination has yet to see.
A later deletion cannot make an earlier version safe to push. The privacy
checks report a rule and location without copying the matched text.
The rendered checker also owns headings, metadata, links, feed/sitemap structure and
parity, draft absence and revision bytes. OG checks inspect image headers, not
pixel decoding. GitHub Pages serves the artifact built by the main workflow and
its post-deploy verifier compares the live revision body exactly.

The packages the Pages build job runs before it uploads the site are held by hashes
in the repository: actions by commit SHA, npm packages by the lockfile's integrity
values, Chrome for Testing by SHA-256, and Pillow by `scripts/requirements.txt`, which
lists the SHA-256 of every file of the pinned release. pip runs with
`--require-hashes --only-binary=:all:`, so a file swapped or added on PyPI is refused
and the build stops instead of publishing. Node, Python and pnpm themselves come from
the pinned `setup-node`, `setup-python` and `pnpm/action-setup` actions.

Every page carries a Content Security Policy as the first element after
`<meta charset>`, written at build time by `scripts/csp.mjs` (GitHub Pages cannot
send headers). It authorises scripts and styles by hash. The site's JavaScript and
the optional Sentry SDK carry subresource integrity values that must match both the
policy and the served bytes. The site script URL includes its digest so a new page
fetches the right version. The stylesheet is inlined and hashed. Workers are blocked.
The only outside origin is Sentry's ingest, in `connect-src`, when the production
build has a DSN. Browsers that predate Content Security Policy support for external
integrity hashes can still read the static pages and follow ordinary links.
It has no `'unsafe-inline'`, `'unsafe-eval'` or wildcard, and blocks forms, `<base>`
and plugins. It enforces Trusted Types: no script may pass a plain string to an HTML
or script sink (`innerHTML`, `insertAdjacentHTML`, `document.write`, a script's `src`
or text, `srcdoc`), and only the policies the page's own inline scripts create are
allowed (`trusted-types 'none'` when there are none). The production error loader
creates the one policy, `sdk-loader`, which accepts only the pinned SDK URL. Pages use
`strict-origin` so same-site requests carry only the origin as their referrer.
This keeps internal arrivals recognisable without repeating the previous path
or query, even on the 404 page. External web links use `rel="noreferrer"` so
their destinations receive no referrer. The meta form cannot set `frame-ancestors`, HSTS or `X-Content-Type-Options`;
those need response headers.

The domain allows only Let's Encrypt, the certificate authority GitHub Pages uses, to
issue certificates for `waseemilyas.uk` and its subdomains, and no authority to issue a
wildcard: the apex publishes CAA `0 issue "letsencrypt.org"` and `0 issuewild ";"`
in its Cloudflare zone. Cloudflare's Universal SSL stays off, because while it is on
Cloudflare adds its own five authorities, wildcards included, to any CAA set; no record
in the zone is proxied, so nothing used its certificate. `www` is a CNAME to GitHub,
whose own CAA records govern it. The zone is DNSSEC-signed. `scripts/domain-check.mjs`
(`.github/workflows/domain.yml`, after every release and daily) fails if the CAA set
changes, if the served certificate comes from an authority it does not allow or has
fewer than 21 days left (the sign of a blocked renewal), if DNSSEC stops validating at
Cloudflare's or Google's resolver, if `http://` stops redirecting permanently to `https://`,
or if the HTTPS record below goes missing, unsigned or changes shape.

GitHub Pages sends no HSTS header, so the apex publishes a DNSSEC-signed HTTPS record
(RFC 9460) instead: `waseemilyas.uk HTTPS 1 . alpn="h2"`. A browser that reads it switches
`http://waseemilyas.uk/...` to `https://` before sending anything, and must not fall back
to plaintext, so nobody on the network can answer the first request in GitHub's place.
Measured on 21 Nov 2026: Chromium 159 (with the system resolver) and Firefox 159 with DNS over
HTTPS now upgrade internally (Chromium marks it `Non-Authoritative-Reason: DNS`); before the
record both sent the first request in plaintext and relied on GitHub's 301. Firefox on Linux
with the system resolver ignores the record and still gets the 301. The record carries no
address hints or ECH keys, which would go stale when GitHub changes its servers, and no
`h3`, which Pages does not serve. `www` is a CNAME, which cannot carry its own HTTPS
record, so `http://www.waseemilyas.uk/` still answers with GitHub's plaintext 301 to the apex.

The domain is verified for GitHub Pages on the owner's GitHub account (since 12 Dec 2026),
so no other GitHub account can attach `waseemilyas.uk`, `www` or any subdomain to its own
Pages site, even if this repository's Pages link drops. The proof is a DNSSEC-signed TXT
record at `_github-pages-challenge-waseemilyas.waseemilyas.uk`, which must stay published.
The domain check fails if GitHub's Pages API (read with the workflow token, `pages: read`)
stops showing the site bound to the domain, verified, with no verification lapsing and
HTTPS enforced; if the challenge record goes missing or unsigned; if the apex's A
(or, once published, AAAA) records differ from what `waseemilyas.github.io` resolves to; if
`www` stops being a CNAME to `waseemilyas.github.io.`; or if a name nobody published
resolves, which means a wildcard record, a takeover risk even on a verified domain.

Browser errors go to Sentry, and a normal visit makes no request for it. The first
error or blocked resource on a page downloads the pinned Sentry SDK
(`vendor/sentry-<version>.min.js`, served as `/assets/js/`, checked by SHA-384 at
build and by the browser's integrity check). Error reports retain the release,
canonical page (including `/404.html` for missing pages), standard error category,
and line and column numbers in the page or its versioned site script. Each minified
script publishes a matching source map that resolves those positions to the source. Exception messages, custom
error names and stack labels are removed in the browser, including for linked
causes and promise rejections. A thrown string has no stack of its own, so its
report keeps the canonical page it was thrown from and no line number. Reports also omit the visitor's raw page URL,
referrer, browsing breadcrumbs and SDK-captured callback arguments. Each report
has its own event ID. Neither the error nor its delivery envelope carries a trace
ID linking it to other reports from that page load. Only policy warnings assembled
by the page can send a text message. The SDK tells
Sentry not to infer the visitor's IP address. The SDK sends
no session reports. Each distinct policy warning includes
the directive and a public script path or resource category. Extension and Sentry
URLs are skipped. No Sentry dashboard setting can change the code visitors run.
The DSN is public in every page, so the Sentry project accepts reports only from
`https://waseemilyas.uk` (Allowed Domains); a browser on any other website, a copy of
the site or a local preview is refused. The Sentry organisation's error quota is shared
with other projects, and this stops another site spending it. `scripts/domain-check.mjs`
fails, after every release and daily, if the live ingest stops refusing an error event
from another origin, or starts refusing the site's own. One answer is not enough: a
relay that has not yet loaded the project answers 200 and an event id, then drops the
event, and probes sent together can all arrive in that window. A quick sequence sent one
at a time can too, so the check stops at the first refusal and, if a whole sequence is
accepted, waits once and tries again. The
probe event carries an ordinary browser's user agent. The site's own copy is stored as
one issue, "domain-check origin probe"; that is the probe, not a visitor's error.

`/.well-known/security.txt` (RFC 9116) tells anyone who finds a security problem to
email `waseem@automancer.uk`. Its Expires date is 180 days after the built commit, so
every release renews it and a rebuild of the same commit is identical. `site-check`
checks the built file, and the domain check fails when the live one is within 21 days
of expiry, which happens only after about five months without a release.

A shared link shows a 1200×630 preview card. Each note and case study has its own,
carrying its label, title and (for a case study) kicker in the site's fonts; every
other page shares the default card. `scripts/og-cards.mjs` draws them with headless
Chromium during the normal Eleventy build, using the rendered pages' own text. A transform sets matching image
metadata before the security policy is hashed, and the build waits for the PNGs in
`_site/assets/img/og/`. No generated source image or text map needs committing.
Watch builds reuse unchanged cards; changed text redraws the image. Drafts never
enter that path, and a full rebuild removes cards for deleted or drafted articles.
Every page names its card's text in `og:image:alt`. Notes are
`og:type` article with `article:published_time` and a `BlogPosting` JSON-LD block.
The rendered checker fails a note or case study whose card is missing, whose alt
text no longer matches the page, or whose picture is not the card this build drew
for that page, so a retitled or leftover preview cannot ship.

The unlinked prayer-time audio files remain intentional HTTP assets. Browser
verification checks that they are served, without playback or touching the external
consumer. Build and release inputs are in `package.json`, the lockfile and the
workflows; their versions and retry limits are read there.
