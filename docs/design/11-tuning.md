# 11. Prototype Tuning (values not fixed above)

> These are first-pass values chosen for the prototype.
> They all live in `src/config.ts` (next to the GDD values, which are marked `[GDD]` there) and should be revisited after playtests.

## Map & Plots

| Sector | Plots | Notes |
| :---- | :---- | :---- |
| `center` | `6` | Main Shelter is pre-placed on slot `1`. Immune to flood damage (high ground). |
| `lowlands` | `10` | |
| `north_ridge` | `10` | |
| `perimeter` | `8` | Split into west and east wings (4 + 4). |

## Economy

* **Extractor output:** `0.5` Materials/s per worker **on site** (raised from `0.34` because people are now scarce) (nothing when unstaffed), × power ratio, × HP factor (`40%–100%`)
* **Shelter scavenging:** `0.18` Materials/s per Shelter worker
* **Worker output:** Every production, power, research, construction, repair, defense and robot-factory effect uses the crew's summed **performance**: `100%` per robot, `70%` while its battery is low (see §15).
* **Generator output:** Full output whenever built and not broken down (no staff); scales `50%–100%` with HP
* **Energy consumption:** Self-running buildings draw power whenever they work; staffed buildings only while someone is on site.
  The base grid (`15`) and the Main Shelter core (`+10`) always produce.
* **Power shortage:** All consumers run at `generated / consumed` efficiency
* **Construction speed:** No crew on site = no progress.
  Base build time × co-op multiplier × Engineering (`+35%`/staffed hub, `+10%`/hub worker) × crew factor `1 + 0.6 × (crew − 1)`.
  Crew up to `4` while building or repairing.
* **Repair:** `0.35` Materials per missing HP (paid upfront), `4` HP/s × works speed × crew factor.
  Choose 1–4 robots on the building card or tap Repair beside an individual inside.
  Insiders come first, then nearest idle robots, then nearest busy robots.
  Sheltered robots lose protection immediately and take 3 seconds to start.
  Crew members resume prior duties or shelter afterwards.
  Idle helpers wait nearby.
* **Demolish refund:** `30%` of cost × HP fraction
* **Material cap in co-op:** `+50` per extra player, so the co-op starting stock fits
* **Stability regen:** `0.06`%/s + `0.01`%/s per Charging Bay (×2 with `eng_3`), halved below `70%` power, paused during impact.
  Each damaged robot `−0.5%`, each destroyed robot `−2%`.
* **Population growth:** Only from the Robot Factory (see §15).
  In recovery mode, `+1` working robot is salvaged from the ruins every `60s` (÷2 with `eng_3`) up to the starting population.

## Research

| Tech | Cost | Time | Building required to start (besides the Engineering Hub) |
| :---- | :---- | :---- | :---- |
| `det_1` / `det_2` / `det_3` | `90` / `160` / `240` | `70s` / `100s` / `140s` | Detection Station |
| `eng_1` / `eng_2` / `eng_3` | `100` / `170` / `240` | `70s` / `100s` / `140s` | — |
| `pwr_1` / `pwr_2` | `110` / `180` | `70s` / `100s` | Power Plant |

* One research at a time.
  Speed = co-op multiplier × `0.8` (one robot working in an Engineering Hub) × (1 + extra-robot bonus) × power ratio (min `30%`).
* **Extra robots:** counted across all hubs, each adds half of the one before: the 2nd `+20%`, the 3rd `+10%`, the 4th `+5%`… (`×1.2`, `×1.3`, `×1.35`), always under `+40%` in total.
  A robot with a low battery counts as `70%` of one.
  The Research panel shows the current bonus.
* **All research happens in the Engineering Hub** and progresses only while at least one robot works in one.
  Starting a tech needs a standing hub plus the building in the table, which needs no robots; once started, progress depends only on the hub.
  The Research panel warns while no robot works in a hub.
* Early Warning needs a working Detection Station and unlocked sensors.
  A breakdown stops new warnings until repair.
  Previously revealed forecasts remain visible and retain their damage reduction through impact.
  Engineering and power techs apply globally once unlocked.
