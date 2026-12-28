# 12. Robots, Sheltering & Damage

Every robot is an individual on the map, not just a number.
(This section still says "people" and "injuries" in places: read robots and damage.)

## Workers

* Each person has at most one **job** (a building).
  Nothing is **built, repaired or operated** without workers physically on site: an unstaffed building shows a red `👷 0` badge and produces, protects, researches and consumes nothing.
* Workers walk to their job (`55` world units/s, about 10 s across the city) and take `1s` to get started.
* While a building is under construction or being repaired its crew cap rises to `4`; every extra crew member adds `+60%` speed.
  On completion, the crew drops back to the building's operating maximum.
* Damaged buildings work less efficiently (output × `40%–100%` by HP) and protect the people inside less.

## Places & Protection

* Every finished building has **places**: during a strike they shelter robots, and the number of places caps how many robots the factory may build.
* Places: Main Shelter `20` (at least the starting population), Modular Defense `4`, Charging Bay `4`, every other finished building `2`.
  Damage doesn't remove places.
* **Protection** is the share of a strike's injury risk a building takes off the people inside: Main Shelter `100%` (always), Modular Defense `80%`, Sewer `70%`, Charging Bay `60%`, Warehouse `50%`, any other building `30%`, all × the building's HP fraction.
* The map and the building card show two separate counts per finished building: **sheltered** (`sheltered/places`, `+n` on the way; the map badge is coloured by protection) and, only where robots work, **working** (`robots working/most workers`, blue map badge).
  A building's map badges stay inside the open area: on the bottom row of plots the stack moves up.
  A robot is never in both: a working robot takes no place and gets no protection from the building.
  A building under construction shows neither, only its crew.
  While a building that takes workers is under repair, the working limit rises with its crew cap.
  The HUD, building card and Population panel use the same shelter count: robots physically sheltered, robots heading to a shelter, and total places.
  Places for the whole city are also labelled against the robot population.

## Taking Cover

* **Shelter here** in the robot panel immediately parks a worker inside its workplace.
  **Shelter all here** fills only unreserved places.
  Robots keep their jobs, use no battery and receive normal shelter protection through Take cover and the all clear.
  **Back to work** for one robot, **All back to work** for the crew, and emergency repair orders give sheltered workers 3 seconds inside before they resume work or set out for repairs.
  Take cover pauses the countdown in threatened areas until the all clear.
  An explicit repair order given during Take cover overrides that pause.
  An emergency repair starts a fresh 3-second countdown and exposes the crew while working.
  Charging, spare batteries and maintenance are unavailable during workplace shelter.
  Allies pick other robots for repairs.
  The crew list’s × cancels one order at a time, with a half-second delay between clicks on the same robot.
  Cancelling workplace shelter starts the normal return countdown, during which × is unavailable.
* **Nobody takes cover on their own.**
  When a strike begins without an order, people keep doing what they were doing; during a strike the Take cover button pulses red.
* The order only applies to the **threatened areas**: the struck districts during a strike; before it, the risk districts once the sensors know them, otherwise every district (so ordering cover before the threat is known sends everyone to shelter).
  It covers the robots whose job (or, for idle ones, where they stand) is there.
  **Every other district keeps working normally**, and flights keep landing unless the airport's own district is covered.
  Robots left outside show whether their area is not threatened, they are on an emergency repair crew or they have no signal.
* Covered robots go to the building with guest room that is best for them: the walk is weighed against how much safer the place is (`600` units of walking ≈ going from no protection to full), and a building outside the threatened districts counts as fully safe.
  Getting inside takes `4s` at the door, so the order has to go out before the strike.
* Robots already sheltered stay inside when their building is damaged, and remain there until the player ends the order or the strike ends.
  If their building is **destroyed**, its occupants are thrown out and have a `50%` chance of injury.
* When the order ends (manually or with the strike), everyone automatically goes **back to work**.
* While under cover, the covered districts don't work: production, research and construction there stop.
  This is the core trade-off between speed and safety.

## Lost Signal

* During a **Lightning Storm**, each order to a robot standing in a district the storm hits (North Ridge, Center) has a `10%` chance not to arrive (`SIGNAL` in config).
  The robot loses signal: it keeps doing what it was doing and ignores new orders for `10` game seconds.
* Every order counts, from the player or a bot ally: job changes, Leave job, building repairs, sending a helper to a damaged robot, Shelter here, charging, spare batteries, Work until flat, Back to work, maintenance, the crew list’s ×, and Take cover and its end.
  What robots do on their own is not an order: charging at `20%`, carrying crates, going back to its job when a repair ends, going idle when a building is finished.
  A robot without signal is not sent on a rescue.
  Take cover and its end concern only robots that can act on them, so a damaged robot never misses them.
* A missed order is gone and has to be given again.
  **Take cover** is the exception, because it is a standing order for the whole city: a robot that missed it follows it once its signal is back.
  Until then it keeps to the last one it heard: one that missed the all clear stays sheltered, or keeps repairing.
* Jobs are given to robots with signal first.
  If the one picked loses signal, nobody goes until the order is given again; a repair that was paid for stays open, waiting for a crew.
* The on-screen messages and the Log say which robot lost signal.
  Where the message strip is hidden (the overview and phones), a notice names every robot without signal until it is back.
  It shows a red no-signal icon on the map and in the 3D overview while it lasts, and its panel counts down the seconds.
  No pop-up.

## Emergency Repairs

* Ordinary crews pause for later take-cover orders and resume when cover ends.
  Allies can queue ordinary repairs without pulling robots from shelter.
  Robots assigned by the player during an active order may leave cover for that repair and show this exception in their status.
  Other staff keep producing.

* During a strike, a damaged building in a struck district can get an **emergency repair** that costs 15% more Materials (round up once) and takes 10% longer during the strike.
  Repairs already underway keep their original cost and speed.
  The emergency crew ignores the take-cover order and works through the strike.
* Emergency crews are the most exposed people in the city: base risk `0.9` over a full impact, and injuries count as in the open.
* The building shows a red ⚠ badge on the map.
  When the strike ends, the repair carries on as a normal one.

## Injuries & Deaths

Each impact pulse, every person in an affected sector takes some damage, unless they are inside the Main Shelter.
The pulse's risk is:

`risk = base × pulse share × severity × heavy × √threat × sector factor × (1 − protection) × (1 − defense coverage)`

**Damage** (`0–100%`) adds up over the pulses: each adds `−ln(1 − risk) ÷ toughness`, where toughness is a random limit each robot gets when built and again after each repair (exponential, mean `1`).
This breaks robots as often as rolling the risk on every pulse would.
Below `100%` a robot works normally and keeps its damage after the strike, until it is repaired or sent for maintenance.
At `100%` it is injured (or destroyed, see below).
Breakdowns, and being hurt when a building falls, fill the bar at once.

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
