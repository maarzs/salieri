"""Build the Windows x64 desktop companion and its portable runtime."""

import argparse
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


DESKTOP = Path(__file__).resolve().parents[1]
ROOT = DESKTOP.parent
BACKEND = ROOT / "backend"
TARGET = DESKTOP / "src-tauri" / "target"
RUNTIME = BACKEND / "dist" / "python"
VOICE = TARGET / "voice"


def add_runtime(archive, directory, destination):
    for path in sorted(directory.rglob("*")):
        relative = path.relative_to(directory)
        if not path.is_file() or "__pycache__" in relative.parts:
            continue
        if path.name.startswith((".env", "settings.local.")) or path.name == "settings.json":
            continue
        if path.suffix.lower() in {".pyc", ".pyo", ".log", ".db", ".sqlite", ".sqlite3"}:
            continue
        archive.write(path, destination / relative)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-build", action="store_true", help="Reuse the release executable")
    args = parser.parse_args()
    if not args.skip_build:
        subprocess.run(["npm.cmd", "run", "tauri", "--", "build", "--no-bundle"],
                       cwd=DESKTOP, check=True)
    executable = TARGET / "release" / "salieri-tauri.exe"
    if not executable.is_file():
        parser.error(f"Missing {executable}. Run npm run build first.")

    python = RUNTIME / "python.exe"
    if not python.is_file():
        subprocess.run([sys.executable, "scripts/setup_embedded_python.py", "--no-clean"],
                       cwd=BACKEND, check=True)
    if not all((VOICE / package).is_dir() for package in ("faster_whisper", "pyaudio")):
        subprocess.run([python, "-m", "pip", "install", "--disable-pip-version-check",
                        "--no-compile", "--only-binary=:all:", "--target", VOICE,
                        "faster-whisper>=1,<2", "pyaudio>=0.2.14,<1"], check=True)

    version = json.loads((DESKTOP / "package.json").read_text(encoding="utf-8"))["version"]
    output = ROOT / "release" / f"Salieri-AI-{version}-windows-x64.zip"
    output.parent.mkdir(exist_ok=True)
    temporary = output.with_suffix(".zip.tmp")
    with ZipFile(temporary, "w", compression=ZIP_DEFLATED, compresslevel=4) as archive:
        archive.write(executable, "Salieri AI.exe")
        archive.write(ROOT / "LICENSE", "LICENSE")
        # Package live source, never the stale backend copy in dist or local user files.
        for pattern in ("*.py", "tools/*.py"):
            for path in sorted(BACKEND.glob(pattern)):
                archive.write(path, path.relative_to(ROOT))
        add_runtime(archive, RUNTIME, Path("backend/python"))
        add_runtime(archive, VOICE, Path("backend/py_modules"))
    temporary.replace(output)
    print(f"Created {output}")


if __name__ == "__main__":
    main()
