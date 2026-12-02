# CLAUDE.md

## What we are building

Speaker Planner: a browser tool for audio crews planning main and delay
speakers in a rectangular room. You enter the room size (width, length,
height) and surface materials, place speakers and listener positions, and
the simulator shows the predicted level across the room (direct sound,
early reflections and the diffuse reverberant field), the delay time for
each delay speaker, and an arrival-time picture at any point. A separate
speaker profile creator builds and validates the speaker library.

## Commands

- `npm run dev` starts the app locally.
- `npm test` runs the tests once. `npm run test:watch` re-runs on save.
- `npm run check` runs the type check, the linter and the tests. Run this
  before saying a task is finished.
- `npm run serve` builds the app and serves it with the project API from one
  Node process (default http://127.0.0.1:8787, `PORT`, `HOST`, `DATA_DIR`).

## Tech choices

- React and TypeScript, built with Vite. Tests use Vitest.
- All the maths runs in the browser. Projects and the speaker library are
  kept in `localStorage` and can be exported as JSON.
- A small project server in `server/` (plain Node `.mjs`, built-in modules
  only, JSDoc-typed and type-checked) saves projects as JSON files in
  `server-data/` (git-ignored). No database. Every save is a new version
  holding the project and a simulation summary (`src/model/summary.ts`).
  In development it runs inside the Vite dev server at `/api`. It has no
  logins: run it only on a trusted network.
- The room is drawn with SVG. The level map is painted to a canvas and
  placed inside the SVG as an image.
- Icons come from `lucide-react`. No other icon library, no emoji as icons.
- Ask before adding any new dependency.

## Where code goes

- **All maths lives in `src/acoustics/` as pure functions: numbers in,
  numbers out. No React, no DOM, no `localStorage` in that folder.** Every
  file there has a `.test.ts` beside it. If a component needs a number,
  it calls a function from `src/acoustics/`; it never does acoustics
  itself. This keeps every formula testable against hand calculations and
  stops the same formula being written twice, slightly differently.
- Data types for speakers, rooms and projects: `src/model/`.
- Speaker file parsing and validation (pure, tested): `src/speakers/`.
- Screen components: `src/components/`. `src/App.tsx` wires them together.
- Web Audio for the Listen tab: `src/audio/` (signal generation is pure and
  tested; `engine.ts` is the browser-only graph). What a listener should hear
  is decided in `src/acoustics/listen.ts`, not in the component.
- "Show me the maths" (`src/components/Maths.tsx`) lays out numbers from
  `working.ts`, `autoDelay` and `precedenceSteps`; it never computes its own.
  Discussion questions for students live in `src/components/questions.ts`.
- Listening playback (`src/audio/impulse.ts`): each reflection keeps its
  energy, but with "Smooth reflections" on, half is the impulse and half a
  decaying noise tail of time constant 1.5 ms × bounces. This only changes
  the sound, never a predicted level.
- 3D view: camera maths in `src/view3d/` (pure, tested), drawing on a 2D
  canvas in `src/components/View3D.tsx`. No 3D library.
- The worked sheet (`src/components/WorkedSheet.tsx`) shows numbers from
  `src/acoustics/working.ts`, which must equal what the simulator uses.
- Example speaker data: `data/`. The app ships with the same models built in.

## Units and conventions

- Distance metres (m), time milliseconds (ms) except reverberation time in
  seconds (s), level dB SPL, power watts (W), temperature °C, angles degrees.
- Origin (0, 0, 0) is the bottom-left corner of the room at floor level,
  viewed from above. x runs across the room (width), y runs along it
  (length, away from the stage), z runs up. The stage is at y = 0.
- Speaker aim: azimuth 0° points along +y (down the room), positive
  turns towards +x. Tilt is degrees downwards from horizontal.
- On screen: dB to 1 decimal place, ms to 1 decimal, metres to 1 decimal
  (2 for coordinates in forms), watts to whole numbers, RT60 to 2 decimals.
- Australian spelling in the interface ("metres", "colour").

## The acoustics rules

- **Speed of sound:** `c = 331.3 + 0.606 × T` (m/s, T in °C). Default 20 °C.
- **SPL from one speaker:** `SPL = sensitivity + 10·log10(P) − 20·log10(d)`
  plus the off-axis attenuation (below). Distances under 0.1 m are treated
  as 0.1 m. 0 W (or less) gives −Infinity, meaning silent.
- **Combining:** energy sum, `10·log10(Σ 10^(Li/10))`. −Infinity terms are
  ignored; an empty list is −Infinity. We never add coherently (no +6 dB).
- **Delay time:** `delay = (d_main − d_delay) / c × 1000 + offset`, both
  distances 3D to the same reference point, d_main to the nearest main
  speaker. Default reference is the delay speaker's own position
  (d_delay = 0); a listener can be chosen instead. Never negative: clamp at 0.
- **Offset** (`offsetMode`): `fixed` adds `offsetMs` (15 ms) to every delay.
  `auto` (default) chooses it per delay speaker from level
  (`src/acoustics/delays.ts` `autoDelay`):
  1. Check point: the reference listener if one is chosen, otherwise where
     the speaker's axis meets the listening height (10 m ahead if aimed at
     or above the horizon), kept inside the room.
  2. ΔL = delay speaker's direct level − loudest main's direct level there.
  3. Needed gap there: `(ΔL + margin) / max × W/3`, capped at W/3 (0 if
     ΔL + margin ≤ 0). W is the echo window, max is `significanceDb`
     (10 dB), margin `haasMarginDb` (3 dB).
  4. `offset = max(minOffsetMs, needed gap − gap the alignment already
     leaves at the check point)`; `minOffsetMs` default 2 ms.
  Warn when ΔL > max: no gap can hold it, so turn it down.
