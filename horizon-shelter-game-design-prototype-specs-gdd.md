# Horizon & Shelter — Game Design Document & Technical Specification (GDD)

> **Document Purpose:** Complete specification of rules, mechanics, economy, wave progression, cooperative mode, state architecture, 2D rendering, and debugging tools to kick off development of the playable prototype for **Horizon & Shelter**.

## 1\. Overview and Core Concept

**Horizon & Shelter** is a **strategy, fast-paced resource management, and wave-based urban survival game** playable both in **solo** and **cooperative mode (2 to 4 players)**.

* **Primary Goal:** Build and expand a city, gather resources as quickly as possible, research technologies, and erect defenses to survive successive waves of natural disasters and extreme events.

* **Core Tension (Risk vs. Speed):** Players have **10-to-15-minute windows per wave** to decide between accelerating resource extraction (exposing structures) or investing time, energy, and materials into defenses, protected storage, and early warning systems.

* **No Abrupt *Game Over* (Shelter Mechanic):** If a disaster devastates the city, the run **does not end**. A minimum population core always survives inside the **Main Shelter** (at least **1 survivor** in solo, or **1 per player** in co-op) and all researched technology progress is retained to rebuild the city.

* **Cooperative Mode Advantage:** Playing as a team makes progressing and reaching advanced waves easier thanks to parallel task execution (building, repairing, energy management, research, and rescue) and threat scaling that grows more gently than player count.

## 2\. Core Loop and Wave Time Structure

Each wave lasts **10 to 15 minutes** of continuous game time (with no forced pauses between cycles) and is divided into **4 proportional phases**:

| Phase | Cycle Share | Example in a 12-min Wave | Mechanics and Rules |
| :---- | :---- | :---- | :---- |
| **1\. Initial Preparation** | `42%` (`0.00 - 0.42`) | `00:00` to `05:02` (5m 02s) | Rapid material extraction, energy generation, building expansion, and starting research. |
| **2\. Alert & Final Adjustment** | `25%` (`0.42 - 0.67`) | `05:02` to `08:02` (3m 00s) | Pressure rises. Mid-tier sensors trigger, defenses are reinforced, structures are repaired, and stability is secured. |
| **3\. Event Impact** | `17%` (`0.67 - 0.84`) | `08:02` to `10:05` (2m 03s) | The disaster strikes (or combined events in higher waves). Damage to buildings, exposed stock loss, and stability drops are resolved. |
| **4\. Recovery & Wrap-up** | `16%` (`0.84 - 1.00`) | `10:05` to `12:00` (1m 55s) | Clear damage, critical repairs, stabilization, and rebuilding from the Shelter if a collapse occurred. Flows directly into the next wave. |

### Duration by Wave Tier

* **Waves 1–2 (Opening):** `10 minutes` (`600s`).  
* **Waves 3–6 (Expansion & Climate):** `12 minutes` (`720s`).  
* **Wave 7 (Combined Events Begin):** `14 minutes` (`840s`).  
* **Waves 8+ (Advanced Survival):** `15 minutes` (`900s`).

## 3\. Core Resources (4 Base Resources)

| Resource | Starting Value | Capacity / Cap | Primary Function | Loss or Bottleneck Condition |
| :---- | :---- | :---- | :---- | :---- |
| **Materials** | `120` solo (`+45` per extra co-op player) | `200` base (`+150` per active Fortified Warehouse) | Construct buildings, walls/levees, research techs, and repair damage. | Destroyed/flooded extractors, lack of workers, or exposed stock lost in floods/meteors. |
| **Energy** | `15` base generation | Dynamic (`Generated - Consumed`) | Power extractors at full speed, engineering workshops, defenses, and detection stations. | Power outages from storms, destroyed generators, or over-expansion without backup. |
| **Population (Robots)** | `6` solo (`+2` per extra co-op player) | No cap but the city's places. New robots come only from the Robot Factory; robots never leave, but disasters can damage or destroy them | Assign robots to buildings to drive production, construction, research and repairs. Each runs on a battery and wears out with work (see §15). |
| **Stability** | `100%` | `0%` to `100%` | Absorbs critical shocks, prevents chain collapses, and keeps operations steady. | Drops during impacts, more when buildings are actually hit; hitting `0%` (or losing every building) collapses the **struck districts** (§7). |

## 4\. Sectors and Initial Buildings (9 Structures)

### City Sectors (4 Zones)

1. **Protected Center (`center`):** High ground and core of the **Main Shelter**. High protection against flooding.  
2. **Lowlands / Basin (`lowlands`):** Rich resource veins (`+25%` Extractor output), but vulnerable to flooding and heatwaves.  
3. **North Ridge / Grid (`north_ridge`):** Open terrain (`+20%` efficiency for Generators and Detection Stations), exposed to storms, meteors, and extreme weather.  
4. **Outer Perimeter (`perimeter`):** Frontline expansion zone (`+20%` effectiveness for Modular Defenses), heavily exposed to external impacts.

### The 11 Prototype Buildings

Buildings marked **self-running** work without staff once built (crews still build and repair them) and occasionally break down (see §16). Every finished building has **places** (beds and shelter in one): `2` unless stated otherwise, each with a **protection** level (§12).

| \# | Building ID | Name | Role | Base Cost / Energy / Build Time | Max Workers | Key Mechanics |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| 1 | `main_shelter` | **Main Shelter** | Nuclear Bunker | `0` Mat · `+10` Energy · Pre-placed | `2` | Guarantees minimum survivors on collapse and anchors city reconstruction. **Takes no disaster damage.** `20` places with full protection. Its vault keeps the first `100` Materials safe from disaster losses. Exhausted workers' accidents can still damage it, never below `30%` HP. |
| 2 | `extractor` | **Material Extractor** | Production | `50` Mat · `-5` Energy · `16s` | `2` | Continuously produces Materials; scales with assigned workers, power, and Lowlands bonus. |
| 3 | `generator` | **Power Plant** | Infrastructure | `70` Mat · `+25` Energy · `20s` | self-running | Supplies Energy to the grid; boosted in North Ridge and by power research. |
| 4 | `warehouse` | **Fortified Warehouse** | Logistics | `60` Mat · `-2` Energy · `18s` | self-running | Adds `+150` Material storage capacity and protects `50%` of stored Materials during disasters. |
| 5 | `engineering` | **Engineering Hub** | Support & Works | `80` Mat · `-10` Energy · `22s` | `2` | Speeds up construction and repairs by `+35%` per hub plus worker bonuses. **All research happens here** and needs at least one robot at work. |
| 6 | `defense` | **Modular Defense** | Mitigation | `65` Mat · `-8` Energy · `18s` | self-running | Its **dome** (radius `300`, `+20%` in the Perimeter) cuts damage and injuries for everything under it, and softens the stability hit when it covers a target sector — **except against floods**. `4` places, `80%` protection. The dome works whenever the defense is built, standing and not broken down; it needs no crew. Each dome cuts up to `35%`; overlapping domes add up, to at most `80%` with up to 3 and `90%` with 4 or more. |
| 7 | `detection` | **Detection Station** | Early Warning | `90` Mat · `-15` Energy · `24s` | `0` | Enables early warning radar/telemetry research to forecast disasters and risk zones. |
| 8 | `charging_bay` | **Charging Bay** | Batteries | `75` Mat · `-6` Energy · `20s` | self-running (never breaks down) | `4` places, `60%` protection. `3` charging plugs for robots, `20%` faster than the Main Shelter's; adds `1` spare battery to the city's supply and recharges empty ones. Speeds up stability regen. |
| 9 | `repair_shop` | **Repair Facility** | Maintenance | `85` Mat · `-6` Energy · `20s` | `0` | Damaged and broken-down robots are repaired here (`3` stations at full HP), and their wear is reset. Runs on its own: no staff. |
| 10 | `drone_pad` | **Drone Landing Area** | Supplies | `95` Mat · `-6` Energy · `24s` | self-running | Cargo drones land every `8–14` h with what the city needs most. Stores up to 3 crates; idle robots carry them to the Main Shelter. Can be destroyed. Only one. |
| 11 | `sewer` | **Sewer System** | Flood Defense | `70` Mat · `-4` Energy · `20s` | self-running | One working sewer cuts flood damage and robot injury risk in its zone by `75%`, two or more by `90%`. Starting land is one zone, each claimed region another. Materials loss and the shared water effect use mean protection across flooded zones, counting each once. |
| 12 | `robot_factory` | **Robot Factory** | New robots | `110` Mat · `-8` Energy · `26s` | `1` | Builds a robot every `16` h of work for `80` Materials each, while the city has a free place. One per zone: the starting land and each claimed region. |
| 13 | `truck_depot` | **Truck Depot** | Robot pickup | `90` Mat · `-6` Energy · `22s` | self-running | Builds up to `2` solar trucks that take damaged robots in its zone to a Repair Facility (see §15). `100` HP, no shelter places. One per zone, like the Robot Factory. |

