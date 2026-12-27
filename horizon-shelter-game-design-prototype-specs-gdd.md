# Horizon & Shelter — Game Design Document & Technical Specification (GDD)

> **Document Purpose:** Complete specification of rules, mechanics, economy, wave progression, cooperative mode, state architecture,
> 2D rendering, and debugging tools to kick off development of the playable prototype for **Horizon & Shelter**.

Each chapter is a file in `docs/design/`. When a mechanic or a panel changes, update the chapter that describes it, not this index.
"§15" or "section 15" in the text means chapter 15.

| § | Chapter |
| ---: | :---- |
| 1 | [Overview and Core Concept](docs/design/01-overview.md) |
| 2 | [Core Loop and Wave Time Structure](docs/design/02-waves.md) |
| 3 | [Core Resources (4 Base Resources)](docs/design/03-resources.md) |
| 4 | [Sectors and Initial Buildings (9 Structures)](docs/design/04-buildings.md) |
| 5 | [Adverse Disasters, Progression, and Combined Events](docs/design/05-disasters.md) |
| 6 | [Early Warning Progression & Tech Tree](docs/design/06-research.md) |
| 7 | [Shelter Collapse & Reconstruction Rules](docs/design/07-collapse.md) |
| 8 | [Solo vs. Cooperative Scaling Rules](docs/design/08-co-op.md) |
| 9 | [Map Rendering (2D Map + 3D Overview) & Dev Graphics Panel](docs/design/09-map-and-graphics.md) |
| 10 | [Debugging Controls & State Structure](docs/design/10-debug-and-state.md) |
| 11 | [Prototype Tuning (values not fixed above)](docs/design/11-tuning.md) |
| 12 | [Robots, Sheltering & Damage](docs/design/12-robots-and-cover.md) |
| 13 | [Event Report (After-Action Brief)](docs/design/13-event-report.md) |
| 14 | [Interface: Info Panels, Pause, Saves](docs/design/14-interface.md) |
| 15 | [Time, Robots: Batteries, Wear, Cargo Drones & the Factory](docs/design/15-batteries-wear-and-supplies.md) |
| 16 | [Self-running Buildings, Defects & Flood Defense](docs/design/16-self-running-buildings.md) |
| 17 | [Local Collapses & Balance (bot test runs, 12 waves)](docs/design/17-balance.md) |
| 18 | [New Land: Regions, Terrain Hazards & Reinforced Buildings](docs/design/18-new-land.md) |
| 19 | [Victory: The Summit](docs/design/19-victory.md) |

**Format:** one sentence per line, and no line longer than 300 characters, so two changes to different sentences don't conflict.
Give a mechanic that needs more than a few words its own bullet instead of a long table row.
