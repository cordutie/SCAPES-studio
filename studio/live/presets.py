"""The presets of Live mode: a saved state of the semantic playground (which sources are placed, and where), kept per model in
config.PRESETS_DIR/<model>/<id>.json, newest first. A preset is only the dots: [x, y] on the plane for each cluster of the atlas, or null."""
import json
import re
import time
from pathlib import Path

ID = re.compile(r"^preset-[0-9]{8}-[0-9]{6}(-[0-9]+)?$")


class Presets:
    def __init__(self, folder):
        self.dir = Path(folder)

    def _folder(self, model):
        if not model or "/" in model or "\\" in model or model.startswith("."):
            raise ValueError(f"{model!r}: not a model name")
        return self.dir / model

    def _file(self, model, preset_id):
        if not ID.match(str(preset_id)):
            raise ValueError(f"{preset_id!r}: not a preset")
        return self._folder(model) / f"{preset_id}.json"

    # the presets of a model, newest first: id, name, created, dots, names (the names of the clusters when it was saved)
    def list(self, model):
        folder, out = self._folder(model), []
        for f in sorted(folder.glob("preset-*.json"), reverse=True) if folder.is_dir() else []:
            try:
                data = json.loads(f.read_text())
            except (OSError, ValueError):
                continue
            if ID.match(str(data.get("id", ""))) and isinstance(data.get("dots"), list):
                out.append(data)
        return out

    # dots: one [x, y] or None per cluster; names: the cluster names, to show what a preset holds. Returns the preset
    def save(self, model, dots, names, name=None):
        clean = [None if d is None else [float(min(max(d[0], -1.0), 1.0)), float(min(max(d[1], -1.0), 1.0))] for d in dots]
        if all(d is None for d in clean):
            raise ValueError("nothing to save: the playground has no sources")
        folder = self._folder(model)
        folder.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("preset-%Y%m%d-%H%M%S")
        preset_id, n = stamp, 1
        while (folder / f"{preset_id}.json").exists():
            n += 1
            preset_id = f"{stamp}-{n}"
        name = (str(name).strip()[:60] if name else "") or f"preset {len(list(folder.glob('preset-*.json'))) + 1}"
        preset = {"id": preset_id, "name": name, "created": time.strftime("%Y-%m-%d %H:%M:%S"), "model": model, "dots": clean,
                  "names": [str(n) for n in names]}
        (folder / f"{preset_id}.json").write_text(json.dumps(preset, indent=1, ensure_ascii=False))
        return preset

    def rename(self, model, preset_id, name):
        path = self._file(model, preset_id)
        data = json.loads(path.read_text())
        data["name"] = str(name).strip()[:60] or data["name"]
        path.write_text(json.dumps(data, indent=1, ensure_ascii=False))
        return data

    def delete(self, model, preset_id):
        self._file(model, preset_id).unlink(missing_ok=True)
