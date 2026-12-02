# Stream Companion

A personal Chrome extension for **IMDb ratings and title marks on Netflix, JioHotstar, and Apple TV**. Scores for matched titles come from IMDb’s official ratings dataset. An OMDb key supports matches that need extra evidence.

**0.9.0 update:** Visible saved ratings come from a local batch, with snapshot refreshes running in the background. Netflix and Apple TV can use exact verified Wikidata links for new matches without OMDb.

**0.8.0 update:** On Apple TV, browse Home, Essentials and other collections, TV Shows, search and movie and series details with IMDb badges and personal marks. Supported Continue Watching and episode pages use the parent series’ IMDb rating and marks. Controls stay out of the active player.

**0.6.0 update:** **IMDb ratings** and **Mark as watched** are independent switches in the popup and Settings. Mark as watched enables Watched, Want to watch and Won’t watch; the other preferences are under Advanced settings. Both switches apply to both platforms. Your titles keeps Netflix and JioHotstar marks separate and links back to the source title.

**0.5.0 update:** Your marks adds independent watched and watch-later/skip choices, a recovery library and artwork treatments. Settings independently toggles ratings, marks, watched shading, Won’t watch grayscale, automatic matching and local matching logs. Netflix support now includes modern/classic search, New & Popular and full title details. Correction-informed matching adds cast-backed series identities, same-name film disambiguation and verified translated-title lookup.

**0.4.0 matching evidence:** Matching decisions and manual corrections now have a bounded local evidence log. Settings → Data & privacy lets you review, download or clear it. Confirmed search selections retain their result rank and the automatic checks that preceded them; nothing is uploaded or trained automatically.

**Automatic matching:** supported visible cards and expanded previews use public platform IDs first. Film title, type and release year can support a strict OMDb match. Public cast on a title page can distinguish same-name series without treating a season date as the series start. Corrections remain optional, and ambiguous matches remain unresolved.

On JioHotstar India, the extension supports Home, TV, Movies, search results, linked browsing cards, Continue Watching, expanded previews and title details. For an unlinked poster that stays in view, it can show a possible IMDb rating if a complete OMDb search yields one exact title and type and its detail agrees. These badges use an outlined star (`☆`). When a preview confirms the Hotstar identity, the extension remembers it locally across reloads and can show the normal rating badge and marks. See [verification](docs/verification.md) for the tested cases and limits.

Hotstar scores labelled IMDb appear with JioHotstar attribution. Other series can resolve through OMDb when the title, season count and a confirmed start or end year agree. The displayed Hotstar year stays separate from the series premiere year.

## Repository and versions

