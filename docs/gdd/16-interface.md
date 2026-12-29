# 16. Interface and Feedback

## Screen layout

- **Header (HUD):** wave and phase, day and time (one in-game hour is 30 game seconds; Day 1 starts at 06:00), Materials, Energy, robots, Stability, shelter places, robots needing pickup and unspent claims.
- **Play area:** the overview or the Map (§5), with the phase bar and the view bar.
- **Forecast and Goals card:** warning level, disaster, risk areas and shelter capacity, plus the victory goals (§13).
  Collapsed, it keeps the countdown (red after detection), the impact alert or the next-wave timer; desktop browsers remember the choice.
- **Side panel tabs:** Build (plot, building card, robot, pickup list, offered land), Research, Reports, Log, Graphics, and Dev in the dev build only.
- Short and narrow screens repeat the impact warning on the Map even with the drawer closed.

## Header info panels

Clicking the wave, Materials, Energy, robots or Stability block opens a panel with one shared layout:
- a headline number with its trend across waves, and up to three status chips;
- one "what to do now" line, most urgent first, with a button when there is a direct action (Take cover, Regroup);
- tabs: **Overview** (grouped cards with bars, meters, a Stability gauge, the wave timeline, warning levels), a filterable **list** (robots, producers, energy sources and consumers, past waves), and **How it works** (short rule cards that read their numbers from the game's settings).
- Each robot row shows battery hours and damage below two bars, keeps the Worn badge, and lets you select the robot or order and cancel charging or maintenance.

## Building card

- Name, area and plot; an HP bar; chips for HP, power and state (under construction, repairing, broken down, low output).
- A facts box: robots sheltered and protection, robots working, charging plugs in use, repair stations, spare batteries, dome coverage at that spot, deliveries, robot production, cover status.
- A **Work crew** card with − / count / +, which becomes **Construction crew** or **Repair crew** while building or repairing, with speed per extra robot.
- Every robot tied to the building, one row each with status, battery and badges; tap a row to open the robot.
- Crew orders (Send all to charge, All work until flat, All back to work), a **Repair** card (cost and crew of 1–4; Emergency repair during a strike), and **Demolish** with a confirmation.

## Map information layer

Free plots (dashed squares with +), construction progress rings, health bars, sheltered and working badges (coloured by protection), warnings, power lines, dome coverage and how much damage it cuts on each building, areas at risk, the selection and robot markers (§8).
With **Building badges** off, the counts at each building's bottom edge are hidden; red warnings stay.

## Event report (after-action brief)

When an impact ends, the game pauses and shows a report for that event; past reports stay in the Reports tab.
In online games the report opens without pausing (§12).

- **Header:** wave, event(s), a grade `A–F` and a score out of 100.
- **Score:** `55%` robots protected (`1 − (destroyed + 0.4 × damaged) ÷ robots`) + `30%` building damage blocked + `15%` Stability shielded − `4%` per destroyed building (max `−20%`).
  Grades: `A ≥ 80`, `B ≥ 65`, `C ≥ 50`, `D ≥ 35`, else `F`.
- **Robots at the strike:** in shelters, in buildings, outside the strike, heading to cover, in the open; damaged, destroyed and recovered; the warning lead time and how long before the strike cover was ordered.
- **What absorbed the damage:** potential against taken HP, split by domes, early warning, reinforced foundations, Engineering Hubs and climate tech.
- **Resources:** Materials lost and protected, Stability lost and shielded.
- **Community prosperity:** `5 × robots + 4 × buildings + 8 × techs + 0.6 × income/min + 0.4 × Stability`, before and after, with trend charts across events.
- **Lessons:** targeted tips (order cover earlier, build more shelter places, place domes over key buildings, build a Repair Facility, research early warning…).
- **Tabs:** Summary, Damage, Robots, History (filterable by disaster).
- **Share:** a 1080 × 1350 PNG card through the system share sheet where supported, otherwise downloaded.

## Messages and notices

- On-screen messages and the Log report events, bot actions and lost signals.
- Where the message strip is hidden (overview, phones), a notice names every robot without signal until it is back.
- No pop-ups during play except the event report and confirmations.

## Menus, install and saves

- **Welcome and pause menus:** new game (solo or co-op with bot allies), resume, saves, install, language; the version from `package.json` sits below the title.
- **Install:** offered when supported (the browser's prompt on Chromium, home-screen or Dock steps on Safari); hidden once installed.
- **Saves:** Browser storage holds three manual slots and one autosave.
  The game autosaves at the start of each alert so players can replay the event.
  Players can export and import saves as JSON files.
  Saves from before the robots or from other software are rejected with a message.
  Saving over a used slot and deleting a save ask first, inside the menu, naming the slot, the wave and the date of the save.
  During a game, loading, importing and starting a new game also ask first, because the game in progress closes.
  Saving into an empty slot asks nothing, and neither does loading, importing or starting a game from the welcome menu.
  Cancel has the focus, and Esc cancels the confirmation before it closes the menu.
- **Language:** English and Spanish, switchable from the menu.

## Text rules

- Every user-facing string exists in English and Spanish.
- Plain words: no jargon or abbreviations a player wouldn't know; singular forms for counts of 1.
- The workers are always called robots in the game's text.
- Colour meanings: green, yellow and red only for status; each resource has its own hue (Materials amber, Energy yellow, robots blue, Stability teal).
