"""Paint: the complexity plane over the disk and the range of a dataset (studio/live/paint.py)."""
import numpy as np

from studio.live.paint import Paint, complexity_range


class FakeAtlas:
    P = np.random.default_rng(0).normal(size=(1024, 2)); s = 0.2
    def from_mean(self, m, u):
        x = m + self.P @ (self.s * np.asarray(u)); return x / np.linalg.norm(x)


def test_plane_is_three_numbers_on_the_dataset_scale():
    paint = Paint(); m = np.random.default_rng(1).normal(size=1024); m /= np.linalg.norm(m)
    lo, hi = -0.1, 0.3
    plane = paint.plane(FakeAtlas(), m, lo, hi)
    assert len(plane) == 3 and np.isfinite(plane).all()
    assert abs(plane[0] - ((paint.D @ m) - lo) / (hi - lo)) < 0.05          # the level at the centre is the score of the mean, scaled


def test_range_comes_from_the_representatives(tmp_path):
    D = np.zeros(4); D[0] = 1.0
    vec = np.zeros((100, 4)); vec[:, 0] = np.linspace(0, 1, 100)
    np.savez(tmp_path / "atlas.npz", reps_vec=vec, mu=np.zeros((2, 4)))
    lo, hi = complexity_range(tmp_path / "atlas.npz", D)
    assert abs(lo - 0.02) < 0.01 and abs(hi - 0.98) < 0.01
