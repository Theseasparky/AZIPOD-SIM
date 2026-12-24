# How the app words things

For anyone who writes a word that a player will read. The formatter is `src/ui/fmt.ts`; the names a screen reader gives the buttons, and the help, are in `src/ui/help.ts`.

## Capitals

| What | How | Examples |
|---|---|---|
| Chips in the row over the chart, buttons on the console | CAPITALS | MENU, FOLLOW, LINKED, HDG HOLD |
| Orders given to somebody: lines, windlass, tugs | CAPITALS | LET GO, WALK OUT, ALL ASHORE |
| The state something is in | CAPITALS | STOWED, FAST, HOME, AWEIGH, DRAGGING, OPEN, SHUT, IDLE |
| Alerts on the console and over the chart | CAPITALS | REV BLOCKED, PWR LIMIT, AGROUND |
| Names of the readouts | as on a bridge | HDG, SOG, ROT, UKC |
| Titles of panels, cards and sections of the menu | Sentence case | Mooring lines and winches |
| Help, hints, messages, and the buttons in a message or a card | Sentence case | Restart, Rewind 30 s, Go on from here |
| Settings and their choices | Sentence case | Chart text size: Small, Medium, Large |

The product is written SHIPSHAPE on the screen and ShipShape in text about it.

## Numbers

| Quantity | How | From |
|---|---|---|
| Share | `21 %`, a space before the sign, whole numbers | `fmtPct(0.21)` |
| Course, bearing, direction of a pod | `045°`, three figures, never 360 | `fmtDeg(45)` |
| Heading of the ship on the readouts | `045.0`, a tenth | `pad3d(45)` |
| Speed through the water or over the ground | `8.0 kn`, one decimal; wind `20 kn` | `fmtKn(4.12)` |
| Power | `450 kW` below 1 MW, `17.6 MW` from there; used out of installed `0.4/49.0 MW` | `fmtPower`, `fmtPowerOf` |
| Anything with a sign | `+12`, `−3.3`, and a zero has none | `sgn` |

- The minus is `−`, not a hyphen.
- An angle to one side is said by its side: `S 10°`, or "10° to starboard" where it is read out. It is not a bearing and has no leading zeros.
- What is not known is `—`, not 0.
- A label that a player presses to give a step says the step: `AZ ±5°`, `RPM`.

## Words

- Plain words and short sentences. Say what happened and what to do: "Lines are fast on the other side: let them go first."
- The ship is *she*, as mariners say. A person whose pronouns are not known is *they*.
- A button is called the same thing everywhere: on its face, in help, in a message, and to a screen reader, where its name begins with the word on it.
- Say what the model does and no more. Do not call anything realistic, accurate or certified. Where a figure is estimated, say so beside it.
- A real ship, port or figure is named only with a source that has been checked.
