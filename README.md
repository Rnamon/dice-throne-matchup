# DICE THRONE MATCHUP

Personal, unofficial, fan-made draft companion for Dice Throne tournaments played as **Bring 3, Ban 1, Pick 1**.
Mobile-first PWA: installs on Android, works fully offline, no account, no backend, no paid API, all maths runs on the device.

Look and feel are the same family as the DT Matrix app (slate ground, slanted slate buttons, gold for the main action).

## Install on Android
1. Open the deployed URL in **Chrome** and let the page finish loading once (this caches everything for offline use).
2. Chrome menu (three dots) -> **Add to Home screen** / **Install app**.
3. Open it from the home screen. Turn on airplane mode to confirm it still works.

## Deploy to your own GitHub (new repo)
1. Create a new empty repository, e.g. `dice-throne-matchup`, and push this folder to its `main` branch.
2. Repository **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) runs the tests, builds, and publishes. The site appears at `https://<you>.github.io/dice-throne-matchup/`.
The build uses relative URLs (`base: './'`), so any repository name works.

## Develop
```
npm install
npm run dev        # http://localhost:5173 (also on your LAN)
npm test           # 71 automated tests (engine, storage, imports, statistics)
npm run typecheck
npm run build      # production build in dist/
npm run preview    # serve dist/ at http://localhost:4173
```
Optional offline end-to-end check: `npm i -D playwright && npx playwright install chromium`, start `npm run preview`, then `node scripts/offline-check.mjs`.

## How it works
Draft flow: **My Team -> Opponent -> Ban -> Counter-Ban -> Pick -> Battle**. Tap a finished step in the progress strip to go back and correct it; later steps are cleared. The draft is saved to IndexedDB on every change and on `visibilitychange`/`pagehide`, so a locked screen or reload never loses it.

### Scores
Every matchup is a **strategic rating from 0 to 100** (50 = even) from the point of view of the first hero. They are **not win probabilities**. Bands: 0-29 extremely unfavorable, 30-39 unfavorable, 40-46 slightly unfavorable, 47-53 even, 54-60 slightly favorable, 61-70 favorable, 71-100 extremely favorable.
Scores are stored once per unordered pair and always reciprocal (`B vs A = 100 - A vs B`). Mirrors are 50.

Precedence for one pair: **your override** > researched `baseScore` / observed win rate > **tier prior** (if enabled) > neutral 50 marked UNKNOWN.

* **Observed win rates** are shrunk toward a prior: `(n*observed + 25*prior) / (n + 25)`. Three games can never look like three hundred. 1+ games = LIMITED DATA, 100+ = VERIFIED.
* **Tier prior**: the only quantitative figure found in the sources is that Struggles-tier heroes beat Meta-tier heroes about 29% of the time (Dice Throne Academy, Current Meta). Spread over the three tier steps this is **7 points per step** (Meta vs Struggles = 71). It is a coarse prior, always shown as low confidence ("PRIOR"), and can be switched off in Settings.

### Hero and ban scores
`worst`, `avg`, `best` are taken over the opposing heroes still in play.
* Safe `0.8*worst + 0.2*avg` · Balanced `0.55*worst + 0.45*avg` (default) · Aggressive `0.2*worst + 0.5*avg + 0.3*best`
* plus familiarity (1..5 = -3, -1.5, 0, +1.5, +3), clamped to 0-100. Familiarity is applied after the base matchup score and is too small to override real data.
* **Ban**: for each opposing hero you could ban, the engine removes it, simulates each of the three bans the opponent could make against you (nine 2x2 boards), keeps your best pick in each, and scores `0.6*worst scenario + 0.4*average scenario`. Bans are simultaneous, so the opponent is never assumed to see yours.
* **Threat level** = the banned hero's average rating against your three heroes (LOW <47, MODERATE 47-53, HIGH 54-60, VERY HIGH 61+).
* **Confidence** is LOW whenever most underlying cells are tier-prior/unknown data, HIGH only with mostly VERIFIED data and a clear gap, otherwise MODERATE. Ties (within 0.5 points) are reported and broken by worst case, then familiarity, then name.
* **Advanced game theory** (Settings, off by default): exact zero-sum solution of the 2x2 final selection and the 3x3 ban game using the continuation values, with mixed-strategy frequencies and exploitability of each pure choice.
* If mirrors are disabled, mirror pairings are left out of the calculation.

## Data
| File | Purpose |
|---|---|
| `src/data/heroes.ts` | The 45 heroes (id, name, expansion, complexity, tier). Add a hero = add one line + `public/assets/heroes/<id>.webp`. |
| `src/data/matchups.json` | Researched matchup entries (documented schema below). |
| `src/data/meta.ts` | Sources, tier prior constant, sourced qualitative notes. |
| `src/engine/*` | Pure logic: scoring, draft, game theory, validation, statistics. No UI or storage. |

