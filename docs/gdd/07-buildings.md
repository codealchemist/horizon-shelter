# 7. Buildings

## The 13 building types

Buildings marked **self-running** work without staff once built (crews still build and repair them); five of them can break down (defects, below).
Every finished building has **places** (shelter for robots, §8): `2` unless stated otherwise.

| # | ID | Name | Role | Cost · Energy · Build time | HP | Workers |
| ---: | :---- | :---- | :---- | :---- | ---: | :---- |
| 1 | `main_shelter` | **Main Shelter** | Bunker, charging, scavenging | Pre-placed · `+10` | 100 | `2` |
| 2 | `extractor` | **Material Extractor** | Materials | `50` · `−5` · `16s` | 100 | `2` |
| 3 | `generator` | **Power Plant** | Energy | `70` · `+25` · `20s` | 100 | self-running |
| 4 | `warehouse` | **Fortified Warehouse** | Storage | `60` · `−2` · `18s` | 120 | self-running |
| 5 | `engineering` | **Engineering Hub** | Works speed, research | `80` · `−10` · `22s` | 100 | `2` |
| 6 | `defense` | **Modular Defense** | Damage dome | `65` · `−8` · `18s` | 140 | self-running |
| 7 | `detection` | **Detection Station** | Early warning | `90` · `−15` · `24s` | 90 | self-running |
| 8 | `charging_bay` | **Charging Bay** | Batteries | `75` · `−6` · `20s` | 100 | self-running |
| 9 | `repair_shop` | **Repair Facility** | Robot repairs | `85` · `−6` · `20s` | 100 | self-running |
| 10 | `drone_pad` | **Drone Landing Area** | Supplies | `95` · `−6` · `24s` | 110 | self-running, only one |
| 11 | `sewer` | **Sewer System** | Flood defense | `70` · `−4` · `20s` | 120 | self-running |
| 12 | `robot_factory` | **Robot Factory** | New robots | `110` · `−8` · `26s` | 110 | `1`, one per zone |
| 13 | `truck_depot` | **Truck Depot** | Robot pickup | `90` · `−6` · `22s` | 100 | self-running, one per zone |

A **zone** is the starting land or one claimed region.
Costs are × `0.9` in co-op, × `1.6` when reinforced (§11) and × `1.3` in the mountains (§13).

## What each building does

- **Main Shelter:** the nuclear bunker at the heart of the city.
  Takes no disaster damage; accidents can damage it, never below `30%` HP.
  `20` places with full protection (at least the starting robots), `4` charging plugs, `3` spare batteries, and a vault that keeps the first `100` Materials safe.
  Its workers scavenge Materials.
  It anchors reconstruction after a collapse.
- **Material Extractor:** produces Materials, scaled by robots on site, power, HP and plot bonuses (§6).
- **Power Plant:** supplies Energy (§6).
- **Fortified Warehouse:** `+150` Materials cap and protects `50%` of stored Materials in disasters.
- **Engineering Hub:** construction and repairs `+35%` per staffed hub, `+10%` per hub worker; all research happens here and needs at least one robot at work (§10).
  Staffed hubs also cut disaster damage `5%` each (cap `20%`).
- **Modular Defense:** a **dome** of radius `300` (`+20%` in the Perimeter) that cuts damage to buildings and robots under it, except from floods.
  Each dome cuts up to `35%` × its HP fraction × power ratio; overlapping domes add up to `80%` with up to 3 and `90%` with 4 or more.
  Domes touching a target sector soften the Stability hit `4%` each (cap `30%`).
  `4` places at `80%` protection.
- **Detection Station:** needed to research early warning and to receive warnings (§10).
  A breakdown stops new warnings until repaired.
- **Charging Bay:** `4` places at `60%` protection, `3` charging plugs (`20%` faster than the Main Shelter's), `1` extra spare battery, and faster Stability regen.
- **Repair Facility:** repairs damaged and broken-down robots at `3` stations (fewer when damaged) and resets their wear (§8).
- **Drone Landing Area:** cargo drones land with what the city needs most; stores up to `3` crates, which idle robots carry to the Main Shelter (§8).
- **Sewer System:** one working sewer cuts flood damage and robot injury risk in its zone by `75%`, two or more by `90%`.
  Materials loss and the shared water effect use the mean protection across flooded zones.
  `2` places at `70%` protection.
- **Robot Factory:** with its technician on site, builds a robot every `16` h of work (slower when power is short) for `80` Materials, paid when each starts, while the city has a free place.
  New robots appear at the factory.
- **Truck Depot:** builds up to `2` solar trucks (`50` Materials and `8` h each) that carry damaged robots in its zone to a Repair Facility (§8).
  No shelter places.

## Construction, repair and demolition

- Robots build only on site; a building under construction or repair takes a crew of up to `4`, and each extra robot adds `+60%` speed.
  On completion the crew drops back to the building's working maximum.
- New buildings get `2` robots assigned automatically when possible.
- Buildings under construction take `×1.3` disaster damage.
- Damaged buildings work less (output × `40%–100%` by HP) and protect the robots inside less.
- **Repair:** `0.35` Materials per missing HP, paid upfront; choose a crew of 1–4 on the building card, or Repair beside a robot inside.
  Robots inside go first, then the nearest idle robots, then the nearest busy ones.
  Sheltered robots lose protection at once and take `3 s` to start; afterwards the crew goes back to what it was doing.
- **Emergency repair** during a strike: §8.
- **Demolish:** a separate red button (not on the Main Shelter) opens a confirmation with the live refund, a warning if robots are inside and a reminder that it is permanent; only the second red button demolishes.

## Defects

- The city gets `1–2` defects per period of `3–6` waves (period, count and times random).
- Each hits a random working Power Plant, Detection Station, Modular Defense, Fortified Warehouse or Sewer System: it stops working and loses `15%` HP.
- A normal repair with a crew on site restores it.

Why self-running: in the first bot test runs, defense crews ran for cover with everyone else, so defenses never worked during a strike and cities collapsed around wave 5.
Self-running domes and sewers fixed that.
