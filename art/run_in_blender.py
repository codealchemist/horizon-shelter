"""
Run a script from art/ in the sandboxed Blender (~/dev/blender-mcp-sandbox must be running).
art/lib_blender.py is put in front of the script, so scripts use its helpers directly. Prints Blender's output.

  python3 -I art/run_in_blender.py art/buildings.py [arg]

An optional arg is passed to the script as the variable ARG (buildings.py: one building type to build).
Then copy the exports into the game:  ~/dev/blender-mcp-sandbox/pull-glb public/models
(pull-glb never overwrites: move the files you are replacing out of public/models first).
"""
import json
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
script = Path(sys.argv[1]).read_text()
arg = sys.argv[2] if len(sys.argv) > 2 else None
code = f"ARG = {arg!r}\n" + (here / "lib_blender.py").read_text() + "\n" + script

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


send("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "art-runner", "version": "1"}})
send("notifications/initialized", notify=True)
r = send("tools/call", {"name": "execute_blender_code", "arguments": {"code": code}})
res = r.get("result", {})
text = "".join(c.get("text", "") for c in res.get("content", []))
try:
    body = json.loads(text)
    print(body.get("stdout", "").rstrip() or body)
    if body.get("status") != "ok":
        print(body, file=sys.stderr)
        sys.exit(1)
except json.JSONDecodeError:
    print(text or r)
    sys.exit(1 if res.get("isError") else 0)
p.stdin.close()
p.wait(timeout=10)
