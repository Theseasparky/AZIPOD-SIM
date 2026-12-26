# ShipShape audit

Audited: version 5.10.0, branch `claude/charming-feynman-kh8kiz`, December 2026. No app code, dependency, config or deployment was changed.
The GitHub remote is `Theseasparky/AZIPOD-SIM`, not `VOLARtech/AZIPOD-SIM` as the brief says.

## 1. Verdict

The physics core is sound: signs, reference frames, timestep, determinism and symmetry all passed scripted checks, and every graded IMO manoeuvring limit in deep water is met. The weak points are around it: what the predictor is told, what happens when control changes hands, and how phones show the non-Azipod bridges. The five things that matter most:

1. **The predictor ignores the stern thruster** (F1). On the ro-pax with both thrusters to one side it was 6.7 m and 5.8° wrong after 60 s.
2. **Leaving joystick mode drops the bow thruster and rewrites the starboard pod** (F2). A ship held steady in 20 kn of wind was turning at 33°/min one minute later.
3. **On a phone, the wheel and several STOP buttons are off-screen** for rudder ships and other non-Azipod stations (F3).
4. **The default ship, Spirit, has no manoeuvring validation** and turns wider, with much smaller overshoots, than the one comparable published model test (F4).
5. **Failure feedback can mislead** (F5): a flooding ship shows a green "Landed gently".

No finding was rated Critical.

## 2. Findings

VERIFIED means reproduced by running it, or a plain fact in the files. SUSPECTED means the evidence is incomplete. Effort: S under a day, M a few days, L longer (for a developer).

### High

