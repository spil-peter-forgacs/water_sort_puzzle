# Water Sort Puzzle

Pour coloured water between tubes until every tube holds a single colour. Runs in any modern
browser on phone or desktop. Plain HTML, CSS and JavaScript: no build step, no dependencies.

## Play

- **Quickest:** open `index.html` in a browser.
- **Local server:** `npm start`, then open the address it prints.
- **On a phone:** host the folder on any HTTPS static host. For GitHub Pages: Settings → Pages →
  Deploy from a branch → `main`, `/ (root)`. Over HTTPS it can be added to the home screen and
  works offline.

## Rules

Tap a tube to pick it up, then tap another to pour. Water only pours onto the same colour or into
an empty tube, and only as much as fits.

- Undo is unlimited, and also undoes a restart.
- One extra tube can be added per level.
- Hint shows the next move of a working solution, or says when there is none left.
- Progress is saved in the browser.
- Keyboard: arrow keys and Enter to pour, `U` undo, `H` hint, `Esc` put down.

## Code

| File | Contents |
| --- | --- |
| `js/logic.js` | Rules, level generator, solver (also runs in Node) |
| `js/render.js` | Canvas drawing and pour animation |
| `js/audio.js` | Synthesised sound effects |
| `js/main.js` | Game state, input, menus, saving |
| `sw.js` | Offline support |

Levels are generated from the level number, so everyone gets the same level 42, and each one is
checked by the solver before it is shown. Difficulty is set by `CURVE` in `js/logic.js`.

Run the tests with `npm test` (Node 18 or newer).

The font is Bricolage Grotesque, under the SIL Open Font License (`fonts/OFL.txt`).
