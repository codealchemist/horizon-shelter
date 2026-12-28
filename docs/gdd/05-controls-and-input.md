# 5. Controls and Input

The game is played with a mouse and keyboard on desktop and with touch on phones and tablets.
There are no gamepad controls.

## Views

- **Overview:** a low, wide-angle 3D view of the whole city.
  The only interaction is navigation: tapping a sector or its floating label opens the Map on that area.
- **Map:** the same 3D world seen straight down, one area at a time, with an information layer on top.
  Everything the player configures (building, staffing, repairs) happens on the Map.
- **🌍 Overview / 🗺 Map** at the top right of the play area switches views.
  By default the game switches to the overview when a disaster strikes (a Graphics setting).

## Pointer and touch

- Drag to pan, mouse wheel or zoom buttons to zoom, pinch to zoom on touch.
- Tap or click an empty plot to build there, a building to open its card.
  Map taps pick buildings only; robots are selected from a building's robot list or the Robots panel.
- A touch tap tolerates less than 12 px of movement before it becomes a drag.
- Buttons that can't act right now are switched off; tapping one says so with the **Not possible** sound.

## Keyboard

| Key | Action | When |
| :---- | :---- | :---- |
| `Esc` | Close the open panel or confirmation, otherwise open the menu | Anytime |
| `1`–`5` | Open North Ridge, West Perimeter, Protected Center, East Perimeter, Lowlands | During a game, not in a modal, the side drawer or a text field |
| `B` | Building badges on or off | On the Map during a game |
| `Enter` / `Space` | Expand or collapse the Forecast and Goals card when its header has focus | Anytime |

Buttons with a shortcut show it as a small key cap, except on touch screens.

## Phones

- Phones play in landscape.
  Held upright, a phone shows a "turn your phone sideways" screen and the game pauses.
- Where the browser allows it (Android), starting or resuming a game goes fullscreen and locks landscape; iPhones rely on the turn-sideways screen.
- Sideways, the header is one row, the overview or map takes the full height, the impact warning stays on the map, and the side panels slide in from the right.

## Pause

Whenever the main menu, an info panel or a report is open, the game clock, events, bots and animations stop.
There is no speed control for players; game speed (0×–10×) is a dev-build tool (§18).
