"""Local GLB box intake. Never substitute bounds for a non-box surface."""
from itertools import product
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
from soma_reach import vec


def box_faces(triangles):
    """Prove that each side is two complementary triangles of a cuboid."""
    points = triangles.reshape(-1, 3)
    lo, hi = points.min(0), points.max(0)
    if (triangles.shape != (12, 3, 3) or not np.isfinite(points).all()
            or np.any(hi <= lo) or set(map(tuple, points)) != set(product(*zip(lo, hi)))):
        raise ValueError("Expected eight axis-aligned corners")
    for axis in range(3):
        for plane in (lo[axis], hi[axis]):
            faces = triangles[np.all(triangles[:, :, axis] == plane, axis=1)]
            if len(faces) != 2:
                raise ValueError("Missing or repeated box face")
            a, b = [set(map(tuple, f)) for f in faces]
            if len(a) != 3 or len(b) != 3 or len(a & b) != 2:
                raise ValueError("Degenerate box face")
            u, v = a & b
            if np.count_nonzero(np.array(u) != v) != 2:
                raise ValueError("Box triangles do not share a diagonal")
    return (hi+lo)/2, (hi-lo)/2


def baked_glb(path):
    raw = Path(path).read_bytes()
    if raw[:8] != b"glTF\x02\0\0\0" or raw[16:20] != b"JSON":
        raise ValueError("Expected GLB 2")
    end = 20+int.from_bytes(raw[12:16], "little")
    gltf = json.loads(raw[20:end])
    if raw[end+4:end+8] != b"BIN\0" or any(
            set(n) & {"translation", "rotation", "scale", "matrix", "skin"} for n in gltf["nodes"]):
        raise ValueError("Expected baked positions in ship coordinates")

    def read(index, kind):
        a = gltf["accessors"][index]
        view = gltf["bufferViews"][a["bufferView"]]
        dtype = {5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        width = 3 if kind == "VEC3" else 1
        if (a["type"] != kind or view["buffer"] or "sparse" in a
                or (dtype == "<f4") != (width == 3)):
            raise ValueError("Expected positions or indices")
        offset = view.get("byteOffset", 0)+a.get("byteOffset", 0)
        size = np.dtype(dtype).itemsize
        stride = view.get("byteStride", width*size)
        if (stride < width*size or stride % size or a.get("byteOffset", 0)
                + (a["count"]-1)*stride+width*size > view["byteLength"]):
            raise ValueError("Invalid accessor stride or length")
        return np.ndarray((a["count"],width), dtype, raw, end+8+offset, (stride,size)).ravel()

    return gltf, read


def ship_boxes(path):
    gltf, read = baked_glb(path)
    for node in gltf["nodes"]:
        if node["name"] not in ("Ship_FloorDeck", "Ship_Container", "Ship_Crate"):
            continue
        prim, = gltf["meshes"][node["mesh"]]["primitives"]
        vertices = read(prim["attributes"]["POSITION"], "VEC3").astype(float).reshape(-1, 3)
        indices = read(prim["indices"], "SCALAR").reshape(-1, 12, 3)
        if prim.get("mode", 4) != 4:
            raise ValueError("Expected triangle list")
        for name, group in zip(node["extras"]["boxes"], indices, strict=True):
            center, half = box_faces(vertices[group])
            yield name, center, half


def deck(path):
    if not path:
        return [("deck", [0, 0, -.1], [6, 4, .1]),
                ("barrier", [-2, 1.8, .75], [1, .6, .75])], [.4, .4, .35]
    sources = list(ship_boxes(path))
    (_, floor, half), = [row for row in sources if row[0] == "Floor_OpenDeck"]
    origin = [floor[0]-5, floor[1]+half[1], floor[2]]
    boxes = []
    for name, center, size in sources:
        if name == "Floor_OpenDeck" or name.startswith("Container_"):
            # Ship (x, y up, z) -> SOMA (x, -z, y up), metres.
            x, y, z = center-origin
            boxes.append((name, [x, -z, y], size[[0, 2, 1]]))
    crate = next(size for name, _, size in sources if name.startswith("Crate_"))
    return boxes, crate[[0, 2, 1]]


def station(path, detour=False):
    boxes, crate = deck(path)
    if detour:
        boxes.append(("freight", [2., -.25, crate[2]], crate))
    boxes.append(("table", [0, 0, .91], [.25, .56, .025]))
    for x, y in product((-.2, .2), (-.51, .51)):
        boxes.append((f"leg{len(boxes)}", [x, y, .4425], [.026, .026, .4425]))

    def build(xml, world):
        for name, pos, size in boxes:
            ET.SubElement(world, "geom", name=name, type="box", size=vec(size), pos=vec(pos))
        body = ET.SubElement(world, "body", name="cargo", pos="-.08 0 .98")
        ET.SubElement(body, "freejoint", name="cargo")
        ET.SubElement(body, "geom", name="cargo", type="box", size=".072 .11 .045", mass=".25")
    return build
