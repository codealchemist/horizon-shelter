"""
Run a model script from art/ in the sandboxed Blender (~/dev/blender-mcp-sandbox must be running).
art/lib_blender.py goes in front of the script, so scripts use its helpers directly. Read art/BLENDER_NOTES.md first.

  python3 -I art/run_in_blender.py [-v] [--check] SCRIPT [ARG] [--pull DIR]

  --check     build and check only; export nothing
  -v          add one line per part (triangles, size, materials)
  --pull DIR  copy the exported models out of the container (checked by pull-glb) into DIR. Under art/out a model
              is replaced; anywhere else (public/models) an existing file is left alone: move it away first.
  ARG         passed to the script as the variable ARG (buildings.py: one building type to build)

Prints one line per model (`OK name: triangles, parts, closed meshes, size, time`), then problems only.
An error names the script's own line (or lib_blender.py's), not the line in the combined code.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

here = Path(__file__).resolve().parent
args = sys.argv[1:]
verbose = "-v" in args
check = "--check" in args
pull = None
if "--pull" in args:
    i = args.index("--pull")
    if i + 1 >= len(args):
        raise SystemExit("--pull needs a folder")
    pull = Path(args[i + 1]).resolve()
    del args[i:i + 2]
args = [a for a in args if a not in ("-v", "--check")]
if not args:
    raise SystemExit(__doc__)
script_path = Path(args[0])
arg = args[1] if len(args) > 1 else None

lib = (here / "lib_blender.py").read_text()
head = f"ARG = {arg!r}\nCHECK = {check!r}\nVERBOSE = {verbose!r}\n"
prefix = head + lib + "\n"
LIB0, SCRIPT0 = head.count("\n") + 1, prefix.count("\n") + 1  # first line of each in the combined code
code = prefix + script_path.read_text()


def where(n):
    n = int(n)
    if n >= SCRIPT0:
        return f"{script_path.name}:{n - SCRIPT0 + 1}"
    if n >= LIB0:
        return f"lib_blender.py:{n - LIB0 + 1}"
    return f"line {n}"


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

# drop Blender's glTF exporter log; keep what the script printed
out = "\n".join(l for l in (body.get("stdout") or "").splitlines()
                if l.strip() and not re.match(r"\d\d:\d\d:\d\d \| (INFO|WARNING): ", l)).rstrip()
if body.get("status") != "ok":
    if out:
        print(out)
    msg = body.get("message") or body.get("error") or str(body)
    lines = msg.strip().splitlines()
    frames = re.findall(r'File "<string>", line (\d+)(?:, in (\S+))?', msg)
    last = lines[-1] if lines else msg
    at = where(frames[-1][0]) if frames else "?"
    print(f"ERR {at}: {last}")
    if "SyntaxError" in last or "IndentationError" in last:  # show the offending code line
        code_line = next((l.strip() for l in lines[::-1][1:4] if l.strip() and set(l.strip()) != {"^"}), "")
        print(f"    {code_line}")
    for ln, fn in frames[:-1]:
        print(f"  via {where(ln)} in {fn or '?'}")
    sys.exit(1)

print(out or "OK (the script exported nothing)")
print(f"  {time.time() - t0:.1f} s")
if pull and not check:
    names = re.findall(r"^OK (\S+?):", out, re.M)
    if not names:
        raise SystemExit("--pull: nothing was exported")
    pull.mkdir(parents=True, exist_ok=True)
    replace = (here / "out").resolve() in [pull, *pull.parents]
    with tempfile.TemporaryDirectory() as tmp:
        r = subprocess.run([str(Path.home() / "dev/blender-mcp-sandbox/pull-glb"), tmp], capture_output=True, text=True)
        for name in names:
            src, dst = Path(tmp) / f"{name}.glb", pull / f"{name}.glb"
            if not src.exists():
                print(f"! {name}.glb did not pass pull-glb's checks:")
                print("\n".join(l for l in (r.stdout + r.stderr).splitlines() if name in l) or r.stdout[-400:])
            elif dst.exists() and not replace:
                print(f"! {dst} exists: left alone (move it away first)")
            else:
                shutil.move(src, dst)
                print(f"  pulled {dst}")
