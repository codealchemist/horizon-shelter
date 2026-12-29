# 8. Robots

The city's workers are **robots** (walking utility bots).
They never rest, never leave and are not born: new ones come from the Robot Factory.
Every robot is an individual on the map.

## Unit roster

| Unit | Speed | Battery | Can be damaged | Role |
| :---- | :---- | :---- | :---- | :---- |
| **Robot** | `55` units/s (about 10 s across the city) | 24 h of work | Yes, and destroyed | Every job; helper roles below |
| **Solar truck** | `110` units/s | None (solar) | Never | Carries damaged robots in its zone to a Repair Facility |
| **Cargo drone** | Scripted flight | None | Never (crates can be lost) | Delivers supplies to the Drone Landing Area |
| **Ally drone** | Scripted | None | Never | Shows where each bot ally acts (§12) |

**Helper roles** a robot can take: rescuer (brings a spare battery to a flat robot), pickup helper (carries a damaged robot), crate carrier (pad to Main Shelter), construction or repair crew, emergency crew.

## Jobs

- Each robot has at most one job (a building).
  Nothing is built or repaired without robots physically on site.
  A building that takes workers (§7) operates only with robots on site; unstaffed, it shows a red `👷 0` badge and produces, researches and consumes nothing.
  Self-running buildings (§7) work with no robots once built: an unstaffed warehouse still raises the Materials cap, and domes, sewers and power plants still work.
- Robots walk to their job and take `1 s` to get started.

## Places and protection

- Every finished building has **places**: during a strike they shelter robots, and the city's total places cap how many robots the factory may build.
- Places: Main Shelter `20`, Modular Defense `4`, Charging Bay `4`, Truck Depot `0`, every other finished building `2`.
  Damage doesn't remove places.
- **Protection** is the share of a strike's damage risk a building takes off the robots inside: Main Shelter `100%` (always), Modular Defense `80%`, Sewer `70%`, Charging Bay `60%`, Warehouse `50%`, any other `30%`, all × the building's HP fraction.
- A working robot takes no place and gets no protection from its building.

## Taking cover

- **Nobody takes cover on their own.**
  When a strike begins without an order, robots keep doing what they were doing, and the Take cover button pulses red.
- The order covers only the **threatened areas**: the struck districts during a strike; before it, the risk districts once the sensors know them; otherwise every district.
  Every other district keeps working.
- Covered robots go to the shelter that is best for them: walking `600` units is worth going from no protection to full, and a building outside the threatened districts counts as fully safe.
  Getting inside takes `4 s` at the door, so the order has to go out before the strike.
- Covered districts don't work: production, research and construction there stop.
  This is the core trade-off between speed and safety (§3).
- Robots stay inside a damaged shelter; if it is **destroyed**, its occupants are thrown out with a `50%` chance of damage.
- When the order ends (by the player or with the strike), everyone goes back to work.
- **Shelter here** parks one worker inside its workplace at once; **Shelter all here** fills the unreserved places.
  They keep their jobs and use no battery; **Back to work** gives them `3 s` before they resume.

## Emergency repairs

- During a strike, a damaged building in a struck district can get an **emergency repair**: `15%` more Materials (rounded up) and `10%` longer during the strike.
- The emergency crew ignores the cover order and works through the strike at base risk `0.9` (the most exposed robots in the city).
- The building shows a red ⚠ badge; when the strike ends the repair carries on as a normal one.

## Lost signal (lightning storms)

- Each order to a robot standing in a district a lightning storm hits has a `10%` chance not to arrive: the robot keeps doing what it was doing and ignores new orders for `10` game seconds.
- Every order counts, from the player or a bot ally; what robots do on their own does not.
- A missed order is gone, except Take cover, a standing order the robot follows once its signal is back.
- The robot shows a red no-signal icon in both views; messages and the Log name it.

## Damage and destruction

Each impact pulse, every robot in an affected sector outside the Main Shelter takes damage from:

`risk = base × pulse share × severity × heavy × √threat × sector factor × (1 − protection) × (1 − dome coverage)`

| Parameter | Value |
| :---- | :---- |
| Base risk over a full impact | `0.7` in the open, `0.9` on an emergency crew, `0.15` inside a building |
| Severity | Disaster HP damage ÷ `75` (meteors `1.25`, floods `1.08`, earthquakes `0.99`, heatwaves `0.36`) |
| Heavy events | Severity ≥ `1.05`: risk and death chance × `1.6` |
| Destroyed instead of damaged | `15%` × severity × heavy in the open; `5%` inside a building |
| Hit again while damaged | `50%` destroyed |

