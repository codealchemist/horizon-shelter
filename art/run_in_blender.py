"""
Run a model script from art/ in the sandboxed Blender (~/dev/blender-mcp-sandbox must be running).
art/lib_blender.py goes in front of the script, so scripts use its helpers directly. Read art/BLENDER_NOTES.md first.

  python3 -I art/run_in_blender.py [-v] [--check] SCRIPT [ARG] [--pull DIR]

  --check     build and check only; export nothing
  -v          add one line per part (triangles, size, materials)
  --pull DIR  copy this run's models and parts sidecars into DIR (see README "3D models: two tools")
  ARG         passed to the script as the variable ARG (buildings.py: one building type to build)

Prints one line per model (`OK name: triangles, parts, closed meshes, size, time`), then problems only.
An error names the script's own line (or lib_blender.py's), not the line in the combined code.
"""
import argparse
import json
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import save_parts  # noqa: E402
ap = argparse.ArgumentParser(usage="python3 -I art/run_in_blender.py [-v] [--check] SCRIPT [ARG] [--pull DIR]")
ap.add_argument("script", type=Path)
ap.add_argument("arg", nargs="?")
ap.add_argument("-v", dest="verbose", action="store_true")
ap.add_argument("--check", action="store_true")
ap.add_argument("--pull", type=Path)
opt = ap.parse_args()
script_path, pull = opt.script, opt.pull.resolve() if opt.pull and not opt.check else None

# Each file is compiled under its own name, so tracebacks and syntax errors name the right file and line.
code = (f"ARG, CHECK, VERBOSE = {opt.arg!r}, {opt.check!r}, {opt.verbose!r}\n"
        f"exec(compile({(here / 'lib_blender.py').read_text()!r}, 'lib_blender.py', 'exec'), globals())\n"
        f"exec(compile({script_path.read_text()!r}, {script_path.name!r}, 'exec'), globals())\n")

if pull:
    sys.path.insert(0, str(Path.home() / "dev/blender-mcp-sandbox"))
    try:
        from pull_glb import Rejected, check_glb
    except ImportError as exc:
        raise SystemExit(f"--pull: cannot load sandbox GLB checker: {exc}") from None
    code += 'print("exports " + json.dumps(EXPORTED))\n'


p = subprocess.Popen(["docker", "exec", "-i", "blender-mcp", "/opt/mcp/bin/blender-mcp"],
                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
n = 0


def send(method, params=None, notify=False):
    global n
    msg = {"jsonrpc": "2.0", "method": method, **({"params": params} if params is not None else {})}
    if not notify:
        n += 1
        msg["id"] = n
    p.stdin.write(json.dumps(msg) + "\n")
    p.stdin.flush()
    if notify:
        return None
    while True:
        line = p.stdout.readline()
        if not line:
            raise SystemExit("the Blender MCP server closed the connection (is the sandbox running?)")
        r = json.loads(line)
        if r.get("id") == n:
            return r


t0 = time.time()
send("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "art-runner", "version": "1"}})
send("notifications/initialized", notify=True)
r = send("tools/call", {"name": "execute_blender_code", "arguments": {"code": code}})
p.stdin.close()
p.wait(timeout=10)
res = r.get("result", {})
text = "".join(c.get("text", "") for c in res.get("content", []))
try:
    body = json.loads(text)
except json.JSONDecodeError:
    print(text or r)
    sys.exit(1 if res.get("isError") else 0)

out = (body.get("stdout") or "").rstrip()
if body.get("status") != "ok":
    if out:
        print(out)
    msg = body.get("message") or body.get("error") or str(body)
    lines = msg.strip().splitlines()
    mine = (script_path.name, "lib_blender.py")
    frames = [f for f in re.findall(r'File "([^"]+)", line (\d+)(?:, in (\S+))?', msg) if f[0] in mine]
    at = f"{frames[-1][0]}:{frames[-1][1]}" if frames else "?"
    print(f"ERR {at}: {lines[-1] if lines else msg}")
    if lines and lines[-1].startswith(("SyntaxError", "IndentationError")) and len(lines) > 2:
        print("    " + next(l.strip() for l in reversed(lines[:-1]) if l.strip().strip("^~")))
    for fn, ln, where_ in frames[:-1]:
        print(f"  via {fn}:{ln} in {where_ or '?'}")
    sys.exit(1)

if pull:
    out, _, manifest = out.rpartition("\n")
    if not manifest.startswith("exports "):
        raise SystemExit("--pull: missing export list")
    names = json.loads(manifest.removeprefix("exports "))
    if not isinstance(names, list) or not all(isinstance(n, str) and re.fullmatch(r"[a-z0-9_]{1,64}", n) for n in names):
        raise SystemExit("--pull: invalid export list")

out, sidecars = save_parts.split(out)  # the `parts` lines are the sidecars: saved with --pull, not printed
print(out or "OK (the script exported nothing)")
print(f"  {time.time() - t0:.1f} s")
if pull:
    if not names:
        raise SystemExit("--pull: nothing was exported")
    failures = []
    pull.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=pull) as tmp:
        for name in dict.fromkeys(names):
            src = Path(tmp) / f"{name}.glb"
            dst = pull / src.name
            remote = f"blender-mcp:/home/blender/work/export/{src.name}"
            try:
                subprocess.run(["docker", "cp", remote, str(src)], check=True)
                if src.is_symlink() or not src.is_file() or not 0 < src.stat().st_size <= 64 * 1024 * 1024:
                    raise Rejected("invalid file or size")
                check_glb(src.read_bytes())
                src.replace(dst)
            except subprocess.CalledProcessError:
                failures.append(f"--pull: could not copy {src.name}")
            except (Rejected, OSError) as exc:
                failures.append(f"--pull: {src.name}: {exc}")
            else:
                print(f"  pulled {dst}")
                if name in sidecars:
                    save_parts.save({name: sidecars[name]}, pull)
    if failures:
        raise SystemExit("\n".join(failures))
