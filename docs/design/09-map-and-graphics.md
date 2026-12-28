# 9. Map Rendering (2D Map + 3D Overview) & Dev Graphics Panel

## Responsive 2D Canvas (Desktop & Mobile)

* **Unified Pointer & Touch Support:** Supports drag-to-pan, zoom controls/wheel, and tap/click selection on empty plots (to build directly in that slot) or existing buildings (to assign workers or repair).
  Touch taps tolerate less than 12 px of movement before becoming a drag.
* **Live Visual Feedback:** Draws sector terrain, power lines between generators and the Main Shelter, radar sweeps on active Detection Stations, worker dots, damage smoke, and disaster overlays (shaking/fissures, flooding/rain, meteors, lightning, heat tint, and snow).

## 3D Overview (display-only)

The game has two views, switched with **🌍 Overview / 🗺 Map** at the top right of the play area:

* **Phones play in landscape.**
  Held upright, a phone shows a "turn your phone sideways" screen and the game pauses.
  Where the browser allows it (Android), starting or resuming a game goes fullscreen and locks landscape; iPhones rely on the turn-sideways screen.
  Sideways, the header is one row, the overview or map takes the full height, the impact warning stays on the map, and the side panels slide in from the right (the panel button, or tapping a plot).
* **Overview** is a low, wide-angle 3D view of the whole city (Three.js; 3D is required): the city's front edge sits at the bottom of the screen, distant mesas and mountains behind it, and sky across the top fifth.
  It only *shows* the game state: what was built (rising out of scaffolding while under construction), people walking, working and running for cover, bot drones, damage (leaning, smoke, fire, rubble where a building was destroyed), working defenses' coverage domes,
  Detection Station scan beams, and every disaster with its own lighting mood (meteors, lightning, flood water rising over the Lowlands and Perimeter, earthquake cracks, heat haze, snow).
* Once a forecast is revealed, threatened sectors are marked with red hologram fences and their labels show ⚠. Meteors streak across the distant sky as a warning before a meteor shower.
* The terrain follows the sectors: North Ridge is a mesa, the Protected Center a raised plateau, the Perimeter open ground and the Lowlands a basin with a river.
* **The only interaction is navigation:** tapping a sector (or its floating label) opens the **Map** on that area.
  Everything you configure (building, staffing, repairs) happens on the Map.
* **The Map shows one area at a time**: North Ridge, West Perimeter, Protected Center, East Perimeter, Lowlands (the Perimeter's two wings are separate areas) or a claimed region.
  The land around the area is dimmed and carries no information, and the camera can't pan or zoom out beyond it.
  Even on a claimed map, the bottom bar links only to the five starting areas (⚠ marks threatened ones) and its 🌍 button returns to the overview.
  The number keys **1** to **5** open the same areas in the order of the bar (1 North Ridge, 2 West Perimeter, 3 Protected Center, 4 East Perimeter, 5 Lowlands), from the Map, a claimed region or the overview, during a game (not with a modal or the side drawer open,
  or in a text field).
  Each button shows its number as a small key cap, except on touch screens; claimed regions have no number.
  In narrow windows used with a mouse the bar wraps onto more rows.
* **The Map is the same 3D world seen straight down** (no perspective): the same Blender models, robots, drones, the cargo drone, damage and disaster effects as the overview, without the sky, clouds and haze.
  On top, a flat information layer shows what the player reads: free plots (dashed squares with +), construction progress rings, health bars and repairs, sheltered, working and clinic badges, warnings, power lines, defense coverage (the domes' areas,
  and on each building under them how much damage they cut), areas at risk, the selection, and markers on people (resting, injured, selected).
  Weather moods tint the screen.
* On the Map, a preview of the overview sits at the top of the side panel with the current area outlined, styled as an old TV (low resolution and frame rate, scanlines, a rolling band, a faint flicker); tap it to return.
  Phones skip the preview and use the 🌍 button.
* By default the game switches to the overview when a disaster strikes (setting in the Graphics tab).
  The Graphics tab shows each on/off setting as a switch on its own row: **High quality** (off turns off shadows and ink outlines and caps resolution; off is the default on phones), the automatic overview, and one map layer, **Building badges**.
  The grid, sector labels, robots and drones, and coverage areas are always shown.
  With **Building badges** off, the counts at each building's bottom edge (sheltered, working, batteries, crates, trucks, repair stations, coverage %) are hidden, while the red warnings along its top edge stay.
  The **B** key switches the same setting on the Map during a game (not in a modal or a text field); the row shows the key as a small key cap, except on touch screens.
  Disaster effect strength is a slider.
  The **Sound** section has a switch and a volume slider (section 14).
* In the dev build, the Dev tab has sliders that adjust the overview camera; their values are saved.
  **Perspective** (8–30°, default 16°) sets how steeply the camera looks down; the lens widens with it to keep the sky across the top fifth and the camera moves in to fit the city, so low is a narrow lens from far away and high a wide lens up close.
  **Camera angle** (−45° to 45°, default −9°) turns the camera around the city; it re-frames to keep the whole city in view.
  **Look up / down** (−20° to 20°, default 0°) then turns the camera in place, showing more sky or more ground.
  Four more sliders then move the camera from that framed spot without turning it: **Zoom** (1–4×; 2× is halfway to the middle of the city), **Move left / right** (±1200 units), **Move back / forward** (±1500) and **Move down / up** (−400 to +1200; never below the ground).
  **Reset position** puts those four back to the framed spot.

## Dev Graphics & Asset Override Tab (`Gráficos / Dev`)

* **Layer Toggle & FX Preview:** Toggle the building badges, the only map layer with a switch; adjust FX intensity; and preview any disaster visual effect (including combined events) without dealing damage.
* **Building colours:** each building type's colour in the panels (dots and charts); export/import visual themes as JSON. Building art is the Blender models (`art/`).
