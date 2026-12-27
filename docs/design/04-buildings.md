# 4. Sectors and Initial Buildings (9 Structures)

## City Sectors (4 Zones)

1. **Protected Center (`center`):** High ground and core of the **Main Shelter**.
   High protection against flooding.
2. **Lowlands / Basin (`lowlands`):** Rich resource veins (`+25%` Extractor output), but vulnerable to flooding and heatwaves.
3. **North Ridge / Grid (`north_ridge`):** Open terrain (`+20%` efficiency for Generators and Detection Stations), exposed to storms, meteors, and extreme weather.
4. **Outer Perimeter (`perimeter`):** Frontline expansion zone (`+20%` effectiveness for Modular Defenses), heavily exposed to external impacts.

## The 11 Prototype Buildings

Buildings marked **self-running** work without staff once built (crews still build and repair them) and occasionally break down (see §16).
Every finished building has **places** (beds and shelter in one): `2` unless stated otherwise, each with a **protection** level (§12).

| \# | Building ID | Name | Role | Base Cost / Energy / Build Time | Max Workers |
| :---- | :---- | :---- | :---- | :---- | :---- |
| 1 | `main_shelter` | **Main Shelter** | Nuclear Bunker | `0` Mat · `+10` Energy · Pre-placed | `2` |
| 2 | `extractor` | **Material Extractor** | Production | `50` Mat · `-5` Energy · `16s` | `2` |
| 3 | `generator` | **Power Plant** | Infrastructure | `70` Mat · `+25` Energy · `20s` | self-running |
| 4 | `warehouse` | **Fortified Warehouse** | Logistics | `60` Mat · `-2` Energy · `18s` | self-running |
| 5 | `engineering` | **Engineering Hub** | Support & Works | `80` Mat · `-10` Energy · `22s` | `2` |
| 6 | `defense` | **Modular Defense** | Mitigation | `65` Mat · `-8` Energy · `18s` | self-running |
| 7 | `detection` | **Detection Station** | Early Warning | `90` Mat · `-15` Energy · `24s` | `0` |
| 8 | `charging_bay` | **Charging Bay** | Batteries | `75` Mat · `-6` Energy · `20s` | self-running (never breaks down) |
| 9 | `repair_shop` | **Repair Facility** | Maintenance | `85` Mat · `-6` Energy · `20s` | `0` |
| 10 | `drone_pad` | **Drone Landing Area** | Supplies | `95` Mat · `-6` Energy · `24s` | self-running |
| 11 | `sewer` | **Sewer System** | Flood Defense | `70` Mat · `-4` Energy · `20s` | self-running |
| 12 | `robot_factory` | **Robot Factory** | New robots | `110` Mat · `-8` Energy · `26s` | `1` |
| 13 | `truck_depot` | **Truck Depot** | Robot pickup | `90` Mat · `-6` Energy · `22s` | self-running |

Key Mechanics:

* **Main Shelter**: Guarantees minimum survivors on collapse and anchors city reconstruction.
  **Takes no disaster damage.**
  `20` places with full protection.
  Its vault keeps the first `100` Materials safe from disaster losses.
  Exhausted workers' accidents can still damage it, never below `30%` HP.
* **Material Extractor**: Continuously produces Materials; scales with assigned workers, power, and Lowlands bonus.
* **Power Plant**: Supplies Energy to the grid; boosted in North Ridge and by power research.
* **Fortified Warehouse**: Adds `+150` Material storage capacity and protects `50%` of stored Materials during disasters.
* **Engineering Hub**: Speeds up construction and repairs by `+35%` per hub plus worker bonuses.
  **All research happens here** and needs at least one robot at work.
* **Modular Defense**: Its **dome** (radius `300`, `+20%` in the Perimeter) cuts damage and injuries for everything under it, and softens the stability hit when it covers a target sector — **except against floods**.
  `4` places, `80%` protection.
  The dome works whenever the defense is built, standing and not broken down; it needs no crew.
  Each dome cuts up to `35%`; overlapping domes add up, to at most `80%` with up to 3 and `90%` with 4 or more.
* **Detection Station**: Enables early warning radar/telemetry research to forecast disasters and risk zones.
* **Charging Bay**: `4` places, `60%` protection.
  `3` charging plugs for robots, `20%` faster than the Main Shelter's; adds `1` spare battery to the city's supply and recharges empty ones.
  Speeds up stability regen.
* **Repair Facility**: Damaged and broken-down robots are repaired here (`3` stations at full HP), and their wear is reset.
  Runs on its own: no staff.
* **Drone Landing Area**: Cargo drones land every `8–14` h with what the city needs most.
  Stores up to 3 crates; idle robots carry them to the Main Shelter.
  Can be destroyed.
  Only one.
* **Sewer System**: One working sewer cuts flood damage and robot injury risk in its zone by `75%`, two or more by `90%`.
  Starting land is one zone, each claimed region another.
  Materials loss and the shared water effect use mean protection across flooded zones, counting each once.
* **Robot Factory**: Builds a robot every `16` h of work for `80` Materials each, while the city has a free place.
  One per zone: the starting land and each claimed region.
* **Truck Depot**: Builds up to `2` solar trucks that take damaged robots in its zone to a Repair Facility (see §15).
  `100` HP, no shelter places.
  One per zone, like the Robot Factory.
