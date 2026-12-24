"""Live on ZeroGPU (a Hugging Face Space). There the GPU exists only inside a GPU call, and that call runs in a worker process. So the
whole generation loop runs inside one long GPU call (`_live`, a generator): it loads the model on the GPU, generates unit after unit and
yields the audio, and the engine thread of the page (here, `run_remote`) hands each chunk to the player as usual.

The page cannot call into the worker while it runs, so what the loop needs to know (the embedding, the knobs, how much audio the player
has played, and the stop) is written to a small file every 20 ms, atomically, and the loop reads it before each step (the same way Score
reports its progress, but the other way). The call ends when the page stops, or when the time of the call (config.LIVE_GPU_SECONDS) is
over: the sound then ends and the page says so. Anywhere else (a computer with its own GPU) none of this is used."""
import json
import os
import tempfile
import threading
import time
from pathlib import Path

import numpy as np
import torch

from studio import config
from studio.gpu import on_gpu

CONTROL_EVERY_S = 0.02
_WORK = {"key": None, "inference": None, "engine": None}       # the model kept loaded in the worker


def _write(path, state):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(state, f)
    os.replace(tmp, path)


def _read(path):
    for _ in range(10):
        try:
            with open(path) as f:
                return json.load(f)
        except (OSError, ValueError):
            time.sleep(0.002)
    return None


def _load(path, surrogate):
    key = (path, bool(surrogate))
    if _WORK["key"] != key:
        _WORK.update(key=None, inference=None, engine=None)
        import studio.scapes_path  # noqa: F401  (before SCAPES)
        from SCAPES.inference.FlowInference import FlowInference
        from studio.live.engine import RealtimeEngine
        from studio.surrogate import apply_decoder
        inference = FlowInference(path, device="cuda", checkpoint="best")
        apply_decoder(inference, Path(path), surrogate, log=print)
        inference.model.eval()
        inference.local_encoder.eval()
        engine = RealtimeEngine(inference, lambda: None, lambda s: None, lambda: 0)
        _WORK.update(key=key, inference=inference, engine=engine)
    return _WORK["inference"], _WORK["engine"]


# The generation loop. It runs in the GPU call: yields {"samples": float32 [ch, n], "ms": step time, "phase": ms by phase}.
@torch.no_grad()
def _live(path, surrogate, control_file):
    inference, engine = _load(path, surrogate)
    timeline, stream = [], engine._new_stream(seed=int(time.time()) % 100000)
    produced, emb = 0, None
    yield {"ready": True}
    while True:
        c = _read(control_file)
        if c is None or c["stop"]:
            break
        if (produced - c["played"]) / inference.sr >= c["lead"] or (emb is None and c["emb"] is None):
            time.sleep(0.004)
            continue
        if c["emb"] is not None:
            emb = torch.from_numpy(np.asarray(c["emb"], dtype=np.float32)).to(inference.device)[None]
        config.DEV_MODE = c["dev"]
        engine.solver, engine.schedule, engine.cfg_mode, engine.past_s = c["solver"], c["schedule"], c["cfg_mode"], c["past_s"]
        t0 = time.perf_counter()
        samples = engine._step(timeline, stream, emb, c["nfe"], c["cfg"])
        ms = 1000 * (time.perf_counter() - t0)
        produced += samples.shape[-1]
        yield {"samples": samples, "ms": ms, "phase": dict(engine.phase_ms)}
    yield {"samples": stream.finish().float().cpu().numpy(), "ms": None, "phase": {}}


_live_gpu = on_gpu(_live, config.LIVE_GPU_SECONDS)


# Called in the engine thread of the page (instead of its own loop): feeds the control file and passes the audio on.
def run_remote(engine, path, surrogate):
    fd, control = tempfile.mkstemp(prefix="scapes_live_", suffix=".json")
    os.close(fd)
    last = {"emb": None}

    def state():
        vec = engine.get_embedding()
        if vec is not None:                       # the page cleared its dots: the last embedding stays
            last["emb"] = [float(x) for x in vec]
        return {"emb": last["emb"], "nfe": engine.nfe, "cfg": engine.cfg, "solver": engine.solver, "schedule": engine.schedule,
                "cfg_mode": engine.cfg_mode, "past_s": engine.past_s, "lead": engine.lead_target_s,
                "played": int(engine.get_played_frames()), "stop": engine._stop.is_set(), "dev": config.DEV_MODE}

    _write(control, state())
    done = threading.Event()

    def feed():
        while not done.wait(CONTROL_EVERY_S):
            _write(control, state())

    writer = threading.Thread(target=feed, name="scapes-live-control", daemon=True)
    writer.start()
    try:
        for msg in _live_gpu(path, surrogate, control):
            samples = msg.get("samples")
            if samples is None:
                continue
            engine._send(samples)
            if msg["ms"] is not None:
                engine.step_ms = msg["ms"] if engine.steps == 0 else 0.9 * engine.step_ms + 0.1 * msg["ms"]
                engine._worst = max(engine._worst, msg["ms"] / 1000 / engine.hop_s)
                engine.steps += 1
                if msg["phase"]:
                    engine.phase_ms = msg["phase"]
    finally:
        done.set()
        writer.join()
        try:
            os.remove(control)
        except OSError:
            pass
