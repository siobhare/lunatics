# Сторонние компоненты

Права на игру описаны в [LICENSE](LICENSE). Перечисленное ниже принадлежит другим авторам.

| Компонент | Где используется | Лицензия |
| --- | --- | --- |
| [Three.js](https://threejs.org) | графика, входит во все сборки | MIT |
| [Rubik](https://github.com/googlefonts/rubik) | шрифт, `src/fonts` | SIL OFL 1.1, [текст](src/fonts/LICENSE-Rubik.txt) |
| [Electron](https://www.electronjs.org) и Chromium | сборка для Windows | MIT и другие, тексты лежат рядом с программой в `LICENSE` и `LICENSES.chromium.html` |
| [NSIS](https://nsis.sourceforge.io) | упаковка сборки для Windows | zlib/libpng, модуль LZMA под CPL 1.0 |

Реплики лунатиков озвучены синтезатором [Piper](https://github.com/rhasspy/piper) с голосами `ru_RU-dmitri-medium` и `ru_RU-denis-medium`. Голоса обучены на наборе [NabuCasa voice-datasets](https://github.com/NabuCasa/voice-datasets), CC0. Затем высота и тембр изменены сценарием `tools/voices.py`. Сам синтезатор в игру не входит.

Модели, текстуры, музыка и остальные звуки создаются кодом игры.

## Three.js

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
