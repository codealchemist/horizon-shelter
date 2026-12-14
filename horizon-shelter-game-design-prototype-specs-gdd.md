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
| **Population (Operatives)** | `6` solo (`+2` per extra co-op player) | `6` base (`+4` per Rescue Post / Housing) | Assign workers to buildings to drive production, construction, and repairs. | Casualties during low stability or severe events; never drops below `minSurvivors` in the Shelter. |
| **Stability** | `100%` | `0%` to `100%` | Absorbs critical shocks, prevents chain collapses, and keeps operations steady. | Drops during impacts or extreme weather; hitting `0%` (or losing nearly all buildings) triggers Shelter collapse. |

## 4\. Sectors and Initial Buildings (8 Structures)

### City Sectors (4 Zones)

1. **Protected Center (`center`):** High ground and core of the **Main Shelter**. High protection against flooding.  
2. **Lowlands / Basin (`lowlands`):** Rich resource veins (`+25%` Extractor output), but vulnerable to flooding and heatwaves.  
3. **North Ridge / Grid (`north_ridge`):** Open terrain (`+20%` efficiency for Generators and Detection Stations), exposed to storms, meteors, and extreme weather.  
4. **Outer Perimeter (`perimeter`):** Frontline expansion zone (`+20%` effectiveness for Modular Defenses), heavily exposed to external impacts.

### The 8 Prototype Buildings

| \# | Building ID | Name | Role | Base Cost / Energy / Build Time | Max Workers | Key Mechanics |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| 1 | `main_shelter` | **Main Shelter** | Indestructible Core | `0` Mat · `+10` Energy · Pre-placed | `2` | Guarantees minimum survivors on collapse and anchors city reconstruction. |
| 2 | `extractor` | **Material Extractor** | Production | `50` Mat · `-5` Energy · `16s` | `2` | Continuously produces Materials; scales with assigned workers, power, and Lowlands bonus. |
| 3 | `generator` | **Power Plant** | Infrastructure | `70` Mat · `+25` Energy · `20s` | `1` | Supplies Energy to the grid; boosted in North Ridge and by power research. |
| 4 | `warehouse` | **Fortified Warehouse** | Logistics | `60` Mat · `-2` Energy · `18s` | `1` | Adds `+150` Material storage capacity and protects `50%` of stored Materials during disasters. |
| 5 | `engineering` | **Engineering Hub** | Support & Works | `80` Mat · `-10` Energy · `22s` | `2` | Speeds up construction and repairs by `+35%` per hub plus worker bonuses. |
| 6 | `defense` | **Modular Defense** | Mitigation | `65` Mat · `-8` Energy · `18s` | `1` | Absorbs structural and stability damage in its sector; stronger in the Perimeter. |
| 7 | `detection` | **Detection Station** | Early Warning | `90` Mat · `-15` Energy · `24s` | `2` | Enables early warning radar/telemetry research to forecast disasters and risk zones. |
| 8 | `housing` | **Rescue Post / Housing** | Population | `75` Mat · `-6` Energy · `20s` | `1` | Increases max Population capacity by `+4` and speeds up survivor recovery after a collapse. |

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

When Stability reaches `0%` or all non-shelter structures are lost:

1. **Guaranteed Survivor Core:** At least **1 survivor** in solo mode—or **1 per player** (`2` to `4`) in cooperative mode—remains safe inside the **Main Shelter**.  
2. **Preserved Tech:** `unlockedTechs` are kept intact; players only need to rebuild or repair stations to benefit from them again.  
3. **Recovery Flow:** The city enters `inRecoveryMode = true` with a baseline Material cushion (`>= 65`), allowing players to regroup (`+15%` Stability action), rebuild extractors and power, and steadily regain population up to capacity.

## 8\. Solo vs. Cooperative Scaling Rules

Cooperative mode is explicitly tuned so **progressing and reaching higher waves is easier than playing solo**:

* **Starting Resources & Population:** Co-op grants `+45` starting Materials and `+2` starting Operatives per additional player beyond 1\.  
* **Action Speed Multiplier:** `1 + (playersCount - 1) * 0.35`, accelerating construction and research alongside optional simulated/active co-op teammates.  
* **Gentle Threat Scaling:** Threat scales by wave (`1 + (wave - 1) * 0.16`) and a sublinear co-op factor (`1 + (playersCount - 1) * 0.18`), ensuring team output outpaces threat growth.  
* **Build Cost Discount:** Co-op applies a `10%` (`0.9x`) Material cost reduction on structures.

