"""Moving a loaded model between the CPU and the GPU (the GPU switch of the page). The caller stops the engine first."""
import gc

import torch

NAMES = {"cpu": "CPU", "cuda": "GPU"}


# On a Hugging Face Space with ZeroGPU torch reports a GPU, but it exists only inside a @spaces.GPU call: there the GPU switch does not move
# the model, it makes Live generate inside a GPU call (studio/live/remote.py). It is available when the spaces package is.
def gpu_available():
    from studio import config
    if config.ON_HUGGING_FACE:
        from studio import gpu
        return gpu.spaces is not None
    return torch.cuda.is_available()


def kind(device):
    return "cuda" if str(device).startswith("cuda") else "cpu"


# every tensor of the FlowInference goes to `device`; the codec is dropped (it is built again there, lazily or by the caller)
def move(inference, device):
    inference._codec = None
    inference._context_model = None
    inference.model.to(device)
    inference.local_encoder.to(device)
    if inference.mu is not None:
        inference.mu, inference.std = inference.mu.to(device), inference.std.to(device)
    inference.device = device


# frees what the other device no longer needs: the cached stock codecs, and the GPU memory
def release(device):
    from audio_codec_wrappers import registry
    for key in [k for k in registry._CACHE if not str(k[1]).startswith(device)]:
        del registry._CACHE[key]
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
