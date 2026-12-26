# Font delivery and API timing

## UI font

The UI uses self-hosted subsets of the original `apps/web/public/fonts/PretendardVariable.woff2`.
The derivative's internal and CSS family is `Moviemo Sans` to respect the OFL
Reserved Font Name; character outlines, advance widths, line metrics and the
variable weight axis are preserved. The original OFL is in `apps/web/public/fonts/OFL.txt`.

`apps/web/src/app/ui-font.css` maps disjoint Unicode ranges to content-hashed files in
`apps/web/public/fonts/ui/`. The core subset is 223,104 bytes rather than the original
2,057,688-byte file. Remaining ranges load only when required by displayed text.
All 14,336 original Unicode characters remain available. Actual transfer depends
on the text displayed, so 223KB is not a guarantee for every account or page.

Run these commands from the repository root to regenerate the subsets.

```sh
python3 -m pip install 'fonttools[woff]==4.25.0'
python3 apps/web/scripts/subset-ui-font.py
```

Commit the generated stylesheet, font files and manifest together. Python is not
required for application builds. Newly added UI characters still work through
the remaining subsets; regeneration moves them into the core file.

The public and workspace entry screens also use smaller variable-font files for
their initial UI. Keep the source lists in `apps/web/scripts/subset-landing-font.py`
in sync with shared controls such as the footer policy links. Rebuild the landing,
workspace and policy subsets after editing shared copy and check the first
navigation in the Network panel.
A single new glyph can otherwise fetch an additional font. User text still uses
the existing fallback families. Film list and detail pages share a three-glyph
wordmark subset. Generate it again if the public header brand changes.

The workspace command builds two files from the same variable typeface.
The entry subset covers `ENTRY_SOURCES` and the analytics toggle. A second face
with a disjoint Unicode range supplies the remaining workspace characters
on demand. Keep both files, the CSS, URL export and manifest in sync.
Check login and the empty public feed in a fresh browser context after
copy changes. Neither should need the extra workspace file. The themes intro
uses the entry subset while the app loads. The discovery placeholder uses system
fonts so that the portrait can load first.

Terms, privacy, support and account deletion share one policy subset. It includes
the public header and footer. Names and contact details supplied at runtime use
the system fallback for characters outside the subset.

```sh
python3 apps/web/scripts/subset-landing-font.py
python3 apps/web/scripts/subset-landing-font.py --workspace
python3 apps/web/scripts/subset-landing-font.py --policy
python3 apps/web/scripts/subset-landing-font.py --wordmark
```

Canvas exports must call `loadUiFont(actualText)` or `loadJournalFonts(items)`
before drawing. `document.fonts.ready` alone cannot load ranges used only by
off-screen canvas text. Journal, print and video paths now supply actual titles
and text rather than only a fixed sample sentence.

## API timing

Archive GET and profile GET expose request-local durations in `Server-Timing`:

| Stage | Includes |
| --- | --- |
| `auth` | Supabase user verification |
| `db_connect` | Pool acquisition and connection establishment |
| `db_query` | SQL round trip, result transfer and driver decoding |
| `db_prepare` | Existing profile initialization query, when applicable |
| `validate` | Archive schema validation |
| `serialize` | JSON response construction |
| `archive` / `profile` | Entire repository operation, including nested DB stages |
| `total` | Handler duration |

Inspect these headers on authenticated requests after deployment. No identifiers,
tokens, SQL or record content are included. Authentication, response schemas and
private/no-store caching remain unchanged. Failed stages are measured too.

Do not add nested durations together. `db_query` includes transport overhead;
an `EXPLAIN ANALYZE` execution time measures the database's own SQL execution.
`total` excludes platform work before handler entry, network transfer to the
browser and client parsing. Compare cold/new connections with reused connections.
