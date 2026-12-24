"""Build the bundled Ooty map and practice routes from an OSM XML extract.

Run from the repository root with the source extract saved as map3.
"""

import json
import math
import xml.etree.ElementTree as E

import cairosvg
import networkx as nx
import pyproj
from PIL import Image

r = E.parse("map3").getroot()
p = pyproj.Transformer.from_crs(4326, 32643, always_xy=True)
cx, cy = p.transform(76.7030504, 11.4126769)


def xy(o):
    x, y = p.transform(float(o.get("lon")), float(o.get("lat")))
    return round(32 + (x - cx) / 100, 4), round(32 - (y - cy) / 100, 4)


def tags(o):
    return {t.get("k"): t.get("v") for t in o.findall("tag")}


pts = {o.get("id"): xy(o) for o in r.findall("node")}
g = nx.DiGraph()
svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="2400" viewBox="-8 -8 80 80"><rect x="-8" y="-8" width="80" height="80" fill="#eef0e5"/>'
]
paths = []
for w in r.findall("way"):
    a = tags(w)
    ids = [n.get("ref") for n in w.findall("nd")]
    h = a.get("highway")
    v = (
        a.get("natural")
        or a.get("landuse")
        or a.get("leisure")
        or ("building" if "building" in a else "")
    )
    s = "M" + " ".join("%g,%g" % pts[i] for i in ids)
    if h:
        level = (
            3
            if h in ("trunk", "primary", "trunk_link")
            else (
                2
                if h in ("secondary", "tertiary")
                else (
                    1
                    if h in ("residential", "unclassified", "living_street", "service")
                    else 0
                )
            )
        )
        if level and a.get("access") not in ("private", "no"):
            for i, j in zip(ids, ids[1:]):
                if not all(0 < k < 64 for k in pts[i] + pts[j]):
                    continue
                m = math.dist(pts[i], pts[j]) * 100
                if a.get("oneway") != "-1":
                    g.add_edge(i, j, m=m)
                if (
                    a.get("oneway") not in ["yes", "1"]
                    and a.get("junction") != "roundabout"
                ):
                    g.add_edge(j, i, m=m)
        for k in [0, 1]:
            paths.append(
                (
                    10 + level * 2 + k,
                    f'<path d="{s}" fill="none" stroke="{(["#c0c8b9","#b9bfb4","#b8af96","#c5a463"][level] if not k else ["#e2e6dc","white","#fffdef","#ffdd91"][level])}" stroke-width="{[.06,.13,.23,.3][level]+(.075 if not k else 0)}"/>',
                )
            )
    elif "railway" in a:
        paths.append(
            (
                9,
                f'<path d="{s}" fill="none" stroke="#858982" stroke-width=".1" stroke-dasharray=".3,.12"/>',
            )
        )
    elif "waterway" in a:
        paths.append(
            (5, f'<path d="{s}" fill="none" stroke="#98cbd9" stroke-width=".12"/>')
        )
    elif ids[0] == ids[-1] and v:
        color = {
            "wood": "#b1d2aa",
            "forest": "#b1d2aa",
            "park": "#c4dfad",
            "grass": "#c4dfad",
            "farmland": "#dae2b9",
            "scrub": "#c6dcbd",
            "water": "#96cbde",
            "residential": "#e4e3db",
            "commercial": "#e4dcd4",
            "building": "#d1cfc6",
            "golf_course": "#c2dcad",
        }.get(v, "#dee3ce")
        paths.append(
            (
                6 if v == "building" else 4 if v == "water" else 1,
                f'<path d="{s}" fill="{color}"/>',
            )
        )
svg.extend(t for _, t in sorted(paths))
svg += ["</svg>"]
cairosvg.svg2png(bytestring="".join(svg).encode(), write_to="geo.png")
Image.open("geo.png").convert("RGB").save("web/ooty.webp", quality=87)
labels = []
for n in r.findall("node"):
    d = tags(n)
    if d.get("place") in ["village", "town", "locality", "neighbourhood"] and d.get(
        "name"
    ):
        labels.append(
            [*xy(n), "Ooty" if d["place"] == "town" else d.get("name:en", d["name"])]
        )
print(labels)
routes = []


def nearest(x, y, nodes):
    return min(nodes, key=lambda i: math.dist((x, y), pts[i]))


cc = max(nx.strongly_connected_components(g), key=len)
for title, start, end in [
    ("Northwest", (28, 32), (11, 2)),
    ("East", (36, 30), (62, 21)),
    ("South", (32, 39), (36, 63)),
    ("West", (25, 35), (1, 35)),
    ("Southeast", (37, 36), (62, 56)),
]:
    a = nearest(*start, cc)
    b = nearest(*end, cc)
    edges = nx.shortest_path(g, a, b, weight="m")
    routes.append([title, [pts[i] for i in edges]])
    print(title, pts[a], pts[b], len(edges))
corners = [
    p.transform(cx + x * 100, cy - y * 100, direction="INVERSE")
    for y in [-32, 32]
    for x in [-32, 32]
]
json.dump(
    dict(corners=corners, labels=labels, routes=routes), open("backend/geo.json", "w")
)
