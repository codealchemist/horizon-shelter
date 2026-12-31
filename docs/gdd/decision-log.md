# Decision Log

| Date | Decision | By | Where |
| :---- | :---- | :---- | :---- |
| 2026-12-28 | Online co-op with other people is still a goal | Owner | §2, §12 |
| 2026-12-28 | The rendered summit video is still planned for the victory | Owner | §13, §17 |
| 2026-12-28 | The BMAD GDD replaces the earlier design doc | Owner | gdd.md |
| 2026-12-28 | Game type: strategy, resource management and wave survival (strategy and survival genre guides) | Owner | gdd.md, §1 |
| 2026-12-28 | Working mode: full draft at once, then ask only what is missing | Owner | — |
| 2026-12-28 | The GDD lives in `docs/gdd/`, one file per section; the old design doc is deleted (kept in git history) | Owner | gdd.md |
| 2026-12-28 | Game pillars: risk against speed, a living workforce, setbacks never game over, the climb to the horizon | Owner | §3 |
| 2026-12-28 | Target audience: short-session strategy players aged 13+, 30–60 minutes on a laptop or phone, with a tutorial in the first waves | Owner | §1 |
| 2026-12-28 | Project goal: a free web game: complete and winnable solo with the summit video, then online co-op, hosted on Netlify with offline play | Owner | §2 |
| 2026-12-28 | Online co-op: one shared city for 2–4 people, anyone gives any order, the Log shows who did what, bots fill empty seats, the host shares a link or code and keeps the save | Owner | §12 |
| 2026-12-28 | Difficulty: demanding but fair (first solo run clears waves 1–6 when taking cover on time; experienced players win in waves 21–26; co-op clearly easier) | Owner | §14 |
| 2026-12-28 | Victory video: 20–40 s, the game's robot and landscape, no text or voices, skippable, works offline | Owner | §13, §17 |
| 2026-12-28 | Performance: 60 FPS on a mid laptop at 1080p, High quality; 30 FPS on a mid phone, High quality off; first screen under 5 s, under 2 s installed | Owner | §18 |
| 2026-12-28 | Epic order: solo first (clean-up and video in parallel, late-game balance, polish and solo release), online co-op last | Owner | §19, epics.md |
| 2026-12-28 | Success metrics: `npm run check` on every PR, performance targets, offline play, saves load; bot runs win at least half of 32-wave games in waves 21–26 with no collapse by wave 12 | Owner | §20 |
| 2026-12-28 | Out of scope: the proposed list, except music: a soundtrack is in scope for the solo release | Owner | §17, §21 |
| 2026-12-28 | v0.1 draft written from the old design doc, the code after PR #106 and the BMAD current-state docs; open items tagged `[ASSUMPTION]` | GDD workflow | §22 |
| 2026-12-29 | Online games have no pause: menus, panels and reports don't stop the shared clock (from the game architecture, D3) | Owner | §12, §16, §22 |
| 2026-12-29 | If the host leaves an online game, another player becomes host and the game goes on (from the game architecture, D4) | Owner | §12 |
| 2026-12-28 | v1.0: all 10 open decisions answered by the owner; two small items left open (§22); implementation detail of the old doc (state snapshot JSON, dev camera slider ranges) left to code and `_bmad-output/` | GDD workflow | §22 |
| 2026-12-29 | Stories are written one epic at a time and reviewed together per epic, starting with Epic 2 (summit victory video) | Owner | §19, epics.md |
