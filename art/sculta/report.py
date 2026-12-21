"""
Turn Sculta's JSON report (stdin) into a short summary, for sculta.sh.

  python3 -I report.py MODEL_PATH LIB_LINES PALETTE_LINES [-v]

Prints the same shape as art/run_in_blender.py, so the two paths read alike:
  OK name: 1,492 tris, 6 parts, 6/6 closed, 840 ms
  ! part: 4 open edges, 2 flat faces
With -v, also one line per part (`  part: 120 tris, 8.0x4.0x6.0 (w x h x d)`). Open = boundary or non-manifold edges;
flat = degenerate faces. On failure, prints the error with its line number moved back to the model file (sculta.sh
puts lib.sculta's LIB_LINES lines, then the generated palette's PALETTE_LINES lines, in front of the model).
Exit code: 0 ok, 1 script error.
"""
import json
import re
import sys
from pathlib import Path

model, lib_lines, pal_lines = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
verbose = "-v" in sys.argv[4:]
raw = sys.stdin.read()
try:
    rep = json.loads(raw)
except json.JSONDecodeError:
    print(raw.strip() or "sculta printed nothing", file=sys.stderr)
    sys.exit(1)


def where(m: re.Match) -> str:
    n = int(m.group(1))
    if n <= lib_lines:
        return f"lib.sculta:{n}"
    if n <= lib_lines + pal_lines:
        return f"palette.py output:{n - lib_lines}"
    return f"{model}:{n - lib_lines - pal_lines}"


if not rep.get("ok"):
    print("ERR " + re.sub(r"\bline (\d+)", where, str(rep.get("error", rep))), file=sys.stderr)
    sys.exit(1)


def problems(p: dict) -> list:
    open_e = p.get("boundary_edges", 0) + p.get("non_manifold_edges", 0)
    bad = [f"{open_e} open edges" if open_e else "",
           f"{p['degenerate_faces']} flat faces" if p.get("degenerate_faces") else "",
           f"{p['non_manifold_verts']} bad vertices" if p.get("non_manifold_verts") else "",
           f"{p['nan_verts']} NaN vertices" if p.get("nan_verts") else "",
           "" if p.get("consistent_winding", True) else "inconsistent winding"]
    bad = [b for b in bad if b]
    if not bad and not p.get("watertight"):
        bad = ["not closed"]
    return bad


parts = rep.get("parts", {})
tris = sum(p.get("tris", 0) for p in parts.values())
closed = sum(1 for p in parts.values() if p.get("watertight"))
print(f"OK {Path(model).stem}: {tris:,} tris, {len(parts)} parts, {closed}/{len(parts)} closed, "
      f"{rep.get('elapsed_ms', 0):.0f} ms" + (" (approximate booleans)" if rep.get("boolean_approximate") else ""))
for name, p in sorted(parts.items()):
    bad = problems(p)
    if bad:
        print(f"! {name}: " + ", ".join(bad))
    if verbose:
        s = p.get("size", [])
        size = f", {s[0]:.1f}x{s[2]:.1f}x{s[1]:.1f} (w x h x d)" if len(s) == 3 else ""  # Sculta is Z up
        print(f"  {name}: {p.get('tris', 0)} tris{size}")
for w in rep.get("warnings", []):
    print("warn " + re.sub(r"\bline (\d+)", where, str(w)))
