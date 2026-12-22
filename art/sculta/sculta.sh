#!/usr/bin/env bash
# Build 3D models with Sculta inside an isolated container (the alternative to the Blender scripts in art/).
#
#   art/sculta/sculta.sh build                                  build the image (pinned commit, see Dockerfile)
#   art/sculta/sculta.sh run [-v] MODEL.sculta [OUT...] [-- ARGS...]   evaluate a script, copy out only OUT files
#   art/sculta/sculta.sh compare NAME                           Blender vs Sculta captures + stats (see compare/)
#   art/sculta/sculta.sh spec [ARGS...]                         print the language reference
#
# lib.sculta (shared helpers) and the palette (palette.py, from art/lib_blender.py) go in front of every model.
# With no OUT, `run` only checks the script. It prints `OK name: tris, parts, closed, time` (the same shape as
# run_in_blender.py) and any problems; -v adds a line per part. Errors name the model's own line.
# A .glb OUT gets the model's parts sidecar (MODEL.parts.json, beside the script) copied next to it.
# OUT files: .glb .obj .stl (mesh), .png (preview render), .svg (blueprint). ARGS go to `sculta eval`
# (default: --scene). Example:
#   art/sculta/sculta.sh run art/sculta/models/cargo.sculta art/out/sculta/cargo.glb art/out/sculta/cargo.png
#
# Isolation: the container gets no network, no host folders, no capabilities and runs as nobody.
# The script goes in on stdin; each output is copied out of the stopped container into a temp folder,
# checked (regular file, size, file signature) and only then moved to the path given here.
set -euo pipefail

IMAGE="horizon-shelter/sculta:0.4.7"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MAX_BYTES=$((64 * 1024 * 1024))

die() { echo "sculta.sh: $*" >&2; exit 2; }

# docker flags shared by every run
SANDBOX=(--network none --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 2g --cpus 2
         --user 65534:65534)
# the Blender path's GLB validator (format, chunks, no links or outside files), reused for Sculta output
GLB_CHECKER="$HOME/dev/blender-mcp-sandbox"

case "${1:-}" in
  build)
    docker build -t "$IMAGE" "$HERE"
    ;;

  spec)
    shift
    docker run --rm "${SANDBOX[@]}" "$IMAGE" spec "$@"
    ;;

  run)
    shift
    verbose=""; script=""; outs=()
    while [ $# -gt 0 ] && [ "$1" != "--" ]; do  # -v may go anywhere before --
      if [ "$1" = "-v" ]; then verbose="-v"; elif [ -z "$script" ]; then script="$1"; else outs+=("$1"); fi; shift
    done
    [ -n "$script" ] || die "usage: run [-v] MODEL.sculta [OUT...] [-- ARGS...]"
    [ -f "$script" ] || die "no script at $script"
    [ "${1:-}" = "--" ] && shift
    extra=("$@"); [ ${#extra[@]} -gt 0 ] || extra=(--scene)

    args=(eval --json "${extra[@]}")
    inner=()
    for i in "${!outs[@]}"; do
      ext="${outs[$i]##*.}"; ext="$(echo "$ext" | tr '[:upper:]' '[:lower:]')"
      f="/work/out$i.$ext"; inner+=("$f")
      case "$ext" in
        glb|obj|stl|png) args+=(--out "$f") ;;
        svg) args+=(--draw "$f") ;;
        *) die "unsupported output type: ${outs[$i]} (use .glb .obj .stl .png .svg)" ;;
      esac
    done
    args+=(-)

    cid="$(docker create -i "${SANDBOX[@]}" "$IMAGE" "${args[@]}")"
    stage="$(mktemp -d)"
    trap 'docker rm -f "$cid" >/dev/null 2>&1 || true; rm -rf "$stage"' EXIT

    # lib.sculta, then the palette generated from art/lib_blender.py (palette.py), then the model
    python3 -I "$HERE/palette.py" > "$stage/palette.sculta" || die "could not generate the palette"
    lib_lines=$(wc -l < "$HERE/lib.sculta" | tr -d " ")
    pal_lines=$(wc -l < "$stage/palette.sculta" | tr -d " ")
    status=0; cat "$HERE/lib.sculta" "$stage/palette.sculta" "$script" | docker start -ai "$cid" > "$stage/report.json" || status=$?
    python3 -I "$HERE/report.py" "$script" "$lib_lines" "$pal_lines" $verbose < "$stage/report.json" || true
    [ $status -eq 0 ] || { echo "sculta.sh: sculta exited with $status; nothing copied" >&2; exit $status; }

    # A model goes with its parts sidecar (MODEL.parts.json beside the script). Staged and checked before anything is
    # written: a symlink is copied as a link (-RP), so it is refused instead of followed.
    side="${script%.sculta}.parts.json"; sidecar=""
    if [ -e "$side" ] || [ -L "$side" ]; then
      sidecar="$stage/sidecar.json"
      cp -RP "$side" "$sidecar"
      { [ -f "$sidecar" ] && [ ! -L "$sidecar" ]; } || die "${side##*/}: not a regular file"
      python3 -I -c 'import json, sys; sys.exit(not isinstance(json.load(open(sys.argv[1], encoding="utf-8")), dict))' \
        "$sidecar" 2>/dev/null || die "${side##*/}: not a JSON object"
    fi

    for i in "${!outs[@]}"; do
      src="${inner[$i]}"; dst="${outs[$i]}"; tmp="$stage/out$i"
      docker cp -q "$cid:$src" "$tmp" 2>/dev/null || die "sculta did not write ${dst##*/}"
      { [ -f "$tmp" ] && [ ! -L "$tmp" ]; } || die "${dst##*/}: not a regular file"
      size=$(wc -c < "$tmp" | tr -d " "); [ "$size" -gt 0 ] && [ "$size" -le $MAX_BYTES ] || die "${dst##*/}: bad size ($size bytes)"
      head4="$(head -c 4 "$tmp" | od -An -tx1 | tr -d ' \n')"
      case "${dst##*.}" in
        glb) python3 -I -c 'import sys; sys.path.insert(0, sys.argv[1]); from pull_glb import check_glb, Rejected
