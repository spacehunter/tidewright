# Licences

Everything in this repository is original work for Tidewright, except what is listed here.

## three.js

- Files: `vendor/three/three.module.min.js`, `vendor/three/three.core.min.js`
- Version: r183 (npm `three@0.183.2`), the unmodified minified ES module builds from the package's `build/` folder
- Source: https://github.com/mrdoob/three.js
- Licence: MIT. The full text is in `vendor/three/LICENSE` and is repeated below.

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Storyboard panels

- Files: `docs/storyboard/tw_panel_01.jpg` to `tw_panel_11.jpg`
- Concept paintings made for this project with Qwen-Image 2512 and its 4-step Lightning LoRA
  (both Apache-2.0, which places no restriction on the images). They are design reference only;
  the game draws its scenes live and ships none of them.

## Sound, fonts, images in the game

- Sound is synthesised in the browser with the Web Audio API. There are no audio files.
- Text uses the fonts already on the player's machine (Georgia, falling back to a serif).
- The game loads no images: the sea, the rock and the Moon are drawn by shaders.
