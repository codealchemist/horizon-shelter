# 15. Time, Robots: Batteries, Wear, Cargo Drones & the Factory

The city's workers are **robots** (walking utility bots).
They never rest, never leave and are not born: new ones come from the Robot Factory.

## Clock

* One in-game hour lasts `30` game seconds, so a `600s` wave is about `20` hours.
  The game starts on Day 1 at `06:00`; the header shows the day and time.

## Batteries

Each robot has a **battery** (`0–100%`).

* **Capacity:** `24` h of work (1.5× what a person used to last awake)
* **Drain:** `1`/h working, `0.5`/h walking, `0.25`/h standing idle, `0` inside a building (sheltering, under repair, plugged in) (per hour of capacity)
* **Low:** Below `20%` a robot works at `70%` and walks to the nearest charging station with a free plug.
  If every plug is busy it keeps working and tries again.
* **Charging:** Charging stations: the Main Shelter (`4` plugs) and each working Charging Bay (`3` plugs).
  A plugged-in robot charges from empty to full in `3` h at the Main Shelter or `2.5` h at a Charging Bay, which charges at a `20%` higher rate (slower when power is short), then goes back to its job.
  A robot with no job, or one the player sent to charge, waits by the station once full.
* **Work until flat:** The player can tell a robot (or a building's whole crew) to keep working below `20%` until its battery runs out, to finish a repair or gather materials before an event.
  It is cleared once the robot is recharged.
  While heading to a plug or charging, even automatically, the robot offers **Cancel charging** and hides **Work until flat**.
  Cancelling below `20%` enables **Work until flat** until the player selects **Charge at 20%** or the robot recharges.
* **Flat:** At `0%` it stops on the spot, off its job's site, and does nothing until another robot brings a spare.
  A robot carrying a spare that runs flat uses it.
* **Spares:** Every robot panel offers **Use spare battery** when a charged spare is free.
  Mobile robots swap at the nearest available station.
  Damaged or flat robots receive help; a damaged one only when the player orders it.
  The Main Shelter holds `3`; each Charging Bay adds `1` when built (lost if it is destroyed).
  The panel shows pending swap orders.
  Helpers carry old batteries back to the source before charging starts.
  If a returning helper is destroyed, the station recovers the battery with its remaining charge.
  Recharge takes `6` h times the missing fraction (slower when power is short).
* **Rescue:** For each flat robot the city sends one helper: an idle robot first, else the nearest worker with at least `30%` battery that is not an emergency crew and not under a take-cover order.
  It fetches a spare and carries it over; take-cover orders pause rescues in the threatened areas.

## Wear & Breakdowns

| Parameter | Value |
| :---- | :---- |
| Wear | Hours of work since the robot's last repair at a Repair Facility |
| Safe | No breakdowns for the first `72` h (about 3 days) |
| Breakdown chance | Past that, `1%` + `0.4%` per extra hour, per hour of work |
| Breakdown | The robot is damaged: it stops working and lies where it broke down until another robot carries it to a Repair Facility. A breakdown never destroys a robot: only disasters do. |

## Repair Facility

* Damaged robots can't work or walk: each stays where it was damaged, and moves only when another robot carries it.
  A Repair Facility has `3` stations at full HP, fewer when damaged.
* **Pickup:** the header shows how many robots need pickup.
  It opens a list in the Build tab, with the time each has left; tapping a robot opens its area at the default zoom and rings the robot.
  **Send closest** and **Send closest idle** show the helper, its distance and the job it leaves.
  There is one button when the closest robot is idle; the idle one is off when none is.
  Sending is off, with the reason, while no Repair Facility works.
  Helpers follow the same rules as battery rescues (`30%` battery and signal; not swapping a battery, charging, in maintenance, on a repair crew or sheltering at work).
  Lifting and setting down take `2s` each.
* The helper takes the robot to the nearest working facility with a free station, else to the nearest one's queue, and goes back to work.
  If no facility works any more, or the helper is damaged, destroyed or runs flat, the robot is set down there and needs pickup again.
* **Queue:** robots beyond the stations wait outside in order of arrival and move in as stations free up.
  The building card lists them, and the player can take one out.
  Those, and every robot at a facility that stops working, need pickup again.
* **Take-cover orders:** damaged robots stay exposed outside; one damaged inside a shelter keeps its place while the order lasts.
  A helper in a threatened area, or whose next stop is in one, takes cover with the robot it carries (each takes a place) and goes on afterwards.
* The facility runs on its own (no technicians, like the power buildings) while it is built, powered and not broken.
  A robot is repaired in `30s` (slower when the facility is damaged: `×50–100%` by HP) and its **wear goes back to 0**.
  Its damage goes down evenly from `100%` to `0%` meanwhile.
* **Damaged robots come first:** a damaged robot takes a station held by a robot in maintenance, which waits for the next free one, and maintenance never passes the queue.
  When the facility loses HP (fewer stations), damaged robots beyond its stations go to the front of the queue.
* **Maintenance:** the player can send a working robot for maintenance (robot panel, or "Send for maintenance" for every worn robot in the Robots panel, as many as there are free stations; the Robots panel offers it only while a station is free).
  A robot in maintenance is never picked to bring a spare battery.
  It finishes a battery swap first, then goes as soon as a station is free (it keeps working meanwhile), and is serviced in `20s`: damage and wear go down to 0 and it returns to its job.
  The order is dropped if no Repair Facility stands.
  Bot allies send one worn robot (`WEAR.botServiceAt` × `72` h ≈ `65` h) at a time, outside strikes and cover orders.
* A robot damaged by a disaster and left unrepaired rolls once after `150s` with a `35%` chance of a fatal short circuit.
  This clock runs in the queue too, and pauses while the robot is carried.
  After `360s` any unrepaired robot patches itself up where it lies, with a `10s` restart (it shakes itself upright, its beacon flashing, and a ring fills on the map): the damage is fixed and its wear drops to at most `36` h.
* Robot details, pickup and the repair queue show two fixed rows for destruction risk and self-repair.
  The risk timer shows a pause icon while carried.
  After survival or wear damage the row shows no risk.
  Both rows disappear during restart or station repair.

## Drone Landing Area & Cargo Drones

* **Schedule:** First drone `2–4` h after the pad is built, then every `8–14` h, without a limit
* **Conditions:** Lands while the built pad has room, no disaster is active and its area is not under a take-cover order.
  A full pad pauses the schedule until a robot clears a crate.
* **Unloading:** Held flights restart the 12 s approach when clear.
  A crate reaches the pad after 8 s.
  A strike before then forces immediate departure and logs the lost crate.
  Departing drones avoid struck areas or exit a struck pad area directly.
* **Cargo:** At touchdown the drone carries the supply the city needs most at that moment: **charged batteries** (every recharging spare is charged at once) when no spare is charged or a robot is flat with spares recharging;
  else **Materials** (`90`, `+10` per wave, up to the storage cap) when below `40%` of the cap; else **repair parts** (`80` HP shared out to the most damaged buildings) when a building is below `70%`; else batteries if any are recharging; else Materials.
  Stock changes only on delivery to the Main Shelter.
* **Robot trips:** Idle robots automatically carry one crate at a time from the pad to the Main Shelter.
  Materials respect the storage cap, batteries become spares, and repair parts go to the most damaged buildings.
  A carried crate is lost if its robot is injured, runs flat or has to take cover; crates left on a destroyed pad are lost.
* **Visuals:** The cargo drone lands on the pad; crates stack there (up to 3) and appear on carrying robots in both views.

## Robot Factory

* One per city, `1` technician.
  While staffed it builds one robot every `16` h of work (slower when power is short), paying `80` Materials when it starts each one.
* It never builds past the city's **places**: a new robot needs a free one.
  New robots appear at the factory.

## Truck Depot

* A second, automatic way to do the pickup: manual pickup stays for robots no truck is on its way to.
* **Trucks:** the depot builds them on its own, one at a time, up to `2`: `50` Materials each, paid when it starts, and `8` h at full power (slower when power is short, like the Robot Factory).
* **Signals:** the depot receives the signal of every damaged robot in its zone (the starting land, or its region).
  The nearest free truck goes to the one waiting longest, lifts it and takes it where a helper would: the nearest working Repair Facility with a free station, else the nearest one's queue.
  Then it drives back to its lane.
  If no facility works any more, the robot is set down there.
* **Speed:** `110` world units/s, twice a robot's.
  Lifting and setting down take `2s` each, as for helpers.
* **Strikes:** trucks never drive into an area a disaster is hitting: they wait at its edge and go on afterwards.
  One caught inside drives out by the shortest way first; one parked at its depot stays there.
  Robots signalling from a struck area are answered once the strike ends.
* Trucks are never damaged and use no battery: solar panels cover the cab, the hood and the bed's sides.
  If their depot is lost they finish the trip and wait; the next depot in the zone takes them over (they count toward its `2`).
* The building panel shows the trucks built, the next one's progress (or why it waits), how many robots wait for a truck, and what each truck is doing.
  The map badge shows the trucks built.
* Bots build one per zone with at least `4` buildings, once a Repair Facility stands and there is power to spare.

## Robot Controls

* Robot status in both panels and building lists distinguishes travel to a job from work on site.
  Repair crews (including emergency crews) and builders have specific labels while still counting as moving or working.
* **Select a robot** from a building's robot list or the Robots panel (map taps pick buildings only).
  A ring marks it on the map (dashed around the building when it is inside).
  Closing the robot panel goes back to the building it was picked from.
* The **robot panel** shows what it is doing and where, its battery (hours left), its **Damage** (a red bar with its percentage, which rises pulse by pulse in a strike and goes down in a Repair Facility), its wear (hours of work), its job (a link), and its orders:
  **Send to charge** / **Cancel charging** (or **Back to work** while it waits at a station), **Work until flat** / **Charge at 20%**, **Send for maintenance** / **Cancel maintenance** and **Leave job**.
* The **building card**: name, area and plot; an HP bar; chips for HP, power and its state (under construction, repairing, broken down, low output), where changing numbers keep room for their longest value so no chip jumps to another row; its description;
  a facts box (robots sheltered and protection, robots working, charging plugs in use, repair stations, spare batteries and recharging, defense coverage with how much damage the domes cut at that spot and how many overlap there, deliveries, robot production,
  take-cover status during an order), label left and value right, with long values under their label at full width; a **Work crew** card (**Cuadrilla de trabajo**) with the idle count on the right and − / count / + together below.
  During construction or repairs, including emergency repairs, it becomes **Construction crew** (**Cuadrilla de construcción**) or **Repair crew** (**Cuadrilla de reparación**) and shows robots on site and speed per extra robot.
  The no-robots warning stays inside the card.
  Finished self-running buildings show a plain note instead until repairs start.
  Below the card, show **every robot tied to it** (crew, robots inside: sheltering, under repair, charging, and robots waiting at a charging station), one row each with its status, battery and badges (job, worn, working until flat, maintenance), tap a row to open that robot.
  Each assigned robot also has a **Leave job** button on its row.
  Under the list, orders for the crew: **Send all to charge**, **All work until flat** / **All charge at 20%**, and **All back to work** for robots waiting at a station; then a **Repair** card for finished, damaged buildings with no repair underway.
  The title and Materials cost sit above one row of crew buttons (1–4).
  During a strike the card shows Emergency repair and the extra cost and time.
  Once work starts, change crew with − / + above.
* A separate red **Demolish** button (except on the Main Shelter) opens a confirmation with the building name, live Materials refund, a warning if robots are inside and a reminder that demolition is permanent.
  Cancel takes the original button’s place to catch double taps.
  Only the second red button demolishes.
  Escape (after closing any open dialog first), leaving the panel or selection, destruction and starting or loading a game dismiss the confirmation.
* Map markers: a robot without signal shows crossed-out signal bars, a damaged robot shows a warning cog, and a flat one an empty battery.
  A helper carrying a spare shows a plain charging battery.
  On both the map and the 3D overview, a low battery appears in orange below 20%.
  A plugged-in robot shows a charging battery on a dark disc instead, at any charge level.
  A green ring fills as the robot charges.
  Robots sharing a station show their discs side by side.
  In 3D a flat robot slumps where it stopped and its beacon goes dark; a damaged one tips over, and a carried one lies on top of its helper or on the truck's bed.
