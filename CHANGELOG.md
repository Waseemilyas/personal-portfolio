# Release notes

## v2026.12.22.1 — 22 December 2026

The site check is easier to follow, with its main check reduced from 143 complexity points to 6.


## v2026.12.21.1 — 21 December 2026

Browser error reports no longer include shared trace IDs or visitor context.


## v2026.12.20.2 — 20 December 2026

Portfolio cards now use a private rendering connection.

Portfolio analysis now uses settings tailored to the portfolio.

When you follow links from the site, the destination no longer receives the page path or query details in the referral information.


## v2026.12.14.2 — 14 December 2026

Checking a share card now catches a picture that no longer matches its page, and build checks avoid reusing another note’s picture.


## v2026.11.29.1 — 29 November 2026

This release improves how the site checks and reports whether it is available.


## v2026.11.23.1 — 23 November 2026

The home page brings your latest writing into view, while small touches make it easier to browse and share.

### New ways to browse and share

- The home page shows the three newest notes, with dates, reading times and summaries, plus a link to all notes.
- On phones, opening the menu loads its other pages into the cache, so they open without waiting for a network request after you tap.
- Notes and case studies now offer a share option: use your browser’s share sheet, copy the page link, or copy it manually. Notes also link to the Atom feed, where you can follow new writing.

### Easier reading

- The current page link in the header is easier to read against the page background.


## v2026.11.22.5 — 22 November 2026

Shared links are easier to open, and portfolio pages are easier to read on phones and larger screens.

### Improvements

- Links with extra punctuation, different capitalisation, an `.html` ending or doubled slashes now open the matching page sooner.
- Workflow diagrams, capability maps and case study figures have larger labels that are easier to read.
- On phones, case study datasheets appear before the story.


## v2026.11.22.4 — 22 November 2026

The site now puts clearer limits on what loads as you browse.

### Browsing improvements

- Portfolio scripts and styles load only when their integrity hashes match.
- On touch Firefox, fewer articles download in the background as you browse.


## v2026.11.22.2 — 22 November 2026

The project timeline is easier to scan on wide screens, and article controls feel steadier on mobile.

### Improvements

- On wide screens, each milestone’s highlights sit beside it, making the timeline shorter and easier to scan.
- On mobile, article text stays steady when you open the contents.
- Article controls line up with the focused content as you move through an article.
- Pages are checked for private details before they appear on the site.


## v2026.11.22.1 — 22 November 2026

Articles open sooner when you select a link on a desktop using Firefox.


## v2026.11.21.7 — 21 November 2026

The site keeps section headings with their introductions on narrower screens.


## v2026.11.21.6 — 21 November 2026

The domain check now catches when a site accepts probes from origins it should reject.


## v2026.11.21.5 — 21 November 2026

Datasheet rows now fit beside desktop case studies on most laptop screens, so you can see more of each case study without scrolling the panel.


## v2026.11.21.4 — 21 November 2026

The site build now produces a more dependable release.

### Improvements

- Shared JavaScript remains available when only part of the site is rebuilt.


## v2026.11.21.3 — 21 November 2026

The site is easier to browse across screen sizes, and visible articles can open more quickly in Firefox.

### Improvements

- The capability map is easier to read on tablets and desktops.
- Case study section links stay within reach on desktop.
- Visible articles can open more quickly in Firefox.
- Lab cards and status details line up more clearly across screen sizes.
- Your browser can connect securely to the site before sending a request, when it supports secure DNS.
- Touch and home screen icons use less data to download.

## v2026.11.21.2 — 21 November 2026

The site now makes its articles easier to browse and its pages easier to read.

### Reading and browsing

- On phones, the article contents list stays within reach while you read.
- On wide screens, the contents list sits beside the article and highlights the section you’re reading.
- Case study stories appear before the contents list on narrow screens.
- Case studies and notes now include links to their sections, so you can jump straight to the part you want.
- Home, Work and Notes start fetching articles as their links come into view, so opening one takes less waiting.
- The Work page shows each case’s role, craft and outcome before you open it, making it easier to compare projects.

### Easier to use

- Navigation and diagrams remain legible when your device uses forced colours.
- Footer links and contact controls sit more steadily on screen, and long Lab links break at the slash.


## v2026.11.21.1 — 21 November 2026

The notes now make it easier to explore the site and get in touch.

### Improvements

- Portfolio headings appear as soon as the page opens.
- Note summaries are easier to scan, with the date and reading time on their own line. The whole note row opens the note when tapped or clicked.
- Email contact stays usable when your browser blocks automatic copying.
- Homepage actions fit on short screens held sideways.
- Pages load with less styling to download on the first connection.

### Fixes

- Error reports from the portfolio no longer include private text.
- Sharing a page shows its preview card consistently.
- Older browsers can continue using the site’s navigation.
- Portfolio scripts load with integrity checks in place.
- The site builds faster, while its pages and share-card text remain the same.
- Error reporting avoids inferring visitors’ IP addresses and keeps related warnings grouped together.
- The email copy button works without leaving a background copy operation unhandled.


## v2026.11.20.6 — 20 November 2026

Website contact buttons now appear at the end of notes and case studies, where readers can reach them after reading.


## v2026.11.20.5 — 20 November 2026

The site now makes it easier to reach the page you want, read featured content, and use the portfolio on a phone.

