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
| **Population (Operatives)** | `6` solo (`+2` per extra co-op player) | No cap. Newcomers arrive only by plane at the Airport (a few times per game); beds come from the Main Shelter and Housing | Assign workers to buildings to drive production, construction, and repairs. | Casualties, and idle people leaving by air; never drops below `minSurvivors` in the Shelter. |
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
| 5 | `engineering` | **Engineering Hub** | Support & Works | `80` Mat · `-10` Energy · `22s` | `2` | Speeds up construction and repairs by `+35%` per hub plus worker bonuses. |
| 6 | `defense` | **Modular Defense** | Mitigation | `65` Mat · `-8` Energy · `18s` | self-running | Its **dome** (radius `300`, `+20%` in the Perimeter) cuts damage and injuries for everything under it, and softens the stability hit when it covers a target sector — **except against floods**. `4` places, `80%` protection. The dome works whenever the defense is built, standing and not broken down; it needs no crew. |
| 7 | `detection` | **Detection Station** | Early Warning | `90` Mat · `-15` Energy · `24s` | `2` | Enables early warning radar/telemetry research to forecast disasters and risk zones. |
| 8 | `housing` | **Housing** | Homes | `75` Mat · `-6` Energy · `20s` | self-running (never breaks down) | `4` places (beds and shelter), `60%` protection. Does **not** create people. Lived-in housing speeds up stability regen. |
| 9 | `clinic` | **Medical Post** | Health | `85` Mat · `-6` Energy · `20s` | `2` | Injured people go here to be treated (`3` beds at full HP). Needs medics on site. |
| 10 | `airport` | **Airport** | Arrivals | `95` Mat · `-6` Energy · `24s` | `1` | The only source of newcomers: flights bring `1–2` people a few times per game. Idle people leave from here. Needs a controller; can be destroyed. Only one. |
| 11 | `sewer` | **Sewer System** | Flood Defense | `70` Mat · `-4` Energy · `20s` | self-running | Each working sewer cuts flood damage, injuries, stability loss and stock loss by `30%` city-wide (up to `75%`). The 3D flood water rises less. |

## 5\. Adverse Disasters, Progression, and Combined Events

### Catalog of 6 Disasters

| Disaster | Target Sectors | Primary Damage | Secondary Risk / Effect | Countermeasures & Mitigations |
| :---- | :---- | :---- | :---- | :---- |
| **Earthquake (`earthquake`)** | `center`, `perimeter` | Fractures foundations and damages structures across the city. | Camera shake, ground fissures, and structural wear. | Reinforced Foundations (`eng_1`), Modular Defenses, Engineering Hubs, and repairs. |
| **Flood (`flood`)** | `lowlands`, `perimeter` | Floods low-lying zones and damages extractors/structures. | Rising water visuals and loss of unprotected Materials. | Fortified Warehouses, elevated/high-ground placement (`center`), and early warning. |
| **Meteor Shower (`meteor_shower`)** | `north_ridge`, `perimeter` | High-damage direct impacts on exposed sectors. | Incandescent streaks, impact rings, and exposed Material loss. | Modular Defenses, dispersed placement, early warning mitigation, and fast repairs. |
| **Lightning Storm (`lightning_storm`)** | `north_ridge`, `center` | Overloads grid infrastructure and threatens power/sensors. | Darkened sky, lightning strikes, and power strain. | Power grid redundancy, Isolated Grid & Backup (`pwr_1`), and Modular Defenses. |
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

* In a struck district, every building outside a working defense dome is lost. Domes save the buildings under them, except from floods, where each building survives only with the sewer flood-guard chance (`30%` per sewer, max `75%`).
* Other districts are untouched. The Main Shelter never falls.
* `25%` of each lost building's cost is salvaged as Materials. Stored Materials, unlocked techs and research in progress are kept.
* People outside a building's places (not at home or sheltering) in a struck district survive with a `40%` chance; everyone else is safe.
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

* **Unified Pointer & Touch Support:** Supports drag-to-pan, zoom controls/wheel, and tap/click selection on empty plots (to build directly in that slot) or existing buildings (to assign workers or repair).  
* **Live Visual Feedback:** Draws sector terrain, power lines between generators and the Main Shelter, radar sweeps on active Detection Stations, worker dots, damage smoke, and disaster overlays (shaking/fissures, flooding/rain, meteors, lightning, heat tint, and snow).

