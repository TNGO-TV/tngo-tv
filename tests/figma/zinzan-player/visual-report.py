"""Compare Group B captures from figma-check with TNGO_FILM_VISUAL_PROBES=1."""
import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image


EVIDENCE = Path("docs/figma/evidence/zinzan-player-group-b")
PROBES = EVIDENCE / "probes"
DEVICES = {390: "phone", 1440: "desktop", 1920: "tv"}
# Column in the native isolated marker export for each approved fractional origin.
MARKER_SAMPLES = {390: (1, 2), 1440: (0, 0), 1920: (3, 4)}
DISMISSAL = {390: (298, 456), 1440: (1264, 171), 1920: (1736, 179)}


def load(path):
    return json.loads(path.read_text())


def image(path):
    with Image.open(path) as png:
        return np.array(png.convert("RGB"))


def save(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n")


def region(box):
    x, y, w, h = box
    return np.s_[math.floor(y):math.ceil(y+h), math.floor(x):math.ceil(x+w)]


def film_comparison(directory, nodes, markers, width, original, raw_mask):
    """Repeat the handoff calculation, then isolate the approved dots from placeholder lettering."""
    expected = original.copy()
    film = next(n for n in nodes if n["name"] == "Media")
    for n in nodes:
        if n["parent"] == film["id"] and n["name"] in ("Size label", "Slot type"):
            expected[region(n["box"])] = [42, 46, 43]
    approved = image(PROBES / f"approved-{width}.png")
    boxes = [n["box"] for n in nodes if n["name"] == "Zin.Zan dot"]
    for box in boxes + [m["box"] for m in markers]:
        area = region(box)
        expected[area] = approved[area]
    panel = next((n for n in nodes if n["name"] == "Zin.Zan panel"), None)
    protected = np.zeros_like(raw_mask)
    if panel:
        protected[region(panel["box"])] = True
        expected[protected] = original[protected]
    neutral = image(directory / "neutral.png")
    contribution = np.any(image(directory / "black.png") != image(directory / "white.png"), axis=2)
    slot = np.zeros_like(raw_mask)
    slot[region(film["box"])] = True
    replace = slot & (contribution | np.any(expected != original, axis=2))
    result = raw_mask.copy()
    result[replace] = np.any(expected[replace] != neutral[replace], axis=1)
    handoff = int(result.sum())

    # Compare every pixel of the marker again, including the opaque center.
    # The transparent parts of the native marker see film fill instead of the
    # size label printed underneath the second dot in the approved phone page.
    atlas = image(PROBES / "marker-on-film-fill.png")
    for marker, sample in zip(markers, MARKER_SAMPLES[width], strict=True):
        area = region(marker["box"])
        h, w = result[area].shape
        native = atlas[2:2+h, 32*sample+2:32*sample+2+w]
        visible = ~protected[area]
        result[area][visible] = np.any(native != neutral[area], axis=2)[visible]
    return result, handoff


def check_markers(directory, markers):
    boxes = load(directory / "marker-boxes.json")
    approved = []
    for marker in markers:
        approved.extend([marker["box"], *[layer["box"] for layer in marker["layers"]]])
    grid = [[math.floor(v * 64 + 0.5) / 64 for v in box] for box in approved]
    assert boxes == grid and len(boxes) == 6, f"Marker geometry differs in {directory}"
    return boxes


def compare_dismissal(result, state, width, original, actual, detail):
    if state not in ("added", "cart-error"):
        return 0
    x, y = DISMISSAL[width]
    box = np.s_[y:y+46, x:x+56]
    # Both panels use the same solid background under the glyph. Only replace
    # the ink of the approved visible ×. Keep everything else in the comparison.
    glyph = np.any(detail[box] != [21, 24, 22], axis=2)
    assert int(glyph.sum()) == 42
    assert np.all(original[box][glyph] == [21, 24, 22])
    before = int(result.sum())
    result[box][glyph] = np.any(actual[box][glyph] != detail[box][glyph], axis=1)
    return before - int(result.sum())


class TextProbes:
    def __init__(self):
        self.mapping = load(PROBES / "glyph-map.json")
        self.atlas = {
            name: image(PROBES / f"native-text-{name}.png").astype(int)
            for name in ("normal", "blank", "black", "white")
        }
        with Image.open(PROBES / "native-text-coverage.png") as png:
            self.alpha = np.array(png.getchannel("A"))

    def compare(self, result, directory, nodes, original, actual):
        background = image(directory / "noInk.png")
        coverage = (image(directory / "inkWhite.png").astype(int)
                    - image(directory / "inkBlack.png").astype(int))
        replay = image(directory / "replayed.png")
        bound = set(load(directory / "bound-text.json"))
        records = []
        text_nodes = [n for n in nodes if n["id"] in self.mapping]
        for y, x in zip(*np.nonzero(result)):
            for node in text_nodes:
                left, top, width, height = node["box"]
                if not (left-1 <= x+0.5 <= left+width+1 and top-1 <= y+0.5 <= top+height+1):
                    continue
                index = int(self.mapping[node["id"]])
                ax = x-math.floor(left)+2
                ay = index*55+y-math.floor(top)+2
                if not (np.array_equal(self.atlas["normal"][ay, ax], original[y, x])
                        and np.array_equal(self.atlas["blank"][ay, ax], background[y, x])):
                    continue
                alpha = int(self.alpha[ay, ax])
                native_range = self.alpha[ay-1:ay+2, ax-1:ax+2]
                browser_range = coverage[y-1:y+2, x-1:x+2]
                native_delta = self.atlas["white"][ay, ax] - self.atlas["black"][ay, ax]
                browser_delta = coverage[y, x]
                # Require an edge in both glyphs, actual fractional coverage in
                # at least one renderer, and proof that only glyph ink changed.
                edge = (native_range.min() < native_range.max()
                        and browser_range.min() < browser_range.max()
                        and ((0 < alpha < 255 and native_delta.max() > 0)
                             or np.any((browser_delta > 0) & (browser_delta < 255))))
                replay_matches = (
                    node["id"] in bound and left <= x+0.5 < left+width
                    and top <= y+0.5 < top+height
                    and np.array_equal(replay[y, x], original[y, x])
                    and not np.array_equal(actual[y, x], replay[y, x])
                )
                if not (edge or replay_matches):
                    continue
                result[y, x] = False
                records.append(dict(node=node["id"], x=int(x), y=int(y),
                                    reason="letter edge" if edge else "bound copy",
                                    nativeAlpha=alpha, nativeInk=native_delta.tolist(),
                                    chromiumInk=browser_delta.tolist()))
                break
        return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    cases = {}
    for report in args.captures.rglob("report.json"):
        r = load(report)
        if (r.get("state") or "").startswith("zinzan."):
            key = (r["state"].split(".")[-1], r["frame"]["width"])
            assert key not in cases, f"Duplicate {key}"
            cases[key] = (report.parent, r)
    assert set(cases) == {(s, w) for s in load(EVIDENCE / "results.json") for w in DEVICES}
    marker_refs = {m["width"]: m["markers"] for m in load(EVIDENCE / "approved-markers.json")}
    text = TextProbes()
    rows, proof = [], []
    for (state, width), (directory, report) in sorted(cases.items()):
        assert not report["dimensionsDiffer"]
        layout = Path(f"app/figma-layouts/data/watch--films--_itemId--zinzan-{state}.json")
        nodes = load(layout)[DEVICES[width]]["nodes"]
        markers = marker_refs[width]
        boxes = check_markers(directory, markers)
        dot_ids = {n["id"] for n in nodes if n["name"] == "Zin.Zan dot"}
        marker_ids = dot_ids | {n["id"] for n in nodes if n["parent"] in dot_ids}
        assert all(d["node"] in marker_ids and d["reason"] == "geometry differs"
                   for d in report["differences"]), f"Unapproved geometry or typography in {directory}"
        original = image(directory / "expected.png")
        actual = image(directory / "actual.png")
        raw = image(directory / "diff.png")[:, :, 0] == 255
        assert raw.sum() == report["pixels"]
        result, handoff = film_comparison(directory, nodes, markers, width, original, raw)
        isolated = int(result.sum())
        detail = image(cases["detail", width][0] / "expected.png")
        dismissal = compare_dismissal(result, state, width, original, actual, detail)
        records = text.compare(result, directory, nodes, original, actual)
        proof.extend(dict(state=state, width=width, **r) for r in records)
        row = dict(state=state, width=width, frame=report["frame"]["node"], raw=int(raw.sum()),
                   handoffRule=handoff, markerBackdrop=handoff-isolated, dismissal=dismissal,
                   letterEdges=sum(r["reason"] == "letter edge" for r in records),
                   boundCopy=sum(r["reason"] == "bound copy" for r in records),
                   remaining=int(result.sum()), markerBoxes=boxes)
        rows.append(row)
        print(state, width, row["remaining"], flush=True)
        marked = np.full_like(original, 238)
        marked[result] = [200, 0, 0]
        Image.fromarray(np.hstack((original, actual, marked))).save(args.output / f"{state}-{width}.png")
    save(args.output / "comparison.json", rows)
    save(args.output / "letter-and-copy-probes.json", proof)
    if any(row["remaining"] for row in rows):
        raise SystemExit("Non-exempt differences remain")


if __name__ == "__main__":
    main()
