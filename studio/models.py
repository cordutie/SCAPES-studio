"""The models a mode can play: the folders of models/ (gitignored; --models-dir or config.MODELS_DIR to move it; the Hugging Face
models repo has the same folders, see studio/hub.py).

A model folder is what training makes, cut down to what playing needs (the same shape as a folder of the Hugging Face
models repo):  <name>/checkpoints/inference.gin, best_*.pt (or last_*.pt), latent_stats.pt  and  <name>/atlas.npz.
tools/add_model.py makes one from a trained model. The manager loads one model at a time; switching builds the new one
first, so a model that fails to load leaves the old one playing.
What a loaded model is (its session) depends on the mode: each mode gives the manager a `session_factory(path, name, device, checkpoint)`."""
import gc
import re
import threading
from pathlib import Path

import torch

from studio import devices


NAME_PATTERN = re.compile(r"^(?P<dataset>.+?)_(?P<codec>music2latent|spectrostream)_(?P<size>[a-z]+)_(?P<rate>[0-9.]+)hz_(?P<memory>\d+)ms$")


# model.txt, written by the training next to the checkpoints:  key: value  per line (name, codec, conditioning_rate, memory_ms, size)
def read_model_txt(folder):
    path = Path(folder) / "model.txt"
    found = {}
    if path.exists():
        for line in path.read_text().splitlines():
            key, sep, value = line.partition(":")
            if sep and key.strip():
                found[key.strip()] = value.strip()
    return found


# What the menu shows about a folder, or None when it is not a model folder: the dataset it was trained on (the first level of the
# menu), its codec, conditioning rate and memory. model.txt comes first; without it the folder name and inference.gin are read.
def describe(folder):
    folder = Path(folder)
    gin = folder / "checkpoints" / "inference.gin"
    if not (gin.exists() and (folder / "atlas.npz").exists()):
        return None
    text = gin.read_text()
    codec = re.search(r'^codec\s*=\s*"([^"]+)"', text, re.M)
    rate = re.search(r"^conditioning_rate\s*=\s*([0-9.]+)", text, re.M)
    memory = re.search(r"^conditioning_memory_seconds\s*=\s*([0-9.]+)", text, re.M)
    txt, parsed = read_model_txt(folder), NAME_PATTERN.match(folder.name)
    try:
        rate_hz = float(txt["conditioning_rate"]) if "conditioning_rate" in txt else float(rate.group(1)) if rate else 0.0
    except ValueError:
        rate_hz = 0.0
    memory_ms = txt.get("memory_ms") or (str(round(float(memory.group(1)) * 1000)) if memory else parsed.group("memory") if parsed else "?")
    return {"name": folder.name, "dataset": txt.get("name") or (parsed.group("dataset") if parsed else folder.name),
            "codec": txt.get("codec") or (codec.group(1) if codec else "?"), "rate": rate_hz, "memory_ms": memory_ms,
            "size": txt.get("size") or (parsed.group("size") if parsed else "")}


class ModelManager:
    def __init__(self, models_dir, session_factory, device=None, checkpoint="best"):
        self.dir, self.device, self.checkpoint = Path(models_dir), device, checkpoint
        self.session_factory = session_factory
        self.session = None
        self.surrogate = False                 # the surro toggle: new sessions use the surrogate decoder when it is on
        self._lock = threading.Lock()

    # the toggle: stored for the next sessions, and applied to the current one (if there is one)
    def set_surrogate(self, on):
        self.surrogate = bool(on)
        if self.session is not None:
            self.session.set_surrogate(self.surrogate)

    # the GPU switch: the current session moves (it raises when it cannot), and the next ones start there
    def set_device(self, device):
        if self.session is not None:
            self.session.set_device(device)
        elif device == "cuda" and not devices.gpu_available():
            raise RuntimeError("no GPU is available on this computer")
        self.device = device

    # the models in the folder, by name; the current one is marked (and listed even when it came from another folder)
    def available(self):
        found = [d for d in (describe(p) for p in sorted(self.dir.iterdir()) if p.is_dir()) if d] if self.dir.is_dir() else []
        if self.session is not None and all(m["name"] != self.session.name for m in found):
            found.append(dict(describe(self.session.path), name=self.session.name))
        return [dict(m, current=self.session is not None and m["name"] == self.session.name) for m in found]

    # the model to start with: the one used last time if it is still there, else the first
    def default(self):
        names = [m["name"] for m in self.available()]
        last = self.dir / ".last"
        if last.exists() and last.read_text().strip() in names:
            return last.read_text().strip()
        return names[0] if names else None

    # Loads a model by name (a folder of models/) or by path, and makes it the current one. Raises when it cannot.
    def load(self, name_or_path):
        path = self.dir / name_or_path
        path = path if path.is_dir() else Path(name_or_path)
        if describe(path) is None:
            raise FileNotFoundError(f"{name_or_path}: not a model folder (needs checkpoints/inference.gin and atlas.npz)")
        with self._lock:
            if self.session is not None and self.session.path == path:
                return self.session
            extra = {"surrogate": True} if self.surrogate else {}      # factories without the argument keep working
            new = self.session_factory(path, name=path.name, device=self.device, checkpoint=self.checkpoint, **extra)
            old, self.session = self.session, new
            if old is not None:
                old.close()
            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            if self.dir.is_dir():
                (self.dir / ".last").write_text(path.name)
            return new