Matchup entry (scores from `heroA`'s side; hero ids are lowercase slugs like `black-widow`):
```json
{
  "heroA": "pyromancer", "heroB": "forgemaster",
  "baseScore": null, "observedWinRate": null, "sampleSize": null,
  "dataType": "unknown", "confidence": "low",
  "heroAAdvantages": [], "heroBAdvantages": [], "heroAStrategy": [], "heroBStrategy": [],
  "keyInteractions": [], "dangerousAbilities": [], "priorityStatusEffects": [],
  "recommendedCards": [], "commonMistakes": [],
  "guideA": { "summary": "", "early": [], "mid": [], "end": [], "watchOut": [], "doNotForget": [],
              "openingStrategy": [], "cardPriorities": [], "dicePriorities": [], "statusEffects": [],
              "mostDangerousAbility": "", "bestCase": "", "worstCase": "" },
  "guideB": {},
  "sources": [{ "title": "", "url": "", "accessed": "2026-12-14", "note": "" }],
  "lastUpdated": null, "rulesVersion": null
}
```
`dataType`: `verified` | `limited` | `expert` | `unknown`. `observedWinRate` is 0-1 and needs `sampleSize`. Every field in `guideA/guideB` is optional; an empty field shows as "not researched" in the app.

### Updating the database
* **Built in**: edit `src/data/matchups.json`, bump `databaseVersion`, rebuild.
* **Without rebuilding**: Settings -> *Import matchup JSON* (same format as `{ schemaVersion, databaseVersion, lastResearchUpdate, matchups: [...] }`). The file is validated first; if anything is wrong nothing is imported and the problems are listed. Imported entries win over built-in ones for the same pair. *Restore original* removes them.
* Your **personal overrides and notes live separately** and are never overwritten by a database update or import. Original ratings stay intact underneath.

### Backups
Settings -> *Export everything* writes one JSON (rosters, familiarity, overrides, notes, history, tournaments, artwork). *Restore backup* validates before applying. History also exports as CSV.

## Artwork
Portraits are `public/assets/heroes/<hero-id>.webp` (720x783). Replace a file and rebuild, or use Settings -> *Hero artwork* to override one on-device with no code change. Missing art falls back to an initials placeholder in the hero's expansion colour. Artwork comes from your DT Matrix app; the app never swaps in another character's picture.

## Research methodology and what is NOT verified
Sources actually used (accessed 2026-12-14):
* Dice Throne Academy, *Current Meta* (https://dtacademy.dev/meta): tier list of all 45 heroes, the 29% Meta-vs-Struggles figure, and a handful of qualitative notes (shown, attributed, in the hero profiles). The page is **undated** and has **no sample sizes**.
* The 45-hero roster and complexity ratings: your DT Matrix app.

* Dice Throne Academy, *match statistics* (https://dtacademy.dev/stats), CSV export: 56,737 rows, of which 50,870 were usable (3,681 had no hero names, 2,162 were mirror matches, 24 had a winner that contradicted the scores). Matches run 2026-01-01 to 2026-11-29. Ties count as half a win. Imported with `node scripts/import-matches.mjs <csv>`, which rewrites `src/data/winrates.json`.
  Caveats: these are community-recorded results. Win rate mixes hero strength with who plays the hero and how skilled they are, and the rules/errata version of each game is unknown. Pairs with few games are pulled toward the tier prior (25 phantom games), and the app shows how many games back each number.

**Not done yet** (nothing was invented to fill the gap):
* **Ability, card and status-effect research is empty.** All strategy guides (early/mid/end game, dangerous abilities, card and dice priorities) show "not researched yet". The 132 priority matchups for Pyromancer, Forgemaster and Black Widow need the official leaflets, not memory.
* **Rules version** is unspecified on every entry.
* Encyclopedia fields still empty: archetype (except your three roles), status effects, upgrades, playing as/against.
* Only one pair carries a note (Black Panther into Raveness, qualitative, no score).
Recommendations now rest on the observed win rates; confidence is lower for pairs with few games.

## Tournament mode and electronic aids
History -> Events: name a tournament, lock your roster, record rounds, review opposing rosters, export CSV/JSON. Many events forbid electronic help during rounds: turn on **Preparation mode** in Settings (switches the live draft assistant off) and use Matchups -> *Print sheet* for a one-page paper reference. Always check your organiser's rules.

## Versions
The app version shows in Settings > About with its change log (`src/data/changelog.ts`). Each upload bumps `package.json` (`0.0.N`) and adds an entry (`0.0N`); a test keeps the two in step.

## Tests
`npm test` runs 71 tests covering: 45 unique heroes; reciprocity of all 990 pairs; mirror = 50; familiarity values and clamping; the three strategy formulas and that the modes pick differently; all nine initial matchups and nine ban combinations; banned heroes never recommended; ties; missing data; identical rosters; all-unfavorable boards; a weak hero that counters all three; game-theory solutions (pure, matching pennies, rock-paper-scissors, cyclic selection where mixing beats both pure picks); overrides, history and draft persisting across reloads (fake IndexedDB); corrupt stored data; import validation; backup round-trip; personal statistics; CSV escaping; the imported win-rate data (990 pairs, totals add up, reciprocal scores, shrinkage maths); version and change-log consistency.
Offline behaviour is checked by `scripts/offline-check.mjs`.
