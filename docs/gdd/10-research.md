# 10. Research and Early Warning

At the start of a run the player gets **no warning** of what is coming.
Research turns uncertainty into foresight and makes the city tougher; **all unlocked techs persist across collapses**.

## Tech tree

Three linear branches, eight techs:

| Tech | Name | Effect | Cost | Time | Needs (besides an Engineering Hub) |
| :---- | :---- | :---- | ---: | ---: | :---- |
| `det_1` | Basic Sensors | Warning level 1 | `90` | `70s` | Detection Station |
| `det_2` | Telemetry Network | Warning level 2 | `160` | `100s` | Detection Station, `det_1` |
| `det_3` | Advanced Forecast | Warning level 3 | `240` | `140s` | Detection Station, `det_2` |
| `eng_1` | Reinforced Foundations | `−25%` building damage | `100` | `70s` | — |
| `eng_2` | Rapid Works | `+40%` construction and repair speed | `170` | `100s` | `eng_1` |
| `eng_3` | Shelter Protocols | Doubles Stability regen and recovery-mode robot salvage | `240` | `140s` | `eng_2` |
| `pwr_1` | Isolated Grid & Backup | `+25%` Power Plant output | `110` | `70s` | Power Plant |
| `pwr_2` | Thermal Control & Reserves | `−35%` damage and Stability loss from heatwaves and blizzards | `180` | `100s` | Power Plant, `pwr_1` |

## Research rules

- One tech at a time, paid when it starts.
- **All research happens in the Engineering Hub** and progresses only while at least one robot works in one; starting a tech also needs the standing building in the table.
- Speed = co-op multiplier × `0.8` (one robot in a hub) × (1 + extra-robot bonus) × power ratio (minimum `30%`).
- **Extra robots** across all hubs each add half of the one before: the 2nd `+20%`, the 3rd `+10%`, the 4th `+5%`…, always under `+40%`; a robot with a low battery counts as `70%` of one.
- The Research panel shows the current bonus and warns while no robot works in a hub.
- Engineering and power techs apply everywhere once unlocked.

## Early warning levels

| Level | Source | What the player learns |
| :---- | :---- | :---- |
| 0 | No sensors | Nothing until impact |
| 1 | `det_1` | The disaster type `~95 s` before impact |
| 2 | `det_2` | The disaster from `55%` of the wave remaining, and the high-risk sectors on the map |
| 3 | `det_3` | The coming disaster(s) from the start of the wave |

- Warnings need a working Detection Station; a breakdown stops new warnings until repaired.
- A forecast already revealed stays visible and keeps its damage reduction (`10%` / `18%` / `28%`) through the impact.
- Knowing the risk sectors lets Take cover target only them (§8).
