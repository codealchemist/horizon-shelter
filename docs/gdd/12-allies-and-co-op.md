# 12. Allies and Co-op

## Today: bot allies in the same browser

Co-op today means `1` to `3` **bot allies** playing the same city in the same browser (`2` to `4` players in total).
Each extra player is a bot that takes turns, one decision every `9 s ÷ bots` of game time, and **splits the work**:

| Bots | Split |
| :---- | :---- |
| 1 | Everything |
| 2 | Economy + people · defense + science |
| 3 | Economy · defense · people + science |

- **Economy:** extractors, power, the drone pad, Charging Bays (while there are fewer plugs than one per four robots), the Robot Factory, warehouses and their repairs.
- **Defense:** domes over unprotected buildings, sewers, all other repairs.
- **People:** staffing, helpers for damaged robots outside threatened areas, moving workers from scavenging or a full extractor to a site with no crew or an empty Engineering Hub while a tech is researched.
- **Science:** research, detection, engineering, the Repair Facility, Truck Depots.

Within its tasks a bot follows a priority order: repair the worst-damaged building (outside impact) → staff idle robots → research → build.
Its build order: extractors and power → drone pad → Charging Bay → Robot Factory → Repair Facility → defenses when shelter is short → warehouse → engineering → detection → defenses covering the most unprotected buildings → more extractors.

**What bots never do:** order Take cover, claim land, or build in the mountains; those are the player's calls.
Once the win is open, bots repair any damage to mountain buildings, however small.
Bots don't start buildings nobody can staff, skip acid plots, prefer ore plots for extractors and geothermal plots for power plants, and send one worn robot for maintenance at a time.
Bots appear on the map as numbered, team-coloured drones, and their actions appear in the Log.

**Solo autopilot:** a full-control bot used in balance runs; it also orders cover (when a revealed strike is `≤ 25 s` away or one hits), claims land, and from wave `12` climbs north and builds a dome on the mountain region once the win is open.
It plays every `9 s` without pause, so it is stronger than a human alone.

Co-op scaling (starting stock, speed, costs, threat) is in §6.

## Goal: online co-op with other people

Online co-op with other people is still a goal (owner, 2026-12-28).
- **One shared city:** `2` to `4` human players run the same city together, with the same co-op scaling as bot allies; empty seats can be filled by bots.
- **Shared authority:** every player can give every order; the event report and Log name who did what.
- **Join flow:** a host starts a game and shares a link or code; others join from the welcome menu.
- **No pause:** online games never pause; menus, panels, the event report and a phone turned upright don't stop the shared clock (owner, 2026-12-29).
- **Cover and claims:** any player can order Take cover or spend a claim; the HUD shows who did.
- **Leaving:** a player who leaves is replaced by a bot so the city keeps its work split.
- **Saves:** the host's browser keeps the save.
- **Host leaving:** if the host leaves, another player becomes host and the game goes on without a cut; the new host keeps saving (owner, 2026-12-29).

Architecture, networking and hosting choices belong in the game architecture document ([`docs/architecture/`](../architecture/architecture.md), §8), not here.
