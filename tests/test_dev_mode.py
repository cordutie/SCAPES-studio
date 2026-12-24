"""Steps (NFE), semantic attention (CFG) and the past knob move always; the solver and the step schedule only in dev mode."""
from types import SimpleNamespace

import studio.scapes_path  # noqa: F401  (before SCAPES)
from studio import config
from studio.live.session import Session


def _stub():
    engine = SimpleNamespace(solver="euler", schedule="early", cfg_mode="all", past_s=None, nfe=4, cfg=3.0)
    return SimpleNamespace(engine=engine)


def test_solver_and_schedule_are_fixed_outside_dev_mode(monkeypatch):
    monkeypatch.setattr(config, "DEV_MODE", False)
    s = _stub()
    Session.set_params(s, nfe=16, cfg=5.0, solver="heun", schedule="late", cfg_mode="first_half", past_s=0.5)
    e = s.engine
    assert (e.solver, e.schedule, e.cfg_mode) == ("euler", "early", "all")
    assert (e.nfe, e.cfg) == (16, 5.0)
    assert e.past_s == 0.5


def test_dev_mode_changes_everything(monkeypatch):
    monkeypatch.setattr(config, "DEV_MODE", True)
    s = _stub()
    Session.set_params(s, nfe=16, cfg=5.0, solver="heun", schedule="late", cfg_mode="first_half", past_s=-1)
    e = s.engine
    assert (e.solver, e.schedule, e.cfg_mode, e.nfe, e.cfg, e.past_s) == ("heun", "late", "first_half", 16, 5.0, None)


def test_defaults_are_the_best_found():
    assert (config.SOLVER_DEFAULT, config.SCHEDULE_DEFAULT, config.NFE_DEFAULT, config.CFG_DEFAULT) == ("euler", "early", 4, 3.0)


def test_no_gpu_switch_on_a_hugging_face_space(monkeypatch):
    # ZeroGPU: torch says a GPU exists, but starting CUDA outside a @spaces.GPU call crashes. The switch must refuse instead.
    import torch
    from studio import config, devices
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(config, "ON_HUGGING_FACE", False)
    assert devices.gpu_available() is True
    monkeypatch.setattr(config, "ON_HUGGING_FACE", True)
    assert devices.gpu_available() is False
