# duskline-courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/janmesli123/duskline-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/janmesli123/duskline-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Duskline Courier is a golden-hour mail flight over the Sable archipelago.
You fly Sablewing, a cream-and-ember high-wing mail plane, through three
sorties at last light: thread six courier rings over the home waters,
drop mail crates on four island villages, then take the Storm Ledger —
eight tight rings in a rising crosswind on three-quarter tanks. Every
sortie ends the same way: bring her home and put her on the Port Sable
strip in one piece, graded S to D on objectives, time, fuel left,
damage and the quality of the landing.

The whole game is hand-written JavaScript on a 2D canvas — a software
3D renderer with a heightfield archipelago, sun-glitter sea, lit
villages, a rotating lighthouse beam and a low-poly airframe. No
libraries, images, fonts or audio files; the engine growl and slipstream
are synthesised with WebAudio. It plays offline from static files.

How to fly:

- Arrows or WASD — pitch and roll (bank to turn)
- SHIFT / CTRL (or R / F) — throttle up and down; mouse wheel works too
- Mouse drag — steer; C — chase / cockpit view with lit gauges
- SPACE — drop a mail crate; B — brakes on the strip
- P — pause and controls; M — mute; ENTER — start / fly again

Watch the fuel gauge and the stall: slow flight mushes, the nose drops,
and heavy arrivals bend the aeroplane. Crosswinds drift your crates, so
lead the village green.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 in desktop Chrome
```

Or serve the `game/` directory with any static file server and open
`game/index.html`. Node 22.18 or later runs `main.ts`, which copies
`game/` and `screenshots/` to the output directory and writes
`dossier.json` with the kit library in `vendor/`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
