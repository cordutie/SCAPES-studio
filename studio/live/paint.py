"""Paint: how complex the sound is at each point of the structure playground.
Complexity is a direction D in CLAP space (paint_features.npz, made by stuff/tools/make_paint_features.py). A point u of the disk has
the embedding v(u) = normalise(m + P (s u)); its score is D . v(u), the mean cosine to the "complex" phrases minus the mean cosine
to the "simple" ones. The scale is the same for the whole dataset: `complexity_range: lo hi` in the model's model.txt (written when
the model is packed for the studio, see stuff/tools/gui_models.py) is the 2nd and 98th percentile of the score of the dataset's
representative sounds, and the page paints lo as black and hi as full colour. Over the disk the score is nearly a plane, so the answer
is its three numbers [a, bx, by]: (score - lo) / (hi - lo) ~ a + bx ux + by uy."""
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
_g = np.linspace(-1, 1, 9)
GRID = np.array([(x, y) for x in _g for y in _g if x * x + y * y <= 1.0])       # points of the unit disk
DESIGN = np.c_[np.ones(len(GRID)), GRID]
PERCENTILES = (2, 98)


def load_direction():
    return np.load(HERE / "paint_features.npz")["D"]


# the range of the dataset: percentiles of the score of its representative sounds (the cluster means when an old atlas has none)
def complexity_range(atlas_npz, D=None):
    D = load_direction() if D is None else D
    z = np.load(atlas_npz, allow_pickle=True)
    vectors = z["reps_vec"] if "reps_vec" in z.files else z["mu"]
    lo, hi = np.percentile(vectors @ D, PERCENTILES)
    return float(lo), float(hi)


class Paint:
    def __init__(self):
        self.D = load_direction()                                  # [d]

    # [a, bx, by] for the mean m (d,) of the selection on `atlas` (an AtlasModel), scaled by the dataset range (lo, hi)
    def plane(self, atlas, m, lo, hi):
        V = np.stack([atlas.from_mean(m, u) for u in GRID])        # [n, d]
        coef, *_ = np.linalg.lstsq(DESIGN, (V @ self.D - lo) / (hi - lo), rcond=None)
        return [float(c) for c in coef]
