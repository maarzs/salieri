"""Optional isolated Qwen3-TTS runner. Importing this module is stdlib-only."""
import asyncio
import queue
import base64
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import threading
import wave
import io

_TEXT_LIMIT = 2000
_IDLE_SECONDS = 120
_MAX_RESPONSE = 32 * 1024 * 1024
_lock = asyncio.Lock()
_process = None


def _paths():
    root = Path(os.environ.get("APPDATA", str(Path.home()))) / "Salieri" / "voice" / "qwen"
    return root / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"), root / "model"


def installed():
    python, model = _paths()
    return (python.is_file() and (model.parent / "ready-v1").is_file()
            and (model / "config.json").is_file() and (model / "model.safetensors").is_file()
            and (model / "speech_tokenizer" / "config.json").is_file())


def _environment():
    # Never pass provider credentials or Python path overrides to model tools.
    keep = {"APPDATA", "LOCALAPPDATA", "USERPROFILE", "SYSTEMROOT", "WINDIR", "PATH",
            "HOMEDRIVE", "HOMEPATH", "TEMP", "TMP", "PROGRAMFILES", "COMSPEC", "PROGRAMDATA",
            "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "SYSTEMDRIVE", "PATHEXT"}
    return {k:v for k,v in os.environ.items() if k.upper() in keep}


async def _install_step(*args):
    proc = await asyncio.create_subprocess_exec(
        *map(str, args), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, env=_environment(),
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    try:
        return await asyncio.wait_for(proc.wait(), 3600)
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()


async def install(report):
    """Only the explicit, confirmed download action may enter this function."""
    if installed():
        return
    runtime, model = _paths()
    model.parent.mkdir(parents=True, exist_ok=True)
    await report("Creating an isolated Python environment")
    if not runtime.is_file():
        for ver in ("3.12", "3.11", "3.10"):
            if not await _install_step("py.exe", "-" + ver, "-I", "-m", "venv", model.parent / "venv"):
                break
        else:
            raise FileNotFoundError("Install Python 3.10 to 3.12 and its Windows launcher.")
    await report("Installing the local speech runtime")
    if await _install_step(runtime, "-I", "-m", "pip", "--isolated", "install",
                           "--disable-pip-version-check", "--no-input", "qwen-tts==0.1.1",
                           "torch==2.8.0", "torchaudio==2.8.0"):
        raise RuntimeError("Voice dependencies could not be installed.")
    await report("Downloading Qwen3 TTS voices")
    script = ("from huggingface_hub import snapshot_download; import sys; "
              "snapshot_download('Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice', local_dir=sys.argv[1], "
              "allow_patterns=['*.safetensors','*.json','*.txt','*.model','LICENSE*']); "
              "from qwen_tts import Qwen3TTSModel")
    if await _install_step(runtime, "-I", "-c", script, model):
        raise RuntimeError("Voice download or import failed.")
    (model.parent / "ready-v1").write_text("0.1.1")
    if not installed():
        raise RuntimeError("Voice download incomplete.")


def _wav(samples, rate, speed, voice):
    import numpy as np
    # The 0.6B checkpoint has fixed speakers and no instruction or speed
    # argument. Apply a small character lift after generation.
    samples = np.asarray(samples, dtype=np.float32).reshape(-1)
    ratio = (1.10 if voice == "F4" else 1.18) * max(.85, min(1.15, speed))
    if samples.size < 32 or not np.isfinite(samples).all():
        raise ValueError("Invalid samples")
    data = np.interp(np.arange(0, samples.size, ratio), np.arange(samples.size), samples)
    pcm = (np.clip(data, -1, 1) * 32767).astype("<i2").tobytes()
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(rate))
        w.writeframes(pcm)
    return out.getvalue()


def _worker(model_path):
    """Worker-only heavy imports; model cache is never allowed to reach network."""
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    protocol = sys.stdout
    sys.stdout = sys.stderr
    import torch
    from qwen_tts import Qwen3TTSModel
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    model = Qwen3TTSModel.from_pretrained(model_path, device_map=device, dtype=torch.float32, attn_implementation="eager", local_files_only=True)
    requests = queue.Queue()
    def reader():
        for line in sys.stdin:
            requests.put(line)
        requests.put(None)
    threading.Thread(target=reader, daemon=True).start()
    while True:
        try:
            line = requests.get(timeout=_IDLE_SECONDS)
        except queue.Empty:
            return 0
        if line is None:
            return 0
        try:
            request = json.loads(line)
            voice = request["voice"]
            audio, rate = model.generate_custom_voice(
                text=request["text"], speaker="Ono_Anna" if voice == "F4" else "Aiden",
                language="English", max_new_tokens=1024)
            raw = _wav(audio[0], rate, request["speed"], voice)
            result = {"audio": base64.b64encode(raw).decode("ascii")}
        except Exception:
            result = {"error": "Qwen voice generation failed."}
        print(json.dumps(result), file=protocol, flush=True)


async def close():
    global _process
    proc, _process = _process, None
    if proc is not None:
        if proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
        proc.stdin.close()
        await proc.wait()


async def _exchange(request):
    global _process
    if _process is None or _process.returncode is not None:
        await close()
        if not installed():
            raise RuntimeError("Local Qwen voice is not installed.")
        runtime, model = _paths()
        _process = await asyncio.create_subprocess_exec(
            str(runtime), "-I", str(Path(__file__).resolve()), "--worker", str(model),
            env={**_environment(), "HF_HUB_OFFLINE":"1", "TRANSFORMERS_OFFLINE":"1"},
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            limit=_MAX_RESPONSE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    proc = _process
    proc.stdin.write(request.encode("utf8"))
    await proc.stdin.drain()
    return await proc.stdout.readline()


async def synthesize(text, voice, speed):
    """Return mono PCM16 WAV as base64; F4 and M4 are the supported voices."""
    if not isinstance(text, str) or not text.strip() or len(text) > _TEXT_LIMIT:
        raise ValueError("Invalid Qwen voice text.")
    if voice not in ("F4", "M4"):
        raise ValueError("Unsupported Qwen voice.")
    if isinstance(speed, bool) or not isinstance(speed, (int, float)) or not math.isfinite(float(speed)):
        raise ValueError("Invalid Qwen voice speed.")
    # Bounded sequential protocol; cancelling kills the worker to avoid a stale reply.
    async with _lock:
        request = json.dumps({"text": text, "voice": voice, "speed": max(.85, min(1.15, float(speed)))}) + "\n"
        try:
            line = await asyncio.wait_for(_exchange(request), 110)
            if not line or len(line) > _MAX_RESPONSE:
                raise RuntimeError("Local Qwen voice worker stopped unexpectedly.")
            result = json.loads(line)
            if "error" in result:
                raise RuntimeError(result["error"])
            raw = base64.b64decode(result["audio"], validate=True)
            with wave.open(io.BytesIO(raw), "rb") as wav:
                if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or wav.getcomptype() != "NONE":
                    raise RuntimeError("Local Qwen returned an unsupported WAV format.")
            return base64.b64encode(raw).decode("ascii")
        except BaseException:
            await close()
            raise


if __name__ == "__main__" and len(sys.argv) >= 3 and sys.argv[1] == "--worker":
    raise SystemExit(_worker(sys.argv[2]))
