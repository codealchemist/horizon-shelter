"""Compare two GLBs: nodes (names, extras, transforms), materials, and per-mesh triangles as unordered sets of
corners (position, normal, COLOR_0), with winding kept. Material settings are printed, not compared: the game
keeps only base colour and vertex colours. Exits 1 on a node or geometry difference.

Use it after changing a model script or lib_blender.py: export the old and new versions (--pull to two folders),
then: python3 -I art/compare_glb.py OLD.glb NEW.glb"""
import json
import struct
import sys
from collections import Counter

COMP = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load(path):
    data = open(path, "rb").read()
    magic, _, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, path
    off, js, binc = 12, None, b""
    while off < len(data):
        ln, ty = struct.unpack_from("<II", data, off)
        chunk = data[off + 8:off + 8 + ln]
        if ty == 0x4E4F534A:
            js = json.loads(chunk)
        else:
            binc = chunk
        off += 8 + ln
    return js, binc


def accessor(js, binc, i):
    a = js["accessors"][i]
    bv = js["bufferViews"][a["bufferView"]]
    n, fmt = NCOMP[a["type"]], COMP[a["componentType"]]
    size = struct.calcsize("<" + fmt)
    stride = bv.get("byteStride", n * size)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = []
    for k in range(a["count"]):
        v = struct.unpack_from("<" + fmt * n, binc, base + k * stride)
        if a.get("normalized"):
            mx = {"B": 255, "H": 65535, "b": 127, "h": 32767}[fmt]
            v = tuple(x / mx for x in v)
        out.append(v)
    return out


def r(v, q):
    return tuple(round(x / q) * q + 0.0 for x in v)


def mesh_tris(js, binc, mi):
    tris = Counter()
    for prim in js["meshes"][mi]["primitives"]:
        at = prim["attributes"]
        pos = accessor(js, binc, at["POSITION"])
        nor = accessor(js, binc, at["NORMAL"]) if "NORMAL" in at else [()] * len(pos)
        col = accessor(js, binc, at["COLOR_0"]) if "COLOR_0" in at else [()] * len(pos)
        idx = [i[0] for i in accessor(js, binc, prim["indices"])] if "indices" in prim else list(range(len(pos)))
        mat = js["materials"][prim["material"]]["name"] if "material" in prim else None
        for t in range(0, len(idx), 3):
            c = [(r(pos[j], 1e-3), r(nor[j], 1e-2), r(col[j], 2e-3)) for j in idx[t:t + 3]]
            k = c.index(min(c))
            tris[(tuple(c[k:] + c[:k]), mat)] += 1
    return tris


def material_info(js, m):
    p = m.get("pbrMetallicRoughness", {})
    return dict(base=[round(x, 4) for x in p.get("baseColorFactor", [1, 1, 1, 1])],
                rough=p.get("roughnessFactor", 1), metal=p.get("metallicFactor", 1),
                doubleSided=m.get("doubleSided", False))


def nodes(js):
    out = {}
    for n in js["nodes"]:
        out[n.get("name")] = dict(extras=n.get("extras"), t=[round(x, 4) for x in n.get("translation", [0, 0, 0])],
                                  rot=[round(x, 4) for x in n.get("rotation", [0, 0, 0, 1])],
                                  mesh=n.get("mesh"),
                                  children=sorted(js["nodes"][c].get("name") for c in n.get("children", [])))
    return out


def main(a, b):
    (ja, ba), (jb, bb) = load(a), load(b)
    na, nb = nodes(ja), nodes(jb)
    problems = 0
    print(f"nodes: {len(na)} old, {len(nb)} new")
    for name in sorted(set(na) | set(nb), key=str):
        if name not in na or name not in nb:
            print(f"  node {name!r} only in {'new' if name in nb else 'old'}")
            problems += 1
            continue
        x, y = dict(na[name]), dict(nb[name])
        for d in (x, y):
            d.pop("mesh")
        if x != y:
            print(f"  node {name!r} differs:\n    old {x}\n    new {y}")
            problems += 1
    tri_mismatch = 0
    for name in sorted(set(na) & set(nb), key=str):
        if na[name]["mesh"] is None:
            continue
        ta, tb = mesh_tris(ja, ba, na[name]["mesh"]), mesh_tris(jb, bb, nb[name]["mesh"])
        # geometry (positions, normals, colours) ignoring material names; then with them
        ga, gb = Counter(), Counter()
        for (g, _), c in ta.items():
            ga[g] += c
        for (g, _), c in tb.items():
            gb[g] += c
        miss, extra = ga - gb, gb - ga
        if miss or extra:
            tri_mismatch += 1
            print(f"  mesh {name}: {sum(ga.values())} vs {sum(gb.values())} tris, "
                  f"{sum(miss.values())} old-only, {sum(extra.values())} new-only")
            for g in list(miss)[:2]:
                print("    old-only e.g.", g)
            for g in list(extra)[:2]:
                print("    new-only e.g.", g)
    print(f"meshes with geometry/colour differences: {tri_mismatch}")
    ma = {m["name"]: material_info(ja, m) for m in ja.get("materials", [])}
    mb = {m["name"]: material_info(jb, m) for m in jb.get("materials", [])}
    print("materials old:", json.dumps(ma))
    print("materials new:", json.dumps(mb))
    return problems + tri_mismatch


if __name__ == "__main__":
    sys.exit(1 if main(sys.argv[1], sys.argv[2]) else 0)
