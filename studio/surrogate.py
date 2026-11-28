"""The surrogate decoder of a model folder: decoder.pt next to the model's checkpoints, used in place of the stock
codec's decoder when the page's HQ switch is off. Any problem gives the stock codec, with the reason in the log."""
from pathlib import Path


# model_dir/decoder.pt when it exists, else None
def decoder_path(model_dir):
    path = Path(model_dir) / "decoder.pt"
    return path if path.exists() else None


# True when the codec of the inference is a surrogate (imported here, so that the studio starts without SCAPES' codecs)
def _holds_surrogate(inference):
    from SCAPES.models.decoder_surrogates.codec import SurrogateCodec
    return isinstance(getattr(inference, "_codec", None), SurrogateCodec)


# the reason the decoder cannot replace the stock codec for this geometry, or None when it can
def geometry_mismatch(geom, spec):
    if geom.codec != "music2latent":
        return f"the model's codec is {geom.codec}, the surrogate replaces music2latent"
    if geom.mode != "atoms":
        return f"the model's mode is {geom.mode}, the surrogate needs atoms"
    for name, value in (("atom_samples", spec.atom_samples), ("hop_samples", spec.hop_samples),
                        ("crossfade_samples", spec.crossfade_samples)):
        if getattr(geom, name) != value:
            return f"{name} is {getattr(geom, name)} in the model, {value} in the decoder"
    return None


# gives the inference the stock codec (the codec loads lazily) and says why in the log; returns "stock"
def _stock(inference, log, reason):
    if _holds_surrogate(inference):
        inference._codec = None
    log(f"decoder: stock codec ({reason})")
    return "stock"


# sets the decoder of the inference: the surrogate when on and the file loads and matches, else the stock codec.
# Returns "surrogate" or "stock"; the log says which decoder is in use.
def apply_decoder(inference, model_dir, on, log=print) -> str:
    if not on:
        return _stock(inference, log, "surrogate off")
    path = decoder_path(model_dir)
    if path is None:
        return _stock(inference, log, "no decoder.pt in the model folder")
    try:
        from SCAPES.models.decoder_surrogates.codec import SurrogateCodec
        codec = SurrogateCodec(path, device=inference.device)
    except Exception as exc:
        return _stock(inference, log, f"{type(exc).__name__}: {exc}")
    if getattr(codec, "streaming", False):        # a SpectroStream surrogate: it fits that codec, whatever the rate
        reason = (None if inference.geom.codec == "spectrostream" else
                  f"the model's codec is {inference.geom.codec}, the fast decoder replaces spectrostream")
        if reason is not None:
            return _stock(inference, log, reason)
        inference._codec = codec
        log(f"decoder: surrogate ({path})")
        return "surrogate"
    try:                                          # a decoder may serve atoms of another length than its own (2 and 5 Hz)
        spec = codec.spec_of(inference.geom.unit_frames) if hasattr(codec, "spec_of") else codec.spec
    except (AttributeError, ValueError):
        spec = codec.spec
    reason = geometry_mismatch(inference.geom, spec)
    if reason is not None:
        return _stock(inference, log, reason)
    inference._codec = codec
    log(f"decoder: surrogate ({path})")
    return "surrogate"
