"""One listener: the model, the embedding the GUI is making, the real-time engine, and the state the player reports.
The web layers (transport.py for the audio, live_api.py for the page) talk to this object and to nothing deeper."""
from pathlib import Path

import numpy as np
import torch

import studio.scapes_path  # noqa: F401  (before SCAPES)
from SCAPES.inference.FlowInference import FlowInference

from studio import config, devices
from studio.atlas_model import AtlasModel
from studio.live.engine import RealtimeEngine
from studio.live.live_feed import LiveFeed
from studio.live.paint import complexity_range
from studio.models import describe, read_model_txt
from studio.surrogate import apply_decoder, decoder_path


def _solvers():
    from SCAPES.auxiliar.ode_solvers import SOLVERS
    return SOLVERS


def _schedules():
    from SCAPES.auxiliar.ode_solvers import SCHEDULES
    return SCHEDULES


class Session:
    def __init__(self, model_dir, name=None, device=None, checkpoint="best", surrogate=False):
        model_dir = Path(model_dir)
        if not (model_dir / "atlas.npz").exists():
            raise FileNotFoundError(f"{model_dir / 'atlas.npz'} is missing: Live needs a model trained with GUI = True")
        # on a Hugging Face Space (ZeroGPU) the GPU exists only inside a @spaces.GPU call: the model stays on the CPU here and the GPU
        # switch makes Live generate inside such a call (studio/live/remote.py)
        want_gpu = device == "cuda"
        device = device or ("cuda" if torch.cuda.is_available() and not config.ON_HUGGING_FACE else "cpu")
        if config.ON_HUGGING_FACE:
            device = "cpu"
        self.path, self.name = model_dir, name or model_dir.name
        self.inference = FlowInference(model_dir, device=device, checkpoint=checkpoint)
        self.atlas = AtlasModel(self.inference.atlas)
        self.paint_range = self._paint_range(model_dir)     # (lo, hi): black and full colour of Paint, for this dataset
        self.feed = LiveFeed()
        self.sink = None                      # the connected player (transport.py), or None
        self.run, self.played, self.underruns = 0, 0, 0
        self.engine = RealtimeEngine(self.inference, self.feed.latest, self._emit, lambda: self.played, self._ended)
        if config.ON_HUGGING_FACE and want_gpu and devices.gpu_available():
            self._remote(True)
        # the decoder is set before the warm-up, so the stock codec is not loaded when the surrogate is used
        self.decoder_note = ""                # why the decoder asked for is not the one in use
        self._decoder(surrogate)
        self.engine.warmup()

    # `complexity_range: lo hi` of model.txt; for a model packed before it existed, computed from the atlas (same numbers)
    @staticmethod
    def _paint_range(model_dir):
        given = read_model_txt(model_dir).get("complexity_range", "").split()
        if len(given) == 2:
            return float(given[0]), float(given[1])
        return complexity_range(model_dir / "atlas.npz")

    def _decoder(self, surrogate):
        said = []
        def log(line):
            said.append(line)
            print(line)
        self.surrogate_on = apply_decoder(self.inference, self.path, surrogate, log=log) == "surrogate"
        self.decoder_note = said[-1] if surrogate and not self.surrogate_on and said else ""

    # HQ off / on: the engine stops, the decoder is set, the engine warms up again
    def set_surrogate(self, on):
        self.engine.stop(wait=True)
        self._decoder(on)
        self.engine.warmup()

    # GPU on / off: the engine stops, every model moves, the engine warms up again. On a failure it goes back, and raises.
    def set_device(self, device):
        if device == "cuda" and not devices.gpu_available():
            raise RuntimeError("no GPU is available on this computer")
        if config.ON_HUGGING_FACE:                 # ZeroGPU: nothing moves, the generator runs in a GPU call (or here, on the CPU)
            self.engine.stop(wait=True)
            self._remote(device == "cuda")
            return
        old = devices.kind(self.inference.device)
        if device == old:
            return
        self.engine.stop(wait=True)
        try:
            self._place(device)
        except Exception:
            self._place(old)
            raise
        devices.release(device)

    def _remote(self, on):
        self.engine.remote = (lambda: (str(self.path), self.surrogate_on)) if on else None

    def _place(self, device):
        devices.move(self.inference, device)
        self._decoder(self.surrogate_on)
        self.engine.warmup()

    # --- from the engine thread ---
    def _emit(self, samples):
        if self.sink is not None:
            self.sink.audio(samples)

    def _ended(self):
        if self.sink is not None:
            self.sink.ended()

    # Ends this session: the generator stops (with its fade-out) and the model can be freed
    def close(self):
        self.sink = None
        self.engine.stop(wait=True)

    # --- from the page ---
    def attach(self, sink):
        self.sink = sink

    def detach(self, sink):
        if self.sink is sink:
            self.sink = None
            self.engine.stop()

    # Play: returns (run id, None), or (None, why). The player counts its frames from 0 for each run id.
    def play(self):
        if self.engine.state != "idle":
            return None, "already running"
        self.run, self.played, self.underruns = self.run + 1, 0, 0
        ok, why = self.engine.start()
        return (self.run, None) if ok else (None, why)

    def stop(self):
        self.engine.stop()

    # Apply from the next step. The solver, the steps and the guidance mode can only be changed in dev mode (the others always)
    def set_params(self, nfe=None, cfg=None, solver=None, schedule=None, cfg_mode=None, past_s=None):
        from SCAPES.auxiliar.ode_solvers import SOLVERS, SCHEDULES, CFG_MODES
        if past_s is not None:
            self.engine.past_s = float(past_s) if past_s >= 0 else None      # negative: all of the memory
        if config.DEV_MODE:
            if solver in SOLVERS:
                self.engine.solver = solver
            if schedule in SCHEDULES:
                self.engine.schedule = schedule
            if cfg_mode in CFG_MODES:
                self.engine.cfg_mode = cfg_mode
        if nfe is not None:
            self.engine.nfe = int(min(max(nfe, config.NFE_RANGE[0]), config.NFE_RANGE[1]))
        if cfg is not None:
            self.engine.cfg = float(min(max(cfg, config.CFG_RANGE[0]), config.CFG_RANGE[1]))

    def acked(self, run, frames):
        if run == self.run:
            self.played = int(frames)

    def underrun(self, run):
        if run == self.run:
            self.underruns += 1
            self.engine.bump_lead()

    def info(self):
        g = self.inference.geom
        memory_s = (g.memory_units * self.engine.hop_s if g.mode == "atoms" else g.memory_frames * g.hop_length / g.sample_rate)
        shown = describe(self.path) or {}
        return {"model": self.name, "dataset": shown.get("dataset", self.name), "codec": shown.get("codec", "?"),
                "rate_label": f"{shown.get('rate', 0):g} Hz", "sample_rate": int(self.inference.sr), "channels": 2,
                "rate_hz": 1.0 / self.engine.hop_s, "memory_s": float(memory_s), "codec_mode": g.mode,
                "prebuffer_s": config.PREBUFFER_S, "nfe": self.engine.nfe, "cfg": self.engine.cfg,
                "nfe_range": list(config.NFE_RANGE), "cfg_range": list(config.CFG_RANGE), "cfg_step": config.CFG_STEP,
                "load_warn": config.LOAD_WARN, "late_hold_s": config.LATE_HOLD_S,
                "has_decoder": decoder_path(self.path) is not None, "surrogate": self.surrogate_on,
                "gpu": bool(self.engine.remote) or devices.kind(self.inference.device) == "cuda", "decoder_note": self.decoder_note,
                "past_max_s": float(self.inference.past_seconds_max()),
                "dev_mode": config.DEV_MODE, "solver": self.engine.solver, "schedule": self.engine.schedule,
                "options": {"solver": list(_solvers()), "schedule": list(_schedules())}}

    def status(self):
        return dict(self.engine.status(), underruns=self.underruns, run=self.run)
