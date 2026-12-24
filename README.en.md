# Lunatics

A 3D arcade game about an astronaut with a flashlight. At night the lunatics crawl out of their moon burrows, and all of them are afraid of light. Catch one in the beam and it panics, runs and bursts against the wall.

**[▶ Play in the browser](https://siobhare.github.io/lunatics/)** · [Download](https://github.com/siobhare/lunatics/releases/latest) · [Русская версия](README.md)

![Battle on Mars](docs/screenshots/battle.jpg)

## Download

Builds are in [Releases](https://github.com/siobhare/lunatics/releases/latest): Windows 10+ (64-bit), Android 7+ and a single HTML file for the browser. The downloaded game works offline. Its interface and voices are in Russian. The builds are not signed with a commercial certificate, so Windows and Android will warn about an unknown developer.

## Features

- 12 planets, 96 levels and 23 kinds of lunatics
- 6 kings, each with its own attack
- two players on one screen
- a daily challenge with the same conditions for everyone
- up to 12 player profiles with a shared ranking on one device
- mouse and keyboard, touch or gamepad (second player)

## Controls

| Action | Computer | Phone |
| --- | --- | --- |
| Walk | `W` `A` `S` `D` or arrows | left stick |
| Aim the light | mouse | right stick |
| Flash | left click or space | «Вспышка» |
| Turbo beam | hold left button | hold «Турбо» |
| Grab and throw | right button | hold «Схватить», turn, release |
| Camera | `Q` `E`, wheel | two fingers |
| Pause | `Esc` | top button or Back |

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