try: check_glb(open(sys.argv[2], "rb").read())
except Rejected as e: sys.exit(str(e))' "$GLB_CHECKER" "$tmp" || die "${dst##*/}: rejected by the GLB check" ;;
        png) [ "$head4" = "89504e47" ] || die "${dst##*/}: not a PNG file" ;;
        stl|obj) ;;  # text or binary meshes: size check only
        svg) [ "$(head -c 1 "$tmp")" = "<" ] || die "${dst##*/}: not an SVG file" ;;
      esac
      mkdir -p "$(dirname "$dst")"
      mv -f "$tmp" "$dst"
      echo "wrote $dst ($size bytes)"
      if [ -n "$sidecar" ] && [ "${dst##*.}" = glb ]; then
        [ "$(basename "$dst" .glb)" = "$(basename "$script" .sculta)" ] \
          || echo "sculta.sh: ${dst##*/} is not named like ${script##*/}; its sidecar names model $(basename "$script" .sculta)" >&2
        side_dst="${dst%.glb}.parts.json"
        [ ! -d "$side_dst" ] || die "${side_dst##*/}: is a folder"
        cp "$sidecar" "$tmp.parts"
        mv -f "$tmp.parts" "$side_dst"  # mv replaces a symlink there; cp would write to the file it points to
        echo "wrote $side_dst"
      fi
    done
    ;;

  compare)
    # Needs art/out/blender/NAME.glb (run_in_blender.py + pull-glb) and art/out/sculta/NAME.glb, and the
    # dev server (`npm run dev`, port 5178) to serve the viewer. Writes art/out/compare_NAME.png.
    name="${2:-}"; [ -n "$name" ] || die "usage: compare NAME"
    root="$(cd "$HERE/../.." && pwd)"
    for t in blender sculta; do [ -f "$root/art/out/$t/$name.glb" ] || die "missing art/out/$t/$name.glb"; done
    node "$HERE/compare/glbstats.mjs" "$root/art/out/blender/$name.glb" "$root/art/out/sculta/$name.glb"
    url="http://localhost:5178/art/sculta/compare/compare.html?m=$name"
    curl -sf -o /dev/null "$url" || die "the dev server isn't answering on port 5178 (npm run dev)"
    png="$root/art/out/compare_$name.png"
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --use-angle=swiftshader \
      --enable-unsafe-swiftshader --hide-scrollbars --window-size=1280,1440 --virtual-time-budget=15000 \
      --screenshot="$png" "$url" >/dev/null 2>&1
    echo "captures: $png"
    ;;

  *)
    sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
