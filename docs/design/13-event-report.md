# 13. Event Report (After-Action Brief)

When an impact ends, the game pauses and shows a report for that event.
Debug-triggered events produce one too.
Past reports stay available in the **Reports** tab.

* **Header:** wave, event(s), a response grade `A–F` and a score out of 100.
* **Score:** `55%` people protected (`1 − (killed + 0.4 × injured) / population`) + `30%` structural damage blocked + `15%` stability shielded − `4%` per destroyed building (max `−20%`).
  Grades: `A ≥ 80`, `B ≥ 65`, `C ≥ 50`, `D ≥ 35`.
* **People at the strike:** in shelters / in buildings / outside the strike / heading to cover / in the open, plus injured, killed and recovered; the warning lead time and how long before the strike cover was ordered.
* **What absorbed the damage:** potential vs taken HP, broken down by defenses, early warning, reinforced foundations, engineering hubs and climate tech.
* **Resources:** materials lost/protected, stability lost/shielded.
* **Community prosperity:** an index (`5 × people + 4 × buildings + 8 × techs + 0.6 × income/min + 0.4 × stability`, income = what the current crews would produce at work, counting building damage, power and damaged or flat robots but not sheltering or battery swaps,
  since both snapshots fall around the strike when nobody works), compared before → after the event, with trend charts across events (prosperity line, casualty bars).
* **Lessons:** targeted tips, e.g. order cover earlier, build more shelter space, place defenses to cover key buildings, build a Repair Facility, research early warning, staff a warehouse.
* **Share:** a 1080×1350 PNG summary card, shared through the system share sheet where the browser supports sharing files, otherwise downloaded.
