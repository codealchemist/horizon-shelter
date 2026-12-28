# 10. Debugging Controls & State Structure

## Debug / Sandbox Capabilities

All of these live in the **Dev tab**, which exists only in the dev build (`npm run dev`); players never see it.
It also holds the overview camera sliders, disaster effect previews, building colours, theme export/import/reset, the state snapshot, and **Save as game defaults**,
which writes the current Graphics and Dev settings to `src/theme.defaults.json` as every new player's starting settings.

* **Clock & Wave Jumps:** `0x` (Pause), `1x`, `2x`, `5x`, `10x` speed, `Skip Phase`, `Next Wave`, and `Jump to Wave 7` (combined events).
* **Instant Triggers & State Overrides:** Trigger any of the 6 disasters or combined events on demand, force Early Warning levels `0–3`, switch player count `1–4` live, force Shelter collapse, add resources (`+100` Materials, `+25` Base Energy, `+3` Operatives,
  full Stability), and toggle instant build/research (`1s`).

## Canonical State Snapshot Example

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