- **Amplifier power for a target:**
  `P = 10^((target + headroom − sensitivity + 20·log10(d)) / 10)`.
  Default headroom 10 dB. "Twice as loud" means +10 dB.
- **Directivity:** if a speaker model has measured polar data, interpolate
  it linearly (horizontal and vertical attenuations add). Otherwise use the
  coverage angles: `att = −6 × (θ / (coverage/2))²` per plane, so the
  coverage edge is −6 dB, floored at the model's rear rejection (default
  −25 dB). Q comes from `Q = 180 / asin(sin(H/2)·sin(V/2))`, DI = 10·log10(Q).
- **Early reflections:** image-source method for the rectangular room, up
  to a set order (default 2, max 4). Each bounce multiplies energy by
  `(1 − α)(1 − s)` for that surface (α absorption, s scattering). The image
  uses the speaker's directivity towards the image direction.
- **Diffuse field:** sound power `Lw = SPL1m(on axis) + 10·log10(4π/Q)`.
  Energy not tracked specularly goes to the diffuse field:
  `D = (1−ᾱ)/ᾱ − Σ_{k=1..N} ((1−ᾱ)(1−s̄))^k`, `Ldiffuse = Lw + 10·log10(4D/S)`.
  With N = 0 this is the Hopkins–Stryker reverberant level. ᾱ and s̄ are
  area-weighted; ᾱ includes air absorption as `4mV/S`; ᾱ is clamped to
  [0.01, 1].
- **Air absorption:** `m` (1/m, intensity), default 0.0012 (about 1 kHz,
  20 °C, 50 % RH). Adds `10·log10(e)·m·d` dB loss on every path.
- **RT60:** Sabine `0.161·V / (Sᾱ + 4mV)`; Eyring shown alongside.
- **Precedence and echo** (`src/acoustics/precedence.ts`, `localise` /
  `precedenceSteps` in simulate.ts): uses direct arrivals only (electronic
  delay + travel time). "Significant" means within `significanceDb`
  (default 10 dB) of the loudest direct arrival.
  - Echo window W depends on `programme`: `speech` uses
    `precedenceWindowMs` (30 ms); `transient` (default: clicks, claps,
    drums, most live music) uses `transientWindowMs` (10 ms). Echo
    thresholds for clicks are roughly 5–10 ms and for speech 30–50 ms
    (Litovsky et al. 1999 review); these are approximations and settings.
  - Echo risk if any significant arrival comes more than W after the first.
  - Haas allowance: how much louder a later arrival may be and still fuse,
    `A(t) = max × t / (W/3)` for 0 < t < W/3, then `max` up to W
    (max = `significanceDb`). A straight-line simplification of Haas (1951),
    scaled to the window. Needs a human check against the literature.
  - "Pulled" if the first significant arrival is a delay speaker, or a delay
    speaker is louder than the loudest main by more than A(its lag).
    Within 1 ms the two simply sum (no pull). Otherwise "stage".
  - The Listen lab zones use the same rules (`pairVerdict`).
