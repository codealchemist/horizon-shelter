# 16. Self-running Buildings, Defects & Flood Defense

* **Self-running:** Power Plant, Modular Defense, Fortified Warehouse, Sewer System, Detection Station, Charging Bay, Drone Landing Area and Truck Depot work without staff once built.
  Extractors, Engineering Hubs, the Repair Facility, the Robot Factory and the Main Shelter's scavenging still need robots.
* **Defects:** the city gets `1–2` defects per period of `3–6` waves (the period and its count are random; times inside it are random).
  Each hits a random working Power Plant, Detection Station, Defense, Warehouse or Sewer: it stops working and loses `15%` HP. A normal repair (needs a crew on site) restores it; the crew resumes prior duties when done.
* **Defense domes vs floods:** domes don't stop water.
  Floods are countered only by Sewer Systems (`75%` with one, `90%` with two or more in the zone), early warning and the bunker vault.
* **Why this changed (first bot test runs):** before, defense crews ran for cover with everyone else, so defenses never worked during a strike, and stability drained by `10–20` per wave until the city collapsed around wave `5`.
  With self-running domes and sewers, 3-player bot games reached wave `8` with `0–1` collapses (2 before the airport change); 2-player bot games still collapsed `2–3` times in waves `6–8`.
