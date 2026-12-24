"""Live through the remote loop (studio/live/remote.py), the one that runs inside a ZeroGPU call on a Space. Here the call is a plain
generator in this process (nothing is a Space), so this tests the plumbing: control file, audio chunks, pacing by the played frames,
stop. Needs a CUDA GPU and a model in models/; skipped otherwise."""
import glob
import time

import numpy as np
import pytest
import torch

import studio.scapes_path  # noqa: F401  (before SCAPES)
from studio.live.session import Session

MODELS = sorted(glob.glob("models/*music2latent*500ms"))
pytestmark = pytest.mark.skipif(not (torch.cuda.is_available() and MODELS), reason="needs a GPU and a model")


class Sink:
    def __init__(self):
        self.chunks, self.ended_flag = [], False

    def audio(self, samples):
        self.chunks.append(samples)

    def ended(self):
        self.ended_flag = True


def test_remote_loop_plays_paces_and_stops():
    s = Session(MODELS[0], surrogate=True, device="cpu")
    sink = Sink()
    s.attach(sink)
    s.engine.remote = lambda: (str(s.path), True)
    v = np.random.default_rng(0).standard_normal(1024).astype("float32")
    s.feed.publish(v / np.linalg.norm(v))
    run, why = s.play()
    assert run is not None, why
    t0 = time.time()
    while time.time() - t0 < 20 and sum(c.shape[-1] for c in sink.chunks) < 2 * s.inference.sr * 0.4:
        time.sleep(0.05)
    got = sum(c.shape[-1] for c in sink.chunks)
    assert got >= s.inference.sr * 0.4, "audio arrives"
    time.sleep(1.0)                                     # nothing was played: the loop must wait at the lead target, not run away
    ahead = (sum(c.shape[-1] for c in sink.chunks) - s.played) / s.inference.sr
    assert ahead < s.engine.lead_target_s + 1.0, ahead
    assert all(np.isfinite(c).all() for c in sink.chunks)
    s.stop()
    t0 = time.time()
    while s.engine.state != "idle" and time.time() - t0 < 10:
        time.sleep(0.05)
    assert s.engine.state == "idle" and sink.ended_flag and s.engine.error is None
    s.close()
