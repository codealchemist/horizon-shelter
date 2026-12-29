# 15. Level Design Framework

Horizon & Shelter has one persistent map per run rather than levels; the "levels" are the areas of land the city grows into.

## Level types

| Type | Size | Made by | What makes it distinct |
| :---- | :---- | :---- | :---- |
| **Starting land** | `1500 × 1050`, 4 sectors, `34` plots | Hand-made, the same every run | Sector bonuses and exposures teach the disaster map; the Main Shelter sits in the Protected Center |
| **Claimed region** | `750 × 525`, `16` plots, `4` features | Seeded procedural generation | Climate from its position; plot traits from features (acid, geothermal, rockslides, ore, lakeshore, ruins) |
| **Mountain region** | Like a region, with a big mountain | Seeded, in rows `−2` and beyond | Harder ground (costs, wear, hazards) and the victory hold |

## Level progression

- The run starts on the starting land with `3` regions offered around it.
- Each wave survived gives one claim; the player chooses where the city grows.
- One offered region always leads further north until the land reaches the mountains, so the route to victory needs at least two claims and never depends on luck.
- Regions to the north share North Ridge's exposures; regions to the south, the Lowlands'; regions to the sides, the Perimeter's.
- Features set the risk and reward of each region: ore and geothermal plots pay off, acid and rockslide plots cost reinforced buildings and repairs, lakeshore plots raise flood damage, ruins give a one-time Materials boost.
- From wave 21 the mountain region becomes the final objective.

## Region generation rules

- Regions are generated with a seed, on free grid cells next to the land.
- `16` plots on a 5 × 4 lattice; the other `4` spots hold features; big features take two spots.
- Generated names label each region.
- Offered regions are not drawn until claimed.
