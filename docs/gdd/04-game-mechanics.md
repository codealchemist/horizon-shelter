# 4. Game Mechanics

## Primary Mechanics

The player's verbs, what each costs, and where its rules live.
All numbers are game time unless stated; one in-game hour is 30 game seconds (a 600 s wave is about 20 hours).

| Verb | What the player does | Key numbers | Detail |
| :---- | :---- | :---- | :---- |
| **Build** | Pick a free plot and a building; robots walk there and build it | Cost 50–110 Materials, 16–26 s base build time, crew up to 4 | §7 |
| **Staff** | Set how many robots work in a building (− / +) | 0–2 workers in most staffed buildings, 1 in the factory | §7, §8 |
| **Repair** | Pay upfront and send a crew of 1–4 | 0.35 Materials per missing HP, 4 HP/s × works speed × crew factor | §7 |
| **Emergency repair** | Repair a struck building during a strike | +15% cost, +10% time, crew ignores cover at base risk 0.9 | §8 |
| **Take cover** | Order the threatened areas to shelter; end it with the all clear | 4 s to get inside; covered districts stop working | §8 |
| **Research** | Start one tech at a time in the Engineering Hub | 90–240 Materials, 70–140 s | §10 |
| **Claim land** | Spend a claim (one per wave survived) on an offered region | 16 plots per region, 3 regions offered | §11 |
| **Order a robot** | Charge, use a spare battery, work until flat, send for maintenance, leave job, shelter here | Orders can be lost in lightning storms (10%) | §8 |
| **Send pickup** | Send a helper to carry a damaged robot to a Repair Facility | Lift and set down 2 s each | §8 |
| **Regroup** | In recovery mode, spend the action for Stability | +15% Stability, 30 s cooldown | §9 |
| **Demolish** | Remove a building after a confirmation | Refund 30% of cost × HP fraction | §7 |

Everything a robot does on its own (charging at 20%, carrying crates, going back to work after a repair) is not an order.

**Works speed** (construction and repair) = base × co-op multiplier × Engineering (+35% per staffed hub, +10% per hub worker) × `eng_2` (+40%) × recovery mode (+50%) × crew factor `1 + 0.6 × (crew − 1)`.
No crew on site means no progress.

**Worker performance:** every production, power, research, construction, repair and factory effect uses the crew's summed performance: 100% per robot, 70% while its battery is low.
