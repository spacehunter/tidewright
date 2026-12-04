# Powder Keg: OpenGame Game Jam #1 checklist

Every requirement of the jam, one to a line, checked against the folder that will be uploaded: `dist/jam/`, made by `npm run build`. Read on Dec 3 and 4, 2026 from the [jam page](https://opengame.io/jam), the [official rules](https://opengame.io/rules) (last updated Nov 16, 2026), and the docs: [limits](https://docs.opengame.io/reference/limits), [packaging](https://docs.opengame.io/guides/packaging.md), [runtimes](https://docs.opengame.io/reference/runtimes.md), [jams](https://docs.opengame.io/guides/jams.md), the [CLI reference](https://docs.opengame.io/reference/cli.md) and the three.js and SDK pages. Where the jam page and the rules disagree the rules apply.

Entries close Dec 18, 2026, 11:59 pm PT. Nothing here has been uploaded: no sign-in, account, deploy or entry was made. That is phase 5 and it is Joe's step.

**Result: every line that can be checked before an upload passes. No line fails.** Six lines can only be settled by the jam's own review or by Joe; they are marked "at review" or "Joe" and listed again at the end.

How to repeat the checks:

```
npm run build                                     # dist/jam/, dist/powder-keg-jam.zip, dist/powder-keg-avalanche.html
npm test                                          # 97 unit tests
node test/e2e/jam.mjs --browser chrome            # the reviewer's path; also --browser webkit
node test/e2e/season.mjs --build dist/jam --browser chrome     # whole seasons by touch, mouse and keys; also --browser webkit
node test/e2e/android.mjs                         # a phone on adb, by real taps
node tools/perf.mjs --root dist/jam --size 1920x1080           # load and frame times
```

"jam test" below is `test/e2e/jam.mjs`, "season test" is `test/e2e/season.mjs`, both run on the built folder served as static files, in Google Chrome 158 and in Playwright's WebKit (the engine Safari uses), headless, on the Mac.

## The build folder

| # | Requirement | Source | Result | How it was checked |
| --- | --- | --- | --- | --- |
| 1 | Static files only; no server code | rules §06, jam rule 02 | pass | The folder is four files: `index.html`, `game.js`, `style.css`, `LICENSES.txt`. The jam test serves them from a plain static server. |
| 2 | `index.html` at the root of the build folder, in that letter case | rules, limits | pass | `tools/build.mjs` writes it there and stops if anything else is in the folder; `opengame check` reports `entryPoint: index.html`, no `no-entry` or `root-stripped`. |
| 3 | Archive at most 4.0 GB | rules | pass | `dist/powder-keg-jam.zip` is 292 kB. |
| 4 | At most 5.0 GB unpacked | rules | pass | 884 kB. |
| 5 | At most 25,000 files | rules | pass | 4. |
| 6 | No file over 1 GiB | limits | pass | The largest is `game.js`, 760 kB. |
| 7 | Compression ratio at most 200:1 | rules | pass | 3:1. |
| 8 | No absolute paths, no `../`, no symlinks | rules, packaging | pass | The build stops if a built file contains `../`; the ZIP holds four plain names; `opengame check` finds nothing. |
| 9 | No forbidden file types (programs, installers, `.apk`, `.ipa`, scripts for a shell...) and no file that starts like a program | limits | pass | Only `.html`, `.js`, `.css`, `.txt`. |
| 10 | No image formats that fail packaging (`.heic`, `.jxl`, `.psd`, KTX1 in ETC or PVRTC) | limits | pass | The game ships no image files at all. |
| 11 | No source maps, `node_modules`, `.git`, `.env`, editor or agent folders, `.DS_Store` | packaging | pass | The build writes only the four files and stops on a `sourceMappingURL` or a stray file. |
| 12 | No nested archive, no encrypted game pack | packaging, jam FAQ | pass | None in the folder. |
| 13 | Paths match letter case; no names that collide by case or Unicode form; no control characters | packaging | pass | Four lower-case ASCII names and `LICENSES.txt`; `opengame check` reports no `case-*`, `unicode-collision` or `name-*` finding. |
| 14 | Every file the page refers to exists; no bare imports; relative paths | packaging, three.js page | pass | One classic script, bundled: no `import` is left in it and there is no import map. The jam test's server log shows three requests (`index.html`, `style.css`, `game.js`), all found. |
| 15 | No API key or credential in the build | jam FAQ | pass | The game calls no service and has none to hold. `grep -iE "api[_-]?key\|secret\|token\|bearer" dist/jam/*.{html,js,css}` matches nothing. |
| 16 | `opengame check` finds no blocker | packaging | pass | See the output below: `No blockers in 4 files`, no findings. |

## Runs in the browser, with nothing behind it

| # | Requirement | Source | Result | How it was checked |
| --- | --- | --- | --- | --- |
| 17 | Runs in the browser with nothing to install, download or unzip | rules §06 | pass | It is a page. |
| 18 | Any engine with a web export; the declared engine matches what the bundle loads | rules, "What we check" | pass | three.js r184, WebGL2. `opengame check` detects "Three.js r184, from window.__THREE__ registration in game.js". |
| 19 | The first frame draws with no server and no network ("we review it offline"; "the review sandbox does not reach the internet") | jam rule 04, packaging | pass | Jam test, `offline`: with every other host unreachable the page asks for its three files and nothing else; and opened straight from the disk with the network switched off (Chrome) it draws, starts a season and fires a charge, in its own lettering, with a clean console. |
| 20 | Makes no request to a blocked service, and none over `http://` or `ws://` | limits, packaging | pass | It makes no request at all after its three files: the built script contains no `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, worker or `eval`. The only addresses in the folder are two XML namespace names and a paper cited inside a three.js shader; none is requested. `opengame check` reports no `outbound-origin`, `blocked-service`, `external-hosts` or `ice-server`. |
| 21 | Renders something within 30 seconds of loading (the one hard limit) | rules, limits | pass | First frame, cold, on the built folder: 0.2 s in Chrome and WebKit on the Mac, 0.5 s on the Pixel, 3.4 s on software GL with no graphics card at all. |
| 22 | Time to playable under 10 s, counting the time to get past the menu | rules, limits | pass | First frame 0.2 s; Enter or a click on Start is in Dawn 1 0.4 s later; the 20-second bot below fires its first charge 4.0 s after its first key. |
| 23 | Download before the first playable frame under 50 MB | rules | pass | 873 kB (289 kB gzipped): all of it. Nothing is fetched afterwards. |
| 24 | Peak memory under 1.2 GB over a three-minute run | rules | pass | The JS heap peaked at 20 MB (31 MB reserved) over a 206-second run in Chrome at 1920x1080 that played seven dawns of the first season; the game holds no image, audio or model data beyond a 1024-pixel shadow map and a few small canvases. The jam measures this itself: at review. |
| 25 | Median frame rate at 1080p 45 fps or better | rules | pass | 60 fps median at 1920x1080 through the title, a dawn, the biggest noon slide and the night storm in Chrome, in WebKit, and in Chrome slowed four times; see [the results](PHASE4_RESULTS.md). The jam's "known GPU" is not named, so its number is theirs to measure: at review. |
| 26 | Runs under the runtime contract's headers (content security policy, no cross-origin isolation, `frame-src 'none'`, `form-action 'none'`) | runtimes | pass | The folder was played under `opengame dev` (contract 2027-03, the one new uploads get), on its own and inside a sandboxed frame from another origin: first frame 0.2 s, a season started, sound running, the game's lettering in use, no console message and no policy refusal. |
| 27 | Works in a sandboxed frame on its own origin | packaging | pass | Jam test, `storage`: inside `<iframe sandbox="allow-scripts">`, where the page has no origin and `localStorage` throws, it plays, keeps the season in memory, says once that this page cannot save, and plays a winter by its seed from the field (the seed rows are not forms, which such a frame never submits). |
| 28 | No `alert`, `confirm` or `prompt` (the frame blocks them) | SDK page | pass | None in the source (`grep -n "alert(\|confirm(\|prompt(" avalanche/src src`); the game's own confirm card is a `div`. |
| 29 | Does not put another site in an iframe, post a form, or open a popup | packaging | pass | No `<iframe>`, `<form>`, `<a>`, `window.open` or change of `location` in the built page or script. |
| 30 | Saves in `localStorage` on the game's origin | SDK page | pass | Jam test, `storage`: outside a frame a charge survives a reload and the first screen offers Continue; where storage is refused or throws on write, the game finds out at the start and plays on. |
| 31 | The pause menu does not depend on Escape alone (Escape leaves fullscreen) | SDK page | pass | P and the menu button also pause; the season test opens the menu by the button and by the keys. The game does not ask for fullscreen. |
| 32 | No threads, no service worker, no WebGPU-only path to declare | runtimes | pass | None used: one script on the main thread, WebGL2. |

## A desktop game for mouse and keyboard

| # | Requirement | Source | Result | How it was checked |
| --- | --- | --- | --- | --- |
| 33 | Fully playable with mouse and keyboard, in a desktop browser | jam rule 05, rules §06 | pass | Season test: the whole first season and two seeded winters from the first screen to the summary by mouse alone and by keyboard alone at 1280x720, in Chrome and in WebKit, both endings, the page compared with the rules module after every charge, Noon and night. Jam test, `inputs`: the same by mouse, by keys, and alternating the two. |
| 34 | Not touchscreen-only | rules §06, packaging | pass | As above. Touch is a third way to play, not the only one; `opengame check` reports no `platform-desktop` finding. |
| 35 | Responds to the window being resized | jam rule 05 | pass | Jam test, `sizes`: one page resized 63 times, on the first screen, at dawn, while a charge slides, in mid-slide at noon watched from the valley, on the result, in the night and at the next dawn, to sizes from 200x200 to 3840x480 and 480x1600: the picture follows every time and the season ends as the rules say. |
| 36 | Fills 1920x1080, 1366x768, 2560x1440, 3440x1440 and 1024x640 "instead of letterboxing itself into a corner", loaded at each and resized without a reload | rules, limits | pass | Jam test, `sizes`: loaded at each of the five (and at 800x600 and 640x480) the canvas is the window's size, nothing scrolls, and Start, the menus, Noon and all twenty start cells are inside the window and take a click. Season test, `layout`: no text or control overlaps or is cut off at each. |
| 37 | No portrait lock; not made for an upright phone | packaging | pass | No `screen.orientation.lock`; the page is laid out for a wide window first. |
| 38 | Controller support is optional | jam rule 05 | pass | None, by choice. |
| 39 | A bot "gets past your menu and plays with the controls" in 20 seconds | limits | pass | Jam test, `bot`: pressing only Enter, Space and the arrow keys from the first screen it is in Dawn 1 after 0.4 s and has fired a charge after 4.0 s. A click on Start does the same. A right click, a middle click and the wheel open nothing, scroll nothing and fire nothing; a click beside the canvas does not take the keyboard away. |
| 40 | Browser zoom from 80% to 150% | (the brief) | pass | Jam test, `zoom`: a 1920x1080 window at 80, 90, 100, 110, 125 and 150%: the picture fills it at the screen's own pixels and every control and start cell is inside. |
| 41 | A hidden tab | (the brief) | pass | Jam test, `hidden`: the sound engine is suspended while the page is hidden and runs again when it is shown; the game's clock does not jump; the gap is not taken for a slow machine. |
| 42 | Sound only after the first input | (the brief; browsers' autoplay rules) | pass | Jam test, `sound`: no sound engine exists before the first key or click, and moving the mouse does not make one; it starts with either and M mutes it. |

## What may and may not be in a game

| # | Requirement | Source | Result | How it was checked |
| --- | --- | --- | --- | --- |
| 43 | No account, sign-in, email, key or invite code | jam rule 03, rules §06 | pass | None. The only text field takes a winter's seed; `opengame check` raises no `review-signal`. |
| 44 | Free: no payments, tips, donations, card details, or links to a page with them | rules §06 | pass | None; the game has no outside link. |
| 45 | No crypto: wallets, tokens, NFTs, chains, mining | rules §06 | pass | None. |
| 46 | No ads, no portal SDK, no ad pixels, no session recording | rules §06 | pass | None; the game makes no network request. |
| 47 | Tell players if the game sends their IP address to a server | rules §07 | pass | It sends nothing to anyone, so there is nothing to tell. |
| 48 | Everything shipped is owned or licensed: art, audio, models, fonts, code | jam rule 07, rules §06 | pass | [LICENSES.md](LICENSES.md): three.js (MIT), Barlow Condensed and Caveat (SIL OFL 1.1); everything else is made by the game's own code. |
| 49 | Third-party work credited "the way its license asks, in the game or on its page" | jam FAQ | pass | `LICENSES.txt` in the folder carries the three licence texts in full; the game's Credits card (first screen, pause menu, summary) names the works, authors and licences; the MIT notice is also named at the top of `game.js`. The season test opens the card. |
| 50 | AI tools used only within their own terms | rules §07 | Joe | No image or audio model made anything that ships. The code was written with coding agents; the jam's entry form asks which models made the game, and that answer is Joe's. |
| 51 | No malware, mining or attack code; passes a malware scan | rules §07, "What we check" | pass | Four small text files, all readable; the scan itself is theirs: at review. |
| 52 | No sexual content, hate speech, harassment, or violence against real people or groups | rules §07 | pass | A ski patroller sets off avalanches on an invented mountain; four invented people speak in single lines. The slur check in `opengame check` passes on the title. |
| 53 | A complete game, not a prototype or tech demo: "cohesive and polished, with a clear objective or a replayable gameplay loop" | jam rule 09 | pass | A twelve-dawn season with a taught start, scoring against a solved best, medals, two endings, and 80 more winters by seed. The agent playtest's judgment is theirs: at review. |
| 54 | Kind is `game` (not a decomp or a mod) | packaging | pass | An original game. |

## For Joe at entry (not something a build can pass or fail)

| # | Requirement | Source | Result | Note |
| --- | --- | --- | --- | --- |
| 55 | Created during the jam (after Nov 17, 2026, 9:00 pm PT); no pre-existing game-specific levels or systems | jam rule 01 | Joe | The repository's history is the record; the jam may ask for it. |
| 56 | An individual, 18 or over, one account, not in an excluded place; at most two entries | jam rule 08, rules | Joe | |
| 57 | One genre track picked; the models the game was made with listed; a description | jams guide | Joe | Suggested genre: Puzzle & casual (`puzzle-casual`). Title 3 to 40 characters, tagline up to 140, description 40 to 500. |
| 58 | The deploy begins before the close and is confirmed within a day after it | rules, jams guide | Joe | Limits to plan round: 5 deploys in any 24 hours, 5 reviews a UTC day, a preview lives one day. |
| 59 | If it wins, the game stays on OpenGame for a year | jam FAQ | Joe | |

## The OpenGame CLI's local check

`@opengamehq/cli` 0.13.14 (Apache-2.0) was installed into a scratch folder outside the repository with `npm install --ignore-scripts`, and only its local commands were run: `init` (writes `opengame.json` beside a copy of the build), `check` and `dev`. They ran signed out; `login`, `setup`, `deploy`, `publish` and `submit` were not run, and no account exists. `init` and `check` ask the server once whether OpenGame is open; they send no file.

```
$ opengame init proj --title "Powder Keg" --output jam --genre puzzle-casual --players single
$ opengame check proj --json
```

```
Browser compatibility needs a playtest. Built with Three.js r184, from window.__THREE__ registration in game.js. Static browser exports from any engine, or none, go to review, where a playtest checks that this one runs. Every game must pass the same runtime and safety checks before publication.
OpenGame account integration is optional. Players can keep local progress without an OpenGame account. Integrate the SDK for account-backed scores, sign-in and optional public profiles. Confirm these features in a hosted playtest before describing them to players.
Checked 4 files (884 KiB)
No blockers in 4 files. Server packaging checks still run before a preview.
Next: opengame dev proj to play it locally, then opengame deploy proj for a private preview.

$ opengame whoami --json
{ "type": "error", "code": "not_signed_in", "message": "Run opengame login, or supply OPENGAME_TOKEN.", "exitCode": 3 }
```

As JSON the same check returns `"ok": true`, `"findings": []`, `"files": 4`, `"bytes": 905661`, and the two notices `platform-engine` and `platform-account`. The manifest `init` wrote, which phase 5 can reuse, was: title "Powder Keg", genre `puzzle-casual`, kind `game`, players `single`, `build.output` the build folder, the rest left to `auto`.

The two notices are information, not problems: the first says a playtest decides whether a three.js game runs (it does: lines 19 to 27), the second that the SDK is optional.

`opengame dev proj` then served the folder under the 2027-03 contract's headers for line 26.

## What only the jam's review can settle

- Line 24 and 25: the jam measures memory and frame rate on its own GPU, which it does not name.
- Line 22: without the SDK's `og.ready()` call the jam estimates time to playable "from when the frame stops changing". The first screen is a live view of the mountain (snow in the air, the lift turning), so the estimate may come later than the 0.6 s it really takes. Adding the SDK is optional and was not part of this phase; if the first review warns on time to playable, calling `og.ready()` after the first frame is the fix.
- Line 51 to 53: the malware scan, and the bot's and the agent's playtests.
- Lines 55 to 59 are Joe's.
