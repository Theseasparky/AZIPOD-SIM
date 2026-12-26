# SHIPSHAPE: technical notes

The physics, data sources, ship models and developer workflow behind the simulator. For an overview in plain language, see the [README](../README.md); for how the physics compares with published tests and real ships, see the [physics audit](PHYSICS_AUDIT.md).

> Training simulator. **Not for navigation.** The 278 m cruise ship is modelled on the published particulars of a real Azipod cruise ship; hull derivatives, windage and bow-thruster data are estimates, the Amsterdam passenger terminal is a schematic, and the real-chart areas (PortMiami, Los Angeles–Long Beach, IJmuiden–Amsterdam) are reduced, gridded and simplified from official charts and surveys that may be out of date. Behaviour will differ from any real vessel.

## What's inside

- **3-DOF manoeuvring model** (Fossen/MMG form): rigid-body + added mass from Clarke (1983), added-mass Coriolis with the Munk moment, viscous remainder of Clarke's derivatives, strip-wise cross-flow drag with local current, ITTC-57 resistance, shallow-water factors, RK4 at 20 Hz.
- **Azipods**: K_T(J) thrust, reversed-propeller braking, strut lift, propeller cross-flow momentum drag, hull-wash and pod-to-pod losses, azimuth at each ship's own rate (6°/s on the two big cruise ships and the icebreaker, 7.5°/s on MV Bécancour, 10°/s on the expedition yacht; no figure was found for any of the real ships, so these are assumed) and 60 s reversal (40 s on the icebreaker, 30 s on the expedition yacht), reverse interlock, shared switchboard, berthing split, build tolerances.
- **Ships**: a 293 m cruise ship (published particulars of a real one, see "Where the figures come from" in [`PHYSICS_AUDIT.md`](PHYSICS_AUDIT.md): 260.6 m Lpp, 32.2 m beam, 7.8 m draught, 2 × 17.6 MW Azipods, 3 × 1.91 MW bow thrusters), a 278 m cruise ship (2 × 16 MW), and a 135 m twin-Azipod training ship. The cruise scenarios use the 293 m ship, drawn in 3D from a detailed 1:300 model (a hobby model from 3D Warehouse, converted to STL by iconic3dmodels) with livery painted per pixel: antifouling, boot top, sheer stripe, portholes, balcony bands that light up at night, teak decks, lifeboats and funnel. `tools/ship/stl_to_ship.py` converts an STL into the app's compact model format.
- **Alerts** (`src/alarms.ts`, `src/ui/alerts.ts`): three tiers. *Critical* is happening now (aground, flooding, an anchor dragging, a hard contact, a parted line) and a state stays for as long as it lasts; *caution* is ahead of her or overloaded (a predicted grounding, a predicted contact within a minute); *advisory* is good to know. Two show at most, the worst first, the rest behind "+N"; a press puts the chart on the cause. A prediction has to hold for 0.3 s before it shows and stays 1.5 s after it has gone, and a predicted contact becomes caution at 60 s and advisory again only above 70 s, so that neither flickers. A screen reader hears them from a separate `role="alert"` region, countdowns in steps; the way to the berth is read at most once in five seconds, and an order given from the keyboard once it has settled.
- **Palettes** (`src/tokens.css`): the chart by day, dusk and night after S-52, and the console in three dresses: dark, amber on black by night (hues 30° to 70°, no blue-white), and light by day when Settings ask for it (`DAY_CONSOLE` in `src/ui/state.ts` is what the app comes with). `scripts/contrast-check.mjs` works the text contrast out from the tokens and stops the build below target: main text 8:1 by day, 10:1 at dusk, 4.8:1 by night, everything smaller 4.5:1. Surfaces over the chart are opaque; there is no backdrop blur.
- **What lies over what** (`--z-…` in `src/tokens.css`): the chart, the 3D view, the buttons and cards, the readouts and alerts, the panels, the console, messages. The menu, the help and the welcome are modal dialogs over all of them. Messages stand at the top in the middle, under the buttons and clear of the ship, a card or an alert (`placeToast` in `src/app.ts`).
- **Wording and numbers**: [UI-COPY.md](UI-COPY.md); every number is written by `src/ui/fmt.ts`.
- **Panels, alerts and cards** (`beside()` in `src/ui/panels.ts`): an open panel hides neither. Where there are 340 px beside it, the alerts, the goal and the end card move over to there; where there are not, the panel leaves a strip above it for one alert, and the end card stands over it.
- **Sound and haptics**: procedural Web Audio, no samples: tones and noise made up to tell the units and their loads apart, not recorded on any ship. Each propulsion unit has a voice, panned port or starboard, that follows its actual rpm and load: motor and propeller for a pod or Z-drive, firing, turbocharger and starting air for a diesel shaft, pump and jet for a waterjet; it gets rougher through a reversal or crash stop. Also the bow thruster's roar (a stern thruster has no voice of its own), the steering gear while a unit or rudder turns, water past the hull, wind, a thud and squeal on fenders, ringing plating and scraping on steel-to-concrete contact, a grounding rumble, mooring lines creaking under load, a crack when a line parts, and alert chimes. Vibration (Android / Chrome) on lever detents (zero rpm, every 10 %, every 5° of azimuth), landings scaled by severity, collisions, grounding and parted lines; iOS Safari has no web vibration. Settings under *Sensors & display*.
- **Real charts**: three areas built from official charts and surveys (see *Areas and data* below). PortMiami from official NOAA ENC harbour cells (S-57, 1:12 000): IHO S-52-style depth shading against the ship's safety contour, depth contours, spot soundings, dredged channels and berths, buoys, beacons and lights. A 10 m depth grid built from the soundings and contours, clamped to the charted depth areas, drives under-keel clearance, squat and grounding, and the charted land and wharves are the contact model. Start: Main Channel, berth at Terminal V. `tools/chart/` holds the fetch (GitHub Actions, `chart data` workflow) and build scripts; the raw extract lives on the `chart-data` branch.
- **Harbours**: Amsterdam, Passenger Terminal Amsterdam on the IJ (600 m quay, 10 m alongside, 60 t tugs), plus the training berths and open-water trials areas.
- **Harbour physics**: Barrass squat and grounding, bank suction, pod wash off walls, discrete cone fenders, six mooring lines on winches, tugs.
- **3D view** (v3): out-of-the-window view from the wheelhouse, either bridge wing, or a chase camera, as a split screen with the chart or full screen. Drag to look around, pinch or scroll to zoom (binoculars), double-tap to reset. In the chase camera, drag down to take the camera below the surface (or pick the PODS camera): the Azipods turn to their actual azimuth, slewing at the real rate, the propellers spin with the actual rpm and reverse with it, and the wash streams bubbles in the jet direction; bow thruster tunnels show on both sides. Day, dusk and night follow the chart palette; navigation lights, quay lamps, compressing fenders, sagging mooring lines, tugs, and the predicted track on the water. Uses WebGPU where the browser has it and WebGL2 otherwise; loaded only when you open it. "Preparing 3D…" stands over it while the shaders of everything in the scene are built, above the water and below, so that no camera has to wait for its first picture; back on the chart the view is kept as it is. Physically based sky with clouds lights the scene (image-based lighting, ACES tone mapping); the sun casts shadows; the water reflects the sky (and, at High quality, the ship and quays through a planar mirror) with Fresnel and sun glitter; ambient occlusion at High quality; foam from each pod's actual wash, the bow thruster jet, the bow wave and the stern wake. *3D quality* (Auto / Low / High) under Sensors & display: Auto picks High on desktops, Low on phones. PortMiami scenery: land from the NOAA ENC, and about 13,000 buildings with their real footprints and heights, parks and beaches, roads and bridges (MacArthur Causeway, Port Boulevard), palms and the port's 14 container gantries from OpenStreetMap; facades get window grids that reflect the sky by day and light up at night. Building and road data © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0); `tools/osm/` fetches (GitHub Actions, `osm data` workflow) and builds it.
- **Conning display**: readouts from simulated DGNSS / gyro / ROT / log / anemometer (optional AIS-feed lag), dynamic predictor with ghost hulls at 30, 60, 120 and 180 s and what-if tracks, chart layers (margin, swept path, pivot point, forces, closing speed at the berth), forward/aft side speed, joystick with heading and position hold.
- **Rewind and scorecard**: the last three minutes are kept twice a second as the whole simulation (`src/physics/snapshot.ts`), so she can go on from any of them. A run that ends (berthed, aground, struck) has a scorecard (`src/guide/scorecard.ts`): each figure is set against the limit it names, or only reported where there is none, and *See it* shows the moment it was reached, however long ago.
- **IMO A.601 pilot card and wheelhouse poster** generated from the model, plus **validation** against the published 277 m twin-Azipod stopping tests (TransNav).
- **3D ship models**: besides the 293 m cruise ship, every ship except the push convoy is drawn with a real 3D model: from Sketchfab under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), or supplied for the project (the expedition yacht). The 38 000 dwt tanker uses the tanker model, fitted to her size and painted (red bottom up to the summer mark, so it shows in ballast; charcoal topsides; maroon decks, piping and crane; white house with maroon decks; a yellow funnel casing with a black top; orange lifeboat davit): a model without colours of its own can carry a paint scheme (`look.paint`), applied surface by surface from where each sits on the ship, with the deck level found from the model. Each is fitted to the ship's length, beam and draught, simplified, its textures compressed to WebP, and its own propellers and rudders replaced by the simulator's moving ones. A model shows the type of ship, not that exact ship. Models load the first time a ship is shown and are kept for offline use from then on; the offline single-file copy draws ships procedurally. Credits:
  - lady: “[Viking Cruise Ship](https://sketchfab.com/3d-models/none-c82a7e2bbf4c44e3ac1d1e7bac42e2b7)” by jfactory
  - cruise-shaft: “[Carnival Fantasy](https://sketchfab.com/3d-models/none-eced5ea7f7b8460aaf91e8d9bb34427f)” by gmanisdabossatbeastmode
  - becancour: “[MS Vesteraalen](https://sketchfab.com/3d-models/none-58cc913aad14466c8b83ca44f3a8043c)” by gmanisdabossatbeastmode
  - hsc-cat: “[A fast passenger catamaran ferry](https://sketchfab.com/3d-models/none-1325955eece245fb91bc20ed6d666194)” by kekgaminglive986
  - asd-tug: “[Rastar 3200 tugboat](https://sketchfab.com/3d-models/none-1bbadbe4ab0a4b2599cd3f450942e6fe)” by davidbroutian
  - rotor-tug: “[Tug Boat](https://sketchfab.com/3d-models/none-2260a148c83c41c0b9ffc491f8ee7863)” by agt14032013
  - vsp-tug: “[Tug Boat 02](https://sketchfab.com/3d-models/none-1b64860d3aaa41e8b82afcb0d56fae52)” by agt14032013
  - psv, ahts: “[Multi Purpose Offshore Vessel](https://sketchfab.com/3d-models/none-c604045da67a4a0b93d8ce4dc8db3e56)” by agt14032013
  - icebreaker: “[Icebreaker](https://sketchfab.com/3d-models/none-1ed361672e6e42298fa5b92dd61127bd)” by agt14032013
  - superyacht: “[Frickie's Yacht](https://sketchfab.com/3d-models/frickies-yacht-a5b72f2a23cd4e1f9eaf49059606c7a3)” by rubenn, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): non-commercial only, so this model must be replaced if SHIPSHAPE is ever sold or carries ads
  - kvlcc2, kvlcc2-ballast: “[Oil tanker](https://sketchfab.com/3d-models/none-63339c2e2f274672a9bdcf924864ae62)” by factorydottcat
  - lng: “[Gas Carrier Ship](https://sketchfab.com/3d-models/none-0fe1b96ac2754fb59e0745443294eb50)” by medialog
  - panamax, panamax-rotor: “[Bulk Carrier](https://sketchfab.com/3d-models/none-93c076900f004102b78dfac989efae1d)” by medialog
  - kcs, ulcv: “[Container Ship](https://sketchfab.com/3d-models/none-aaa41cca946b4a08bc08cf692b7757be)” by RM02
  - ropax: “[PRIDE OF KENT (P&O Ferries)](https://sketchfab.com/3d-models/none-f7c269fbb81e4072b72e28b085e52c7e)” by ipierre
  - frigate: “[1:1 Low poly US NAVY DDG-51 USS Arleigh Burke.](https://sketchfab.com/3d-models/none-17be09c31c6047e4a5969b68c29eba03)” by WTigerTw
  - expedition-yacht: “Expedition yacht”, supplied by VOLARtech (not from Sketchfab; source in `tools/ship/sources/`, unpacked by `fetch_sketchfab.py` like a download)

  `tools/ship/` rebuilds them: `fetch_sketchfab.py` (needs `SKETCHFAB_TOKEN`), then `build_models.py`, which runs `prepare_ship.py` (fit, clean) and `optimise.sh` (gltf-transform: simplify, WebP, meshopt) and writes `src/view3d/models/`. The bridge camera stands just ahead of each model's wheelhouse, found from its height profile; `eye` in `tools/ship/models.json` overrides it where that guess is wrong, and `build_models.py WORKDIR --registry` rewrites only the registry.
- **Fleet and propulsion** (pick a ship in the menu; each brings its own bridge station). The plan behind it is in [`expansion/PLAN.md`](expansion/PLAN.md).

  | Propulsion | Ships | Station |
  | --- | --- | --- |
  | Twin Azipods | 293 m and 278 m cruise ships, 135 m training ship, 53.5 m expedition yacht; three-pod icebreaker | Azipod levers and joystick; combi-levers on the icebreaker |
  | Single screw, direct-reversing two-stroke | VLCC on the KVLCC2 hull (laden and ballast), 3600 TEU container ship on the KCS hull, Panamax bulker (also with four Flettner rotor sails), 24 000 TEU container ship, twin-skeg LNG carrier | Engine telegraph, helm, rpm gauge, starting air |
  | Twin CPP, flap rudders | Ro-Pax ferry, frigate on the DTMB 5415 hull | Pitch levers (constant rpm or combinator) |
  | Electric shafts | Twin-screw cruise ship, superyacht | Propulsion levers through zero |
  | Reversing gearboxes, flanking rudders | Four-barge push convoy | Levers, helm for steering and flanking rudders |
  | Z-drives, Voith Schneider, three azimuths | ASD escort tug, Voith tractor tug, rotor tug | Combi-levers or VSP pads, towline winch, heel |
  | Waterjets | 70 m fast-ferry catamaran | Bucket/rpm levers, nozzle helm, joystick, comfort |
  | DP thruster suites | Platform supply vessel, anchor-handling tug | DP console |

- **Propulsion physics**: MMG-standard shaft, propeller and rudder (Yasukawa & Yoshimura 2015) with transverse thrust, four-quadrant propeller, flap and Schilling rudders; two-stroke engine with air starts, reversal (astern start below 40 % rpm after 20 s to reverse the camshaft), minimum and barred speeds, load-up and load-down programmes and stalls; CPP with pitch servo; Z-drives and Azipods on the pod model; Voith Schneider as a lagged thrust vector; waterjets from momentum flux with a pump power balance, reversing bucket, cavitation limit; tunnel thrusters; power management on the switchboard. KVLCC2 matches an independent implementation of the published MMG model within 1 % in turning and zig-zags.
- **Hulls**: Clarke's derivatives for most ships; for KVLCC2 the published MMG captive-test hull at manoeuvring speed and the unified low-speed model of Yoshimura, Nakao & Ishibashi (2009) outside the tested range (slow speed, large drift, astern), with cross-flow drag measured on Esso Osaka and shallow-water factors from Taimuri et al. (2020); the fleet moves onto the unified model ship by ship (see `docs/PHYSICS_AUDIT.md`), catamaran demi-hulls with the resistance hump of fast slender hulls, tug fallbacks where Clarke's regression runs out, and a lifting skeg.
- **Trials**: IMO MSC.137(76) turning, initial turning, zig-zags and stopping for conventional ships; reported but not graded for pods, VSP and waterjets; HSC turning, crash stop and passenger accelerations against the HSC Code.
- **Tugs and escort**: roll as a fourth degree of freedom from the lateral forces and their heights (deck edge, girting, capsize); an HMPE towline with brake, render, heave, pay out and quick release; the escorted VLCC runs her own model and autopilot, and her rudder jams on cue.
- **Dynamic positioning**: thrust allocation over every unit with forbidden sectors and saturation; joystick, auto heading and auto position with wind feed-forward; three position references with median voting; consequence analysis; capability plot intact and after the worst single failure; instructor faults (unit trip, blackout and restart, single and common-mode DGNSS drift).
- **Other ships, ice and wind**: ship–ship interaction when meeting and overtaking (shape after Varyani et al. 2004), traffic on scripted tracks; level ice from Lindqvist (1989) with the broken channel behind the ship; Flettner rotor sails on Magnus lift; river currents that follow the bend.
- **More scenarios**: crude-oil jetty, tug escort of a laden VLCC, channel meeting and overtaking, river bend with a bridge span, fast ferry entering harbour at speed, DP supply run at a platform, breaking a channel in ice, ocean passage under rotor sails.
- **The forecast** (`src/physics/predict.ts`, held against the simulation by `scripts/forecast.test.ts`): the same model with the orders as they stand. Whatever goes on giving orders by itself goes on in the forecast: the joystick's HDG HOLD and POS HOLD (`src/physics/joystick.ts`) and a DP system. Its *margin* (`margin()`) is how far off she may be: gusts, the sensors' errors and the forecast's own steps, each worked out as a track of its own and added as independent errors, twice their typical size, plus what the on-board model has wrong. In the test she ends inside it more than 19 times out of 20.
- **Every place** (`scripts/scenarios.test.ts`, part of `npm test`): she starts where the place puts her (`safeStart` moves her 0 m), touches nothing for 10 s with no order given and has no contact predicted within 20 s; at the mark of the berth she makes for she is afloat, clear of everything and, at a charted quay, in reach of a bollard with all six lines; and the place has a goal, a level and a way to be done.
- **Regression**: `npm run golden` re-runs the original Azipod ships through every scenario, the predictor, trials and validation and compares at full precision, so new ships and units never change the old ones.

## Keys

Azipod ships: port pod `A` `D` azimuth, `W` `S` rpm · stbd pod `J` `L`, `I` `K` · bow thruster `Q` `E` · joystick arrows. Telegraph and lever ships: `W` `S` engine order, `A` `D` helm, `X` stop, `M` midships. Waterjets: `J` joystick mode. DP: `1` `2` `3` modes, `W` `A` `S` `D` `Q` `E` joystick, `I` `J` `K` `L` `U` `O` move the setpoint. Everywhere: `Space` pause · `R` restart · `[` `]` speed of time · `P` prediction · `F` follow · `H` head-up · `V` chart / split / 3D · `C` 3D camera · `?` help. A key the console in use has for itself goes to the console; `R`, `F` and `C` then work with Shift. Each console states its keys once (`rows` in `src/ui/stations.ts`): the key handling and the help sheet both read that list.

Every lever, dial, wheel and joystick drawn on a canvas is also a `role="slider"` (`src/ui/slider.ts`): `Tab` comes to it, the arrows move it by 5° or 5 % (`Shift`: 1), `Page Up` and `Page Down` by 45° or 25 % (a wheel: 15°), `Home` and `End` to its ends, `0` to zero. Its value text gives the order and what the machinery is doing, twice a second. On a joystick `Home` and `End` turn her, and it stays where the keys put it until the focus moves on. A press with the mouse or a finger does not take the focus, so the arrows go on working the whole console.

## Starting position and berth layout

- **Start:** if the ship chosen draws too much for a scenario's start (the water along her whole keel must exceed the draught plus 30 cm, or 3 %), she starts at the nearest spot within a few hundred metres that is deep enough, same heading, with a toast saying so. Example: a 3600 TEU container ship in PortMiami moves 25 m north, into the deeper side of the channel. A scenario's own ship always keeps its start.
- **Berth editor** (`src/ui/berthedit.ts`; Menu → Settings → Realism & assists → Berth → Edit on the chart):
  - + BOLLARD puts a bollard 1.5 m in from the nearest quay, pier or dolphin edge.
  - + FENDER puts a fender on that face, facing the water, like the nearest existing fender (or a 1 m cone, SCN 1000 class).
  - REMOVE takes away the nearest one within 12 m; a line made fast to a removed bollard is let go.
  - The layout is kept per scenario in this browser. RESET restores the scenario's own, and the 3D harbour is rebuilt when editing ends.
- **Crude terminal:** quick-release hooks at both ends of each breasting dolphin (springs) and on the loading platform, with mooring dolphins at ±160, ±185 and ±230 m (breasts, head and stern lines). All six lines reach a bollard for every ship that fits the berth.

## Areas and data

Four real-chart areas, each one *area pack* (depths and land for the physics) and one chart, built by `tools/chart/build_region.py` from the raw extract that `tools/chart/fetch_region.py` (or the `chart data` workflow) downloads:

| Area | Sources | Depth grids | Datum | IALA | Scenarios |
| --- | --- | --- | --- | --- | --- |
| PortMiami and Biscayne Bay approaches | NOAA ENC (public domain) | 10 m harbour, 40 m approaches | MLLW, tide +0.3 m | B | Terminal V; from the sea buoy to Berth 4; container ship to Fisherman's Channel |
| Ports of Los Angeles and Long Beach | 16 NOAA ENC cells, band 4–5 (public domain) | 10 m inside the breakwaters, 40 m outside | MLLW, mid tide +1.0 m | B | 400 m ULCV to Pier 400; laden VLCC to the T121 crude jetty; World Cruise Center; Angels Gate with traffic |
| IJmuiden, the Noordzeekanaal and Amsterdam | Rijkswaterstaat inland ENC 1R7NK000, 1R7NK008, 1R7IJ020; Rijkswaterstaat 1 m bathymetry (WCS); PDOK buoys and beacons (all CC0); EMODnet Bathymetry DTM (CC BY 4.0) | 4 m at the locks, 10 m harbour and canal, 50 m sea | NAP: the tide outside, NAP −0.40 m in the canal | A | In from the sea; Zeesluis inbound, outbound and with a ballast VLCC; the canal to the Amerikahaven |
| Port of Split | OpenStreetMap / OpenSeaMap (ODbL); EMODnet Bathymetry DTM (CC BY 4.0); the port's published berth depths | 8 m city port, 40 m bay | approximate | A | Ro-Pax ferry to Gat sv. Duje; cruise ship to the breakwater; catamaran into the city port; Mediterranean moor |

- **Packs** (`src/scenes/pack.ts`): gzip of a binary file: a JSON header, Int16 depth grids in centimetres (finest first wins), Int32 decimetre land tiles (150 m squares, near the water only) and the charted bollards. The chart is gzip JSON (depth areas, contours, soundings, land, aids, labels). Both are fetched when an area is first opened and kept by the service worker (`area-data` cache); *Install & offline → Download all areas now* fetches them all. The single-file copy carries them inside (≈ 11 MB in all). The predictor worker gets the same pack posted from the main thread.
- **Depths**: the chart's soundings and contours interpolated, held to each depth area's range; the dredged areas at least their dredged depth; surveys where there are some (Rijkswaterstaat 1 m mosaics, LAT converted to NAP with the offset measured between the two North Sea mosaics, +1.045 m), but never shallower than the chart's depth area by more than 0.3 m or deeper by more than 1 m: an old survey must not show less water than the current chart guarantees (it did in the Zeesluis approach, dredged since). The open sea off IJmuiden, which no survey covers outside the IJgeul, takes EMODnet's 1/16′ grid (below LAT, to NAP). A quay wall keeps the water's depth right up to it; under the land the nearest water depth is carried in (the wall is the contact model's).
- **IENC depths** are below the local mean water level; they are taken as below NAP, which is up to 0.4 m on the safe side in the canal.
- **Coordinates**: metres north and east of each area's origin on a transverse Mercator plane (WGS84 for NOAA, RD New → WGS84 for Rijkswaterstaat).

### Split: an area from open data

Croatia publishes no free official electronic chart, so Split is built from open data by the same builder. `fetch_region.py` has an `osm` source (`tools/chart/osm_layers.py`): Overpass (with a mirror when the main server is unreachable) gives the coastline, piers, breakwaters, the port's numbered berths, quay bollards, lights, buoys, beacons, rocks and wrecks; they are written as the S-57 layers the builder reads, as one pseudo cell `OSM`. The coastline (land on its left, as OpenStreetMap draws it) is closed against the region box into land. Depths offshore come from EMODnet. In the harbour the region file gives depth areas with the port's published figures and their sources (10.5 m at the cruise berths outside the breakwater, 7 to 10.5 m in the ferry basin); no soundings are invented, so the chart shows those ranges and the depth grid holds the water within them. Each berth number is given to the long quay face nearest it. The chart is marked "depths approximate".

## Berths and equipment

**Every berth** means every quay, pier, jetty, dolphin or lock-wall face at least 30 m long with at least 3 m of water off it where a ship of the fleet can lie: the charted shoreline constructions (wharves, piers, sea walls, lock walls, fender lines), shore edges the chart draws as plain land but gives charted bollards along (or a charted berth), and the berths of the hand-built harbours. Each is fitted out by one rule set (`src/physics/berths.ts`), the same for charted and hand-built berths:

- the **design ship** is the largest of the fleet that fits the berth's usable length (its face plus the room past each end, up to 35 % or 45 m, less where a quay or shallower water stands in the way) and the depth along it (5 % keel clearance), for the beam she has;
- **fenders** (SCN-type cones) are sized for her berthing energy (PIANC WG33: E = ½·M·v²·C_m·C_e, approach speed after Brolsma, the abnormal-impact factor of the berth's kind) and spaced at most 0.15 of the smallest ship's length: 20 m on container, cruise and tanker berths, 12.5 m for ferries, 5 m for tugs, 6 m rubbing strips on lock walls. Where a whole wharf and its numbered berths share fenders, they are sized for the biggest ship any stretch of it takes;
- **bollards** stand 1–2 m back every 15–30 m, carried on past the ends while the quay edge runs on, so that head, stern, breast and spring lines all reach for the smallest, the design and the largest ship that fit; safe working loads from the design ship's displacement;
- **tanker berths in open water** get four breasting dolphins at ±0.18 and ±0.38 of the design ship's length, mooring dolphins abreast and beyond her ends, quick-release hooks and a loading platform;
- **lock walls** get wall-top bollards every 30 m and floating bollards in the wall every 60 m, which ride with the chamber.

A scenario's own gear (and the charted bollards of an area) is kept first and as it was; the rules fill the gaps. Counts: PortMiami 64 berths (752 fenders, 685 bollards); Los Angeles–Long Beach 572 berths (5154 fenders, 4350 bollards); IJmuiden–Amsterdam 280 berths (2831 fenders, 9941 bollards, 8327 of them charted); the hand-built harbours 32 berths. Charted mooring posts that stand in open water (marina piles, the Afrikahaven barge pile rows) and the walls of the three locks that are not worked are kept as mooring points but are not berths. Every berth is tested: fenders and bollards along all of it, energy enough for the design ship, the smallest, design and largest fitting ship clear of the structure and afloat alongside, either side to, with all six lines reaching; and parallel landings of the design ship at 0.10 m/s (0.08 above 100 000 t) stay inside the fenders' rated deflection on the scenarios' own berths and five random berths of each area.

## Charts and S-52

- `src/ui/chart/`: the chart model in 1 km tiles at three levels of detail (Douglas–Peucker 0, 3 and 15 m), clipped and drawn as Path2D; depth shading against the **safety contour** of the ship in use (the smallest charted contour at least her draught + 2 m), contours, spot soundings in the S-52 style, dredged areas, land, shoreline constructions, bridges, berth names.
- `src/ui/chart/kept.ts`: depth shades, contours, land and quays are drawn once, as a picture a margin (64 to 128 px) larger than the view, and laid down on whole pixels each frame; while the view turns or is zoomed the picture is turned or stretched up to 1.5° and 25 %, and drawn anew when it rests. Soundings, names and aids are given their places once per picture and written afresh each frame, so they stay upright. Head-up, the chart stands still until she is 0.25° off it or turning faster than 3° a minute. `src/ui/density.ts`: the chart and the 3D view each go down half a pixel ratio when drawing takes over 14 ms a frame for 2 s, and back up after 10 s under 8 ms.
- `src/ui/labels.ts`: where the words on the chart stand. `placeWords()` in `src/ui/draw.ts` gives them their places once a frame, in this order: her own hull and what lies over the chart are left clear, then predicted contact and dangerous ships, the other forecast labels, aids to navigation, berths and quay distances, other ships, place names, soundings. A word whose place is taken moves, is shortened with "…", or is left out; a predicted contact is always written, and out from under the readouts.
- `src/ui/telemetry.ts`: the wind and current every readout shows, made up four times a second from the bridge sensors: the mean over the last 12 s, the highest second of those as the gust (named once it is 3 kn over the mean), the wind on deck and the current. The readouts and the compass card are written from the same object. The predictor and the guide read the sensors themselves.
- **Aids**: every IENC/ENC buoy, beacon and light with its shape (BOYSHP 1 conical, 2 can …), colour pattern, topmark and light: lateral (IALA A or B by area), cardinal, isolated danger, safe water and special marks; light characteristics read from S-57 (`Fl(2)G.6s8m4M`), sectors drawn, and every light flashing in its real rhythm, on the chart and in 3D, where buoys and beacons are instanced with their bands and topmarks and distant lights stay a few pixels across.
- **Hand-built harbours** get a synthetic chart (`src/scenes/synth.ts`): exact depth areas and contours from the scenario's depths and shoals, soundings sampled from the physics, and IALA-correct marks from per-scenario hints (channel edges, cardinals on shoals, pier-head lights, platform lights).

## Water levels and locks

- **Levels** (`src/physics/levels.ts`): a harmonic tide (IJmuiden: M2 0.70 m, S2 0.15 m, M4 0.08 m about NAP +0.1 m: high water about +1.0, low water about −0.7, estimates kept as config), a held canal level (NAP −0.40 m), and a lock chamber at its own level. Which water is which comes from the builder's flood fill from the sea around the lock complex (10 m cells; water that reaches the sea without passing a chamber or a gate is outside). Depth anywhere is the bed below datum plus the level of the water there; the ship, the other ships and the 3D water float at that level.
- **The Zeesluis** (`src/physics/lock.ts`, `src/scenes/ijmuiden.ts`): the chamber from the IENC lock basin (544 × 70 m, 500 m between the gates), sill NAP −18 m, two rolling gates that run sideways into their recesses in 150 s (config) and stop for a hull in their way, solid while shut ("lock gate" on contact). The Noordersluis, Middensluis and Zuidersluis stand shut.
- **Levelling**: dη/dt = Q / (A_chamber − A_waterplane), Q = μ·A_v(t)·√(2g·|ΔH|), the valves (30 m², μ 0.7, config) opening over 180 s: about 12 minutes for the 1.3 m between high water and the canal with the 293 m cruise ship in the chamber, 9 with the ballast VLCC.
- **Forces on a ship in the chamber** (PIANC WG155): the translatory wave's slope, F = Δ·g·(dQ/dt)/(g·A_wet), away from a filling end and toward an emptying one; filling through the gates, half the blockage share of the jet's momentum ρQ²/A_open; coming in with the far gate shut, the piston resistance −½ρ·0.3·A_s·u|u|·(m/(1−m))² with m the blockage. Shown in kN and in ‰ of her weight against PIANC's 1 ‰; the default programme stays under it (about 0.1 ‰), fast valves do not.
- **Mooring lines in 3D**: where levels change, a line runs from the fairlead (the ship's level plus her freeboard) to the bollard (a wall top fixed, a floating bollard riding with the chamber); its length is three-dimensional and only the horizontal pull acts on the hull. As the chamber rises a line from a high fairlead to the wall top tightens on the brake, holds near its setting on auto, and does not change on a floating bollard.
- **The lock master** (VHF 22 in the app; config): answers a call with the draught check against the sill and both charted approaches (14.4 m outer basin, 14.9 m canal; under-keel clearance 10 %, at least 1 m), turns the chamber round if it stands at the other level, opens the gate, and warns about speed (2 kn in the lock), fewer than two lines, a hull in a gate's path or leaving with lines fast. The laden VLCC, the 16 m ULCV and the laden Panamax cannot pass (the canal and the approaches are too shallow for them, not the chamber); every other ship of the fleet can, at any state of the tide (a ship of 12.5–13 m would have to wait for it: the outer basin has 13.7 m at low water). CEVNI lights at each end: red, red and green (the gate is opening, get ready), green.
- **The predictor** gets the levels and the gates as they stand; random traffic plans round the worked chamber.

## Deep links

`?scenario=<id>&ship=<id>&wind=<kn>@<from>&current=<kn>@<set>&gusts=on|off&tide=hw|ebb|lw|flood&view=2d|split|3d&cam=bridge|port|stbd|chase|pods&tod=day|dusk|night&t=<seconds to run on>&zoom=<× the scenario's>`, for example `?scenario=ijm-lock-in&view=3d&cam=chase`.

`&guide=on[,vectors][,explain][,notips][,nosteps]` turns the training guide on and sets those options, for example `?scenario=trials&guide=on,vectors`.

Every value is checked (`src/link.ts`); what the app does not know is left out. A link sets things for the visit only: what the player had saved stays saved until the player changes it. The address follows each place and ship that is picked, so a reload comes back to them; Settings → Realism and assists copies a link with the weather as well. Opened without a place in the address, the app goes on at the last one.

## Damage

`src/physics/damage.ts`, on in the app (Menu → Settings → Realism & assists → Damage: Realistic / Off), off in the test harness and the regression runs.

- **Impact energy.** Every hard contact point (quay, bank, pier, a fender crushed past 110 % of its rated deflection, another ship) adds its contact force × closing speed, counted only for impacts faster than 5 cm/s, plus friction × sliding speed above 0.2 m/s (raking). Every grounded keel point adds its grounding force × speed over the bottom. Contact energy matches the kinetic energy taken off: about 24 MJ for the 293 m cruise ship square onto a quay at 2 kn.
- **Hull zones.** Five sections (stern, aft, midships, forward, bow, at 0.15/0.35/0.6/0.8 L), each port, starboard and bottom.
  - The plating dents at 8 % of the rupture energy, and breaches at E_b = max(0.4 MJ, 4 MJ × (Δ/10 000 t)^(2/3)). That is a calibration, not a single-source value; it scales with structural size.
  - Hole area grows as (E − E_b) / 47.2 MJ m⁻³ / 0.25 m (Minorsky's energy–volume slope over a smeared plating thickness), capped at a quarter of the section's side.
- **Flooding.**
  - Orifice flow, 0.6 A √(2 g h), with head from the waterline to the hole (T/3 for the side, T for the bottom) less the water inside.
  - Compartments are the five sections at permeability 0.85 up to the main deck. The bilge pumps take 0.05 m³/s per 100 m of length from the wettest compartment.
  - A side hole's water stays on that side until cross-flooding spreads it (time constant 3 min).
- **Floating position.**
  - Sinkage: water / (0.85 L B).
  - Trim: Σ w x / (Δ · GM_L), with GM_L ≈ 0.06 L² / T.
  - List: Σ w · asym · B/4 / (Δ · GM_eff), where GM_eff = GM − free surface (15 % of the full-width value for partly full compartments).
- **Consequences.**
  - Extra draught along the hull feeds the grounding check and the under-keel clearance.
  - Added resistance from the extra displacement (as (1 + w/Δ)^(2/3)) and from the holes.
  - A unit within 0.08 L of a hit (or two diameters) loses thrust: 85 % for a heavy side hit or 70 % for a propeller strike on the bottom, 40 % past rupture. The bow thruster within 0.06 L: 80 % / 30 %.
- **Lost.** Capsized when the list passes 25° or GM is gone; foundered when the deck at an end (the bow with 1.5 × the midship freeboard for sheer) stays under for a minute. A ship resting on the bottom cannot founder. When she is lost the simulation pauses and offers a restart.
- **Other ships** are solid: near traffic hulls are moving obstacles in the contact model (steel on steel, closing speed relative to the other ship).
- **Interface.** A DAMAGE button (red and flashing while flooding beats the pumps) opens damage control: a hull plan with the sections, damage and flooding, the units by thrust left, draught fore and aft, trim, list, GM, water in, inflow and pumps, and the log. Dents and breaches show on the chart's own-ship outline, and in 3D she settles, trims and lists.
- **Tests:** a 0.3 kn touch leaves no mark; 4 kn square on breaches the bow and floods one compartment, and she survives by the head; raking a rock wall at 12 kn opens five and capsizes her; running onto a 6 m shelf at 6 kn tears the bottom, and she does not founder while resting on it; going astern into a quay damages the pods; damage off leaves her untouched; ramming a stopped ship stops you and dents you.

## Random traffic and AIS

`src/physics/aitraffic.ts` adds traffic to any scenario (menu, Traffic: Off / Light / Busy; New traffic draws another set). Scripted scenario traffic is unchanged.

- **Where it can go:** a 6 × 6 km navigation grid (20 m cells) round own ship's start. It is built from the scenario's depth model and its land, quay and bank polygons, and keeps the distance from every cell to water too shallow for a given draught.
- **The fleet:** ships come from the fleet in water that suits their draught (no barges outside the river), at most two of a kind. There are fewer in narrow water.
- **Starting conditions:**
  - About 30 % lie stopped: at anchor (cable 3 × depth + 20 m, up to 150 m), or holding station where it is deeper than 80 m.
  - No ship starts on a collision course within ten minutes.
- **Steering:** first-order Nomoto yaw (K′ 1.6, T′ 1.8) with a rudder moving at 2.5°/s.
- **Speed:** a lag growing with length (20–150 s, slower to lose way than to gain it).
- **Routes:**
  - A* on the grid, cheaper mid-channel, string-pulled to straight legs, then shifted to the starboard side of the fairway (Rule 9).
  - Steered with a correction for the current across the track; ships slow for turns and with shoal water inside their turning distance, and re-plan whenever the run to the next point is no longer clear.
  - Ships lying stopped, and the whole swinging circle of an anchored ship, are planned round.
- **Lookout, once a second (COLREG):**
  - A ship gives way when the other is on her starboard side, head-on, or being overtaken. As stand-on she acts once a close-quarters situation develops.
  - Her action is the first of 20° / 35° / 60° / 90° to starboard (speed kept) or slowing right down that clears every ship under way, with water to do it. Once taken it is held, and only ever made bigger.
  - Inside about a minute: hard to starboard and stop.
- **Safety nets:** a step that would put her bow, middle or stern on the ground, or her hull against another, is not taken. She stops short, and if stuck goes astern off the edge and re-plans.
- **Validation:** traffic never hits own ship unless own ship runs into it. A sweep of 14 scenarios × 8 random sets × 10 minutes, with own ship blindly at 8 kn, has no grounding and no traffic-on-traffic contact. The only contacts were three where own ship ran into traffic that had stopped for her.
- **AIS mini map** (`src/ui/ais.ts`):
  - A plot round own ship that turns with the chart. It shows the coastline and shallows from the traffic's navigation grid, range rings, and targets as AIS triangles with COG vectors (anchored targets as a ringed dot).
  - The range fits the targets (up to 6 nm) or is fixed by tapping the range button: 0.25–6 nm, then back to auto.
  - Range and bearing, CPA and TCPA come from own ship's sensed position and ground velocity.
  - A target is dangerous at CPA < 0.2 nm (or the half-lengths + 100 m) within 10 minutes. It turns red and is named, here and on the chart.
  - Tap a target for its type, size, draught, MMSI, range, bearing, speed, course, status and where she is bound.
  - The wind and current dial steps left of the card when they would overlap.
- **Chart:** an AIS triangle when the hull is too small to see, a course-over-ground vector as long as own ship's, an anchor mark, and a frame on the selected target.

## Control feel

Every lever, slider and dial runs its raw drag position through `src/ui/controls.ts` before anything reaches the ship. Rendering is unchanged.

- **Levers and sliders through zero** (Azipod rpm, pitch and propulsion levers, waterjet levers, bow and stern thrusters, the joystick yaw bar, combi-lever and Voith power) use `LinearDetent`:
  - Within ±4 % of centre the order is exactly 0.
  - One firm click (sound and a 24 ms vibration) fires on entering the zero band. It doesn't fire again until the lever has moved 2 % beyond the band.
  - A light tick sounds every 10 %.
  - Letting go inside the band locks the lever at 0.
- **Rotary controls** (Azipod dials, combi-lever and Voith direction, helm and nozzle helm) use `AngleDetent`:
  - Orders are in whole degrees, with a light tick every 5°.
  - The dial snaps to 000° and 180° (the helm only to midships) within ±3°, with a double-knock vibration, and lets go 1.5° further out.
  - On release the order stays exactly where it was.
- **Tuning** is in `CONTROL` (`deadzoneThreshold`, `angleStepDegrees`, `cardinalSnapDegrees`, the hysteresis values, `enableHaptics`). A control can pass its own values; the combi-lever, for example, has a 12 % hub. `enableHaptics` turns off the vibration and leaves the click sound. The user's haptics setting must also be on.
- **Feedback** goes through `onFeel`, so the module has no DOM dependency and is unit tested in `npm test`.
- **Not covered:** the telegraph has fixed steps. The 2-D joysticks keep their per-axis deadband and their centre click.

## Anchors

`src/physics/anchor.ts`. Every ship has two bow anchors at the hawse pipes, and the ferries, yachts and the river convoy a stern anchor of half the weight. The gear is sized by the class societies' equipment-number rule (EN = Δ^⅔ + 2 A_front + A_side / 10): a stockless anchor of about 3 kg per unit of EN, stud-link chain of about 1.75 √EN mm, 6 to 14 shackles of 27.5 m.

- **Chain:** a quasi-static catenary on a level bottom. With slack the pull is nil; as the ship falls back the chain lifts off the bottom (horizontal pull from the closed-form catenary, solved by bisection), and once it is all off the bottom it comes taut on its axial stiffness. The force acts at the hawse, inside the integration step like the mooring lines (`World.anchors`); the predictor gets the anchors too.
- **Holding:** 4.5 × the anchor's weight in water on good ground (less on soft ground or rock), much less once the chain lifts the shank, plus the friction of the chain lying on the bottom. Past that the anchor drags along the pull and an alarm says so.
- **Windlass:** let go (the chain runs out as she falls back, at up to 2.5 m/s), walk out and heave in at about 10 m/min, the brake renders above 45 % of the chain's breaking load, heaving stalls above the windlass pull, the chain parts above its breaking load. Anchoring deeper than an anchor and three shackles is refused.
- **Interface:** the ANCHOR panel (chain out in shackles and metres, depth, scope, tension, holding or dragging), the anchor and its chain on the chart (dashed where it lies on the bottom) and in 3D, and the chain's rattle.
- **Tests:** gear for every ship; the catenary against its closed form; riding to five times the depth in 20 kn; dragging on a short stay in a gale; heaving home; a Mediterranean moor at Split holding in a 20 kn crosswind. Stowed anchors change nothing (golden records identical).

## Lines on both sides

Six lines a side (head, forward breast, forward spring, aft spring, aft breast, stern). The berth's side is rigged by default; `Runtime.setMooringSide(-1 | 0 | 1)` rigs one side or both (0), keeping the lines of a side that stays rigged as they stand and refusing to give up a side whose lines are fast. `Runtime.allLines(side, order)` sends every line of a side (or of both) ashore, sets all their winches, or lets them all go. Lines sent ashore together start on automatic tension, which stops heaving while the ship closes the bollard faster than 0.1 m/s (`LINE.ease`), so she lands softly; a line sent alone lies slack until it is given an order. Automatic tension pays out under load: it does not hold a ship against her engines, the brake does. On a boat (under 28 m between perpendiculars) the lines are handed over, so she must be within 8 m of a cleat (`LINE.toss`). Both figures are the simulator's own. The default rig is unchanged, so the golden records are identical. Tests: rigging and giving up sides, the whole-side orders, and a ship held in the middle of a slip by lines from both sides in a 25 kn beam wind.

## Fine-control buttons

The consoles of the other ships (`src/ui/bench.ts`) are laid out by measuring: all cells in one row where they fit; if not, gauges, status, capability and instructor go behind an ENGINE ROOM or DETAILS button, one at a time; then the cells close up; and on a phone held upright they stand two across. Power, helm, thrusters and STOP are on every screen, with no sideways scrolling. In a window under 760 px high the readouts take one row, and the rest of them come at a press. Any console folds down to one line with the orders in it (`src/ui/fold.ts`, `src/ui/orders.ts`).

Beside every power lever and thruster, + and − buttons step the order by 2 % (one order on a telegraph or a bridge programme); beside every wheel, nozzle helm, pod dial and tug drive, 5° buttons. A tap is one step and holding repeats. They write through the same setters as a drag, so linked units move together and the limits hold (`src/ui/nudge.ts`, `nudgeLinear`, `nudgeAngle` and `nudgeOrder` in `src/ui/controls.ts`).

## Workers

The predictor (`src/predict.worker.ts`) and the trials and validation in the menu (`src/trials.worker.ts`) run beside the app, each in a file of its own: the first is fetched when the app starts, the second when the menu opens, and both are in the offline cache. `src/helper.ts` asks for the predictor again when its file does not come, and tells the new one what the last had been told. The offline single file has both inside it (`src/workers.inline.ts`, chosen in `vite.config.ts`).

## Usage counts

`src/stats.ts`. Off unless the build is given a GoatCounter site code (`STATS_SITE`, set as a repository variable for the Pages build). It counts one visit per app start, which ship and place are opened, and two coarse bands kept on the device (how many days it has been used, how long since the last), with no cookie and no identifier. Nothing is sent offline, in the single-file copy, under test or capture, under Do Not Track or Global Privacy Control, or when switched off in the menu.

## Reading pages, search and accessibility
`npm run build:all` ends with `scripts/site.ts`, which writes static pages into `dist/` from the simulator's own data: `/ships/` and a page per ship (from `SHIPS`), `/places/`, a page per area and a page per scenario (from `SCENARIOS` and the area metadata), `/learn/` and a page per guide track (from the guide's content and sources, with the `{token}` figures filled in for an example ship), `/learn/glossary/` (from `scripts/site-glossary.ts`), `/news/` with its Atom feed `/feed.xml`, `/faq/`, `/about/` and a 404 page. Ship and scenario pages show a screenshot from `site/img`, which also serves as the page's social-media preview; `npm run site:shots` remakes them from a built copy (commit the result). The generator fails the build on a broken internal link or anchor, and on a page section missing from the service worker's `navigateFallbackDenylist`. They share `site/site.css` and the self-hosted Geologica face. Being written after the app build, they are not precached. The service worker answers navigations with the app shell only at the simulator's own address (`navigateFallbackAllowlist`, the root with or without its deep-link query), so every reading page goes to the network; the older `navigateFallbackDenylist` is kept as a second guard. A new service worker takes over at once (`skipWaiting`, `clientsClaim`) and the app offers a reload, so a stale copy can never keep pages hidden behind the app.

The same script writes `sitemap.xml` (every page, with the build date), `robots.txt` (all crawlers welcome, the AI crawlers by name), `llms.txt` and `llms-full.txt` (a summary and the full text of every page, for language models), the IndexNow key file and `site/urls.txt`. After each deploy the Pages workflow posts that list to IndexNow. Each page carries JSON-LD: breadcrumbs, `CollectionPage`/`ItemList` on the indexes, `LearningResource` and `HowTo` for the guide, `DefinedTermSet` for the glossary, `Blog` for what's new, `FAQPage` for the questions, `PlayAction` and the place's coordinates on scenario pages, a screenshot and `dateModified` on every page, and the app itself is described as a `WebApplication` with its author and features.

Accessibility: semantic landmarks, a skip link, one `h1` and an unbroken heading order, visible focus, AA contrast in light and dark, reduced motion respected. In the app a focus-only link at the start lets keyboard and screen-reader users go straight to the reading pages. Every page and the app were checked with axe-core (WCAG 2.0/2.1/2.2 A and AA plus best practice) in both colour schemes.

### Skills and languages
`/skills/` and a page per skill come from `scripts/site-skills.ts` (which scenarios, ships, glossary terms and guide page belong to each skill). All the words of the reading pages live in `scripts/i18n/<language>.ts`, one file per language with the same shape (`scripts/i18n/types.ts`); English is the original. Each translated language gets a home page (`/es/` and so on), About, FAQ, places, the skills and the glossary; the ship, scenario and guide pages, and the simulator's own controls, stay in English and are linked from every language. Pages that share a `key` are tied together with `hreflang` links (English is the `x-default`) and a language switcher, and the simulator's own `index.html` gets the home-page links injected after the build. The build stops if a language is missing a skill, place or glossary term, or if a new top-level section is not in the service worker's `navigateFallbackDenylist`.

## Training guide

Optional and off by default (Menu → Settings → Training & guidance). Three layers, each with its own switch: **tips** (one situational line at a time), **steps** (drills and practice exercises, run only when started) and **vectors** (dashed suggestions on the chart and the controls, off even when the guide is on). Brief or Explain level. Settings and what has been seen are saved under `azb-guide`. The guide only reads the simulator (`S` and the `Runtime`): it never steers, scores or touches the physics, and with it off none of it runs per frame. The golden regression is unaffected.

- **Content is data** (`src/guide/content/`: cards, drills, exercises). Every statement about the real world is a claim with sources and a confidence tag (measured, published, rule, derived). What the model does goes in a separate `sim` note. A figure in our own words is a `{token}` bound to the ship or a published value. `lint.ts` enforces this in `npm test`. [TRAINING.md](TRAINING.md) gives the rules, the sources with what was actually read, the open items and where the model differs from the published figures; [TRAINING-CLAIMS.md](TRAINING-CLAIMS.md) (generated by `npm run guide:dossier`) lists every shipped claim for review. Every card starts as `draft`, marked DRAFT at both levels of detail.
- **The first drills are for every ship.** Their steps name an order (`{do.ahead}`, `{do.stop}`…), and `controls.ts` words it for her own console; the tests give the same orders on all the ships. `needs` keeps a drill that asks for tugs, a tow line or a berth to lie along out of the places that have none.
- **COACH** (`ui/guide.ts`) has three tabs: Hints (the tip, or nothing to suggest), Drills (what she can do where she is, and the one under way) and Debrief (the figures of the last six, until the page is left).
- **It knows what the bridge knows.** `context.ts` builds its view from the sensor estimates, the dials and the quay lines, not the true state.
- **Tips**: `rules.ts` holds the situations, `coach.ts` the timing (the situation must hold, a cool-down per tip, one tip at a time, seen memory).
- **Drills** (`procedures.ts`) run each step's live check: the furthest step that holds counts, nothing is forced, and a step can be skipped. **Exercises** (`exercises.ts`) open a scenario with a ship and weather, measure, and end in a debrief that sets what you did beside a reference. Where the simulator has a limit of its own or a published one, the line says how you stand against it (OK, borderline, too fast), and the worst of them is the overall verdict; the other lines only report. No scores: no authoritative numeric standard exists for these manoeuvres.
- **Vectors** (`align.ts`, `vectors.ts`): the closing-speed guideline on the quay tags (the lower of Ishihata's half-the-distance rule and `approachSpeed`, from the estimated velocities); the pivot point (where the sideways speed is zero); for twin-pod ships with a bow thruster, a pod suggestion (a simple docking rule turns the closing speeds, the swing and the along-berth speed into a joystick demand, and `allocate()` turns that into pod angles, rpm and bow thruster, drawn as dashed outlines on the dials, rpm levers and thruster slider); for assist tugs, the same demand shared over the two tugs, with their grip falling off with ship speed, shown on the tug sliders. The player drags the real control onto the outline.
- **Tests** (`scripts/guide-test.ts`, part of `npm test`): the content rules; a scripted headless run for every drill (`proofs.ts`) against which its card is checked; a test for every note on the model, including figures written out in words; every drill walked through on a real run; the pod suggestion tested closed-loop (following it takes the way off a ship drifting onto a quay).

## Develop

```bash
npm ci
npm run dev          # local dev server
npm test             # physics and control regression tests
npm run golden       # Azipod ships bit-identical to the reference
npm run fleet-table  # rewrite the fleet's trials in docs/PHYSICS_AUDIT.md after a change to the physics or a ship (npm test checks them)
npm run trials       # IMO-style sea trials in the terminal
npm run validate     # 277 m stopping-test comparison
npm run build:all    # dist/ = PWA + shipshape-offline.html (its old address, azipod-bridge-offline.html, leads there)
npm run a11y         # accessibility check in a browser: the pages, the app with every menu, panel and console open, and the keyboard alone (after build:all)
npm run probes       # the built app in a browser: saved settings, keys, pausing, grounding (after a build)
npm run guide:dossier  # rewrite docs/TRAINING-CLAIMS.md after changing a training-guide card
```

Every push to `main` runs the tests, builds, and publishes to GitHub Pages (`.github/workflows/pages.yml`). A pull request runs the tests, the golden records and the accessibility check (`.github/workflows/checks.yml`); run the probes yourself before a release.
