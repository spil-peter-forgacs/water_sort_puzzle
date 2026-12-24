# Water Sort Puzzle

Pour coloured water between tubes until every tube holds a single colour. Runs in any modern
browser on phone or desktop. Plain HTML, CSS and JavaScript: no build step, no dependencies.

## Play

- **Quickest:** open `index.html` in a browser.
- **Local server:** `npm start`, then open the address it prints.
- **Online:** <https://spil-peter-forgacs.github.io/water_sort_puzzle/>. On a phone, "Add to Home
  screen" installs it as an app that also works offline.
- **Android APK:** [download the latest](https://github.com/spil-peter-forgacs/water_sort_puzzle/releases/latest/download/water-sort-puzzle.apk).

## Rules

Tap a tube to pick it up, then tap another to pour. Water only pours onto the same colour or into
an empty tube, and only as much as fits.

- Undo is unlimited, and also undoes a restart.
- One extra tube can be added per level.
- Hint shows the next move of a working solution, or says when there is none left.
- The result screen shows the fewest moves possible and your five best scores for that level.
- Progress and scores are saved on the device.
- Keyboard: arrow keys and Enter to pour, `U` undo, `H` hint, `Esc` put down.

## Code

| File | Contents |
| --- | --- |
| `js/logic.js` | Rules, level generator, solver (also runs in Node) |
| `js/render.js` | Canvas drawing and pour animation |
| `js/audio.js` | Synthesised sound effects |
| `js/main.js` | Game state, input, menus, saving |
| `sw.js` | Offline support |
| `android/` | Thin Android app around the same files |

Levels are generated from the level number, so everyone gets the same level 42, and each one is
checked by the solver before it is shown. Difficulty is set by `CURVE` in `js/logic.js`.

## Android build

`.github/workflows/android.yml` builds the APK whenever the game changes on `main` and publishes it
as a release. It needs two repository secrets (Settings → Secrets and variables → Actions):
`SIGNING_KEY`, a base64-encoded PKCS12 keystore with the alias `watersort`, and `SIGNING_PASSWORD`.
Keep a backup of the key: without it, installed apps cannot be updated. Never commit it.

## Tests

Run the tests with `npm test` (Node 18 or newer).

The font is Bricolage Grotesque, under the SIL Open Font License (`fonts/OFL.txt`).
