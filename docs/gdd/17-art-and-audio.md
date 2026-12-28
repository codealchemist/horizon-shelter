# 17. Art and Audio Direction

## Art style

- **Low-poly 3D with toon shading:** chunky, readable models with flat colours and soft ink outlines; glowing lights keep their glow.
- **Setting:** a city of robots on a raised plateau, with a river basin, a mesa to the north, open ground on the flanks, and distant mesas and mountains ringing the horizon.
- **Overview:** a low, wide-angle view with the city's front edge at the bottom of the screen and sky across the top fifth, like looking across the city toward the mountains.
- **Map:** the same world seen straight down, without sky and haze, with a flat information layer on top (§16).
- **Life on screen:** buildings rise out of scaffolding; robots walk, work and run for cover; damaged buildings lean and smoke; destroyed ones leave rubble; domes glow over what they protect; Detection Stations sweep beams; cargo drones land and crates stack.
- **Robots:** a flat robot slumps with its beacon dark; a damaged one tips over; a carried one lies on its helper or on a truck bed.
- **Disaster moods:** each disaster has its own lighting and effects: earthquake cracks and camera shake, flood water rising over the Lowlands and Perimeter, meteor streaks and impact rings, lightning and a darkened sky, heat haze with an amber tint, snow and frost.
- **New land:** terrain grows with claimed land (mountain peaks, lake bowls, geyser craters with glowing acid and steam).
  Scenery follows each feature: rock spires and toppled cable-car pylons on mountains; reeds, a pier and a rusted hull at lakes; acid crystals and hazard barrels by geysers; standing stones and ore veins in rock fields; a collapsed overpass, fallen wind turbine or buried bus in ruins.
- **Map preview:** on the Map, a small preview of the overview styled as an old TV (low resolution and frame rate, scanlines, a rolling band, a faint flicker).
- **Icons:** outline icons in the interface (emoji in text are swapped for matching icons).
- **Quality setting:** High quality (shadows, ink outlines, full resolution) is on by default on desktop and off on phones; disaster effect strength is a slider.

## Victory video

A high-quality rendered video of a robot climbing to the mountain top and stopping to take in the horizon with awe, shown at the win in place of today's placeholder screen (§13).
20–40 seconds, made from the game's own robot model and landscape, with no text, dialogue or voices, skippable and playable offline (owner, 2026-12-28).

## Audio and music

- **Music:** a soundtrack is in scope for the solo release (owner, 2026-12-28); today the game has none.
  [NOTE FOR DESIGNER: its style, length and how it reacts to the wave phases are still to be decided.]
- **Sounds:** every sound effect is a short, soft tone made in code; there are no recorded sound effects.
- **Action sounds** by group: Select, Build, Repair, Robot order, Cancel, Take cover (and a calmer one when lifted), Milestone (research started, land claimed, regroup) and Not possible.
  The sound follows the result: a rejected action or an order lost in a lightning storm plays Not possible.
  One click plays one sound, and a new action sound cuts the previous one short.
  Bot allies, menus, tabs, zoom and the Dev tab are silent.
- **Phase sounds:** a short warning when the alert starts, a calm two-tone siren (about 3 s, lower volume) when the event starts, a calm all clear when it ends, and a quiet cue for the new wave.
  A new phase sound stops the one before it.
- **Setting:** a Sound switch (on by default) and a volume slider (50% by default) in the Graphics tab, saved apart from the graphics settings; music will need its own switch or volume.
