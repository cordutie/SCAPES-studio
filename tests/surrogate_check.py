"""Check of the surro toggle on real models, through Session (no server): a model with decoder.pt and one without.
Switches the toggle both ways, runs 10 engine steps each time and prints the decoder log line and the codec class.
Exits non-zero when they differ from the rules. Run: .venv/bin/python tests/surrogate_check.py [models_dir]"""
import contextlib
import io
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import studio.scapes_path  # noqa: F401,E402  (before SCAPES)
from SCAPES.models.decoder_surrogates.codec import SurrogateCodec  # noqa: E402

from studio.live.session import Session  # noqa: E402

MODELS = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "data" / "models_GUI"
WITH = MODELS / "microtex_music2latent_small_5hz_500ms"        # decoder.pt installed by week_m2l.sh (it serves 2 Hz too)
# the same kind of model without its decoder.pt: a folder with links to everything else
_SRC = MODELS / "microtex_spectrostream_small_5hz_500ms"
WITHOUT = Path(tempfile.mkdtemp(prefix="surro_without_")) / _SRC.name
WITHOUT.mkdir()
for _item in _SRC.iterdir():
    if _item.name != "decoder.pt":
        (WITHOUT / _item.name).symlink_to(_item.resolve())
OTHER_CODEC = MODELS / "glitchi_spectrostream_small_5hz_500ms"   # a music2latent decoder must not be used on it
STEPS = 10
failures = []


# runs the engine for STEPS steps; returns the error of the engine, if any
def run_steps(session):
    # an embedding for the generator (the page publishes one when a dot is placed): the atlas mean of cluster 2
    session.feed.publish(session.atlas.from_mean(session.atlas.mean_at((2,), (1.0,)), [0.0, 0.0]))
    session.played = 10 ** 12                              # the player is far ahead: the engine does not wait for it
    ok, why = session.engine.start()
    if not ok:
        return why
    t0 = time.time()
    while session.engine.steps < STEPS and time.time() - t0 < 120:
        time.sleep(0.05)
    session.engine.stop(wait=True)
    return session.engine.error


# the codec class of the session, and the line printed when the toggle was set
def toggle(session, on):
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        session.set_surrogate(on)
    line = log.getvalue().strip().splitlines()[-1] if log.getvalue().strip() else ""
    error = run_steps(session)
    kind = "surrogate" if isinstance(session.inference._codec, SurrogateCodec) else type(session.inference._codec).__name__
    print(f"  on={on}: {line} | codec {kind} | steps {session.engine.steps} | error {error}", flush=True)
    return line, kind, error


def expect(name, cond):
    print(("ok   " if cond else "FAIL ") + name, flush=True)
    if not cond:
        failures.append(name)


print(f"with decoder: {WITH.name}", flush=True)
s = Session(WITH, device="cuda", surrogate=False)
line, kind, error = toggle(s, True)
expect("with decoder, on: surrogate codec and log line", kind == "surrogate" and "decoder: surrogate" in line and error is None)
line, kind, error = toggle(s, False)
expect("with decoder, off: stock codec", kind != "surrogate" and "decoder: stock codec" in line and error is None)
line, kind, error = toggle(s, True)
expect("with decoder, on again", kind == "surrogate" and error is None)
s.close()

print(f"without decoder: {WITHOUT.name}", flush=True)
s = Session(WITHOUT, device="cuda", surrogate=False)
line, kind, error = toggle(s, True)
expect("without decoder, on: stock codec with the reason", kind != "surrogate" and "decoder: stock codec (" in line
       and error is None)
s.close()

# a model folder with the decoder of the 5 Hz model copied in: the rest is linked to the real folder
def with_copied_decoder(src):
    folder = Path(tempfile.mkdtemp(prefix="surro_other_"))
    for entry in src.iterdir():
        os.symlink(entry, folder / entry.name)
    shutil.copy(WITH / "decoder.pt", folder / "decoder.pt")
    return folder


for label, src in (("other codec (SpectroStream model with a music2latent decoder)", OTHER_CODEC),):
    print(label, flush=True)
    folder = with_copied_decoder(src)
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        s = Session(folder, device="cuda", surrogate=True)
    line = log.getvalue().strip().splitlines()[-1] if log.getvalue().strip() else ""
    kind = "surrogate" if isinstance(s.inference._codec, SurrogateCodec) else type(s.inference._codec).__name__
    print(f"  surrogate on: {line} | codec {kind}", flush=True)
    expect(f"{label}: stock codec kept", kind != "surrogate" and "decoder: stock codec (" in line)
    s.close()
    shutil.rmtree(folder)

if failures:
    print("FAILED:", "; ".join(failures), flush=True)
    sys.exit(1)
print("all checks passed", flush=True)
