"""Local faster-whisper inventory and observed Hub download progress."""
from pathlib import Path
import threading

MODELS = ("base", "small", "medium", "large-v3-turbo", "large-v3")
_lock = threading.Lock()
_progress = {}


def installed(size):
    from faster_whisper.utils import download_model
    try:
        path = Path(download_model(size, local_files_only=True))
        files = [path / name for name in ("model.bin", "config.json", "tokenizer.json")]
        if all(f.is_file() and f.stat().st_size for f in files) and any(path.glob("vocabulary.*")):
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
    from faster_whisper.utils import _MODELS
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
            snapshot_download(repo_id=_MODELS[size], allow_patterns=[
                "config.json", "preprocessor_config.json", "model.bin", "tokenizer.json", "vocabulary.*"
            ], tqdm_class=Progress)
            if not installed(size):
                raise RuntimeError("Incomplete Whisper model")
        finally:
            _progress.pop(size, None)
