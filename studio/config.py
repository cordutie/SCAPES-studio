"""Every number you may want to change, in one place. The look of the pages is web/shared/theme.css and web/shared/theme.js."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
MODELS_DIR = ROOT / "models"
TAKES_DIR = Path(os.environ.get("SCAPES_STUDIO_TAKES", ROOT / "takes"))     # what Score mode generates: one wav and one json per take
PRESETS_DIR = Path(os.environ.get("SCAPES_STUDIO_PRESETS", ROOT / "presets"))   # what Live mode saves: the playground, one json per preset, a folder per model

# on Hugging Face a Space sets SPACE_ID (and runs in a container that must listen on 0.0.0.0, port 7860)
ON_HUGGING_FACE = bool(os.environ.get("SPACE_ID"))

# server
HOST = "0.0.0.0" if ON_HUGGING_FACE else "127.0.0.1"
PORT = int(os.environ.get("PORT", 7860))

# on ZeroGPU, how long one call that uses the GPU may take (a Score render of a long piece is the longest)
GPU_SECONDS = 600
LIVE_GPU_SECONDS = 120          # Live on ZeroGPU: the length of one GPU call (a run of the generator ends when it is over)

# the Hugging Face repository with the models (the same folders as models/); the app downloads from it on a Space, or with --fetch
MODELS_REPO = "cordutie/SCAPES-models"
GITHUB_URL = "https://github.com/cordutie/SCAPES-studio"

# the model folder (the one with checkpoints/ and atlas.npz); --model or this variable overrides it
MODEL_DIR = os.environ.get("SCAPES_STUDIO_MODEL", "")

# Generation. The pages use these fixed values (the best ones of the experiments: Euler, the "early" steps, NFE 4, CFG 3). Only with
# python app.py --dev-mode do the pages show the knobs and menus to change them, and the time of each phase of a step.
DEV_MODE = False                      # set by --dev-mode (studio/server.py)
SOLVER_DEFAULT, SCHEDULE_DEFAULT = "euler", "early"
NFE_DEFAULT, NFE_RANGE = 4, (1, 64)
CFG_DEFAULT, CFG_RANGE, CFG_STEP = 3.0, (0.0, 10.0), 0.1

# real time. Lead = audio generated but not yet played. The generator waits when the lead is at LEAD_TARGET_S; the
# browser starts playing when PREBUFFER_S of audio has arrived. Each time the browser runs dry (an underrun) the target
# grows by LEAD_BUMP_S, up to LEAD_MAX_S, so a slow machine settles on a buffer it can keep full.
PREBUFFER_S = 0.30
LEAD_TARGET_S = 0.40
LEAD_BUMP_S = 0.10
LEAD_MAX_S = 2.00
STATUS_PERIOD_S = 0.10

# the light of the Generation block: orange when a step takes more than LOAD_WARN of the audio it makes (its hop), red when the
# player ran dry (a frame was not there in time), which stays on for LATE_HOLD_S so that it can be seen; green otherwise
LOAD_WARN = 0.85
LATE_HOLD_S = 1.5

# the Live page shows at most this many cluster blocks (the palette in web/shared/theme.js holds 60)
MAX_CLUSTERS = 60
