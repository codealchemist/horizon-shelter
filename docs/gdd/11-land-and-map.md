# 11. Land, Map and Terrain

## The starting land

The starting map is `1500 × 1050` world units in four sectors, with `34` building plots.

| Sector | Plots | Terrain | Bonus | Exposed to |
| :---- | ---: | :---- | :---- | :---- |
| **Protected Center** (`center`) | `6` (Main Shelter on one) | Raised plateau | Never flooded (high ground) | Earthquakes, lightning storms |
| **Lowlands** (`lowlands`) | `10` | Basin with a river | Extractors `+25%` | Floods, heatwaves |
| **North Ridge** (`north_ridge`) | `10` | Mesa | Power Plants and Detection Stations `+20%` | Meteor showers, lightning storms, heatwaves, blizzards |
| **Outer Perimeter** (`perimeter`) | `8` (west and east wings, 4 + 4) | Open ground | Modular Defense domes `+20%` radius | Earthquakes, floods, meteor showers, blizzards |

The Map shows one area at a time: North Ridge, West Perimeter, Protected Center, East Perimeter, Lowlands, or a claimed region.
The land around the area is dimmed, and the camera can't leave it.

## New land: regions

- A new game offers `3` regions next to the starting land, each a `750 × 525` cell on a grid around it.
- Each region has `16` building plots and `4` features: mountains, lakes, acid geysers, rock fields or ruins (big ones take two spots).
- Its climate follows where it lies: north is North Ridge, south is Lowlands, the sides are Perimeter; disasters, sector bonuses and cover areas treat its plots as that sector.
- **Claims:** each wave survived gives `1` free claim.
  Claiming a region opens its plots; unchosen regions stay on offer, and at each wave's end new ones are generated (seeded, on free cells next to the land) until `3` are offered again.
- Until the land reaches the mountains, one offered region always lies further north than the land, so the climb never depends on luck (§13).
- Offered land isn't drawn until claimed: the Build tab lists offered regions with their features and plot traits, the minimap shows where each lies, and a HUD chip shows unspent claims.
- Each claimed region is its own **zone** for per-zone buildings (Robot Factory, Truck Depot) and sewers.

## Plot traits

Traits come from a plot's distance to each feature's edge:

- **Acid ground** (next to a geyser): only reinforced buildings; geysers erupt every `10–18` h, `30` HP to each building within reach (reinforced: `30%` of it).
- **Geothermal** (near a geyser): Power Plants `+50%`.
- **Rockslides** (next to a mountain): rocks fall every `12–22` h, `45` HP (reinforced `50%`; under a dome `40%`).
- **Ore vein** (near a rock field): Extractors `+40%`.
- **Lakeshore:** floods do `+50%` damage.
- **Ruins nearby** (the 2 plots closest to each ruin): the first building finished there salvages `60` Materials, once.

## Reinforced buildings

- Any building can be built reinforced from the plot panel: `×1.6` cost, `×1.4` HP.
- On acid plots it is forced.
- Reinforced buildings stand up better to eruptions and rockslides.

## Minimap and navigation

- The overview frames the starting land; a low-resolution minimap in its corner shows all the land: the starting sectors, each claimed region with its features and buildings, offered regions as dashed boxes with a "?", and threatened areas pulsing red.
- Tap a claimed region on the minimap to fly there, then the terrain or its label to open the Map; tap an offered box to see its claim card; the home button flies back.

## Strategic space

- There is no fog of war: everything claimed is visible.
- Strategic points are plots with traits (ore, geothermal, ruins) and placement under domes; risk zones are lakeshore, acid and rockslide plots.
- The map has no opponents or choke points: threats come from disasters and terrain hazards.
