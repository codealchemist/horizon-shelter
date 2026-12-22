"""
Save the parts sidecars (<model>.parts.json) that lib_blender.py's export() prints into a Blender report.

  python3 -I art/run_in_blender.py art/buildings.py --pull art/out/blender      # does this itself
  blender-job art/buildings.py --pull art/out | python3 -I art/save_parts.py art/out

Reads the report on stdin, prints it back without the `parts <model>: {json}` lines and writes each one as
DIR/<model>.parts.json, next to the .glb. The sidecar format is in README "Model parts sidecar".
"""
import json
import re
import sys
import tempfile
from pathlib import Path

LINE = re.compile(r"^parts ([a-z0-9_]{1,64}): (\{.*\})$")


def split(report):
    """(report without parts lines, {model: sidecar dict})."""
    keep, found = [], {}
    for line in report.splitlines():
        m = LINE.match(line.strip())
        if not m:
            keep.append(line)
            continue
        doc = json.loads(m.group(2))
        if doc.get("model") != m.group(1):
            raise SystemExit(f"! parts line for {m.group(1)} names model {doc.get('model')!r}")
        found[m.group(1)] = doc
    return "\n".join(keep), found


def save(found, dest):
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        for model, doc in found.items():
            out = dest / f"{model}.parts.json"
            staged = Path(tmp) / out.name
            staged.write_text(json.dumps(doc, indent=2) + "\n")
            staged.replace(out)
            print(f"  saved {out}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    dest = Path(sys.argv[1]).resolve()
    text, found = split(sys.stdin.read())
    print(text)
    save(found, dest)
