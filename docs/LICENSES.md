# Powder Keg: what ships, and under which licence

Everything the game needs is in this repository and is served as static files. It makes no network calls, has no accounts, payments, ads, tracking or keys, and loads nothing from anywhere else. The in-game credits (title screen, pause menu and season summary) say the same in short.

## Third-party work that ships

| What | Where | Version | Copyright | Licence | What the licence asks |
| --- | --- | --- | --- | --- | --- |
| three.js | `vendor/three/three.core.min.js`, `vendor/three/three.module.min.js` | r184 (0.184) | © 2010–2026 three.js authors | MIT, `vendor/three/LICENSE` | Keep the copyright and permission notice with copies. The notice is the banner at the top of both files, is carried into the single-file build, and the full text is in `vendor/three/LICENSE`. |
| Barlow Condensed (SemiBold, ExtraBold) | `vendor/fonts/BarlowCondensed-SemiBold.woff2`, `vendor/fonts/BarlowCondensed-ExtraBold.woff2` | Google Fonts `ofl/barlowcondensed`, fetched Dec 3, 2026 | © 2017 The Barlow Project Authors (https://github.com/jpt/barlow) | SIL Open Font License 1.1, `vendor/fonts/BarlowCondensed-OFL.txt` | Ship the licence with the font; do not sell the font by itself. No Reserved Font Name is declared, so the subset may keep its name. |
| Caveat (SemiBold) | `vendor/fonts/Caveat-SemiBold.woff2` | Google Fonts `ofl/caveat`, fetched Dec 3, 2026 | © 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat) | SIL Open Font License 1.1, `vendor/fonts/Caveat-OFL.txt` | As above. |

The font files are subsets of the originals (Basic Latin, Latin-1 and the punctuation the game uses), made with fontTools `pyftsubset`; Caveat's variable font was first set to weight 600 with `fonttools varLib.instancer`. The OFL allows modified versions under the same licence. In the game they are used as web fonts under the names "PK Sign" and "PK Hand".

## Made for this game

| What | How it is made | Rights |
| --- | --- | --- |
| Code (`src/`, `avalanche/`, `tools/`, `test/`) | Written for this game in this repository. | The repository owner's. |
| The mountain, the resort, the people, the sky, the snow | Geometry and small canvas textures built by the game's own code when the page loads (`avalanche/src/*.js`). The game ships no image files. | The repository owner's. |
| Interface icons and the medal | Inline SVG and CSS in `avalanche/index.html`, `avalanche/style.css` and `avalanche/src/main.js`, drawn for this game. | The repository owner's. |
| Sound effects and music | Synthesised in the browser with WebAudio as the game runs (`avalanche/src/audio.js`, `avalanche/src/music.js`). No recordings or samples. | The repository owner's. |
| Story, names and text | Written for this game. The people (Mara, Anselm, Ines, Tobi) and the Kegelalp are invented; every name is a placeholder kept in `src/names.js`. | The repository owner's. |

## In the repository but not in the game

| What | Note |
| --- | --- |
| The three concept pictures referred to by `docs/powder_keg_deep_dive.html` | Made with FLUX.2 [dev]. They are reference only: the image files are not in this repository and nothing made with that model ships. |
| `test/fixtures/` | Boards and solved lines from this project's own model and solver. |

No image-generation model was used for anything that ships in this phase, so there is no model licence to record for the game itself.

## Checking this list

- `git ls-files vendor` lists every third-party file.
- `grep -rn "https\?://" avalanche src --include=*.js --include=*.css --include=*.html` finds no address the game requests (the only matches are in comments and licence banners).
- `npm run e2e:season` asserts that the page requests nothing outside its own folder, and that the single-file build requests nothing at all.
