# Code Health baseline

CodeScene Code Health of every source file, recorded 2026-12-24 at commit `ec19ada` (module 0.77.0) through the CodeScene MCP server. Step 0 of `docs/architecture.md` recorded it; no restructuring step had moved code.

Scores run from 10.0 (best) to 1.0. A score below 4 is red, 4 to 8.9 yellow, 9 and above green. Each step of `docs/architecture.md`, Part 4, compares its files with this table before it lands.

| File | Lines | Top-level functions | Code Health |
|---|---|---|---|
| `mural-eye-shadow.js` | 1,777 | 71 | 1.56 |
| `murals.js` | 1,328 | 61 | 2.29 |
| `mural-geometry.js` | 1,444 | 62 | 3.06 |
| `wall-sheet.js` | 723 | 17 | 4.39 |
| `mural-sight.js` | 304 | 18 | 5.27 |
| `mural-glass-view.js` | 436 | 8 | 5.97 |
| `card-preview.js` | 256 | 5 | 6.71 |
| `mural-render.js` | 804 | 5 | 6.99 |
| `preview-window.js` | 285 | 7 | 8.03 |
| `pattern.js` | 219 | 9 | 8.34 |
| `mural-motion.js` | 89 | 5 | 9.20 |
| `panel-kit.js` | 8 | 0 | 10.00 |
| `tools/dependency-rules.mjs` | 203 | | 8.41 |

Twelve source files, 7,673 lines, and the rule checker. Three source files are red, seven yellow and two green.

## Findings behind the lowest scores

| Category | `mural-eye-shadow.js` | `murals.js` | `wall-sheet.js` |
|---|---|---|---|
| Complex methods (cyclomatic complexity 9 or more) | 38, highest 58 (`update`) | 41, highest 62 (`currentMurals`) | 12, highest 34 (`showStatus`) |
| Bumpy roads (several nested blocks in one function) | 7 | 6 | 3 |
| Functions with more than four arguments | 5, highest 11 (`newEyeInto`) | 0 | 2 |
| Complex conditionals | 27 sites | 16 sites | 8 sites |

## Structural measures

| Measure | Baseline | Step that moves it |
|---|---|---|
| Version tags under `scripts/` | 648 | 1 |
| `try` blocks | 87, 28 of them with an empty catch | 5, 6 |
| Mutable `let` bindings at the top level | 12: `mural-sight.js` 6, `murals.js` 3, `mural-glass-view.js` 2, `mural-eye-shadow.js` 1 | 7, 8 |
| Hook registrations | 36: `murals.js` 19, `mural-sight.js` 8, `wall-sheet.js` 4, `mural-eye-shadow.js` 3, `mural-glass-view.js` 2 | 10 |
| Names in the `_test` export of `murals.js` | 28 | 10 |

## Dependency-rule breaches

`node tools/dependency-rules.mjs` lists them, and `test/unit/dependency-breaches.json` records them. `test/unit/dependency-rules.test.js` fails when a file gains a breach.

| Rule | Breaches | Files |
|---|---|---|
| 4. Another module's id outside its file under `host/` | 47 sites | `murals.js` 26, `mural-eye-shadow.js` 9, `wall-sheet.js` 8, `mural-sight.js` 3, `mural-glass-view.js` 1 |
| 5. `libWrapper` outside `host/wrap.js` | 2 sites | `murals.js` |
| 6. Raw flag paths outside `host/flags.js` | 20 sites | `murals.js` 6, `wall-sheet.js` 6, `mural-motion.js` 4, `preview-window.js` 2, `mural-glass-view.js` 1, `mural-sight.js` 1 |
| 7. The panel kit outside `ui/` | 6 imports | `mural-geometry.js`, `mural-render.js`, `murals.js`, `panel-kit.js`, `preview-window.js`, `wall-sheet.js` |
| 8. Import cycles | 1 | `preview-window.js` and `wall-sheet.js` |

Rules 1 to 3 have no breach yet, because every file sits beside `murals.js` and counts as the root, which may import any layer. They start to bind as files move into the layers.
