# 19. Victory: The Summit

The horizon is ringed by mountains.
Claiming land northward is the climb toward the top, and holding land there wins the game.
Numbers are in `MOUNTAIN` (config).

* **Mountain area:** region rows two or more levels above the North Ridge (region grid row `−2` and beyond, counting the row just north of the starting land as `−1`).
  Every region up there has a big mountain.
  Until the land reaches the mountains, one of the offered regions always lies further north than the land, so the climb never depends on luck: two claims are enough.
* **Harder ground:** building costs `×1.3`, robots working there wear out `×1.5` faster, and eruptions and rockslides come after `×0.6` of the usual wait.
  The offered region's card and the plot panel say so.
* **When it unlocks:** `20` waves survived, so the count can start in wave `21`.
  The mountain region can be claimed and built up earlier.
* **Winning:** one claimed mountain region is enough.
  Keep every finished building in it (at least one) undamaged and not broken down for **half a wave's length** (`7:30` at that stage) without a break.
  Any damage, a breakdown, or losing or demolishing a building starts the count over; repairing everything lets it start again.
  Buildings still going up don't count either way, and neither does staffing: a crew away charging or sheltering doesn't stop the count.
  Each mountain region has its own count.
* **Progress:** Forecast and Goals share one card above the side menu tabs, below the preview on the map.
  The header toggles both columns by click, tap, Enter or Space.
  It starts expanded and desktop browsers remember the choice separately from saves and themes.
* Forecast includes warning level, disaster, risk areas and shelter capacity.
  Collapsing keeps the countdown, red after detection, the impact alert or the next wave timer.
  Short and narrow screens repeat that warning on the map even with the drawer closed.
* Goals shows three rows for waves survived, the mountain claim and time held.
  The claim ring fills with a check when claimed.
  Hold progress is muted until wave 21 and warns when damage blocks progress.
  The collapsed card shows a percentage ring and the wave count, switching to hold progress and time from wave 21.
* **Victory scene:** a placeholder screen for now, followed by the final report (the city at the moment of the win: robots, buildings, regions, techs, average response score, collapses, robots lost).
  The game can go on afterwards, and the Final report button under Goals reopens the screen.
  Planned, as a separate piece of work: a high-quality rendered video of a robot climbing to the mountain top and stopping to take in the horizon with awe.
* **Bots:** from wave `12` the solo autopilot claims its way north, and once the win is open it builds one defense dome there.
  Co-op allies never build in the mountains (it is the player's call), but once the win is open they repair any damage to buildings there, however small.
* **Balance (solo autopilot, 15 games of 32 waves):** `7` won, in waves `21–26`.
  By then the city collapses almost every wave, so winning soon after wave 20 matters.
