"""Fetch only the two Salieri voice styles and their shared ONNX model at build time."""
import hashlib
from pathlib import Path
import shutil
from urllib.request import urlopen

MODEL = Path(__file__).resolve().parents[1] / "speech_model"
REVISION = "3cadd1ee6394adea1bd021217a0e650ede09a323"
BASE = f"https://huggingface.co/Supertone/supertonic-3/resolve/{REVISION}/"
FILES = {
    "LICENSE": "0d944a9110fed9a9602d60e0423a272903e7bd21ab060490774efc77c2275e9f",
    "config.json": "4099082b107a9d4029849ac76b89eca65e03732660969c2babe5bf308c7357f2",
    "onnx/duration_predictor.onnx": "c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db",
    "onnx/text_encoder.onnx": "c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff",
    "onnx/tts.json": "42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09",
    "onnx/unicode_indexer.json": "9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f",
    "onnx/vector_estimator.onnx": "883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c",
    "onnx/vocoder.onnx": "085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba",
    "voice_styles/F4.json": "c2fa764c1225a76dfc3e2c73e8aa4f70d9ee48793860eb34c295fff01c2e032b",
    "voice_styles/M4.json": "ca8eefad4fcd989c9379032ff3e50738adc547eeb5e221b82593a6d7b3bac303"
}


def checksum(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def prepare():
    for name, expected in FILES.items():
        dest = MODEL / name
        if dest.is_file() and checksum(dest) == expected:
            continue
        print(f"Downloading Supertonic 3 {name}", flush=True)
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        with urlopen(BASE + name, timeout=120) as source, tmp.open("wb") as sink:
            shutil.copyfileobj(source, sink)
        if checksum(tmp) != expected:
            raise ValueError(f"Supertonic checksum mismatch for {name}")
        tmp.replace(dest)


if __name__ == "__main__":
    prepare()
