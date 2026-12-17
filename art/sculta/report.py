"""
Turn Sculta's JSON report (stdin) into a short summary, for sculta.sh.

  python3 -I report.py MODEL_PATH LIB_LINES [-v]

Prints one line on success, then only problems: parts that aren't closed or have bad edges, and warnings.
With -v, also one line per part (triangles and size). On failure, prints the error with its line number
moved back to the model file (sculta.sh puts lib.sculta's LIB_LINES lines in front of the model).
Exit code: 0 ok, 1 script error.
"""
import json
import re
import sys

model, lib_lines, verbose = sys.argv[1], int(sys.argv[2]), "-v" in sys.argv[3:]
raw = sys.stdin.read()
try:
    rep = json.loads(raw)
except json.JSONDecodeError:
    print(raw.strip() or "sculta printed nothing", file=sys.stderr)
    sys.exit(1)


def where(m: re.Match) -> str:
    n = int(m.group(1))
    return f"{model}:{n - lib_lines}" if n > lib_lines else f"lib.sculta:{n}"


if not rep.get("ok"):
    print("ERR " + re.sub(r"\bline (\d+)", where, str(rep.get("error", rep))), file=sys.stderr)
    sys.exit(1)

parts = rep.get("parts", {})
tris = sum(p.get("tris", 0) for p in parts.values())
closed = sum(1 for p in parts.values() if p.get("watertight"))
print(f"OK {len(parts)} parts, {tris:,} tris, {closed}/{len(parts)} closed, {rep.get('elapsed_ms', 0):.0f} ms"
      + (" (approximate booleans)" if rep.get("boolean_approximate") else ""))
for name, p in parts.items():
    bad = [f"{k}={p[k]}" for k in ("non_manifold_edges", "non_manifold_verts", "boundary_edges", "degenerate_faces", "nan_verts") if p.get(k)]
    bad += [] if p.get("watertight") else ["not closed"]
    bad += [] if p.get("consistent_winding", True) else ["inconsistent winding"]
    if bad:
        print(f"! {name}: " + ", ".join(bad))
    if verbose:
        size = "x".join(f"{v:.1f}" for v in p.get("size", []))
        print(f"  {name}: {p.get('tris', 0)} tris, {size}")
for w in rep.get("warnings", []):
    print("warn " + re.sub(r"\bline (\d+)", where, str(w)))