* **Interpretation:** Level 1 warning reveals the disaster `~95s` **before impact** (the GDD's "final ~95 seconds of the wave" would fall after impact).

## Disasters

Damage is resolved in pulses every `2.5s` across the Impact phase.
Totals per building in a target sector, before mitigation:

| Disaster | HP damage | Off-sector | Stability | Exposed stock lost | Vulnerable (×1.6) | Power penalty |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| `earthquake` | `74` | `35%` | `35` | — | Warehouse, Charging Bay | — |
| `flood` | `81` | — | `27` | `35%` | Extractor | — |
| `meteor_shower` | `94` | `10%` | `30` | `20%` | — | — |
| `lightning_storm` | `61` | `10%` | `24` | — | Generator, Detection | `−40%` |
| `heatwave` | `27` | — | `57` | — | Generator | `−15%` |
| `blizzard` | `54` | `10%` | `46` | — | Extractor, Defense | `−10%` |

* All values × threat (wave × co-op factor).
  Buildings under construction take `×1.3`.
* **Combined events** (waves `7–10`: 2 events, `11+`: 3 events, randomly drawn) deal `×0.7` each.
* **Mitigation stack (applied in this order, each step's reduction attributed in the event report):** `pwr_2` `−35%` on heatwave/blizzard (climate)
  → working Modular Defenses (built, standing, not broken down) whose **coverage area** contains the building `−35%` each × their HP fraction × power ratio (cap `−80%` with up to 3 working domes over it, `−90%` with 4 or more; not against floods) → `eng_1` `−25%`
  → staffed Engineering Hubs `−5%` each (cap `−20%`) → known forecast `−10% / −18% / −28%` at warning levels 1/2/3.
* Staffed defenses whose area touches a target sector reduce stability loss by `4%` each (cap `30%`).
* Floods never damage the `center` (high ground).
* People are covered in §12.

## Collapse & Recovery

* Collapse when Stability hits `0%`, or when an impact destroys the last non-shelter building (outside recovery mode).
* On collapse, only struck districts fall and domed buildings survive (see §7).
  People outside a building's places in a struck district survive with a `40%` chance; at least `minSurvivors` always survive.
  Materials: kept, plus `25%` salvage of lost buildings, at least `65`.
  Stability is raised to at least `35%`.
  Research and techs are kept.
* Stability loss per strike: `25%` of it always applies; the other `75%` scales with how much building damage the strike actually did (so domes, sewers and tech lower it too).
  It grows with √threat, slower than physical damage.
* After a collapse there is a `90s` grace period in which stability cannot trigger another collapse.
* **Regroup** (`+15%` Stability) is available in recovery mode with a `30s` cooldown.
* Recovery mode ends when population ≥ `50%` of the starting population and Stability ≥ `60%`.
* If the Drone Landing Area is in a struck district and not domed, it falls too; deliveries resume once it is rebuilt.

## Co-op Bot Allies

* With `botAllies` on, each extra player is a bot.
  Bots take turns, one decision every `9s / bots` of game time, and **split the work**:
  * 1 bot: everything.
  * 2 bots: economy + people · defense + science.
  * 3 bots: economy · defense · people + science.
  * *Economy:* extractors, power, the drone pad, charging bays (when there are fewer charging plugs than one per four robots), the robot factory, warehouses and their repairs.
    *Defense:* domes over unprotected buildings, sewers, all other repairs.
    *People:* staffing, helpers for damaged robots outside threatened areas, one per turn, an idle robot first, then the closest (battery swaps and rescues run on their own), moving a worker off scavenging or a full extractor to a site with no crew,
    or to an empty Engineering Hub while a tech is being researched.
    *Science:* research, detection, engineering, clinic, truck depots.
* Within its tasks a bot follows this priority order: (never orders Take cover: that is the player's call; only the solo autopilot in balance runs does, when a revealed strike is `≤ 25s` away or one hits) → repair the worst-damaged building (outside impact)
  → staff idle robots (construction and repairs first, then an empty Engineering Hub while a tech is being researched; when nobody is free, borrow one from scavenging, a full extractor, Engineering or one of several extractors for a site with no crew,
  the factory or that hub) → research → build (extractors/power → drone pad once there is an extractor and spare power → charging bay when spares fall below one per three robots (one at a time) → robot factory once there is spare power
  → repair facility when a robot is damaged or getting worn → defenses when shelter space is short → warehouse → engineering → detection → defenses placed to cover the most unprotected buildings → more extractors).
  Bots do not start buildings nobody can staff.
* Bots appear on the map as numbered drones and their actions appear in the log.
