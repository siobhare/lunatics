# Lunatics 3D: Earthlings

A 3D arcade game about an astronaut with a flashlight on tiny round planets. The lunatics are afraid of light: keep one in the beam until it runs fast enough to leave the planet and pop in space.

**[▶ Play in the browser](https://siobhare.github.io/lunatics/)** · [Download](https://github.com/siobhare/lunatics/releases/latest) · [Русская версия](README.md)

![Devonian Earth](docs/screenshots/earth.jpg)

## Download

Builds are in [Releases](https://github.com/siobhare/lunatics/releases/latest): Windows 10+ (64-bit), Android 7+ and a single HTML file for the browser. The downloaded game works offline. Its interface and voices are in Russian. The builds are not signed with a commercial certificate, so Windows and Android will warn about an unknown developer.

## Features

- 13 planets, each with its own sky, rocks, theremin tune and king
- Devonian Earth with 13 labelled prehistoric animals, lakes and early land plants
- hills that make escape easier and hollows that make it harder
- meteorites, geysers, twisters and blizzards
- mouse and keyboard or touch

## Controls

| Action | Computer | Phone |
| --- | --- | --- |
| Walk | `W` `A` `S` `D` | left half of the screen |
| Aim the light | mouse | right half of the screen |
| Flash | left click or `F` | ⚡ |
| Turbo beam | hold left button or `Shift` | hold 🔋 |
| Grab and throw | right button or space | 🧲 |
| Camera | `Q` `E`, wheel | none |
| Pause | `Esc` | ⏸ or Back |

## Build from source

Requires Node.js 22.12 or newer.

```
npm ci
npm run dev      # play in the browser
npm test         # run the test suite
npm run build    # single file in dist/index.html
```

## Copyright

© 2026 siobhare. All rights reserved. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
