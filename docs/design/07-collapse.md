# 7. Shelter Collapse & Reconstruction Rules

When Stability reaches `0%` or all non-shelter structures are lost, **only the districts the current disaster is striking fall**:

* In a struck district, every building outside a working defense dome is lost.
  Domes save the buildings under them, except from floods, where each building survives only with the sewer flood-guard chance (local `75%` with one working sewer, `90%` with two or more).
* Other districts are untouched.
  The Main Shelter never falls.
* `25%` of each lost building's cost is salvaged as Materials.
  Stored Materials, unlocked techs and research in progress are kept.
* Robots outside a building's places (not sheltering) in a struck district survive with a `40%` chance; everyone else is safe.
* At most one collapse per strike.
  Outside a strike (stability lost to accidents and unrest) no buildings fall; the city only enters recovery mode.
* **Recovery mode:** construction and repairs `+50%` faster, stability regen ×2, survivors trickle back from the ruins.

1. **Guaranteed Survivor Core:** At least **1 survivor** in solo mode—or **1 per player** (`2` to `4`) in cooperative mode—remains safe inside the **Main Shelter**.
2. **Preserved Tech:** `unlockedTechs` are kept intact; players only need to rebuild or repair stations to benefit from them again.
3. **Recovery Flow:** The city enters `inRecoveryMode = true` with a baseline Material cushion (`>= 65`), allowing players to regroup (`+15%` Stability action), rebuild extractors and power, and steadily regain population up to capacity.