## 5\. Adverse Disasters, Progression, and Combined Events

### Catalog of 6 Disasters

| Disaster | Target Sectors | Primary Damage | Secondary Risk / Effect | Countermeasures & Mitigations |
| :---- | :---- | :---- | :---- | :---- |
| **Earthquake (`earthquake`)** | `center`, `perimeter` | Fractures foundations and damages structures across the city. | Camera shake, ground fissures, and structural wear. | Reinforced Foundations (`eng_1`), Modular Defenses, Engineering Hubs, and repairs. |
| **Flood (`flood`)** | `lowlands`, `perimeter` | Floods low-lying zones and damages extractors/structures. | Rising water visuals and loss of unprotected Materials. | Fortified Warehouses, elevated/high-ground placement (`center`), and early warning. |
| **Meteor Shower (`meteor_shower`)** | `north_ridge`, `perimeter` | High-damage direct impacts on exposed sectors. | Incandescent streaks, impact rings, and exposed Material loss. | Modular Defenses, dispersed placement, early warning mitigation, and fast repairs. |
| **Lightning Storm (`lightning_storm`)** | `north_ridge`, `center` | Overloads grid infrastructure and threatens power/sensors. Robots there may lose signal and miss orders (section 12, Lost Signal). | Darkened sky, lightning strikes, and power strain. | Power grid redundancy, Isolated Grid & Backup (`pwr_1`), and Modular Defenses. |
| **Heatwave / Drought (`heatwave`)** | `lowlands`, `north_ridge` | Heavy Stability drain and thermal stress on operations. | Warm amber atmospheric tint and sustained pressure. | Thermal Control & Reserves (`pwr_2`), high starting Stability, and early warning. |
| **Blizzard / Extreme Frost (`blizzard`)** | `perimeter`, `north_ridge` | Damages exterior structures and strains Stability. | Cold frost overlay and diagonal snow particles. | Thermal Control & Reserves (`pwr_2`), Modular Defenses, and Shelter recovery. |

### Wave Progression and Combined Events

* **Waves 1–2:** Introduces `earthquake` and `flood` individually with no early warning at game start.  
* **Waves 3–4:** Introduces `meteor_shower` and `lightning_storm`; players typically unlock initial early warning sensors.  
* **Waves 5–6:** Introduces `heatwave` and `blizzard`, testing sustained Stability and climate mitigation.  
* **Waves 7+ (Combined Events):** Waves pair multiple disasters together (e.g., `earthquake` \+ `flood`), punishing single-point defenses and rewarding early warning and co-op coordination.

## 6\. Early Warning Progression & Tech Tree

At the start of a run, players receive **no advance warning** of which disaster is coming. Unlocking and operating the **Detection Station** progressively turns uncertainty into tactical foresight, and **all unlocked technologies persist across Shelter collapses**.

### Early Warning Tiers

* **Level 0 (No Sensors):** Disaster type is unknown until impact.  
* **Level 1 (`det_1` — Basic Sensors):** Identifies the incoming disaster type in the final `~95` seconds of the wave.  
* **Level 2 (`det_2` — Telemetry Network):** Forecasts the disaster from `55%` remaining time onward and highlights high-risk sectors on the map.  
* **Level 3 (`det_3` — Advanced Forecast):** Reveals the upcoming disaster(s) from `00:00` of the wave so players can plan from the very start.

### Branches

1. **Early Warning & Detection:** `det_1` (Basic Sensors) $\rightarrow$ `det_2` (Telemetry Network) $\rightarrow$ `det_3` (Advanced Forecast).  
2. **Engineering, Defenses & Shelter:** `eng_1` (`-25%` building damage taken) $\rightarrow$ `eng_2` (`+40%` build and repair speed) $\rightarrow$ `eng_3` (doubled population & stability recovery from Shelter).  
3. **Energy & Climate:** `pwr_1` (`+25%` generator output) $\rightarrow$ `pwr_2` (`-35%` Stability loss from heatwaves and blizzards).

## 7\. Shelter Collapse & Reconstruction Rules

When Stability reaches `0%` or all non-shelter structures are lost, **only the districts the current disaster is striking fall**:

* In a struck district, every building outside a working defense dome is lost. Domes save the buildings under them, except from floods, where each building survives only with the sewer flood-guard chance (local `75%` with one working sewer, `90%` with two or more).
* Other districts are untouched. The Main Shelter never falls.
* `25%` of each lost building's cost is salvaged as Materials. Stored Materials, unlocked techs and research in progress are kept.
* Robots outside a building's places (not sheltering) in a struck district survive with a `40%` chance; everyone else is safe.
* At most one collapse per strike. Outside a strike (stability lost to accidents and unrest) no buildings fall; the city only enters recovery mode.
* **Recovery mode:** construction and repairs `+50%` faster, stability regen ×2, survivors trickle back from the ruins.

1. **Guaranteed Survivor Core:** At least **1 survivor** in solo mode—or **1 per player** (`2` to `4`) in cooperative mode—remains safe inside the **Main Shelter**.  
2. **Preserved Tech:** `unlockedTechs` are kept intact; players only need to rebuild or repair stations to benefit from them again.  
3. **Recovery Flow:** The city enters `inRecoveryMode = true` with a baseline Material cushion (`>= 65`), allowing players to regroup (`+15%` Stability action), rebuild extractors and power, and steadily regain population up to capacity.

## 8\. Solo vs. Cooperative Scaling Rules

Cooperative mode is explicitly tuned so **progressing and reaching higher waves is easier than playing solo**:

* **Starting Resources & Population:** Co-op grants `+45` starting Materials and `+2` starting Operatives per additional player beyond 1\.  
* **Action Speed Multiplier:** `1 + (playersCount - 1) * 0.35`, accelerating construction and research alongside optional simulated/active co-op teammates.  
* **Gentle Threat Scaling:** Threat scales by wave (`1 + (wave - 1) * 0.16`) and a sublinear co-op factor (`1 + (playersCount - 1) * 0.18`), ensuring team output outpaces threat growth.  
* **Build Cost Discount:** Co-op applies a `10%` (`0.9x`) Material cost reduction on structures.

## 9\. Map Rendering (2D Map + 3D Overview) & Dev Graphics Panel

### Responsive 2D Canvas (Desktop & Mobile)

* **Unified Pointer & Touch Support:** Supports drag-to-pan, zoom controls/wheel, and tap/click selection on empty plots (to build directly in that slot) or existing buildings (to assign workers or repair). Touch taps tolerate less than 12 px of movement before becoming a drag.
* **Live Visual Feedback:** Draws sector terrain, power lines between generators and the Main Shelter, radar sweeps on active Detection Stations, worker dots, damage smoke, and disaster overlays (shaking/fissures, flooding/rain, meteors, lightning, heat tint, and snow).