- **The map** (`simulateGrid`) uses a fast path (`quickLevels`) that must
  give the same numbers as `analysePoint`; a test checks this.

## Assumptions and what is out of scope

- Single broadband level (about 1 kHz). No per-frequency bands, no
  interference/comb filtering, no phase. Levels add as energy.
  **Exception, agreed by the supervisor:** the listening demo's playback
  (not the planner) can use seven octave bands, 125 Hz to 8 kHz
  (`src/acoustics/bands.ts`, `src/audio/filters.ts`). Each material has
  typical published band absorption whose 1 kHz value is its broadband
  value; an edited surface keeps the material's shape scaled to its new
  1 kHz value. Scattering rises with frequency by a generic factor
  (0.3, 0.5, 0.7, 1, 1.3, 1.6, 2 × the 1 kHz value, max 0.95). Air
  absorption per band follows ISO 9613-1 at 20 °C, 70 % RH, scaled so 1 kHz
  equals the project's m. At 1 kHz the playback equals the planner.
  These band figures need a human check.
- The room is always a rectangular box. Surfaces are flat; scattering is a
  statistical number, not geometry. No balconies, columns or audience
  shadowing. "Open air" is a surface with α = 1.
- Material and scattering values are typical published mid-frequency
  figures and are editable per surface; they are not measurements.
- No subwoofers, no power compression, no amplifier clipping model; we only
  warn when power exceeds the model's continuous rating or the predicted
  1 m level exceeds max SPL.
- If asked to build something on this list, say it is out of scope here
  and ask before doing it.

## Speaker data

- `data/speakers.real.json` holds real models from manufacturers' published
  data. `data/speakers.example.json` holds the made-up teaching models.
  Both ship built in; the default project uses real Martin Audio models.
- A **speaker model** (library): `id`, `manufacturer`, `model`,
  `description`, `powered`, `sensitivityDb` (1 W/1 m), `powerContinuousW`,
  `powerPeakW`, `maxSplDb` (continuous), `maxSplPeakDb`, `impedanceOhms`,
  `coverageHorizontalDeg`, `coverageVerticalDeg` (−6 dB), optional
  `rearRejectionDb`, optional `polar: { horizontal: [{angleDeg, db}],
  vertical: [...] }` (dB relative to on-axis, 0 to 180°, symmetric),
  `source`, `notes`.
- Only the two coverage angles are required, plus at least one of
  sensitivity, continuous max SPL or peak max SPL. `null` or a missing
  figure means **not published**, never zero. Do not invent figures.
- **Two ways to drive a speaker.** With a sensitivity, the placed speaker
  sets watts and `SPL1m = sensitivity + 10·log10(P)`. Without one (L-Acoustics,
  d&b, powered boxes), it sets its on-axis level at 1 m directly, starting
  6 dB below its continuous max. Both become one 1 m level for the simulator.
- **Continuous max** at 1 m: published `maxSplDb`; otherwise
  `maxSplPeakDb − 6 dB` (crest factor); otherwise sensitivity + 10·log10
  (rated power). Warn when the 1 m level is above it, or above the peak.
- A **placed speaker** (room): `id`, `name`, `modelId`, `role` (main or
  delay), `powerW`, `levelDb` (null = default), `x`, `y`, `z`,
  `azimuthDeg`, `tiltDeg`, and for delays `delayReference` (`self` or a
  listener id) and optional `manualDelayMs`.
- Imports are validated in `src/speakers/`. Each bad field is reported by
  speaker and field name; bad speakers are skipped, good ones load. Limits:
  sensitivity 70–130 dB, power 1–50 000 W (peak 200 000), max SPL 80–160 dB
  (peak 170), coverage 5–360°, impedance 1–100 Ω. Peak below continuous is
  an error. A broken file never crashes the app.

## How we work

- Small, pure functions first, with tests, then the screen.
- `src/acoustics/hand-calculations.json` is the test data. Every expected
  number in a test is read from that file, never typed into the test.
  Do not change existing numbers in it. If a test fails, fix the code. If
  you think a number is wrong, say so and stop; a person decides.
- New cases may be proposed, but only added once a person agrees.
- When unsure about the physics, say so and cite the formula used; do not
  invent constants. Put any new constant in this file.

## Definition of done

- `npm run check` passes.
- New maths has tests reading from `hand-calculations.json` or stating a
  rule (for example "6 dB per doubling of distance").
- The feature has been seen working in `npm run dev`.
- Commit with a message that starts with a verb.
