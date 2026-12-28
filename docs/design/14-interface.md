# 14. Interface: Info Panels, Pause, Saves

* **Header info panels:** clicking the wave/phase, Materials, Energy, Operatives or Stability block opens a panel with one shared layout:
  * a headline number with its trend across waves, and up to three status chips;
  * one "what to do now" line, most urgent first, with a button when there is a direct action (take cover, regroup);
  * tabs: **Overview** (grouped cards with stacked bars, meters, a stability gauge, the wave timeline, warning levels), a filterable **list** (people, producers, energy sources and consumers, past waves), and **How it works** (short rule cards).
* **Event report:** headline numbers on top, then Summary, Damage, People and History tabs; history is filterable by disaster type.
* **Pause:** whenever the main menu, an info panel or a report is open, the game clock, events, bots and all animations stop.
  `Esc` opens the menu or closes the open panel.
* **Sounds** are short, soft tones made in code (Web Audio), of two kinds that can play over each other:
  * **The player's actions**, by group: **Select** (a plot, building, area, offered region or robot), **Build**, **Repair**, **Robot order**, **Cancel** (an order or a building taken back, or an order switched off), **Take cover** and a calmer version when it is lifted,
    **Milestone** (research started, land claimed, regroup) and **Not possible**.
    The sound follows the result: an action the game rejects, a switched-off action button or an order lost in a lightning storm plays **Not possible**.
    One click plays one sound; a crew order counts as taken if at least one robot took it.
    A new action sound cuts the previous one short, so fast clicks don't pile up.
    Bot allies, menus, tabs, zoom and the Dev tab are silent.
  * **The phases of the wave:** a short warning when the alert starts, a calm siren of two alternating tones (about 3 s, not repeated) when the event starts, a calm "all clear" when it ends, and a quiet cue for the new wave.
    A new phase sound stops the one before it.
    They keep playing while a panel or the report pauses the game.
    Starting, loading or importing a game plays none until its next change of phase.
  * **Setting:** the **Sound** section of the Graphics tab has a switch (on by default) and a volume slider (50% by default), which plays a sample when released.
    It is saved in the browser apart from the theme, so theme reset, import, export and **Save as game defaults** don't touch it.
* **Install:** the welcome and pause menus offer installation when supported.
  Chromium opens the browser's install prompt; Safari shows the home-screen or Dock steps.
  Both menus show the version from `package.json` below the title and keep Install and Resume (when available) in a fixed footer.
  Install disappears after installation, in standalone and fullscreen app launches, and in tabs where `getInstalledRelatedApps()` reports the game installed.
  Safari tabs cannot reliably detect installation and still offer the steps.
* **Saves:** 3 manual slots and an autosave (made at every new wave and whenever the menu opens) in browser storage.
  Games can be exported to and imported from JSON files: `{ "format": "horizon-shelter-save", "version": 5, "savedAt", "state" }`.
  Saves from before the robots (version < 5) or from other software are rejected with a message.
