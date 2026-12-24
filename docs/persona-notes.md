# Persona notes

What two kinds of user nobody had tried before ran into: a lock operator's lockage at IJmuiden, and a yacht skipper with the tides, the bridges and PLACE at Fort Lauderdale. Each was run through the interface itself, from the menu to the end card, in Chromium without a graphics card, at the sizes given.

**What this is not.** The player was a script and its author, not a mariner. No real phone or tablet, no Safari or Firefox, and no screen reader was used. "Easy" and "hard" below are about the interface; whether the ship behaves like a real one is for the validation page.

**State:** *fixed* means fixed in the change that brought this page, with a check for it (`P8-7` in `scripts/probes.mjs`, or `scripts/test.ts` and `scripts/outcome.test.ts`). *Open* means written down and left as it is.

## Lock and VHF: the Zeesluis at IJmuiden

The 293 m cruise ship, in from the sea at 1280 × 800 with a mouse, and out from the canal at 390 × 844 with touch. Both lockages were carried through: call, wait for the light, in, fast, levelled, out, end card.

| Way | Time on the clock | The card said |
|---|---|---|
| In from the sea | 47 min | about 30 min |
| Out from the canal | 61 min, 16 of them waiting for the chamber to be turned round | about 30 min |

**Went well.** The places are found by typing "lock". The lock master's messages come up as alerts when no panel is open. Lights, gates and levels agree with each other. He asks for two lines when there are none, and the end card says how it went and leads to the scorecard.

| # | What happened | State |
|---|---|---|
| L1 | With the LOCK or LINES panel open, every alert lay underneath it: what the lock master said, and "Predicted contact in 12 s". | Fixed: beside the panel where there is room, otherwise in a strip above it |
| L2 | "Struck lock gate" came up behind the open panel and was never seen. | Fixed: beside the panel, or over it on a phone |
| L3 | The button that calls the lock was squashed from 40 px to 18 px once the log had filled. | Fixed |
| L4 | The lock master said "clear of the lock" with about 100 m of her stern still in the chamber. He went by her middle. | Fixed: her stern has to be out |
| L5 | He gave 17 minutes for a levelling that took 12. The estimate left out the ship's own waterplane and the last two centimetres, which he does not wait for. | Fixed: within a minute of the time taken |
| L6 | Every VHF alert named the lock, and often the ship, twice. Three lines on a phone. | Fixed |
| L7 | The times on the cards were too short. | Fixed for the two that were run: 45 and 60 min. The VLCC's is now 60 min, by the same reckoning; it was not run |
| L8 | The chart note said "TIDE −0.4 m", which is the canal, while the sea stood at +0.89 m. | Fixed: SEA and CANAL, each with its level |
| L9 | "Predicted contact in N s" kept coming while she lay moored against the wall's fenders. | Fixed for a touch slower than 10 cm/s with two lines fast |
| L10 | "Quay · face 119" named lock walls and lead-ins by the chart's own numbers. | Fixed in the alerts. The numbers stay in the berth list, where they tell faces apart |
| L11 | On a phone LOCK stood out of sight at the end of the row, though the goal says to call the lock. | Fixed: on a phone LOCK, BRIDGES and DAMAGE come before the view |
| L12 | The log put the answer above the call it answered. | Fixed |
| L13 | "Wait at the waiting berth": none is named, or marked on the chart. | Fixed in words only: "Wait outside, clear of the gate." No reference was looked up for where ships wait |
| L14 | LOCK and LINES cannot be open together, so the surge on the ship cannot be watched while the lines are tended. | Open |
| L15 | On a phone an open LOCK or LINES panel covers the chart, her included. | Open |
| L16 | Going in on LINKED levers at 2.5 to 3.5 kn ended against the far gate at the first try. JOY with HDG HOLD made it easy, and POS HOLD kept her in place for the wait. Nothing suggests either. | Open |
| L17 | RESTART puts the levers back to LINKED, whatever was in use. | Open |
| L18 | The joystick springs back when the mouse lets go of it, so no other button can be pressed meanwhile. Moved from the keyboard, it stays where it was put. | Open |

## Tides, bridges and PLACE: Fort Lauderdale

The 50 ft yacht up the New River and past SE 3rd Avenue bridge, and the 90 ft yacht on the Intracoastal, at 1280 × 720 with a mouse. PLACE and the BRIDGES panel again at 390 × 844 with touch.

**Went well.** PLACE stops the clock, shows her outline green where she may lie and red where she may not, says why, and gives the least water under her. The bridge opened 1¾ min after the call, waited for her and closed behind her. The clearances follow the tide: at low water the 50 ft yacht has 5.6 m under a bridge that gives her 4.9 m at high water, and she is 5.3 m tall. The tide setting moves the depth under her at once.

| # | What happened | State |
|---|---|---|
| F1 | The BRIDGES panel listed four fixed bridges over side canals first. The one the briefing says to call was not in the list. | Fixed: side canals come last, unless she is up against one |
| F2 | Distances were measured to the line a bridge lies on, however far along it. Davie Boulevard, 3 km away, was given as 889 m. | Fixed |
| F3 | For the same reason, crossing that line anywhere raised "… is down. Call the bridge" for a bridge kilometres away, if she was too tall for it. | Fixed |
| F4 | After a call to a bridge that opens at set times, the panel showed nothing of it. The answer had gone up behind the panel (L1). | Fixed: "DOWN, OPENS AT 00:15" |
| F5 | The briefings sent the reader to "Environment → Tide now" and to a "Berth menu". Neither exists any more. | Fixed |
| F6 | On a phone BRIDGES stood out of sight at the end of the row. | Fixed (L11) |
| F7 | The bridge's 00:15 is hours and minutes from the start of the run. The run's own clock stands only in the full readouts, in minutes and seconds (15:00). | Open |
| F8 | PLACE has no search: to put her somewhere far off, the chart has to be zoomed out, dragged and zoomed in again. | Open |
| F9 | The tide setting is four choices deep: menu, Settings, Realism and assists, Tide now. Nothing near the chart leads to it. | Open |

## Not run

- The VLCC through the lock, and the approach from the sea into the lock.
- The FEC railway bridge with a train due, and the SW 11th Avenue swing bridge, through the interface. Both have tests.
- The 90 ft yacht up to Marina Bay.
- Anything on a real device.
