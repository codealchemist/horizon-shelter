# 6. Resources and Economy

## The four resources

| Resource | Start (solo) | Cap | Used for | Lost or limited by |
| :---- | :---- | :---- | :---- | :---- |
| **Materials** | `120` (`+45` per extra co-op player) | `200` (`+150` per Fortified Warehouse, `+50` per extra co-op player) | Building, research, repairs, robots, trucks | Destroyed or flooded extractors, no workers, exposed stock lost in floods and meteor showers |
| **Energy** | `15` base generation | Generated − consumed, live | Running buildings at full speed | Storms, destroyed power plants, expanding without power |
| **Robots** | `6` (`+2` per extra co-op player) | The city's shelter places (§7) | Every job: production, construction, repair, research | Batteries, wear, damage, destruction (§8) |
| **Stability** | `100%` | `0–100%` | Absorbs shocks; at `0%` the struck districts collapse | Strikes, damaged and destroyed robots |

New robots come only from the Robot Factory; robots never leave, but disasters can damage or destroy them.

## Materials

- **Material Extractor:** `0.5` Materials/s per robot on site (nothing when unstaffed) × power ratio × HP factor (`40%–100%`).
  Lowlands `+25%`; ore-vein plots `+40%` (§11).
- **Main Shelter scavenging:** `0.18` Materials/s per Shelter worker.
- **Cargo drones:** `90` Materials (`+10` per wave) when the city is below `40%` of its cap (§7, Drone Landing Area).
- **Salvage:** `25%` of each building lost in a collapse; `60` once from the first building finished on a ruins plot.
- **Protection:** the Main Shelter's vault keeps the first `100` Materials safe; each Fortified Warehouse protects `50%` of stored Materials from disaster losses.
- **Demolish refund:** `30%` of cost × HP fraction.

## Energy

- The base grid (`15`) and the Main Shelter core (`+10`) always produce.
- **Power Plant:** `+25` whenever built and not broken down (no staff), `50%–100%` by HP; North Ridge `+20%`, geothermal plots `+50%`, `pwr_1` `+25%`.
- Self-running buildings draw power whenever they work; staffed buildings only while someone is on site.
- **Shortage:** all consumers run at `generated / consumed` efficiency.
  Lightning storms (`−40%`), heatwaves (`−15%`) and blizzards (`−10%`) cut power plant output while active.

## Stability

- Regen `0.06`%/s, `+0.01`%/s per working Charging Bay, ×2 with `eng_3`, ×2 in recovery mode, halved below `70%` power, paused during impact.
- Each damaged robot `−0.5%`, each destroyed robot `−2%`.
- Strike losses are in §9; Regroup (`+15%`) is in §9.

## Economic balance and scarcity

Robots are the scarce resource: every producing building needs robots on site, and robots also build, repair, carry, charge and shelter.
The economy grows by adding robots (one per staffed factory roughly every wave) and by using them well, not by stacking buildings.
Taking cover stops income in the covered districts, which is what makes the cover call costly.
Recovery mode after a collapse (§9) is the economy's safety net.

## Co-op scaling

Co-op is tuned so a team progresses further than a solo player:

- Starting Materials `+45` and robots `+2` per extra player; Materials cap `+50` per extra player.
- Action speed (construction and research) × `1 + 0.35 × (players − 1)`.
- Building costs × `0.9`.
- Threat grows more gently than team output: × `1 + 0.18 × (players − 1)` on top of the wave threat.
