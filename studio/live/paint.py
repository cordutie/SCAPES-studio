"""Paint: how much of each feature (brightness, texture, rhythm, complexity) the structure playground has at each point.
A feature is a direction D in CLAP space (paint_features.npz, made by stuff/tools/make_paint_features.py); a point u of the disk
has the embedding v(u) = normalise(m + P (s u)), and its score is D . v(u). Over the disk the score is almost a plane, so the
answer is its three numbers [a, bx, by] (score ~ a + bx ux + by uy), fitted on a grid. They depend only on the mean m of the
selection, so the page asks again only when the selection changes."""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
_g = np.linspace(-1, 1, 9)
GRID = np.array([(x, y) for x in _g for y in _g if x * x + y * y <= 1.0])       # points of the unit disk
DESIGN = np.c_[np.ones(len(GRID)), GRID]


class Paint:
    def __init__(self):
        z = np.load(HERE / "paint_features.npz")
        self.names = [str(n) for n in z["names"]]
        self.D = z["D"]                                            # [F, d]
        self.meta = json.loads((HERE / "paint_features.json").read_text())

    # what the page needs to draw: for each feature its label, the words of its two ends and its colour
    def info(self):
        return [{"name": n, **{k: self.meta[n][k] for k in ("label", "low", "high", "colour")}} for n in self.names]

    # {feature: [a, bx, by]} for the mean m (d,) of the selection, on the atlas `atlas` (an AtlasModel)
    def planes(self, atlas, m):
        V = np.stack([atlas.from_mean(m, u) for u in GRID])        # [n, d]
        coef, *_ = np.linalg.lstsq(DESIGN, V @ self.D.T, rcond=None)         # [3, F]
        return {n: [float(c) for c in coef[:, i]] for i, n in enumerate(self.names)}
