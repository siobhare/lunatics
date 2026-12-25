# Lunatics 4D

A 3D arcade game about an astronaut with a flashlight on tiny round planets. The lunatics are afraid of light: keep one in the beam until it runs fast enough to leave the planet and pop in space.

**[▶ Play in the browser](https://siobhare.github.io/lunatics/)** · [Download](https://github.com/siobhare/lunatics/releases/latest) · [Русская версия](README.md)

![Menu: the astronaut lights up the lunatics](docs/screenshots/menu.jpg)

## Download

Builds are in [Releases](https://github.com/siobhare/lunatics/releases/latest): Android 7+ and a single HTML file for the browser. The downloaded game works offline. Its interface and voices are in Russian. The app is not signed with a commercial certificate, so Android will warn about an unknown developer. This version has no Windows build: on a computer, play in the browser.

## Features

- 13 planets with 8 levels each, unlocked one by one
- Devonian Earth with 13 labelled prehistoric animals, lakes and early land plants
- two players on one screen
- three difficulties, a daily challenge and endless mode
- workshop, wardrobe, album, awards and a local leaderboard
- a theremin tune for every planet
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
| Quit | Pause menu | ✕ |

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