### 3D Overview (display-only)

The game has two views, switched with **🌍 Overview / 🗺 Map** at the top right of the play area:

* **Phones play in landscape.** Held upright, a phone shows a "turn your phone sideways" screen and the game pauses. Where the browser allows it (Android), starting or resuming a game goes fullscreen and locks landscape; iPhones rely on the turn-sideways screen. Sideways, the header is one row, the overview or map takes the full height, the forecast is a compact card (tap for details), and the side panels slide in from the right (the panel button, or tapping a plot).
* **Overview** is a low, wide-angle 3D view of the whole city (Three.js; 3D is required): the city's front edge sits at the bottom of the screen, distant mesas and mountains behind it, and sky across the top fifth. It only *shows* the game state: what was built (rising out of scaffolding while under construction), people walking, working and running for cover, bot drones, damage (leaning, smoke, fire, rubble where a building was destroyed), working defenses' coverage domes, Detection Station scan beams, and every disaster with its own lighting mood (meteors, lightning, flood water rising over the Lowlands and Perimeter, earthquake cracks, heat haze, snow).
* Once a forecast is revealed, threatened sectors are marked with red hologram fences and their labels show ⚠. Meteors streak across the distant sky as a warning before a meteor shower.
* The terrain follows the sectors: North Ridge is a mesa, the Protected Center a raised plateau, the Perimeter open ground and the Lowlands a basin with a river.
* **The only interaction is navigation:** tapping a sector (or its floating label) opens the **Map** on that area. Everything you configure (building, staffing, repairs) happens on the Map.
* **The Map shows one area at a time**: North Ridge, West Perimeter, Protected Center, East Perimeter or Lowlands (the Perimeter's two wings are separate areas). The land around the area is dimmed and carries no information, and the camera can't pan or zoom out beyond it. An area bar at the bottom switches areas (⚠ marks threatened ones) and its 🌍 button returns to the overview.
* **The Map is the same 3D world seen straight down** (no perspective): the same Blender models, people, drones, plane, damage and disaster effects as the overview, without the sky, clouds and haze. On top, a flat information layer shows what the player reads: free plots (dashed squares with +), construction progress rings, health bars and repairs, places and clinic badges, warnings, power lines, defense coverage, areas at risk, the selection, and markers on people (resting, injured, selected). Weather moods tint the screen.
* On the Map, a preview of the overview sits at the top of the side panel with the current area outlined, styled as an old TV (low resolution and frame rate, scanlines, a rolling band, a faint flicker); tap it to return. Phones skip the preview and use the 🌍 button.
* By default the game switches to the overview when a disaster strikes (setting in the Graphics tab). The Graphics tab also has a High/Low quality setting (Low turns off shadows and ink outlines and caps resolution; it's the default on phones). The Graphics tab also has the map layers and the disaster effect strength.
* In the dev build, the Dev tab has sliders that adjust the overview camera; their values are saved. **Perspective** (8–30°, default 16°) sets how steeply the camera looks down; the lens widens with it to keep the sky across the top fifth and the camera moves in to fit the city, so low is a narrow lens from far away and high a wide lens up close. **Camera angle** (−45° to 45°, default −9°) turns the camera around the city; it re-frames to keep the whole city in view. **Look up / down** (−20° to 20°, default 0°) then turns the camera in place, showing more sky or more ground. Four more sliders then move the camera from that framed spot without turning it: **Zoom** (1–4×; 2× is halfway to the middle of the city), **Move left / right** (±1200 units), **Move back / forward** (±1500) and **Move down / up** (−400 to +1200; never below the ground). **Reset position** puts those four back to the framed spot.

### Dev Graphics & Asset Override Tab (`Gráficos / Dev`)

* **Layer Toggles & FX Preview:** Toggle grid, sector labels, workers/co-op drones and defense coverage; adjust FX intensity; and preview any disaster visual effect (including combined events) without dealing damage.  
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
| Worker output | Every production, power, research, construction, repair, defense and clinic effect uses the crew's summed **performance** (see §15), so tired workers do less. |
| Generator output | Full output whenever built and not broken down (no staff); scales `50%–100%` with HP |
| Energy consumption | Self-running buildings draw power whenever they work; staffed buildings only while someone is on site. The base grid (`15`) and the Main Shelter core (`+10`) always produce. |
| Power shortage | All consumers run at `generated / consumed` efficiency |
| Construction speed | No crew on site = no progress. Base build time × co-op multiplier × Engineering (`+35%`/staffed hub, `+10%`/hub worker) × crew factor `1 + 0.6 × (crew − 1)`. Crew up to `4` while building or repairing. |
| Repair | `0.35` Materials per missing HP (paid upfront), `4` HP/s × works speed × crew factor. Needs a crew on site. |
| Demolish refund | `30%` of cost × HP fraction |
| Material cap in co-op | `+50` per extra player, so the co-op starting stock fits |
| Stability regen | `0.06`%/s + `0.01`%/s per lived-in Housing (×2 with `eng_3`), halved below `70%` power, paused during impact. Each injury `−0.5%`, each death `−2%`. |
| Population growth | None. Newcomers arrive only by plane (see §15). In recovery mode, `+1` survivor is found in the ruins every `60s` (÷2 with `eng_3`) up to the starting population. |

### Research

| Tech | Cost | Time | Station required |
| :---- | :---- | :---- | :---- |
| `det_1` / `det_2` / `det_3` | `90` / `160` / `240` | `70s` / `100s` / `140s` | Detection Station |
| `eng_1` / `eng_2` / `eng_3` | `100` / `170` / `240` | `70s` / `100s` / `140s` | Engineering Hub |
| `pwr_1` / `pwr_2` | `110` / `180` | `70s` / `100s` | Power Plant |

* One research at a time. Speed = co-op multiplier × (`0.7 + 0.1` × station workers, up to 4) × power ratio (min `30%`).
* Research only progresses while a station of the right kind has workers on site.
* Early Warning needs a **staffed** Detection Station. Once the sensors reach a level during a wave, that level (and any revealed forecast) holds for the rest of the wave, even if the crew leaves to take cover. Engineering and power techs apply globally once unlocked.
* **Interpretation:** Level 1 warning reveals the disaster `~95s` **before impact** (the GDD's "final ~95 seconds of the wave" would fall after impact).

### Disasters

Damage is resolved in pulses every `2.5s` across the Impact phase. Totals per building in a target sector, before mitigation:

| Disaster | HP damage | Off-sector | Stability | Exposed stock lost | Vulnerable (×1.6) | Power penalty |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| `earthquake` | `74` | `35%` | `35` | — | Warehouse, Housing | — |
| `flood` | `81` | — | `27` | `35%` | Extractor | — |
| `meteor_shower` | `94` | `10%` | `30` | `20%` | — | — |
| `lightning_storm` | `61` | `10%` | `24` | — | Generator, Detection | `−40%` |
| `heatwave` | `27` | — | `57` | — | Generator | `−15%` |
| `blizzard` | `54` | `10%` | `46` | — | Extractor, Defense | `−10%` |

* All values × threat (wave × co-op factor). Buildings under construction take `×1.3`.
* **Combined events** (waves `7–10`: 2 events, `11+`: 3 events, randomly drawn) deal `×0.7` each.
* **Mitigation stack (applied in this order, each step's reduction attributed in the event report):** `pwr_2` `−35%` on heatwave/blizzard (climate) → working Modular Defenses (built, standing, not broken down) whose **coverage area** contains the building `−20%` each × their HP fraction × power ratio (cap `−65%`) → `eng_1` `−25%` → staffed Engineering Hubs `−5%` each (cap `−20%`) → known forecast `−10% / −18% / −28%` at warning levels 1/2/3.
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
* If the Airport is in a struck district and not domed, it falls too; flights resume once it is rebuilt.

### Co-op Bot Allies

* With `botAllies` on, each extra player is a bot. Bots take turns, one decision every `9s / bots` of game time, and **split the work**:
  * 1 bot: everything.
  * 2 bots: economy + people · defense + science.
  * 3 bots: economy · defense · people + science.
  * *Economy:* extractors, power, airport, housing, warehouses and their repairs. *Defense:* domes over unprotected buildings, sewers, all other repairs. *People:* rest exhausted workers, staffing, moving a worker off scavenging or a full extractor to a site with no crew. *Science:* research, detection, engineering, clinic.
* Within its tasks a bot follows this priority order: (never orders Take cover: that is the player's call; only the solo autopilot in balance runs does, when a revealed strike is `≤ 25s` away or one hits) → repair the worst-damaged building (outside impact) → send the most exhausted worker home (outside a crisis) → staff idle workers (construction and repairs first) → research → build (extractors/power → airport once there is an extractor and spare power → clinic when someone is injured → defenses when shelter space is short → housing when someone has no bed (one at a time) → warehouse → detection → engineering → defenses placed to cover the most unprotected buildings → more extractors). Bots do not start buildings nobody can staff.
* Bots appear on the map as numbered drones and their actions appear in the log.

## 12\. People, Sheltering & Health

Every operative is an individual on the map, not just a number.

### Workers

* Each person has at most one **job** (a building). Nothing is **built, repaired or operated** without workers physically on site: an unstaffed building shows a red `👷 0` badge and produces, protects, researches and consumes nothing.
* Workers walk to their job (`55` world units/s, about 10 s across the city) and take `1s` to get started.
* While a building is under construction or being repaired its crew cap rises to `4`; every extra crew member adds `+60%` speed. On completion, the crew drops back to the building's operating maximum.
* Damaged buildings work less efficiently (output × `40%–100%` by HP) and protect the people inside less.

### Places & Protection

* Beds and shelter are the same thing: every finished building has **places**. Each person gets one as their home (see Homes in §15); during a strike the same places shelter people.
* Places: Main Shelter `20` (at least the starting population), Modular Defense `4`, Housing `4`, every other finished building `2`. Damage doesn't remove places.
* **Protection** is the share of a strike's injury risk a building takes off the people inside: Main Shelter `100%` (always), Modular Defense `80%`, Sewer `70%`, Housing `60%`, Warehouse `50%`, any other building `30%`, all × the building's HP fraction.
* The map shows one badge per building, `inside/places (+on the way)`, coloured by protection.

### Taking Cover

* **Nobody takes cover on their own.** When a strike begins without an order, people keep doing what they were doing; during a strike the Take cover button pulses red.
* The order only applies to the **threatened areas**: the struck districts during a strike; before it, the risk districts once the sensors know them, otherwise every district. It covers the people whose job (or home, when off duty) is there. **Every other district keeps working normally**, and flights keep landing unless the airport's own district is covered.
* Covered people go home or to the building with guest room that is best for them: the walk is weighed against how much safer the place is (`600` units of walking ≈ going from no protection to full; `60` units of preference for their own home), and a building outside the threatened districts counts as fully safe. Getting inside takes `4s` at the door, so the order has to go out before the strike.
* People already inside stay when their building is damaged. If it is **destroyed**, its occupants are thrown out and have a `50%` chance of injury.
* When the impact ends, everyone automatically goes **back to work**.
* While under cover, the covered districts don't work: production, research and construction there stop. This is the core trade-off between speed and safety.

### Emergency Repairs

* During a strike, a damaged building in a struck district can get an **emergency repair** (same cost as a repair). Its crew, called in even if they were resting, ignores the take-cover order and works through the strike.
* Emergency crews are the most exposed people in the city: base risk `0.9` over a full impact, and injuries count as in the open.
* The building shows a red ⚠ badge on the map. When the strike ends, the repair carries on as a normal one.

### Injuries & Deaths

Each impact pulse, every person in an affected sector rolls for injury, unless they are inside the Main Shelter:

`risk = base × pulse share × severity × heavy × √threat × sector factor × (1 − protection) × (1 − defense coverage)`

`protection` is the building's, for people inside its places (at home or sheltering); `0` otherwise.

| Parameter | Value |
| :---- | :---- |
| Base risk over a full impact | `0.7` in the open, `0.9` on an emergency repair crew, `0.15` inside a building (at work, or in its places before protection) |
| Severity | Disaster HP damage ÷ `75` (meteors `1.25`, floods `1.08`, earthquakes `0.99`, … heatwaves `0.36`) |
| Heavy events | Severity ≥ `1.05` → risk and death chance ×`1.6` |
| Death on injury | `15%` × severity × heavy in the open; `5%` inside a building |
| Already injured and hit again | `50%` death |

Deaths never take the population below `minSurvivors`.

### Medical Post

* Injured people can't work. They walk (at half speed) to a Medical Post with a free bed.
* With at least one medic on site, a patient heals in `40s` (each extra medic `+50%`, scaled by the Post's HP).
* Untreated injured people roll once after `150s` with a `35%` chance of death, and recover on their own after `360s`.

## 13\. Event Report (After-Action Brief)

When an impact ends, the game pauses and shows a report for that event. Debug-triggered events produce one too. Past reports stay available in the **Reports** tab.

* **Header:** wave, event(s), a response grade `A–F` and a score out of 100.
* **Score:** `55%` people protected (`1 − (killed + 0.4 × injured) / population`) + `30%` structural damage blocked + `15%` stability shielded − `4%` per destroyed building (max `−20%`). Grades: `A ≥ 80`, `B ≥ 65`, `C ≥ 50`, `D ≥ 35`.
* **People at the strike:** in shelters or homes / in buildings / outside the strike / heading to cover / in the open, plus injured, killed and recovered; the warning lead time and how long before the strike cover was ordered.
* **What absorbed the damage:** potential vs taken HP, broken down by defenses, early warning, reinforced foundations, engineering hubs and climate tech.
* **Resources:** materials lost/protected, stability lost/shielded.
* **Community prosperity:** an index (`5 × people + 4 × buildings + 8 × techs + 0.6 × income/min + 0.4 × stability`, income = what the current crews would produce at work, counting building damage, power and injured workers but not sheltering or resting, since both snapshots fall around the strike when nobody works), compared before → after the event, with trend charts across events (prosperity line, casualty bars).
* **Lessons:** targeted tips, e.g. order cover earlier, build more shelter space, place defenses to cover key buildings, build/staff a Medical Post, research early warning, staff a warehouse.
* **Share:** a 1080×1350 PNG summary card, shared through the system share sheet where the browser supports sharing files, otherwise downloaded.

## 14\. Interface: Info Panels, Pause, Saves

* **Header info panels:** clicking the wave/phase, Materials, Energy, Operatives or Stability block opens a panel with one shared layout:
  * a headline number with its trend across waves, and up to three status chips;
  * one "what to do now" line, most urgent first, with a button when there is a direct action (rest tired workers, take cover, regroup);
  * tabs: **Overview** (grouped cards with stacked bars, meters, a stability gauge, the wave timeline, warning levels), a filterable **list** (people, producers, energy sources and consumers, past waves), and **How it works** (short rule cards).
* **Event report:** headline numbers on top, then Summary, Damage, People and History tabs; history is filterable by disaster type.
* **Pause:** whenever the main menu, an info panel or a report is open, the game clock, events, bots and all animations stop. `Esc` opens the menu or closes the open panel.
* **Saves:** 3 manual slots and an autosave (made at every new wave and whenever the menu opens) in browser storage. Games can be exported to and imported from JSON files: `{ "format": "horizon-shelter-save", "version": 2, "savedAt", "state" }`. Saves from other versions or from other software are rejected with a message.

## 15\. Time, Fatigue, Homes & the Airport

### Clock

* One in-game hour lasts `30` game seconds, so a `600s` wave is about `20` hours. The game starts on Day 1 at `06:00`; the header shows the day and time.

### Fatigue & Rest

Each person has **fatigue**, counted in hours. Energy shown to the player = `1 − fatigue / 16`.

| Parameter | Value |
| :---- | :---- |
| Gain | `+1`/h working on shift, `+0.5`/h walking or otherwise on their feet, `0` sheltering |
| Recovery | `−2`/h at home in bed (8 h = full recovery from 16 h), `−1`/h off shift on site (rotation), `−1`/h in a clinic bed, `−0.6`/h sleeping rough (no bed) |
| Performance | `100%` up to `8` h; down to `60%` at `12` h; then `−5%` per hour, floor `35%` |
| Past `12` h | Each working hour: injury chance `5%` (+`3%` per extra hour), accident chance `8%` (+`4%` per extra hour). An accident deals `6–16` HP to the building (never below `5%`; under construction it loses progress) and costs `1%` Stability. |
| Rest orders | Send one person, a whole crew, or every tired worker (`≥ 8` h) to rest at their place (for workers, where they work). They keep their job and go back automatically once fully rested; call them back earlier and they return partly recovered. Idle people go home on their own. |

### Shift Rotation

* Any built building with workers can turn on **shift rotation**: its crew cap doubles. The least tired `maxWorkers` people work; the rest recover on site. Shifts reshuffle every `4` hours (and immediately if someone on shift leaves).
* Rotation needs at least `maxWorkers + 1` people assigned to have an effect. Turning it off sends the extra crew back to idle.

### Homes

* Places (beds): Main Shelter `20`, Housing and Modular Defense `4`, every other finished building `2`.
* **Workers live where they work** while it has room, so a rest order doesn't send them across the city. Anyone else keeps their place, and people without one get the free place nearest their job.
* **Rest in:** the player can pick any finished building with a free place for one person. That place is theirs until the player chooses **Live where they work**, or the building is destroyed. Chosen places are kept first when places are handed out.

### People Controls

* **Select a person** by tapping their dot on the map, or their number in a building's list. A ring marks them on the map (dashed around the building when they are inside it).
* The **person panel** shows what they are doing and where, their energy and hours awake, their job and their place, each a link to that building.
* Actions: **Rest now** at their place, **Call back**, **Rest in** the building they are in, **Rest somewhere else** (the `4` nearest buildings with a free place, with free places and protection), **Live where they work**, **Leave job**.
* A building's panel lists **everyone tied to it**: its crew, the people who live there and anyone inside (shelter guests, patients), each with energy, status, and quick buttons to rest them, call them back or let a crew member rest there.
* People without a bed can still work, but they sleep rough near the Main Shelter and recover slowly.

### Airport

| Parameter | Value |
| :---- | :---- |
| Flights | `8` per game in total, `1–2` people each |
| Schedule | First flight `2–4` h after the airport is built, then every `10–20` h |
| Conditions | Lands only while the airport is staffed, no disaster is active and no cover order is in force; a late flight holds until then |
| Newcomers | Arrive tired (`2–6` h), get a free bed if any, `+1%` Stability each |
| Leaving | A person idle (no job) for `8` h is **restless**; at `12` h they walk to the airport and fly away (`−2%` Stability), if it is open. Giving them a job before they board keeps them. |
| Visuals | The plane approaches, lands and taxis on the strip in both views, and climbs out after a departure. |

## 16\. Self-running Buildings, Defects & Flood Defense

* **Self-running:** Power Plant, Modular Defense, Fortified Warehouse, Sewer System and Housing work without staff once built. Extractors, Engineering Hubs, Detection Stations, the Medical Post, the Airport and the Main Shelter's scavenging still need workers.
* **Defects:** the city gets `1–2` defects per period of `3–6` waves (the period and its count are random; times inside it are random). Each hits a random working Power Plant, Defense, Warehouse or Sewer: it stops working and loses `15%` HP. A normal repair (needs a crew on site) restores it; the crew goes back to idle when done.
* **Defense domes vs floods:** domes don't stop water. Floods are countered only by Sewer Systems (`30%` each, max `75%`), early warning and the bunker vault.
* **Why this changed (first bot test runs):** before, defense crews ran for cover with everyone else, so defenses never worked during a strike, and stability drained by `10–20` per wave until the city collapsed around wave `5`. With self-running domes and sewers, 3-player bot games reached wave `8` with `0–1` collapses (2 before the airport change); 2-player bot games still collapsed `2–3` times in waves `6–8`.

## 17\. Local Collapses & Balance (bot test runs, 12 waves)

| Setup | Collapses by wave 12 | Population at wave 12 |
| :-- | :-- | :-- |
| Solo (autopilot doing everything) | `0, 0, 0` | `11–14` |
| 2 players (1 bot) | `0, 0, 0` | `11–16` |
| 3 players (2 bots) | `0, 0, 0` | `16–18` |
| 4 players (3 bots) | `0, 1, 0` | `12–16` |

18-wave runs (solo and 3 players, 2 each) had their first collapses around waves `16–17`. The solo autopilot plays every 9 s without pause, so it is stronger than a human playing alone; co-op's advantage shows mainly in population, not collapses.