### 3D Overview (display-only)

The game has two views, switched with **🌍 Overview / 🗺 Map** at the top right of the play area:

* **Phones play in landscape.** Held upright, a phone shows a "turn your phone sideways" screen and the game pauses. Where the browser allows it (Android), starting or resuming a game goes fullscreen and locks landscape; iPhones rely on the turn-sideways screen. Sideways, the header is one row, the overview or map takes the full height, the impact warning stays on the map, and the side panels slide in from the right (the panel button, or tapping a plot).
* **Overview** is a low, wide-angle 3D view of the whole city (Three.js; 3D is required): the city's front edge sits at the bottom of the screen, distant mesas and mountains behind it, and sky across the top fifth. It only *shows* the game state: what was built (rising out of scaffolding while under construction), people walking, working and running for cover, bot drones, damage (leaning, smoke, fire, rubble where a building was destroyed), working defenses' coverage domes, Detection Station scan beams, and every disaster with its own lighting mood (meteors, lightning, flood water rising over the Lowlands and Perimeter, earthquake cracks, heat haze, snow).
* Once a forecast is revealed, threatened sectors are marked with red hologram fences and their labels show ⚠. Meteors streak across the distant sky as a warning before a meteor shower.
* The terrain follows the sectors: North Ridge is a mesa, the Protected Center a raised plateau, the Perimeter open ground and the Lowlands a basin with a river.
* **The only interaction is navigation:** tapping a sector (or its floating label) opens the **Map** on that area. Everything you configure (building, staffing, repairs) happens on the Map.
* **The Map shows one area at a time**: North Ridge, West Perimeter, Protected Center, East Perimeter, Lowlands (the Perimeter's two wings are separate areas) or a claimed region. The land around the area is dimmed and carries no information, and the camera can't pan or zoom out beyond it. Even on a claimed map, the bottom bar links only to the five starting areas (⚠ marks threatened ones) and its 🌍 button returns to the overview. The number keys **1** to **5** open the same areas in the order of the bar (1 North Ridge, 2 West Perimeter, 3 Protected Center, 4 East Perimeter, 5 Lowlands), from the Map, a claimed region or the overview, during a game (not with a modal or the side drawer open, or in a text field). Each button shows its number as a small key cap, except on touch screens; claimed regions have no number. In narrow windows used with a mouse the bar wraps onto more rows.
* **The Map is the same 3D world seen straight down** (no perspective): the same Blender models, robots, drones, the cargo drone, damage and disaster effects as the overview, without the sky, clouds and haze. On top, a flat information layer shows what the player reads: free plots (dashed squares with +), construction progress rings, health bars and repairs, sheltered, working and clinic badges, warnings, power lines, defense coverage (the domes' areas, and on each building under them how much damage they cut), areas at risk, the selection, and markers on people (resting, injured, selected). Weather moods tint the screen.
* On the Map, a preview of the overview sits at the top of the side panel with the current area outlined, styled as an old TV (low resolution and frame rate, scanlines, a rolling band, a faint flicker); tap it to return. Phones skip the preview and use the 🌍 button.
* By default the game switches to the overview when a disaster strikes (setting in the Graphics tab). The Graphics tab shows each on/off setting as a switch on its own row: **High quality** (off turns off shadows and ink outlines and caps resolution; off is the default on phones), the automatic overview, and one map layer, **Building badges**. The grid, sector labels, robots and drones, and coverage areas are always shown. With **Building badges** off, the counts at each building's bottom edge (sheltered, working, batteries, crates, trucks, repair stations, coverage %) are hidden, while the red warnings along its top edge stay. The **B** key switches the same setting on the Map during a game (not in a modal or a text field); the row shows the key as a small key cap, except on touch screens. Disaster effect strength is a slider. The **Sound** section has a switch and a volume slider (section 14).
* In the dev build, the Dev tab has sliders that adjust the overview camera; their values are saved. **Perspective** (8–30°, default 16°) sets how steeply the camera looks down; the lens widens with it to keep the sky across the top fifth and the camera moves in to fit the city, so low is a narrow lens from far away and high a wide lens up close. **Camera angle** (−45° to 45°, default −9°) turns the camera around the city; it re-frames to keep the whole city in view. **Look up / down** (−20° to 20°, default 0°) then turns the camera in place, showing more sky or more ground. Four more sliders then move the camera from that framed spot without turning it: **Zoom** (1–4×; 2× is halfway to the middle of the city), **Move left / right** (±1200 units), **Move back / forward** (±1500) and **Move down / up** (−400 to +1200; never below the ground). **Reset position** puts those four back to the framed spot.

### Dev Graphics & Asset Override Tab (`Gráficos / Dev`)

* **Layer Toggle & FX Preview:** Toggle the building badges, the only map layer with a switch; adjust FX intensity; and preview any disaster visual effect (including combined events) without dealing damage.  
* **Building colours:** each building type's colour in the panels (dots and charts); export/import visual themes as JSON. Building art is the Blender models (`art/`).

## 10\. Debugging Controls & State Structure

### Debug / Sandbox Capabilities

All of these live in the **Dev tab**, which exists only in the dev build (`npm run dev`); players never see it. It also holds the overview camera sliders, disaster effect previews, building colours, theme export/import/reset, the state snapshot, and **Save as game defaults**, which writes the current Graphics and Dev settings to `src/theme.defaults.json` as every new player's starting settings.

* **Clock & Wave Jumps:** `0x` (Pause), `1x`, `2x`, `5x`, `10x` speed, `Skip Phase`, `Next Wave`, and `Jump to Wave 7` (combined events).  
* **Instant Triggers & State Overrides:** Trigger any of the 6 disasters or combined events on demand, force Early Warning levels `0–3`, switch player count `1–4` live, force Shelter collapse, add resources (`+100` Materials, `+25` Base Energy, `+3` Operatives, full Stability), and toggle instant build/research (`1s`).

### Canonical State Snapshot Example

```json
{
  "mode": "coop",
  "playersCount": 3,
  "botAllies": true,
  "speed": 5,
  "instantBuild": false,
  "wave": {
    "number": 7,
    "durationSec": 840,
    "elapsedSec": 120,
    "phase": "prep",
    "impactTriggered": false,
    "events": ["earthquake", "flood"]
  },
  "resources": {
    "materials": 210,
    "baseEnergy": 15,
    "populationTotal": 10,
    "stability": 92
  },
  "shelter": {
    "minSurvivors": 3,
    "inRecoveryMode": false
  },
  "unlockedTechs": ["det_1", "det_2", "eng_1"],
  "activeResearch": null,
  "buildings": [
    {
      "uid": "b_shelter",
      "type": "main_shelter",
      "sector": "center",
      "slotIndex": 0,
      "hp": 100,
      "maxHp": 100,
      "progress": 1,
      "workers": 1
    }
  ],
  "metrics": {
    "maxWave": 7,
    "collapses": 0,
    "damageMitigated": 145
  }
}
```

## 11\. Prototype Tuning (values not fixed above)

> These are first-pass values chosen for the prototype. They all live in `src/config.ts` (next to the GDD values, which are marked `[GDD]` there) and should be revisited after playtests.

### Map & Plots

| Sector | Plots | Notes |
| :---- | :---- | :---- |
| `center` | `6` | Main Shelter is pre-placed on slot `1`. Immune to flood damage (high ground). |
| `lowlands` | `10` | |
| `north_ridge` | `10` | |
| `perimeter` | `8` | Split into west and east wings (4 + 4). |

### Economy

| Parameter | Value |
| :---- | :---- |
| Extractor output | `0.5` Materials/s per worker **on site** (raised from `0.34` because people are now scarce) (nothing when unstaffed), × power ratio, × HP factor (`40%–100%`) |
| Shelter scavenging | `0.18` Materials/s per Shelter worker |
| Worker output | Every production, power, research, construction, repair, defense and robot-factory effect uses the crew's summed **performance**: `100%` per robot, `70%` while its battery is low (see §15). |
| Generator output | Full output whenever built and not broken down (no staff); scales `50%–100%` with HP |
| Energy consumption | Self-running buildings draw power whenever they work; staffed buildings only while someone is on site. The base grid (`15`) and the Main Shelter core (`+10`) always produce. |
| Power shortage | All consumers run at `generated / consumed` efficiency |
| Construction speed | No crew on site = no progress. Base build time × co-op multiplier × Engineering (`+35%`/staffed hub, `+10%`/hub worker) × crew factor `1 + 0.6 × (crew − 1)`. Crew up to `4` while building or repairing. |
| Repair | `0.35` Materials per missing HP (paid upfront), `4` HP/s × works speed × crew factor. Choose 1–4 robots on the building card or tap Repair beside an individual inside. Insiders come first, then nearest idle robots, then nearest busy robots. Sheltered robots lose protection immediately and take 3 seconds to start. Crew members resume prior duties or shelter afterwards. Idle helpers wait nearby. |
| Demolish refund | `30%` of cost × HP fraction |
| Material cap in co-op | `+50` per extra player, so the co-op starting stock fits |
| Stability regen | `0.06`%/s + `0.01`%/s per Charging Bay (×2 with `eng_3`), halved below `70%` power, paused during impact. Each damaged robot `−0.5%`, each destroyed robot `−2%`. |
| Population growth | Only from the Robot Factory (see §15). In recovery mode, `+1` working robot is salvaged from the ruins every `60s` (÷2 with `eng_3`) up to the starting population. |

### Research

| Tech | Cost | Time | Building required to start (besides the Engineering Hub) |
| :---- | :---- | :---- | :---- |
| `det_1` / `det_2` / `det_3` | `90` / `160` / `240` | `70s` / `100s` / `140s` | Detection Station |
| `eng_1` / `eng_2` / `eng_3` | `100` / `170` / `240` | `70s` / `100s` / `140s` | — |
| `pwr_1` / `pwr_2` | `110` / `180` | `70s` / `100s` | Power Plant |

* One research at a time. Speed = co-op multiplier × `0.8` (one robot working in an Engineering Hub) × (1 + extra-robot bonus) × power ratio (min `30%`).
* **Extra robots:** counted across all hubs, each adds half of the one before: the 2nd `+20%`, the 3rd `+10%`, the 4th `+5%`… (`×1.2`, `×1.3`, `×1.35`), always under `+40%` in total. A robot with a low battery counts as `70%` of one. The Research panel shows the current bonus.
* **All research happens in the Engineering Hub** and progresses only while at least one robot works in one. Starting a tech needs a standing hub plus the building in the table, which needs no robots; once started, progress depends only on the hub. The Research panel warns while no robot works in a hub.
* Early Warning needs a working Detection Station and unlocked sensors. A breakdown stops new warnings until repair. Previously revealed forecasts remain visible and retain their damage reduction through impact. Engineering and power techs apply globally once unlocked.
* **Interpretation:** Level 1 warning reveals the disaster `~95s` **before impact** (the GDD's "final ~95 seconds of the wave" would fall after impact).

### Disasters

Damage is resolved in pulses every `2.5s` across the Impact phase. Totals per building in a target sector, before mitigation:

| Disaster | HP damage | Off-sector | Stability | Exposed stock lost | Vulnerable (×1.6) | Power penalty |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| `earthquake` | `74` | `35%` | `35` | — | Warehouse, Charging Bay | — |
| `flood` | `81` | — | `27` | `35%` | Extractor | — |
| `meteor_shower` | `94` | `10%` | `30` | `20%` | — | — |
| `lightning_storm` | `61` | `10%` | `24` | — | Generator, Detection | `−40%` |
| `heatwave` | `27` | — | `57` | — | Generator | `−15%` |
| `blizzard` | `54` | `10%` | `46` | — | Extractor, Defense | `−10%` |

* All values × threat (wave × co-op factor). Buildings under construction take `×1.3`.
* **Combined events** (waves `7–10`: 2 events, `11+`: 3 events, randomly drawn) deal `×0.7` each.
* **Mitigation stack (applied in this order, each step's reduction attributed in the event report):** `pwr_2` `−35%` on heatwave/blizzard (climate) → working Modular Defenses (built, standing, not broken down) whose **coverage area** contains the building `−35%` each × their HP fraction × power ratio (cap `−80%` with up to 3 working domes over it, `−90%` with 4 or more; not against floods) → `eng_1` `−25%` → staffed Engineering Hubs `−5%` each (cap `−20%`) → known forecast `−10% / −18% / −28%` at warning levels 1/2/3.
* Staffed defenses whose area touches a target sector reduce stability loss by `4%` each (cap `30%`).
* Floods never damage the `center` (high ground).
* People are covered in §12.

### Collapse & Recovery

* Collapse when Stability hits `0%`, or when an impact destroys the last non-shelter building (outside recovery mode).
* On collapse, only struck districts fall and domed buildings survive (see §7). People outside a building's places in a struck district survive with a `40%` chance; at least `minSurvivors` always survive. Materials: kept, plus `25%` salvage of lost buildings, at least `65`. Stability is raised to at least `35%`. Research and techs are kept.
* Stability loss per strike: `25%` of it always applies; the other `75%` scales with how much building damage the strike actually did (so domes, sewers and tech lower it too). It grows with √threat, slower than physical damage.
* After a collapse there is a `90s` grace period in which stability cannot trigger another collapse.
* **Regroup** (`+15%` Stability) is available in recovery mode with a `30s` cooldown.
* Recovery mode ends when population ≥ `50%` of the starting population and Stability ≥ `60%`.
* If the Drone Landing Area is in a struck district and not domed, it falls too; deliveries resume once it is rebuilt.

### Co-op Bot Allies

* With `botAllies` on, each extra player is a bot. Bots take turns, one decision every `9s / bots` of game time, and **split the work**:
  * 1 bot: everything.
  * 2 bots: economy + people · defense + science.
  * 3 bots: economy · defense · people + science.
  * *Economy:* extractors, power, the drone pad, charging bays (when there are fewer charging plugs than one per four robots), the robot factory, warehouses and their repairs. *Defense:* domes over unprotected buildings, sewers, all other repairs. *People:* staffing, helpers for damaged robots outside threatened areas, one per turn, an idle robot first, then the closest (battery swaps and rescues run on their own), moving a worker off scavenging or a full extractor to a site with no crew, or to an empty Engineering Hub while a tech is being researched. *Science:* research, detection, engineering, clinic, truck depots.
* Within its tasks a bot follows this priority order: (never orders Take cover: that is the player's call; only the solo autopilot in balance runs does, when a revealed strike is `≤ 25s` away or one hits) → repair the worst-damaged building (outside impact) → staff idle robots (construction and repairs first, then an empty Engineering Hub while a tech is being researched; when nobody is free, borrow one from scavenging, a full extractor, Engineering or one of several extractors for a site with no crew, the factory or that hub) → research → build (extractors/power → drone pad once there is an extractor and spare power → charging bay when spares fall below one per three robots (one at a time) → robot factory once there is spare power → repair facility when a robot is damaged or getting worn → defenses when shelter space is short → warehouse → engineering → detection → defenses placed to cover the most unprotected buildings → more extractors). Bots do not start buildings nobody can staff.
* Bots appear on the map as numbered drones and their actions appear in the log.

## 12\. Robots, Sheltering & Damage

Every robot is an individual on the map, not just a number. (This section still says "people" and "injuries" in places: read robots and damage.)

### Workers

* Each person has at most one **job** (a building). Nothing is **built, repaired or operated** without workers physically on site: an unstaffed building shows a red `👷 0` badge and produces, protects, researches and consumes nothing.
* Workers walk to their job (`55` world units/s, about 10 s across the city) and take `1s` to get started.
* While a building is under construction or being repaired its crew cap rises to `4`; every extra crew member adds `+60%` speed. On completion, the crew drops back to the building's operating maximum.
* Damaged buildings work less efficiently (output × `40%–100%` by HP) and protect the people inside less.

### Places & Protection

* Every finished building has **places**: during a strike they shelter robots, and the number of places caps how many robots the factory may build.
* Places: Main Shelter `20` (at least the starting population), Modular Defense `4`, Charging Bay `4`, every other finished building `2`. Damage doesn't remove places.
* **Protection** is the share of a strike's injury risk a building takes off the people inside: Main Shelter `100%` (always), Modular Defense `80%`, Sewer `70%`, Charging Bay `60%`, Warehouse `50%`, any other building `30%`, all × the building's HP fraction.
* The map and the building card show two separate counts per finished building: **sheltered** (`sheltered/places`, `+n` on the way; the map badge is coloured by protection) and, only where robots work, **working** (`robots working/most workers`, blue map badge). A building's map badges stay inside the open area: on the bottom row of plots the stack moves up. A robot is never in both: a working robot takes no place and gets no protection from the building. A building under construction shows neither, only its crew. While a building that takes workers is under repair, the working limit rises with its crew cap. The HUD, building card and Population panel use the same shelter count: robots physically sheltered, robots heading to a shelter, and total places. Places for the whole city are also labelled against the robot population.

### Taking Cover

* **Shelter here** in the robot panel immediately parks a worker inside its workplace. **Shelter all here** fills only unreserved places. Robots keep their jobs, use no battery and receive normal shelter protection through Take cover and the all clear. **Back to work** for one robot, **All back to work** for the crew, and emergency repair orders give sheltered workers 3 seconds inside before they resume work or set out for repairs. Take cover pauses the countdown in threatened areas until the all clear. An explicit repair order given during Take cover overrides that pause. An emergency repair starts a fresh 3-second countdown and exposes the crew while working. Charging, spare batteries and maintenance are unavailable during workplace shelter. Allies pick other robots for repairs. The crew list’s × cancels one order at a time, with a half-second delay between clicks on the same robot. Cancelling workplace shelter starts the normal return countdown, during which × is unavailable.
* **Nobody takes cover on their own.** When a strike begins without an order, people keep doing what they were doing; during a strike the Take cover button pulses red.
* The order only applies to the **threatened areas**: the struck districts during a strike; before it, the risk districts once the sensors know them, otherwise every district (so ordering cover before the threat is known sends everyone to shelter). It covers the robots whose job (or, for idle ones, where they stand) is there. **Every other district keeps working normally**, and flights keep landing unless the airport's own district is covered. Robots left outside show whether their area is not threatened, they are on an emergency repair crew or they have no signal.
* Covered robots go to the building with guest room that is best for them: the walk is weighed against how much safer the place is (`600` units of walking ≈ going from no protection to full), and a building outside the threatened districts counts as fully safe. Getting inside takes `4s` at the door, so the order has to go out before the strike.
* Robots already sheltered stay inside when their building is damaged, and remain there until the player ends the order or the strike ends. If their building is **destroyed**, its occupants are thrown out and have a `50%` chance of injury.
* When the order ends (manually or with the strike), everyone automatically goes **back to work**.
* While under cover, the covered districts don't work: production, research and construction there stop. This is the core trade-off between speed and safety.

### Lost Signal

* During a **Lightning Storm**, each order to a robot standing in a district the storm hits (North Ridge, Center) has a `10%` chance not to arrive (`SIGNAL` in config). The robot loses signal: it keeps doing what it was doing and ignores new orders for `10` game seconds.
* Every order counts, from the player or a bot ally: job changes, Leave job, building repairs, sending a helper to a damaged robot, Shelter here, charging, spare batteries, Work until flat, Back to work, maintenance, the crew list’s ×, and Take cover and its end. What robots do on their own is not an order: charging at `20%`, carrying crates, going back to its job when a repair ends, going idle when a building is finished. A robot without signal is not sent on a rescue. Take cover and its end concern only robots that can act on them, so a damaged robot never misses them.
* A missed order is gone and has to be given again. **Take cover** is the exception, because it is a standing order for the whole city: a robot that missed it follows it once its signal is back. Until then it keeps to the last one it heard: one that missed the all clear stays sheltered, or keeps repairing.
* Jobs are given to robots with signal first. If the one picked loses signal, nobody goes until the order is given again; a repair that was paid for stays open, waiting for a crew.
* The on-screen messages and the Log say which robot lost signal. Where the message strip is hidden (the overview and phones), a notice names every robot without signal until it is back. It shows a red no-signal icon on the map and in the 3D overview while it lasts, and its panel counts down the seconds. No pop-up.

### Emergency Repairs

* Ordinary crews pause for later take-cover orders and resume when cover ends. Allies can queue ordinary repairs without pulling robots from shelter. Robots assigned by the player during an active order may leave cover for that repair and show this exception in their status. Other staff keep producing.

* During a strike, a damaged building in a struck district can get an **emergency repair** that costs 15% more Materials (round up once) and takes 10% longer during the strike. Repairs already underway keep their original cost and speed. The emergency crew ignores the take-cover order and works through the strike.
* Emergency crews are the most exposed people in the city: base risk `0.9` over a full impact, and injuries count as in the open.
* The building shows a red ⚠ badge on the map. When the strike ends, the repair carries on as a normal one.

### Injuries & Deaths

Each impact pulse, every person in an affected sector takes some damage, unless they are inside the Main Shelter. The pulse's risk is:

`risk = base × pulse share × severity × heavy × √threat × sector factor × (1 − protection) × (1 − defense coverage)`

**Damage** (`0–100%`) adds up over the pulses: each adds `−ln(1 − risk) ÷ toughness`, where toughness is a random limit each robot gets when built and again after each repair (exponential, mean `1`). This breaks robots as often as rolling the risk on every pulse would. Below `100%` a robot works normally and keeps its damage after the strike, until it is repaired or sent for maintenance. At `100%` it is injured (or destroyed, see below). Breakdowns, and being hurt when a building falls, fill the bar at once.

`protection` is the building's, for people inside its places (at home or sheltering); `0` otherwise.

| Parameter | Value |
| :---- | :---- |
| Base risk over a full impact | `0.7` in the open, `0.9` on an emergency repair crew, `0.15` inside a building (at work, or in its places before protection) |
| Severity | Disaster HP damage ÷ `75` (meteors `1.25`, floods `1.08`, earthquakes `0.99`, … heatwaves `0.36`) |
| Heavy events | Severity ≥ `1.05` → risk and death chance ×`1.6` |
| Death on injury | `15%` × severity × heavy in the open; `5%` inside a building |
| Already injured and hit again (rolled on every pulse with the same risk) | `50%` death |

Deaths never take the population below `minSurvivors`.

See §15 (Repair Facility) for damaged robots.

## 13\. Event Report (After-Action Brief)

When an impact ends, the game pauses and shows a report for that event. Debug-triggered events produce one too. Past reports stay available in the **Reports** tab.

* **Header:** wave, event(s), a response grade `A–F` and a score out of 100.
* **Score:** `55%` people protected (`1 − (killed + 0.4 × injured) / population`) + `30%` structural damage blocked + `15%` stability shielded − `4%` per destroyed building (max `−20%`). Grades: `A ≥ 80`, `B ≥ 65`, `C ≥ 50`, `D ≥ 35`.
* **People at the strike:** in shelters / in buildings / outside the strike / heading to cover / in the open, plus injured, killed and recovered; the warning lead time and how long before the strike cover was ordered.
* **What absorbed the damage:** potential vs taken HP, broken down by defenses, early warning, reinforced foundations, engineering hubs and climate tech.
* **Resources:** materials lost/protected, stability lost/shielded.
* **Community prosperity:** an index (`5 × people + 4 × buildings + 8 × techs + 0.6 × income/min + 0.4 × stability`, income = what the current crews would produce at work, counting building damage, power and damaged or flat robots but not sheltering or battery swaps, since both snapshots fall around the strike when nobody works), compared before → after the event, with trend charts across events (prosperity line, casualty bars).
* **Lessons:** targeted tips, e.g. order cover earlier, build more shelter space, place defenses to cover key buildings, build a Repair Facility, research early warning, staff a warehouse.
* **Share:** a 1080×1350 PNG summary card, shared through the system share sheet where the browser supports sharing files, otherwise downloaded.

## 14\. Interface: Info Panels, Pause, Saves

* **Header info panels:** clicking the wave/phase, Materials, Energy, Operatives or Stability block opens a panel with one shared layout:
  * a headline number with its trend across waves, and up to three status chips;
  * one "what to do now" line, most urgent first, with a button when there is a direct action (take cover, regroup);
  * tabs: **Overview** (grouped cards with stacked bars, meters, a stability gauge, the wave timeline, warning levels), a filterable **list** (people, producers, energy sources and consumers, past waves), and **How it works** (short rule cards).
* **Event report:** headline numbers on top, then Summary, Damage, People and History tabs; history is filterable by disaster type.
* **Pause:** whenever the main menu, an info panel or a report is open, the game clock, events, bots and all animations stop. `Esc` opens the menu or closes the open panel.
* **Sounds** are short, soft tones made in code (Web Audio), of two kinds that can play over each other:
  * **The player's actions**, by group: **Select** (a plot, building, area, offered region or robot), **Build**, **Repair**, **Robot order**, **Cancel** (an order or a building taken back, or an order switched off), **Take cover** and a calmer version when it is lifted, **Milestone** (research started, land claimed, regroup) and **Not possible**. The sound follows the result: an action the game rejects, a switched-off action button or an order lost in a lightning storm plays **Not possible**. One click plays one sound; a crew order counts as taken if at least one robot took it. A new action sound cuts the previous one short, so fast clicks don't pile up. Bot allies, menus, tabs, zoom and the Dev tab are silent.
  * **The phases of the wave:** a short warning when the alert starts, a calm siren of two alternating tones (about 3 s, not repeated) when the event starts, a calm "all clear" when it ends, and a quiet cue for the new wave. A new phase sound stops the one before it. They keep playing while a panel or the report pauses the game. Starting, loading or importing a game plays none until its next change of phase.
  * **Setting:** the **Sound** section of the Graphics tab has a switch (on by default) and a volume slider (50% by default), which plays a sample when released. It is saved in the browser apart from the theme, so theme reset, import, export and **Save as game defaults** don't touch it.
* **Install:** the welcome and pause menus offer installation when supported. Chromium opens the browser's install prompt; Safari shows the home-screen or Dock steps. Both menus show the version from `package.json` below the title and keep Install and Resume (when available) in a fixed footer. Install disappears after installation, in standalone and fullscreen app launches, and in tabs where `getInstalledRelatedApps()` reports the game installed. Safari tabs cannot reliably detect installation and still offer the steps.
* **Saves:** 3 manual slots and an autosave (made at every new wave and whenever the menu opens) in browser storage. Games can be exported to and imported from JSON files: `{ "format": "horizon-shelter-save", "version": 5, "savedAt", "state" }`. Saves from before the robots (version < 5) or from other software are rejected with a message.

## 15\. Time, Robots: Batteries, Wear, Cargo Drones & the Factory

The city's workers are **robots** (walking utility bots). They never rest, never leave and are not born: new ones come from the Robot Factory.

### Clock

* One in-game hour lasts `30` game seconds, so a `600s` wave is about `20` hours. The game starts on Day 1 at `06:00`; the header shows the day and time.

### Batteries

Each robot has a **battery** (`0–100%`).

| Parameter | Value |
| :---- | :---- |
| Capacity | `24` h of work (1.5× what a person used to last awake) |
| Drain | `1`/h working, `0.5`/h walking, `0.25`/h standing idle, `0` inside a building (sheltering, under repair, plugged in) (per hour of capacity) |
| Low | Below `20%` a robot works at `70%` and walks to the nearest charging station with a free plug. If every plug is busy it keeps working and tries again. |
| Charging | Charging stations: the Main Shelter (`4` plugs) and each working Charging Bay (`3` plugs). A plugged-in robot charges from empty to full in `3` h at the Main Shelter or `2.5` h at a Charging Bay, which charges at a `20%` higher rate (slower when power is short), then goes back to its job. A robot with no job, or one the player sent to charge, waits by the station once full. |
| Work until flat | The player can tell a robot (or a building's whole crew) to keep working below `20%` until its battery runs out, to finish a repair or gather materials before an event. It is cleared once the robot is recharged. While heading to a plug or charging, even automatically, the robot offers **Cancel charging** and hides **Work until flat**. Cancelling below `20%` enables **Work until flat** until the player selects **Charge at 20%** or the robot recharges. |
| Flat | At `0%` it stops on the spot, off its job's site, and does nothing until another robot brings a spare. A robot carrying a spare that runs flat uses it. |
| Spares | Every robot panel offers **Use spare battery** when a charged spare is free. Mobile robots swap at the nearest available station. Damaged or flat robots receive help; a damaged one only when the player orders it. The Main Shelter holds `3`; each Charging Bay adds `1` when built (lost if it is destroyed). The panel shows pending swap orders. Helpers carry old batteries back to the source before charging starts. If a returning helper is destroyed, the station recovers the battery with its remaining charge. Recharge takes `6` h times the missing fraction (slower when power is short). |
| Rescue | For each flat robot the city sends one helper: an idle robot first, else the nearest worker with at least `30%` battery that is not an emergency crew and not under a take-cover order. It fetches a spare and carries it over; take-cover orders pause rescues in the threatened areas. |

### Wear & Breakdowns

| Parameter | Value |
| :---- | :---- |
| Wear | Hours of work since the robot's last repair at a Repair Facility |
| Safe | No breakdowns for the first `72` h (about 3 days) |
| Breakdown chance | Past that, `1%` + `0.4%` per extra hour, per hour of work |
| Breakdown | The robot is damaged: it stops working and lies where it broke down until another robot carries it to a Repair Facility. A breakdown never destroys a robot: only disasters do. |

### Repair Facility

* Damaged robots can't work or walk: each stays where it was damaged, and moves only when another robot carries it. A Repair Facility has `3` stations at full HP, fewer when damaged.
* **Pickup:** the header shows how many robots need pickup. It opens a list in the Build tab, with the time each has left; tapping a robot opens its area at the default zoom and rings the robot. **Send closest** and **Send closest idle** show the helper, its distance and the job it leaves. There is one button when the closest robot is idle; the idle one is off when none is. Sending is off, with the reason, while no Repair Facility works. Helpers follow the same rules as battery rescues (`30%` battery and signal; not swapping a battery, charging, in maintenance, on a repair crew or sheltering at work). Lifting and setting down take `2s` each.
* The helper takes the robot to the nearest working facility with a free station, else to the nearest one's queue, and goes back to work. If no facility works any more, or the helper is damaged, destroyed or runs flat, the robot is set down there and needs pickup again.
* **Queue:** robots beyond the stations wait outside in order of arrival and move in as stations free up. The building card lists them, and the player can take one out. Those, and every robot at a facility that stops working, need pickup again.
* **Take-cover orders:** damaged robots stay exposed outside; one damaged inside a shelter keeps its place while the order lasts. A helper in a threatened area, or whose next stop is in one, takes cover with the robot it carries (each takes a place) and goes on afterwards.
* The facility runs on its own (no technicians, like the power buildings) while it is built, powered and not broken. A robot is repaired in `30s` (slower when the facility is damaged: `×50–100%` by HP) and its **wear goes back to 0**. Its damage goes down evenly from `100%` to `0%` meanwhile.
* **Damaged robots come first:** a damaged robot takes a station held by a robot in maintenance, which waits for the next free one, and maintenance never passes the queue. When the facility loses HP (fewer stations), damaged robots beyond its stations go to the front of the queue.
* **Maintenance:** the player can send a working robot for maintenance (robot panel, or "Send for maintenance" for every worn robot in the Robots panel, as many as there are free stations; the Robots panel offers it only while a station is free). A robot in maintenance is never picked to bring a spare battery. It finishes a battery swap first, then goes as soon as a station is free (it keeps working meanwhile), and is serviced in `20s`: damage and wear go down to 0 and it returns to its job. The order is dropped if no Repair Facility stands. Bot allies send one worn robot (`WEAR.botServiceAt` × `72` h ≈ `65` h) at a time, outside strikes and cover orders.
* A robot damaged by a disaster and left unrepaired rolls once after `150s` with a `35%` chance of a fatal short circuit. This clock runs in the queue too, and pauses while the robot is carried. After `360s` any unrepaired robot patches itself up where it lies, with a `10s` restart (it shakes itself upright, its beacon flashing, and a ring fills on the map): the damage is fixed and its wear drops to at most `36` h.
* Robot details, pickup and the repair queue show two fixed rows for destruction risk and self-repair. The risk timer shows a pause icon while carried. After survival or wear damage the row shows no risk. Both rows disappear during restart or station repair.

### Drone Landing Area & Cargo Drones

| Parameter | Value |
| :---- | :---- |
| Schedule | First drone `2–4` h after the pad is built, then every `8–14` h, without a limit |
| Conditions | Lands while the built pad has room, no disaster is active and its area is not under a take-cover order. A full pad pauses the schedule until a robot clears a crate. |
| Unloading | Held flights restart the 12 s approach when clear. A crate reaches the pad after 8 s. A strike before then forces immediate departure and logs the lost crate. Departing drones avoid struck areas or exit a struck pad area directly. |
| Cargo | At touchdown the drone carries the supply the city needs most at that moment: **charged batteries** (every recharging spare is charged at once) when no spare is charged or a robot is flat with spares recharging; else **Materials** (`90`, `+10` per wave, up to the storage cap) when below `40%` of the cap; else **repair parts** (`80` HP shared out to the most damaged buildings) when a building is below `70%`; else batteries if any are recharging; else Materials. Stock changes only on delivery to the Main Shelter. |
| Robot trips | Idle robots automatically carry one crate at a time from the pad to the Main Shelter. Materials respect the storage cap, batteries become spares, and repair parts go to the most damaged buildings. A carried crate is lost if its robot is injured, runs flat or has to take cover; crates left on a destroyed pad are lost. |
| Visuals | The cargo drone lands on the pad; crates stack there (up to 3) and appear on carrying robots in both views. |

### Robot Factory

* One per city, `1` technician. While staffed it builds one robot every `16` h of work (slower when power is short), paying `80` Materials when it starts each one.
* It never builds past the city's **places**: a new robot needs a free one. New robots appear at the factory.

### Truck Depot

* A second, automatic way to do the pickup: manual pickup stays for robots no truck is on its way to.
* **Trucks:** the depot builds them on its own, one at a time, up to `2`: `50` Materials each, paid when it starts, and `8` h at full power (slower when power is short, like the Robot Factory).
* **Signals:** the depot receives the signal of every damaged robot in its zone (the starting land, or its region). The nearest free truck goes to the one waiting longest, lifts it and takes it where a helper would: the nearest working Repair Facility with a free station, else the nearest one's queue. Then it drives back to its lane. If no facility works any more, the robot is set down there.
* **Speed:** `110` world units/s, twice a robot's. Lifting and setting down take `2s` each, as for helpers.
* **Strikes:** trucks never drive into an area a disaster is hitting: they wait at its edge and go on afterwards. One caught inside drives out by the shortest way first; one parked at its depot stays there. Robots signalling from a struck area are answered once the strike ends.
* Trucks are never damaged and use no battery: solar panels cover the cab, the hood and the bed's sides. If their depot is lost they finish the trip and wait; the next depot in the zone takes them over (they count toward its `2`).
* The building panel shows the trucks built, the next one's progress (or why it waits), how many robots wait for a truck, and what each truck is doing. The map badge shows the trucks built.
* Bots build one per zone with at least `4` buildings, once a Repair Facility stands and there is power to spare.

### Robot Controls

* Robot status in both panels and building lists distinguishes travel to a job from work on site. Repair crews (including emergency crews) and builders have specific labels while still counting as moving or working.
* **Select a robot** from a building's robot list or the Robots panel (map taps pick buildings only). A ring marks it on the map (dashed around the building when it is inside). Closing the robot panel goes back to the building it was picked from.
* The **robot panel** shows what it is doing and where, its battery (hours left), its **Damage** (a red bar with its percentage, which rises pulse by pulse in a strike and goes down in a Repair Facility), its wear (hours of work), its job (a link), and its orders: **Send to charge** / **Cancel charging** (or **Back to work** while it waits at a station), **Work until flat** / **Charge at 20%**, **Send for maintenance** / **Cancel maintenance** and **Leave job**.
* The **building card**: name, area and plot; an HP bar; chips for HP, power and its state (under construction, repairing, broken down, low output), where changing numbers keep room for their longest value so no chip jumps to another row; its description; a facts box (robots sheltered and protection, robots working, charging plugs in use, repair stations, spare batteries and recharging, defense coverage with how much damage the domes cut at that spot and how many overlap there, deliveries, robot production, take-cover status during an order), label left and value right, with long values under their label at full width; a **Work crew** card (**Cuadrilla de trabajo**) with the idle count on the right and − / count / + together below. During construction or repairs, including emergency repairs, it becomes **Construction crew** (**Cuadrilla de construcción**) or **Repair crew** (**Cuadrilla de reparación**) and shows robots on site and speed per extra robot. The no-robots warning stays inside the card. Finished self-running buildings show a plain note instead until repairs start. Below the card, show **every robot tied to it** (crew, robots inside: sheltering, under repair, charging, and robots waiting at a charging station), one row each with its status, battery and badges (job, worn, working until flat, maintenance), tap a row to open that robot. Each assigned robot also has a **Leave job** button on its row. Under the list, orders for the crew: **Send all to charge**, **All work until flat** / **All charge at 20%**, and **All back to work** for robots waiting at a station; then a **Repair** card for finished, damaged buildings with no repair underway. The title and Materials cost sit above one row of crew buttons (1–4). During a strike the card shows Emergency repair and the extra cost and time. Once work starts, change crew with − / + above.
* A separate red **Demolish** button (except on the Main Shelter) opens a confirmation with the building name, live Materials refund, a warning if robots are inside and a reminder that demolition is permanent. Cancel takes the original button’s place to catch double taps. Only the second red button demolishes. Escape (after closing any open dialog first), leaving the panel or selection, destruction and starting or loading a game dismiss the confirmation.
* Map markers: a robot without signal shows crossed-out signal bars, a damaged robot shows a warning cog, and a flat one an empty battery. A helper carrying a spare shows a plain charging battery. On both the map and the 3D overview, a low battery appears in orange below 20%. A plugged-in robot shows a charging battery on a dark disc instead, at any charge level. A green ring fills as the robot charges. Robots sharing a station show their discs side by side. In 3D a flat robot slumps where it stopped and its beacon goes dark; a damaged one tips over, and a carried one lies on top of its helper or on the truck's bed.

## 16\. Self-running Buildings, Defects & Flood Defense

* **Self-running:** Power Plant, Modular Defense, Fortified Warehouse, Sewer System, Detection Station, Charging Bay, Drone Landing Area and Truck Depot work without staff once built. Extractors, Engineering Hubs, the Repair Facility, the Robot Factory and the Main Shelter's scavenging still need robots.
* **Defects:** the city gets `1–2` defects per period of `3–6` waves (the period and its count are random; times inside it are random). Each hits a random working Power Plant, Detection Station, Defense, Warehouse or Sewer: it stops working and loses `15%` HP. A normal repair (needs a crew on site) restores it; the crew resumes prior duties when done.
* **Defense domes vs floods:** domes don't stop water. Floods are countered only by Sewer Systems (`75%` with one, `90%` with two or more in the zone), early warning and the bunker vault.
* **Why this changed (first bot test runs):** before, defense crews ran for cover with everyone else, so defenses never worked during a strike, and stability drained by `10–20` per wave until the city collapsed around wave `5`. With self-running domes and sewers, 3-player bot games reached wave `8` with `0–1` collapses (2 before the airport change); 2-player bot games still collapsed `2–3` times in waves `6–8`.

## 17\. Local Collapses & Balance (bot test runs, 12 waves)

| Setup | Collapses by wave 12 | Population at wave 12 |
| :-- | :-- | :-- |
| Solo (autopilot doing everything) | `0, 0, 0` | `11–14` |
| 2 players (1 bot) | `0, 0, 0` | `11–16` |
| 3 players (2 bots) | `0, 0, 0` | `16–18` |
| 4 players (3 bots) | `0, 1, 0` | `12–16` |

18-wave runs (solo and 3 players, 2 each) had their first collapses around waves `16–17`. The solo autopilot plays every 9 s without pause, so it is stronger than a human playing alone; co-op's advantage shows mainly in population, not collapses.

## 18\. New Land: Regions, Terrain Hazards & Reinforced Buildings

* **Offered regions:** a new game offers `3` regions of new land next to the starting map, each a cell of `750×525` on a grid round it (`REGIONS` in config). Each has `16` building plots and `4` features: mountains, lakes, acid geysers, rock fields or ruins (big ones take two spots). Its climate follows where it lies: north of the map is North Ridge, south is Lowlands, the sides are Perimeter. Disasters, sector bonuses and take-cover areas treat its plots as that area.
* **Claims:** each wave survived gives `1` claim, free. Claiming a region opens its plots; the regions not chosen stay on offer, and at each wave's end new regions are generated (randomly, on free cells next to the land, with one always further north until the land reaches the mountains: see section 19) only until `3` are offered again. Offered land is not drawn in the 3D world or on the map until it is claimed: the Build tab lists the offered regions with their features and plot traits (and shows where each lies on the minimap), and a HUD chip shows unspent claims. The solo autopilot claims the region with the most useful plots, then climbs north from wave `12`; co-op allies never claim (it is the player's call).
* **Plot traits** (from distance to each feature's edge):
  * **Acid ground** (next to a geyser): only reinforced buildings can be built. Geysers erupt every `10–18` h, `30` HP to each building within reach (reinforced: `30%` of it).
  * **Geothermal** (near a geyser): Power Plants make `+50%`.
  * **Rockslides** (next to a mountain): rocks fall every `12–22` h, `45` HP (reinforced `50%`; under a defense dome `40%`).
  * **Ore vein** (near a rock field): Extractors dig `+40%`.
  * **Lakeshore**: floods do `+50%` damage.
  * **Ruins nearby** (the 2 plots closest to each ruin): the first building finished there salvages `60` Materials, once.
* **Reinforced buildings:** any building can be built reinforced from the plot panel (`×1.6` cost, `×1.4` health); on acid it is forced. Bots skip acid plots, prefer ore plots for extractors and geothermal plots for power plants, and build reinforced on rockslide plots when they can afford it.
* **Overview and minimap:** the overview frames the starting land. A low-resolution minimap in its corner shows all the land: the starting land by sector and each claimed region (with its features and buildings) as delimited areas, offered regions as dashed boxes with a "?", threatened areas pulsing red. It frames everything, so it zooms out as land is claimed. Tap a claimed region on the minimap to fly there, then tap the terrain or its label to open the top-down map. Hovering over either outlines the area, and ⚠ marks threatened labels. The home button flies back to the starting land. Tap an offered box to see its claim card.
* **Look:** the terrain grows with the claimed land (mountain peaks, lake bowls with water, geyser craters with glowing acid, steam and stained ground). Scenery is placed by feature: rock spires, scree, mine entrances, toppled cable-car pylons and warning signs on mountains; reeds, a pier, a rusted boat hull and drowned trees at lakes; acid crystals, corroded car frames, hazard barrels and mushroom rings by geysers; standing stones, glowing ore veins and rock arches in rock fields; a collapsed overpass, fallen wind turbine, crashed dish, buried bus, fuel tanks or radio mast in ruins; mutated cactus on the open flats. Eruptions throw up a steam burst and rockslides raise dust.

## 19\. Victory: The Summit

The horizon is ringed by mountains. Claiming land northward is the climb toward the top, and holding land there wins the game. Numbers are in `MOUNTAIN` (config).

* **Mountain area:** region rows two or more levels above the North Ridge (region grid row `−2` and beyond, counting the row just north of the starting land as `−1`). Every region up there has a big mountain. Until the land reaches the mountains, one of the offered regions always lies further north than the land, so the climb never depends on luck: two claims are enough.
* **Harder ground:** building costs `×1.3`, robots working there wear out `×1.5` faster, and eruptions and rockslides come after `×0.6` of the usual wait. The offered region's card and the plot panel say so.
* **When it unlocks:** `20` waves survived, so the count can start in wave `21`. The mountain region can be claimed and built up earlier.
* **Winning:** one claimed mountain region is enough. Keep every finished building in it (at least one) undamaged and not broken down for **half a wave's length** (`7:30` at that stage) without a break. Any damage, a breakdown, or losing or demolishing a building starts the count over; repairing everything lets it start again. Buildings still going up don't count either way, and neither does staffing: a crew away charging or sheltering doesn't stop the count. Each mountain region has its own count.
* **Progress:** Forecast and Goals share one card above the side menu tabs, below the preview on the map. The header toggles both columns by click, tap, Enter or Space. It starts expanded and desktop browsers remember the choice separately from saves and themes.
* Forecast includes warning level, disaster, risk areas and shelter capacity. Collapsing keeps the countdown, red after detection, the impact alert or the next wave timer. Short and narrow screens repeat that warning on the map even with the drawer closed.
* Goals shows three rows for waves survived, the mountain claim and time held. The claim ring fills with a check when claimed. Hold progress is muted until wave 21 and warns when damage blocks progress. The collapsed card shows a percentage ring and the wave count, switching to hold progress and time from wave 21.
* **Victory scene:** a placeholder screen for now, followed by the final report (the city at the moment of the win: robots, buildings, regions, techs, average response score, collapses, robots lost). The game can go on afterwards, and the Final report button under Goals reopens the screen. Planned, as a separate piece of work: a high-quality rendered video of a robot climbing to the mountain top and stopping to take in the horizon with awe.
* **Bots:** from wave `12` the solo autopilot claims its way north, and once the win is open it builds one defense dome there. Co-op allies never build in the mountains (it is the player's call), but once the win is open they repair any damage to buildings there, however small.
* **Balance (solo autopilot, 15 games of 32 waves):** `7` won, in waves `21–26`. By then the city collapses almost every wave, so winning soon after wave 20 matters.