### Improvements

- Homepage actions are easier to see on small screens.
- Case study datasheets are easier to view on phones.
- Recommended articles load before you open them.
- If a link is misspelt, shortened, or changed by a phone or chat app, the 404 page can take you to the matching page or suggest the closest one.

### Fixes

- Keyboard focus stays clear of the sticky header when you move through the page.
- Page scripts are blocked from inserting untrusted markup or code.
- Portfolio links are easier to follow because the page waits for the destination to open after moving it clear of the header.
- Local site builds can find an available browser automatically, without requiring a separate browser setting.


## v2026.11.20.4 — 20 November 2026

The portfolio brings selected work within one action from the homepage and makes browsing smoother while fonts load.

### Browsing and navigation

- Selected work is now within one action from the homepage.
- Keyboard focus stays visible as you move around the portfolio.

### Reading and loading

- Text stays steadier while the site’s fonts load, with fewer line changes.
- Pages preload fewer font files, so they download less font data on a first visit.

- Browser error reports no longer include visitors’ browsing data.


## v2026.11.20.3 — 20 November 2026

Page changes feel immediate: the opening animation no longer delays your view, and transitions link each page to the card or link that opened it. Reduced motion turns these transitions off.


## v2026.11.20.2 — 20 November 2026

Phone visitors can open the site menu straight away, even with scripts turned off, and scroll it on a short landscape screen.


## v2026.11.19.2 — 19 November 2026

This release makes it quicker to get started and easier to explore what the site offers.

### Improvements

- Pages appear sooner, especially on slow mobile connections.
- The homepage capability map is easier to explore.


## v2026.11.12.3 — 12 November 2026

Visitors can move between pages more smoothly, contact Waseem in fewer steps, and share notes and case studies with previews tailored to each article.

### Improvements

- On a phone, each selected-work card has a clear “Read” link, and the footer links are easier to scan and tap.
- Notes and case studies have a print edition that keeps source details with the article across page breaks.

### Contact

- Copy Waseem’s email address with one tap on the Home and Contact pages. The button confirms when it’s copied.
- Email links open a message with a subject that reflects the page you’re contacting Waseem about.

### Sharing

- Shared notes and case studies show a preview card with that article’s title and details.


## v2026.11.12.2 — 12 November 2026

The site is easier to move around, with lighter page fonts and a next step at the end of each case study and note.

### Improvements

- Your browser now limits page content to the site’s own files and approved services.
- Ordinary page text uses smaller font files, reducing the amount of font data your browser loads.
- Text set in italics now uses a designed italic font, and the fonts loaded up front use fewer bytes.
- Case studies and notes now end with a link to the next case study or note. Each link opens one item, and the sequence wraps back to the first.
- Navigation links have more even spacing, and the GitHub link stays together on narrow screens.


## v2026.11.10.1 — 10 November 2026

Links in the header, footer, contact area and case navigation are easier to tap on touch screens.


## v2026.11.08.1 — 8 November 2026

Links in the navigation, footer and contact section are easier to tap on phones and tablets.


## v2026.11.06.1 — 6 November 2026

The work pages are easier to scan, with clearer titles and text that wraps more neatly.

### Reading and navigation

- On phones, footer links are evenly spaced and easier to tap.
- Work titles line up across rows, and on small screens each reference sits above its heading.
- Work card subtitles and timeline proof lists are easier to read at a glance.


## v2026.11.01.2 — 1 November 2026

### Behind the scenes

- Internal plumbing maintenance; no user-facing behaviour changed. <!-- commits: 1 -->
## v2026.10.27.1 — 27 October 2026

Behind-the-scenes housekeeping to the checks that keep passwords and keys out of the site's code; nothing on the site changes.


## v2026.10.21.1 — 21 October 2026

The site now shares only the audio files intended for visitors.


## v2026.10.17.2 — 17 October 2026

The workflow diagrams now remain easy to read on narrow screens.

### Easier to read

- Diagram labels stay at a readable size on phones, while the diagrams keep their wide layout.


## v2026.10.04.1 — 4 October 2026

The product case study now identifies its client by sector only.

### Case studies

- The product case study describes its client as a professional-services firm and no longer links to the product. Its address is now /work/cs-product/.
- The product cards on the home and lab pages now open this case study instead of an external site.


## v2026.08.31.1 — 31 August 2026

The release process now confirms deployment details before reporting a successful release.


## v2026.08.30.2 — 30 August 2026

When closed, the mobile navigation stays out of the way for keyboard and screen-reader users, while the five capability-map options are easier to reach and use.


## v2026.08.30.1 — 30 August 2026

Each page now carries its release information, making the published version easier to identify.


## v2026.08.22.1 — 22 August 2026

This release improves the reliability of updates to the portfolio site.


## v2026.08.15.1 — 15 August 2026

Two new notes on how operations software is actually put together.

### New notes

- “What an operations platform is actually made of” sets out the short list of
  unremarkable parts most operations platforms share, and why the cost sits
  almost entirely in the joins between them.
- “Buy, build, or build the missing ten percent” covers when to buy software and
  when to build it, and why the part worth building is usually far smaller than
  either option suggests.
- The two notes reference each other, and both appear in the notes feed.


## v2026.08.13.1 — 13 August 2026

The care-focused case study now gives visitors a fuller view of how the work developed over time.