| ID | Area | Label | Evidence | User impact | Proposed fix | Effort |
|---|---|---|---|---|---|---|
| F1 | Predictor | VERIFIED | `requestPrediction` in `src/main.ts` builds `cmd: { pods, bt, mode }` without `sbt`; `src/physics/predict.ts:63` expects it. In the app, ro-pax, both thrusters full to one side: 4.3 m/3.2° wrong at 45 s, 6.7 m/5.8° at 60 s. In scripts, passing `sbt` cuts the ro-pax and shaft-line cruise ship errors to about 0. | Wrong forecast during berthing on ropax, cruise-shaft, superyacht, ahts, my40, my50, my90 | Pass `sbt`; add a test comparing predictor and simulation for every actuator | S |
| F2 | Controls | VERIFIED | `setLever` in `src/main.ts` copies the port pod's order to the starboard pod and sets `cmd.bt = 0`. In the app, POS HOLD in 20 kn beam wind: pods 77°/−63° and bow thruster 0.93 became 79°/79° and 0. After 60 s: 33°/min. | One tap on the mode button, next to ZERO, loses control of a ship held off a berth | On leaving JOY, go to INDEP with the current pod and thruster orders kept; make LINKED a deliberate choice | S |
| F3 | Phone | VERIFIED (emulated) | At 390 px the container ship's station is 923 px wide in a 358 px window. The right part of the wheel, "Rudder 5° to starboard", bow thruster, STOP and MIDSHIPS are off-screen. Ro-pax, fast cat and my50 are the same; the ASD tug's ALL STOP is off-screen. Scrollbar hidden (`src/style.css:347`). [Image](img/phone-helm-clipped.png), [ro-pax](img/phone-ropax-clipped.png) | Cannot see telegraph and full wheel together. Nothing shows that the panel scrolls | Phone layout: telegraph and wheel fit one screen, STOP always visible, thrusters on a second page | M |
| F4 | Physics | SUSPECTED (numbers VERIFIED) | Spirit from 16 kn, 35°: advance 2.63 L, tactical diameter 3.42 L; 10/10 first overshoot 1.5° (from full speed). Kim et al. 2013, twin-pod cruise ship, free-running model: 2.25 L, 2.20 L (as quoted in the repo's docs), 5.0°. With Lady's captive-test hull, Spirit gives 2.14 L, 2.11 L, 2.1°. ±20 % on any one linear hull derivative moves the overshoot only between 1.3° and 1.7°. | The default ship may feel too stable in yaw, so trainees learn too little counter-steering | Find sea-trial or pilot-card data for the real ship. Until then say on the ship card that her turning is unvalidated. Then review yaw damping and pod strut lift | L |

### Medium

| ID | Area | Label | Evidence | User impact | Proposed fix | Effort |
|---|---|---|---|---|---|---|
| F5 | Feedback | VERIFIED | `updateFlag` in `src/main.ts` shows the last contact for 20 s ahead of any alert. After an impact at 205 cm/s and hull breaches, the banner read "Landed gently" in green while UKC was −0.8 m. Only the DAMAGE button showed trouble. [Image](img/landed-gently-while-flooding.png) | Praises a wrecked ship; hides the flooding alarm | Rank by severity; never show "good" while damaged or aground | S |
| F6 | Predictor | VERIFIED | In POS HOLD the forecast freezes the present thrust. In the app, 20 kn beam wind: 2.9 m/6.2° wrong at the default 60 s. In scripts: 38 m/26° at 120 s and 83 m/41° at 180 s, reachable with a longer ghost interval. The offshore vessel after pressing its AUTO control: only 1.2 m/1.2° at 60 s. | Ghost shows a held ship swinging away | Run the hold controller inside the prediction, or label the ghost "if hold drops out" | M |
| F7 | Predictor | VERIFIED (cause SUSPECTED) | Water depth 1.3 × draught, 10 kn, pods 15°: 17.8 m/3.2° wrong at 180 s, against about 1 m in deep water. The job sends raw depth, probably without squat. | Forecast drifts in shallow channels | Send squat-corrected depth, then re-measure | S |
| F8 | Trials table | VERIFIED | Spirit and Lady at 1.2 × draught show "NaN L", "0 °/min", "NaN L aft of FP". `src/physics/trials.ts` stops the turn at 900 s, before 540° is reached. The other 25 ships run are fine. [Image](img/trials-nan.png) | Damages trust in the page meant to build it | Longer limit; show "not reached" | S |
| F9 | Instruments | VERIFIED | FWD and AFT lateral speeds show "—" until a setting is found under Sensors & display. | A captain berthing lacks the two most useful numbers | On by default for ships whose bridge would have them; otherwise hide the cells | S |
| F10 | Time | VERIFIED | Speed multiplier is saved: 8× before a reload was still 8× after, and running. | Next session starts at 8× under way | Always start at 1× | S |
| F11 | Time | VERIFIED (throttled CPU) | `src/main.ts:1286` caps a frame at 0.1 s. At 4.2 frames/s the simulation ran at 0.42 of real time; at 9.4 frames/s, 0.9. No warning is shown. | Slow devices teach wrong timing | Step from the wall clock up to a safe limit; show "running slow" beyond it | S |
| F12 | Keyboard | VERIFIED (simulated blur) | No `blur` handler clears held keys. With W held, focus lost at 17 % rpm and no key-up, the order reached 89 % 1.8 s later. | Alt-tab can leave the pods running up to full | Clear the key set on `blur` and when the tab is hidden | S |
| F13 | PWA update | VERIFIED | With an old page open, the new service worker takes over and removes old files. Opening 3D then failed with a 404 and the text "3D view could not start on this device". | Blames the device; 3D is dead until reload | On a failed chunk load, offer "Reload for the new version" | S |
| F14 | Offline | VERIFIED | One online visit, then offline: the default PortMiami chart was missing and the app fell back to Amsterdam with a message. Charts fetched before the worker takes control are not cached. | "Works offline" fails for the scenario just used | Cache the current chart once the worker is ready; add "Save for offline" | M |
| F15 | Mooring | VERIFIED in script | One set of line values for all ships (`LINE` in `src/physics/mooring.ts`): 100 t breaking load, 16 t winch. A 50 ft yacht with a wind load near 1 t had 43 t in one line and parted another when heaving. | Unreal on small craft | Scale by ship size | S |
| F16 | Onboarding | VERIFIED | The simulation runs behind the welcome card, ship moving at 5 kn. On the first-ever menu open, all 16 sections appear under "Ships" because no tab is set. [Image](img/first-menu-open.png) | Newcomer starts mid-manoeuvre, then meets a very long menu | Pause until dismissed; set the Ships tab on start | S |
| F17 | Recovery | VERIFIED | No restart button. After a wreck the player must reopen the menu and pick the scenario again. | Slow retry, which is the core training loop | RESTART button, also offered after grounding or heavy contact | S |
| F18 | Predictor scope | VERIFIED | Gusts: 5.7 m error at 180 s. The on-board source adds 1.6, 3, 6.5 and 10.6 m at 30, 60, 120 and 180 s. | Expected, but not shown | Draw an uncertainty band | M |
| F19 | CI | VERIFIED | `.github/workflows/pages.yml` runs only on push to main or by hand. No browser test, accessibility check or linter. `npm run golden` covers three ships. F1, F2 and F8 passed CI. | Faults reach the live site | Run tests on pull requests; add a small browser smoke test and predictor-against-simulation tests | M |

### Low

| ID | Area | Label | Evidence | Proposed fix | Effort |
|---|---|---|---|---|---|
| F20 | Touch | VERIFIED | Pod and thruster nudge buttons are 30 × 30 px; top buttons 32–38 px high. The automated check passes, but 44 px suits a moving bridge better. | Enlarge on touch screens | S |
| F21 | Controls | VERIFIED | In JOY mode eight pod nudge buttons stay visible and do nothing. "STICK" is coloured port red, "PODS" starboard green. [Image](img/phone-joystick-tugs.png) | Hide them; neutral colours | S |
| F22 | Controls | VERIFIED | Pod numbers show the actual value only, unlabelled. With 291°/80 % ordered, the text read 325°/41 %. [Image](img/night-order-vs-actual.png) | Show order and actual | S |
| F23 | Controls | VERIFIED | Space behind the open menu un-pauses the simulation; 1.6 s ran unseen. | Ignore Space while the menu is open | S |
| F24 | Phone | VERIFIED | The tug panel covers the ship; PORT/STBD labels are hidden; the "not for navigation" strip is cut off. | Lower panel, short labels, wrapped strip | S |
| F25 | Docs | VERIFIED | Ship count is 25 in the text, 29 entries in code (some are load variants). README says thirty scenarios; code has 48. TECHNICAL.md gives 7.5°/s pod slew; Spirit and Lady use 6°/s. The fleet table in PHYSICS_AUDIT.md is out of date (kvlcc2 crash stop 14.37 L there, 10.37 L now). | Generate these from code | S |
| F26 | Wording | VERIFIED | `src/app.ts:82` says "Ship data are fictional", while ship notes cite Carnival Spirit and Valiant Lady particulars. | Say "based on published particulars, with estimates" | S |
| F27 | Physics | SUSPECTED | From code only: tug fade, bank effect and squat use speed over ground in places where speed through water is expected. | Review in a 2 kn current | S |
| F28 | Code | VERIFIED | Large files: `view3d/view.ts` 1,459 lines, `main.ts` 1,429, `ui/stations.ts` 1,080. Current ship and hull are global variables (`SHIP`, `HULL`). Six unused exports. | Split `main.ts` when next touched; do not rewrite | M |
| F29 | Dependencies | VERIFIED | `npm audit`: 9 advisories, 2 critical, all in development tools; 0 in production dependencies. Vite, TypeScript and the PWA plugin are major versions behind. | `npm audit fix`, then plan upgrades | S–M |
| F30 | Size | VERIFIED | `dist` is 59 MB. The 11.4 MB offline file ships twice, once under the old name. The `promo` folder is 230 MB. | Redirect the old name; move promo media out | S |

## 3. Baseline

| Check | Result |
|---|---|
| `npm ci` | Pass |
| Type-check | Pass |
| Lint | No linter configured |
| `npm test` | 322 of 322 pass, 1 min 31 s |
| `npm run golden` | 91 of 91 identical |
| `npm run validate` | Runs. Stopping distance against the published 277 m model tests: −2 % to +64 % depending on method (worst: pods 90° inward +64 %, 90° outward +56 %) |
| `npm run build:all` | Pass, 22 s |
| Accessibility script | 404 of 404 page views pass. It cannot see text drawn on canvas |

**Structure.** `main.ts` owns the frame loop, input and panels. `physics/runtime.ts` advances the world at a fixed 0.05 s step. Prediction runs in a worker using the same model. The 2D chart and the 3D view read the state. Physics imports nothing from the interface, which is a real strength. Type safety is good: 23 casts or `any` in about 19,600 lines.

**Features**

| Feature | State |
|---|---|
| Azipod levers, joystick, heading and position hold | Works; F2, F6 |
| Telegraph, wheel, pitch, waterjet, tug and DP stations | Load on desktop; several clipped on phones (F3) |
| Predictor, ghosts, grounding and contact warnings | Partly; F1, F6, F7 |
| Wind, gusts, current, tide, shallow water, squat, bank | Works |
| Contact, damage, tugs, lines | Works; F5, F15 |
| Anchors | Runs; holding power not validated |
| Real charts, chart/split/3D views, night palette | Works |
| Training guide, drills, exercises with debrief | Present, off by default; its tests pass; not played through |
| Traffic, AIS, bridges, lock, berth editor, sound, haptics | Present; not exercised beyond the existing tests |
| Install, offline, update | Partly; F13, F14. Install prompt not tested |
| Single offline file | Works from disk, including 3D |
| Replay, session save, instructor station, gamepad | Not found |

## 4. Physics

**Sound:** Coriolis, added mass, Munk moment and wind signs (by hand); uniform-current invariance on five ships; port/starboard symmetry; zero drift in 1 h at rest; identical repeat runs with gusts; 0.2 s to 0.0125 s timestep agreement within about 1 m over 300 s; 87 random-control runs (all 29 ships) with no blow-up. Bank force appears beside charted underwater banks at Long Beach and on the Noordzeekanaal; the PortMiami sample contained no qualifying position.

### Trials (deep water, full speed, hard over)

IMO limits (resolution MSC.137(76)): advance < 4.5 L, tactical diameter < 5 L, crash stop < 15 L; first 10/10 overshoot limit 10° to 20° depending on length and speed. A web search confirmed the first two; the others are as coded in the app. They apply to ships of 100 m and over.

| Ship | Advance (L) | Tactical dia. (L) | 10/10 overshoot | Crash stop (L) |
|---|---|---|---|---|
| spirit | 2.63 | 3.38 | 1.5° | 2.15 (pods swung), 5.19 (rpm reversed) |
| lady | 2.24 | 2.22 | 2.6° | 2.24 |
| becancour | 2.85 | 3.52 | 1.9° | 2.56 |
| pearl | 2.40 | 2.71 | 3.1° | 2.30 |
| kvlcc2 | 3.44 | 3.56 | 5.5° | 10.37 |
| kcs | 3.62 | 4.07 | 3.6° | 9.24 |
| panamax | 4.01 | 4.47 | 3.5° | 11.64 |
| ulcv | 3.81 | 4.37 | 3.0° | 11.21 |
| lng | 3.27 | 3.56 | 2.9° | 11.21 |
| cb-baltic | 3.63 | 3.80 | 3.4° | 8.84 |
| ropax | 2.77 | 3.09 | 2.8° | 2.89 |
| cruise-shaft | 3.03 | 3.36 | 2.9° | 4.58 |
| frigate | 1.97 | 2.20 | 6.0° | 2.28 |
| icebreaker | 2.32 | 2.42 | 4.1° | 1.76 |

The other ships were also run. The only failed grade was the fast cat's deceleration, 0.23 g against a 0.20 g limit.

**Published comparison.** [Kim et al. 2013](https://www.koreascience.or.kr/article/JAKO201301369230670.pdf), Table 5, twin-pod cruise ship, free-running model: advance 2.25 L; 10/10 overshoots 5.0° and 7.25°. The authors' own simulation gave 2.28 L, 2.44 L tactical diameter, 8.24° and 9.22°. It is a different ship, so this is a warning sign, not proof. For most other ships I made no external comparison.

### Low speed

| Test | spirit | lady | becancour | pearl |
|---|---|---|---|---|
| Speed at 20/60/100 % rpm (kn) | 4.8/15.0/23.6 | 4.5/14.1/22.4 | 3.4/10.4/16.6 | 2.6/8.0/12.6 |
| Turn on the spot (°/min) | 68 | 64 | 116 | 308 |
| Crabbing, deep (kn) | 2.21 | 2.73 | 2.31 | 2.05 |
| Crabbing, depth 1.2 × draught (kn) | 1.24 | 1.34 | 1.31 | 1.18 |
| Drift in 30 kn beam wind (kn) | 2.35 | 2.32 | 1.87 | 1.63 |
| Strongest beam wind held in POS HOLD (kn) | 25 | 30 | 35 | 20 |

No reference found for these figures.

**Moored Spirit, six lines, wind off the berth:** moved 0.6 m at 20 kn, 9 m at 30 kn, 31 m at 40 kn as the winch brakes slipped at about 61 t. Consistent with the stated limits.

### Predictor against simulation

| Case | 60 s | 120 s | 180 s |
|---|---|---|---|
| Steady, turning, bank or current (ideal source) | about 0–1 m | about 0–1 m | about 0–1 m |
| On-board source, 10 kn straight | 3 m | 6.5 m | 10.6 m |
| POS HOLD, 20 kn beam wind | 9 m / 9° | 38 m / 26° | 83 m / 41° |
| Ro-pax, both thrusters full | 4.5 m / 7.8° | – | 44 m / 44° |

These are script results. Runs in the app at 60 s gave 2.9 m/6.2° for POS HOLD and 6.7 m/5.8° for the ro-pax.

### Tuned or unsourced coefficients (Spirit, ±20 %)

| Coefficient | Effect |
|---|---|
| Block coefficient (assumed) | Crash stop ±18 % |
| Cross-flow drag | Spin +11/−8 %, crabbing +11/−8 %, tactical diameter ±5 % |
| Bow-thruster thrust | Spin ±10 %, crabbing +9/−13 % |
| Bollard thrust | Top speed +4/−6 %, crash stop −7/+9 % |
| Zero-thrust speed | Top speed +5/−7 %, crash stop ±6–9 % |
| Windage area and coefficient (estimated) | Drift ±9–10 % |
| Hull yaw derivatives (Clarke regression) | Tactical diameter −8/+8 % |
| Astern fraction, rpm time (assumed) | Rpm crash stop ±7–8 %, ±5 % |
| Strut area, cross-flow recovery `ramK` (fitted to 277 m tests) | Turning ±2–3 %, crash stop ±4–6 % |
| Pod slew rate (assumed) | Crash stop ±4 % |
| Wake, thrust deduction, wind yaw | 0–2 % |

Best data to look for first: Spirit's hull form, windage and thruster thrust.

## 5. Performance and platform

Measured in headless Chromium on a 4-core cloud machine with software graphics. **None of this is a real device.**

| Measure | Result |
|---|---|
| Load from a local server | Ready in 1.5–1.7 s with five pages loading at once; 1.6 MB transferred |
| Main script / 3D script (gzip) | 473 kB / 318 kB |
| 2D | 55 frames/s, 17 ms typical frame |
| 2D, CPU slowed 4× / 10× | 9.4 / 4.2 frames/s |
| Split / full 3D, software graphics | 0.9 / 1.8 frames/s (says nothing about a real graphics chip) |
| One physics step | 43 µs |
| Memory over 3 simulated hours | 16.3 to 16.4 MB, no growth |
| WebGL2 fallback | Works |

The memory test ran the physics quickly, not three hours of drawing.

## 6. UX by persona

**First-time visitor.** [First screen](img/desktop-first-screen.png). The welcome text is clear, but nothing says what to do next, and the ship is already moving (F16). With controls untouched, a script grounded her after about 10 minutes. The goal is written only in the menu. The training guide is off and sits deep in Settings.

**Captain who knows Azipods.** Levers are close to a real layout, with order handle and actual needle separate. Hesitations: lateral speeds blank (F9), actual-only numbers (F22), control lost on leaving joystick (F2), no quick restart (F17). ZERO stops the rpm but leaves the pod angles, which is reasonable but not explained.

**Trainee.** The guide labels each claim as measured, published or model behaviour, which is excellent. The weak link is the ending: a wreck can finish with praise (F5), and there is no replay to study.

**Phone, touch only.** [Portrait](img/phone-first-screen.png) and [landscape](img/phone-landscape.png) work for Azipod ships. Rudder ships do not fit (F3). In portrait, FOLLOW, LINES, TUGS, ANCHOR and PLACE are hidden to the right with only a cut-off button as a clue. In landscape the lever text sits on the chart and is hard to read.

**Colour and night.** The night palette is good. Port and starboard also differ by position, so red/green blindness is manageable, except on phones where the labels disappear (F24). I did not run a colour-blindness simulation.

**Habits it could teach wrongly:** trusting the ghost in POS HOLD (F6), treating a mode change as harmless (F2), and reading banner colour as the outcome (F5).

## 7. Improvements (not defects)

| Rank | Improvement | Why | Effort |
|---|---|---|---|
| 1 | "Learn / Practise / Free sail" choice on first start, with one short guided berthing | Uses the guide you already have | M |
| 2 | Goal line on screen: berth, side, distance to go | Removes the main first-minute doubt | S |
| 3 | Track replay with lever orders | Best debrief tool; repeat runs are identical, so orders and start state could be enough | M |
| 4 | Failure drills: pod trip, thruster loss, blackout on Azipod ships | DP stations already have trips | M |
| 5 | Share link with ship, wind, current and start position | Extends existing links; gives instructors a simple scenario tool | S |
| 6 | French interface | Reading pages are already translated; the app is English only | L |
| 7 | Gamepad support | Useful, but few users | M |

**Scoring:** keep the present choice of reporting facts without a grade. **Simplify:** the scenario lists and the Settings page. **Remove:** the duplicate offline file.

## 8. Public release: questions for a lawyer or the rights holder

- **Azipod** is, to my knowledge, an ABB trademark. It is used as a generic term in the interface; the old product name survives in the README, the offline file name and the `azb-` storage keys.
- **Real ships and brands:** Carnival Spirit, Valiant Lady, Paspaley Pearl, Pride of Kent, Carnival Fantasy, Arleigh Burke.
- **3D models:** 19 are CC Attribution, one is listed as "supplied" (Paspaley Pearl), and the superyacht is **CC Attribution-NonCommercial**, which matters if the app ever earns money. CC Attribution does not cover the ship owners' marks.
- **Data and fonts:** OpenStreetMap credit appears in 3D, NOAA on the chart, and the font licence is included. The repo has no overall licence or third-party notice file. I did not check the audio sources.
- **Privacy:** no cookies; anonymous counts with an off switch and Do Not Track respected. The welcome card publishes a personal WhatsApp number.
- **Secrets:** a pattern scan of the full 170-commit history found none (files over 2 MB, media, models and the lock file excluded). Two commit email addresses and one bot address are visible.
- **"Not for navigation"** is on the welcome card, the chart and the pages.

## 9. Roadmap

| When | What | Depends on |
|---|---|---|
| **Fix now** | F1, F2, F5, F8, F10, F12, F16, F23 | Nothing |
| **Fix now** | Tests for F1 and F2, and CI on pull requests (F19) | – |
| **Next** | F3 phone stations, F17 restart, F9, F11, F13, F14, F7, F15, F20–F22, F24 | F3 before any phone promotion |
| **Next** | Goal line and first-start choice | F16 |
| **Later** | F4 Spirit validation | Your data |
| **Later** | F6 hold prediction, F18 band, replay, failure drills, French | F1; replay before instructor tools |
| **Don't do** | Rewrite the physics or adopt a UI framework; add scores without a sourced standard; full scenario editor (share links first); more ships before F4 | – |

## 10. Re-check of the serious findings

- **F1** held up in the running app at the default 60 s horizon. The larger script errors are not visible by default.
- **F2** held up in the running app, one run.
- **F3** held up at three screen sizes. Controls can be reached by sideways scrolling, so it is High, not Critical.
- **F4** numbers held up, but the comparison ship differs, so the label is SUSPECTED.
- **POS HOLD prediction (F6)** was High and is now Medium: at 60 s the error is 2.9 m.
- **Dropped:** "simulation runs behind the menu" (the menu pauses it), "no bank effect on real charts" (it exists), and "IMO grade applied to shallow water" (the app grades deep water only).

## 11. Not verified

- Real phones, tablets, graphics chips, WebGPU, Firefox and Safari/WebKit (only Chromium was installed).
- Install prompt, haptics, sound, screen readers and real tab switching.
- A complete berthing by hand, or an exercise played to its debrief.
- Anchor holding power, lock, bridges, traffic and damage against references.
- Tests ran on version 5.10.0 built here, not on the live site.

## 12. Questions only you can answer

1. Do you have a pilot card, wheelhouse poster or sea-trial data for a Spirit-class ship?
2. From your own handling, does Spirit check her swing as quickly as the simulator says (about 1.5° overshoot)?
3. When leaving joystick, should the levers take over the present orders, or should thrust drop to zero?
4. Will the app ever be sold, sponsored or used in paid training? This decides the superyacht model.
5. Do you have permission for the real ship names and the Paspaley Pearl model?
6. Are phones a main platform for rudder ships, or mainly for Azipod ships?
7. Is `Theseasparky/AZIPOD-SIM` the right repository, or is `VOLARtech` the master?
