# 9. Disasters, Damage and Collapse

## The six disasters

| Disaster | Target sectors | HP damage | Off-sector | Stability | Exposed stock lost | Vulnerable (×1.6) | Power penalty |
| :---- | :---- | ---: | ---: | ---: | ---: | :---- | ---: |
| **Earthquake** | Center, Perimeter | `74` | `35%` | `35` | — | Warehouse, Charging Bay | — |
| **Flood** | Lowlands, Perimeter | `81` | — | `27` | `35%` | Extractor | — |
| **Meteor shower** | North Ridge, Perimeter | `94` | `10%` | `30` | `20%` | — | — |
| **Lightning storm** | North Ridge, Center | `61` | `10%` | `24` | — | Power Plant, Detection Station | `−40%` |
| **Heatwave** | Lowlands, North Ridge | `27` | — | `57` | — | Power Plant | `−15%` |
| **Blizzard** | Perimeter, North Ridge | `54` | `10%` | `46` | — | Extractor, Modular Defense | `−10%` |

HP damage is the total per building in a target sector over the whole impact, before mitigation; off-sector buildings take the listed share.
Heatwaves and blizzards are **climate** events.
Lightning storms also cost lost orders (§8); floods never damage the Protected Center (high ground) and hit lakeshore plots `×1.5` (§11).

## Arrival order and combined events

- Waves 1–6 introduce one disaster each, in a fixed order: earthquake, flood, meteor shower, lightning storm, heatwave, blizzard.
- Waves 7–10 combine `2` random disasters, waves 11+ combine `3`; each deals `×0.7` of its damage.
- All values scale with threat: `1 + 0.16 × (wave − 1)`, times the co-op factor (§6).

## Damage resolution

- Damage arrives in pulses every `2.5 s` across the impact phase.
- **Mitigation stack**, applied in this order (each step's share is credited in the event report):
  1. `pwr_2`: `−35%` on climate events.
  2. Working Modular Defense domes covering the building: `−35%` each × HP fraction × power ratio, cap `−80%` with up to 3 domes and `−90%` with 4 or more; never against floods.
  3. `eng_1`: `−25%`.
  4. Staffed Engineering Hubs: `−5%` each, cap `−20%`.
  5. Known forecast: `−10%` / `−18%` / `−28%` at warning levels 1 / 2 / 3.
- Floods are countered by Sewer Systems (`75%` / `90%` in their zone), early warning and the vault; domes don't stop water.
- **Stability loss per strike:** `25%` always applies; the other `75%` scales with how much building damage the strike actually did, so domes, sewers and tech lower it too.
  It grows with √threat, slower than physical damage.
  Domes touching a target sector soften it `4%` each (cap `30%`).

## Visual warning

- Once a forecast is revealed, threatened sectors get red hologram fences and their labels show ⚠.
- Meteors streak across the distant sky before a meteor shower.
- Each disaster has its own lighting mood and effects (§17).

## Collapse

**When:** Stability reaches `0%`, or a strike destroys the last non-shelter building (outside recovery mode).

**What falls:**
- Only the districts the current disaster is striking.
- In a struck district every building outside a working dome is lost; domes save the buildings under them, except from floods, where each building survives only with its sewer flood-guard chance.
- The Drone Landing Area falls too if it is in a struck district and not domed; deliveries resume once it is rebuilt.
- Other districts are untouched; the Main Shelter never falls.
- Robots outside shelter places in a struck district survive with a `40%` chance; everyone else is safe.
- At most one collapse per strike; outside a strike (stability lost to accidents) no buildings fall and the city only enters recovery mode.

**What is kept:**
- At least the guaranteed survivors in the Main Shelter: `1` in solo, `1` per player in co-op.
- All unlocked techs and research in progress.
- Stored Materials, plus `25%` of each lost building's cost as salvage, at least `65` in total.
- Stability is raised to at least `35%`.

## Recovery mode

- Construction and repairs `+50%` faster; Stability regen ×2.
- Survivors trickle back from the ruins: `+1` working robot every `60 s` (every `30 s` with `eng_3`) up to the starting population.
- **Regroup:** `+15%` Stability, `30 s` cooldown.
- A `90 s` grace period after a collapse stops Stability from triggering another one.
- Recovery mode ends when robots ≥ `50%` of the starting population and Stability ≥ `60%`.
