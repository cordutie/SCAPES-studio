"""Paint: the fields of the features over the disk (studio/live/paint.py)."""
import numpy as np

from studio.live.paint import Paint


class FakeAtlas:
    P = np.random.default_rng(0).normal(size=(16, 2)); s = 0.2
    def from_mean(self, m, u):
        x = m + self.P @ (self.s * np.asarray(u)); return x / np.linalg.norm(x)


def test_planes_are_three_numbers_per_feature():
    paint = Paint(); m = np.random.default_rng(1).normal(size=1024); m /= np.linalg.norm(m)
    class A(FakeAtlas): P = np.random.default_rng(0).normal(size=(1024, 2))
    planes = paint.planes(A(), m)
    assert list(planes) == ["brightness", "texture", "rhythm", "complexity"]
    assert all(len(v) == 3 and np.isfinite(v).all() for v in planes.values())


def test_info_has_what_the_page_draws():
    assert {"name", "label", "low", "high", "colour"} <= set(Paint().info()[0])