Source: [tyagishubham177/stream-companion](https://github.com/tyagishubham177/stream-companion) (public). Download the installable extension ZIP from [GitHub Releases](https://github.com/tyagishubham177/stream-companion/releases/latest). Build files, API keys, browser profiles and local logs are excluded from Git.

See the [changelog](CHANGELOG.md) for version history and [release instructions](docs/Releasing.md) for annotated tags, verification and packaging. `main` is the default branch. Published version tags remain fixed.

## Build and verify

Use Node.js 24 LTS and PowerShell:

```powershell
Set-Location 'D:\Coding Projects\chrome extensions\stream-companion'
npm ci
npm run check
```

Run the actual MV3 browser fixture suite:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'node_modules\.cache\ms-playwright'
npx playwright install chromium
npm run test:browser
```

Browser fixtures use disposable profiles, fake titles and fake keys. HTTP destinations outside the routed fixtures are blocked, and provider DNS is redirected to loopback as an additional guard. Automated tests do not use your streaming sessions or key.

## Install locally

1. Build with `npm run build`.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `D:\Coding Projects\chrome extensions\stream-companion\dist`.
3. For additional matching and manual corrections, obtain or activate an [OMDb key](https://www.omdbapi.com/apikey.aspx) and choose **Save & test** in Stream Companion Settings.
4. Reload a Netflix, JioHotstar, or Apple TV browse tab. Use the popup’s two switches, then use the IMDb badge for rating details or Mark for your watch decisions.

No server runs in production. `npm run dev` rebuilds TypeScript while editing; changes to public HTML/CSS need a fresh build. Reload the extension in `chrome://extensions` and refresh streaming tabs after updates.

To make a local ZIP:

```powershell
npm run package
```

The package is written to `releases\stream-companion-<version>.zip`. Extract it to a permanent folder before using Load unpacked. The ZIP contains the built extension, not your settings or key. Move the unpacked directory only after removing/reloading its Chrome registration.

For the installed unpacked copy, reload Stream Companion at `chrome://extensions`, confirm access to the IMDb dataset host if Chrome requests it, then refresh the streaming page. Your saved key, marks, corrections and usage accounting remain. See [privacy](docs/privacy.md) for what is read and shared.

## Verify in your account

1. Confirm **Save & test** succeeds; it uses one recorded provider request.
2. On Home, Search and My List, open badge details with keyboard Enter/Space, then Escape. Check that badge actions do not start playback.
3. Choose and confirm a known film/series. Verify duplicate cards update and the match survives a tab reload and browser restart.
4. Scroll, open/close title details, navigate back/forward, and check that recycled cards keep their own rating.
5. Scroll vertically and move carousels: badges should remain attached to cards, clip with their row, and keep completed ratings. Hover to expand a card and check that its rating remains visible at the upper left. Open a badge then scroll: the panel should close without jumping the page. Disable/re-enable ratings. Try cache-only mode and 200% browser zoom. Verify playback/account pages have no overlays.
6. Review provider usage and separate cache/match/key actions in Settings. Send only redacted diagnostics if troubleshooting.

Browse cards often lack release year/type. Version 0.2 resolves their public Netflix IDs automatically, rather than guessing from title popularity. If the direct ID relationship is missing, a cookie-free public Netflix film page now supplies release-year/type evidence for the strict fallback. This improves coverage for films such as Hindi titles without weakening remake checks. Series dates remain conservative. Modern browse and Continue Watching selectors were inspected on 5 November 2026; unrecognized layouts fail closed.

The [catalogue audit](docs/Catalogue_Coverage_Audit.md) records 12 English/Hindi/genre/theme/actor searches and separates naming gaps, series evidence, ambiguity and NR states.

## Caching

The worker downloads one shared IMDb ratings snapshot on the first matched lookup. When a matched title next needs a rating after 24 hours, the worker checks for an updated snapshot. Most lookups read the existing local copy. A failed refresh retains the last downloaded scores and marks them as stale. **Refresh** on a badge checks the same snapshot. Cache-only mode uses the local copy.

On dense catalogue pages, automatic ratings wait in a queue. Cards still in view are checked in order, and new checks are paced so a single scroll or page load does not overwhelm the extension worker.

Verified title details remain cached for matching. Clear ratings cache removes the snapshot and cached details while preserving saved matches and title marks. The next matched lookup may download the snapshot again. OMDb request accounting still applies to matching and deliberate key tests. [Dataset behavior](docs/imdb-dataset-ratings.md)

Information courtesy of [IMDb](https://www.imdb.com). Used with permission. The [IMDb dataset terms](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX) allow personal, non-commercial use.

## Structure

- `src/platforms`: shared adapter contract and separate Netflix, JioHotstar, and Apple TV adapters.
- `src/features/ratings`: badge presentation and retry policy.
- `src/content`: card lifecycle, visibility and accessible overlay.
- `src/background`: authorization, resolver, transactional storage and shared request scheduler.
- `src/providers`: fixed-origin OMDb title matching and local IMDb ratings snapshots.
- `src/providers/wikidata.ts`: batched public identity lookup, separate cache and cooldown.
- `src/providers/netflix-metadata.ts`: cookie-free public movie metadata, bounded parsing, separate cache and cooldown.
- `src/providers/apple-tv-metadata.ts`: cookie-free public movie and series metadata with bound title IDs and a separate cache.
- `src/pages`: popup, settings and correction UI.
- `src/shared`: versioned messages, identities and validation.
- `docs/Stream_Companion_Design_v1.md`: product/technical design and extension roadmap.
- `docs/verification.md`: verified evidence and open acceptance checks.

Mappings use platform + title identity. Rating caches distinguish external identity, source and provider. New platforms do not inherit another platform's corrections. Add an adapter and exact host permissions when implementing the next supported service; no runtime plugin framework is required.

The worker owns keys and network access. OMDb request accounting and cooldowns survive cache clearing. The extension uses no private streaming APIs, account credentials, telemetry or remote executable code. Wikidata receives public platform IDs. OMDb receives title evidence or an IMDb ID and the API key for matching. The IMDb download sends no title IDs, referrer or API key. JioHotstar metadata comes from the current page. The Netflix public metadata fallback uses cookie-free requests and a 30-day cache. Public distribution needs provider-rights and product-name checks.

After reloading or updating the extension in Chrome, refresh each streaming tab. A disconnected script stops and offers a refresh button on supported browsing pages. Chrome may retain older warning entries under Errors until you clear them.