## 9\. 2D Interactive Map Rendering & Dev Graphics Panel

### Responsive 2D Canvas (Desktop & Mobile)

* **Unified Pointer & Touch Support:** Supports drag-to-pan, zoom controls/wheel, and tap/click selection on empty plots (to build directly in that slot) or existing buildings (to assign workers or repair).  
* **Live Visual Feedback:** Draws sector terrain, power lines between generators and the Main Shelter, radar sweeps on active Detection Stations, worker dots, damage smoke, and disaster overlays (shaking/fissures, flooding/rain, meteors, lightning, heat tint, and snow).

### Dev Graphics & Asset Override Tab (`Gráficos / Dev`)

* **Layer Toggles & FX Preview:** Toggle grid, sector labels, and workers/co-op drones; adjust FX intensity; and preview any disaster visual effect (including combined events) without dealing damage.  
* **Per-Building Asset Replacement:** Switch each of the 8 buildings between `vector`, `emoji`, `image` (URL), or `upload` (local file via `FileReader`), adjust accent color and scale, customize sector fill colors, and export/import visual themes as JSON.

## 10\. Debugging Controls & State Structure

### Debug / Sandbox Capabilities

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
| Extractor output | `0.26` Materials/s per worker (`0.1`/s unstaffed), × power ratio, × HP factor (`40%–100%`) |
| Shelter scavenging | `0.12` Materials/s per Shelter worker |
| Generator unstaffed | `50%` output; output also scales `50%–100%` with HP |
| Power shortage | All consumers run at `generated / consumed` efficiency |
| Construction speed | Base build time × co-op multiplier × Engineering (`+35%`/hub, `+10%`/hub worker) × `+15%` per worker on site |
| Repair | `0.35` Materials per missing HP (paid upfront), `4` HP/s × works speed |
| Demolish refund | `30%` of cost × HP fraction |
| Material cap in co-op | `+50` per extra player, so the co-op starting stock fits |
| Stability regen | `0.06`%/s + `0.01`%/s per Housing (×2 with `eng_3`), halved below `70%` power, paused during impact |
| Population growth | `+1` operative every `50s` below cap; each Housing `+15%` faster; ×2 in recovery mode; ×2 with `eng_3` |

### Research

| Tech | Cost | Time | Station required |
| :---- | :---- | :---- | :---- |
| `det_1` / `det_2` / `det_3` | `90` / `160` / `240` | `70s` / `100s` / `140s` | Detection Station |
| `eng_1` / `eng_2` / `eng_3` | `100` / `170` / `240` | `70s` / `100s` / `140s` | Engineering Hub |
| `pwr_1` / `pwr_2` | `110` / `180` | `70s` / `100s` | Power Plant |

* One research at a time. Speed = co-op multiplier × (`0.7 + 0.1` × station workers, up to 4) × power ratio (min `30%`).
* Tech benefits for Early Warning need an operational Detection Station. Engineering and power techs apply globally once unlocked.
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
* **Mitigation stack (multiplicative):** Modular Defenses in the same sector `−15%` each (Perimeter `+20%`, unstaffed `60%` strength, cap `−60%`); `eng_1` `−25%`; Engineering Hubs `−5%` each (cap `−20%`); known forecast `−10% / −18% / −28%` at warning levels 1/2/3; `pwr_2` `−35%` on heatwave/blizzard.
* Defenses also reduce stability loss by `4%` each (cap `30%`).
* **Casualties:** below `30%` Stability, each pulse has an `18%` chance to lose one operative (never below `minSurvivors`).

### Collapse & Recovery

* Collapse when Stability hits `0%` or an impact destroys the last non-shelter building.
* On collapse, every non-shelter building is lost, population resets to `minSurvivors`, Materials become at least `65`, Stability resets to `35%`, and active research is cancelled. Unlocked techs are kept.
* **Regroup** (`+15%` Stability) is available in recovery mode with a `30s` cooldown.
* Recovery mode ends when population ≥ `50%` of capacity and Stability ≥ `60%`.

### Co-op Bot Allies

* With `botAllies` on, each extra player is a bot. Together they make one decision every `9s / bots` of game time, in this priority order: repair the worst-damaged building (outside impact), staff idle workers, build (extractors/power → housing → warehouse → detection → engineering → defenses → more extractors), then research.
* Bots appear on the map as numbered drones and their actions appear in the log.