- Damage (`0–100%`) adds up over the pulses: each adds `−ln(1 − risk) ÷ toughness`, where toughness is a random limit each robot gets when built and after each repair (exponential, mean `1`).
- Below `100%` a robot works normally and keeps its damage until repaired; at `100%` it is damaged (stops, lies where it was) or destroyed.
- Destruction never takes the population below the guaranteed survivors.

## Batteries

- A full battery lasts `24` h of work.
  Drain per hour: `1` working, `0.5` walking, `0.25` idle, `0` inside a building.
- Below `20%` a robot works at `70%` and walks to the nearest charging station with a free plug; if all plugs are busy it keeps working and tries again.
- Charging stations: the Main Shelter (`4` plugs, empty to full in `3` h) and each Charging Bay (`3` plugs, `2.5` h); slower when power is short.
- **Work until flat:** the player can tell a robot or a whole crew to keep working below `20%`, to finish a repair or gather Materials before a strike.
- **Flat:** at `0%` a robot stops on the spot until another robot brings a spare.
- **Spares:** `3` in the Main Shelter, `+1` per Charging Bay (lost if the bay is destroyed); an empty one recharges in `6` h × the missing fraction.
  Any robot can be told to **Use spare battery**; swaps take `3 s`.
- **Rescue:** for each flat robot the city sends one helper (an idle robot first, else the nearest worker with at least `30%` battery that isn't on an emergency crew or under cover).

## Wear and breakdowns

- Wear is hours of work since the robot's last repair or maintenance.
- No breakdowns for the first `72` h; then `1%` + `0.4%` per extra hour, per hour of work.
- A breakdown damages the robot (it lies where it stopped until carried to repair); breakdowns never destroy a robot.
- In the mountains robots wear `×1.5` faster (§13).

## Pickup and the Repair Facility

- Damaged robots can't work or walk; they move only when carried.
- **Pickup:** the header counts robots needing pickup and opens a list; **Send closest** and **Send closest idle** show the helper, its distance and the job it leaves.
  Helpers need `30%` battery and signal; lifting and setting down take `2 s` each.
- The helper takes the robot to the nearest working Repair Facility with a free station, else to the nearest one's queue, then goes back to work.
- A Repair Facility has `3` stations at full HP and repairs a robot in `30 s` (`×50–100%` by HP): damage goes to `0` and **wear goes to 0**.
- **Queue:** robots beyond the stations wait in order of arrival; damaged robots always go before maintenance.
- **Maintenance:** the player can send a working robot (or every worn robot, up to the free stations) for a `20 s` service that resets damage and wear.
- **Risk while unrepaired:** a robot damaged by a disaster rolls once after `150 s` for a `35%` fatal short circuit (paused while carried).
  After `360 s` any unrepaired robot patches itself up where it lies with a `10 s` restart, leaving its wear at most `36` h.
- During a cover order, damaged robots outside stay exposed; a helper carrying one into a threatened area takes cover with it.

## Solar trucks

- A Truck Depot builds up to `2` trucks on its own, one at a time.
- The depot hears every damaged robot in its zone; the nearest free truck fetches the one waiting longest and takes it where a helper would.
  Manual pickup stays for robots no truck is coming for.
- Trucks never drive into an area a disaster is hitting; they wait at its edge.
- Trucks are never damaged and use no battery; if their depot is lost, the next depot in the zone takes them over.

## Cargo drones and crates

- First drone `2–4` h after the pad is built, then every `8–14` h, while the pad has room, no disaster is active and its area is not under cover.
- At touchdown the drone carries what the city needs most, in this order:
  **charged batteries** when no spare is charged or a robot is flat;
  **Materials** (`90`, `+10` per wave) below `40%` of the cap;
  **repair parts** (`80` HP shared among the most damaged buildings) when a building is below `70%`;
  batteries if any recharge; otherwise Materials.
- Crates stack on the pad (up to `3`); idle robots carry one at a time to the Main Shelter, where the stock changes.
- A crate is lost if its robot is damaged, runs flat or takes cover, or if the pad is destroyed; a strike before unloading forces the drone to leave.

## Robot panel and orders

- Select a robot from a building's robot list or the Robots panel; a ring marks it on the map.
- The robot panel shows what it is doing and where, its battery (hours left), damage bar, wear, job, and orders: **Send to charge** / **Cancel charging**, **Work until flat** / **Charge at 20%**, **Send for maintenance** / **Cancel maintenance**, **Leave job**.
- Map markers: crossed-out bars for no signal, a warning cog for damaged, an empty battery for flat, an orange battery below `20%`, a charging battery on a dark disc while plugged in.
