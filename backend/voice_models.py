"""Local faster-whisper inventory and observed Hub download progress."""
from pathlib import Path
import re
import threading

MODELS = ("base", "small", "medium", "large-v3-turbo", "large-v3")
_REPOS = {size: ("mobiuslabsgmbh" if size == "large-v3-turbo" else "Systran")
          + "/faster-whisper-" + size for size in MODELS}
_lock = threading.Lock()
_progress = {}


def installed(size):
    # Opening Settings must not import CTranslate2, NumPy or the audio codecs.
    if size not in _REPOS:
        return 0
    from huggingface_hub.constants import HF_HUB_CACHE
    return _cached_bytes(Path(HF_HUB_CACHE), size)


def _cached_bytes(cache, size):
    repo = cache / ("models--" + _REPOS[size].replace("/", "--"))
    try:
        revision = (repo / "refs" / "main").read_text(encoding="ascii").strip()
        if not re.fullmatch(r"[0-9a-f]{40}", revision):
            return 0
        path = repo / "snapshots" / revision
        files = [path / name for name in ("model.bin", "config.json", "tokenizer.json")]
        if all(f.is_file() and f.stat().st_size for f in files) and any(
                f.is_file() and f.stat().st_size for f in path.glob("vocabulary.*")):
            return sum(f.stat().st_size for f in path.iterdir() if f.is_file())
    except (OSError, ValueError):
        pass
    return 0


def inventory():
    return {size: installed(size) for size in MODELS}


def progress(size):
    return _progress.get(size, (0, 0))


def ensure_model(size):
    """Use the very same cache and files that faster-whisper looks up."""
    from huggingface_hub import snapshot_download
    from tqdm import tqdm

    class Progress(tqdm):
        def display(self, *args, **kwargs):
            if self.unit == "B" and not self.desc.startswith("Reconstruct"):
                _progress[size] = (int(self.n), int(self.total or 0))
            return True

    if size not in MODELS:
        raise ValueError("Unsupported Whisper model")
    with _lock:
        if installed(size):
            return
        try:
            snapshot_download(repo_id=_REPOS[size], allow_patterns=[
                "config.json", "preprocessor_config.json", "model.bin", "tokenizer.json", "vocabulary.*"
            ], tqdm_class=Progress)
            if not installed(size):
                raise RuntimeError("Incomplete Whisper model")
        finally:
            _progress.pop(size, None)
