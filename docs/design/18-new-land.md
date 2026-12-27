# 18. New Land: Regions, Terrain Hazards & Reinforced Buildings

* **Offered regions:** a new game offers `3` regions of new land next to the starting map, each a cell of `750×525` on a grid round it (`REGIONS` in config).
  Each has `16` building plots and `4` features: mountains, lakes, acid geysers, rock fields or ruins (big ones take two spots).
  Its climate follows where it lies: north of the map is North Ridge, south is Lowlands, the sides are Perimeter.
  Disasters, sector bonuses and take-cover areas treat its plots as that area.
* **Claims:** each wave survived gives `1` claim, free.
  Claiming a region opens its plots; the regions not chosen stay on offer, and at each wave's end new regions are generated (randomly, on free cells next to the land, with one always further north until the land reaches the mountains:
  see section 19) only until `3` are offered again.
  Offered land is not drawn in the 3D world or on the map until it is claimed: the Build tab lists the offered regions with their features and plot traits (and shows where each lies on the minimap), and a HUD chip shows unspent claims.
  The solo autopilot claims the region with the most useful plots, then climbs north from wave `12`; co-op allies never claim (it is the player's call).
* **Plot traits** (from distance to each feature's edge):
  * **Acid ground** (next to a geyser): only reinforced buildings can be built.
    Geysers erupt every `10–18` h, `30` HP to each building within reach (reinforced: `30%` of it).
  * **Geothermal** (near a geyser): Power Plants make `+50%`.
  * **Rockslides** (next to a mountain): rocks fall every `12–22` h, `45` HP (reinforced `50%`; under a defense dome `40%`).
  * **Ore vein** (near a rock field): Extractors dig `+40%`.
  * **Lakeshore**: floods do `+50%` damage.
  * **Ruins nearby** (the 2 plots closest to each ruin): the first building finished there salvages `60` Materials, once.
* **Reinforced buildings:** any building can be built reinforced from the plot panel (`×1.6` cost, `×1.4` health); on acid it is forced.
  Bots skip acid plots, prefer ore plots for extractors and geothermal plots for power plants, and build reinforced on rockslide plots when they can afford it.
* **Overview and minimap:** the overview frames the starting land.
  A low-resolution minimap in its corner shows all the land: the starting land by sector and each claimed region (with its features and buildings) as delimited areas, offered regions as dashed boxes with a "?", threatened areas pulsing red.
  It frames everything, so it zooms out as land is claimed.
  Tap a claimed region on the minimap to fly there, then tap the terrain or its label to open the top-down map.
  Hovering over either outlines the area, and ⚠ marks threatened labels.
  The home button flies back to the starting land.
  Tap an offered box to see its claim card.
* **Look:** the terrain grows with the claimed land (mountain peaks, lake bowls with water, geyser craters with glowing acid, steam and stained ground).
  Scenery is placed by feature: rock spires, scree, mine entrances, toppled cable-car pylons and warning signs on mountains; reeds, a pier, a rusted boat hull and drowned trees at lakes; acid crystals, corroded car frames, hazard barrels and mushroom rings by geysers;
  standing stones, glowing ore veins and rock arches in rock fields; a collapsed overpass, fallen wind turbine, crashed dish, buried bus, fuel tanks or radio mast in ruins; mutated cactus on the open flats.
  Eruptions throw up a steam burst and rockslides raise dust.
