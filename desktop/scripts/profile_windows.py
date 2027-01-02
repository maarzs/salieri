"""Sample a fresh Windows portable build, including WebView2 and the Python sidecar.

Requires host Python with psutil. --states additionally uses websockets from
backend/.venv and a temporary local debugger on the isolated test profile.
"""
import argparse
import json
import os
from pathlib import Path
import socket
import statistics
import sys
import tempfile
import time

import psutil

ROOT = Path(__file__).resolve().parents[2]
EXE = ROOT / "release/win-unpacked/Salieri AI.exe"
MIB = 1024**2


def measure(proc):
    rows = {}
    for child in [proc, *proc.children(recursive=True)]:
        try:
            name = child.name().lower()
            if "webview" in name:
                name = next((arg[7:] for arg in child.cmdline() if arg.startswith("--type=")), "browser")
            mem = child.memory_full_info()
            cpu = child.cpu_times()
        except psutil.NoSuchProcess:
            continue
        row = rows.setdefault(name, [0, 0, 0, 0])
        metrics = [mem.uss / MIB, mem.rss / MIB, mem.private / MIB, cpu.user + cpu.system]
        for i, value in enumerate(metrics):
            row[i] += value
    if not {"python.exe", "renderer", "gpu-process"} <= rows.keys():
        raise RuntimeError(f"Incomplete process tree: {list(rows)}")
    rows["total"] = [sum(v[j] for v in rows.values()) for j in range(4)]
    return rows


def sample(proc, label, seconds):
    started = time.monotonic()
    samples = [measure(proc)]
    for _ in range(seconds):
        time.sleep(1)
        samples.append(measure(proc))
    elapsed = time.monotonic() - started
    print(label, "MiB private working set / RSS / private commit / CPU % of machine")
    for key in samples[-1]:
        if key not in samples[0]:
            continue
        vals = [statistics.median(s[key][i] for s in samples if key in s) for i in range(3)]
        cpu = 100 * (samples[-1][key][3] - samples[0][key][3]) / elapsed / psutil.cpu_count()
        print(key, *[round(v, 2) for v in vals + [cpu]])
    print("private by second", *[round(s["total"][0], 1) for s in samples], flush=True)


def check_states(proc, tmp, duration, cycles):
    from urllib.request import ProxyHandler, build_opener
    sys.path.append(str(ROOT / "backend/.venv/Lib/site-packages"))
    from websockets.sync.client import connect

    port = int(next(tmp.rglob("DevToolsActivePort")).read_text().splitlines()[0])
    with build_opener(ProxyHandler({})).open(f"http://127.0.0.1:{port}/json", timeout=5) as response:
        pages = json.load(response)
    page = next(p for p in pages if p["url"].startswith("http://tauri.localhost/"))
    with connect(page["webSocketDebuggerUrl"], proxy=None) as ws:
        def js(expression):
            params = dict(expression=expression, awaitPromise=True, returnByValue=True)
            ws.send(json.dumps(dict(id=1, method="Runtime.evaluate", params=params)))
            while True:
                msg = json.loads(ws.recv(timeout=8))
                if msg.get("id") == 1:
                    assert "exceptionDetails" not in msg["result"], msg
                    return msg["result"]["result"].get("value")

        js("""(()=>{
            const paint = CanvasRenderingContext2D.prototype.drawImage;
            window.paints = 0;
            CanvasRenderingContext2D.prototype.drawImage = function(...args){
                if (this.canvas.dataset.style === '3d') window.paints++;
                return paint.apply(this,args);
            };
        })()""")

        def check_motion():
            js("window.paints=0")
            time.sleep(3)
            count = js("window.paints")
            print("live 3D paints in 3s", count, flush=True)
            assert count > 5

        def toggle(expected):
            label = js("""(()=>{
                const b=document.querySelector('[aria-label="Expand chat"],[aria-label="Collapse chat"]');
                b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
                return b.ariaLabel;
            })()""")
            assert label == expected, label

        check_motion()
        for index in range(cycles):
            print("cycle", index + 1, flush=True)
            toggle("Expand chat")
            time.sleep(6)
            sample(proc, "chat", duration)
            toggle("Collapse chat")
            time.sleep(15)
            sample(proc, "returned", duration)
            js("window.__TAURI__.core.invoke('hide_window')")
            time.sleep(17)
            assert js("document.hidden")
            js("window.paints=0")
            sample(proc, "tray", duration)
            assert js("window.paints") == 0
            print("hidden paints 0", flush=True)
            js("window.__TAURI__.window.getCurrentWindow().show()")
            time.sleep(3)
            check_motion()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("duration", type=int, nargs="?", default=20)
    parser.add_argument("--states", action="store_true")
    parser.add_argument("--cycles", type=int, default=1)
    parser.add_argument("--soak", type=int, default=0, help="extra desktop idle windows")
    args = parser.parse_args()
    if args.duration < 1 or args.cycles < 1 or args.soak < 0:
        parser.error("Use positive duration and cycles, non-negative soak.")
    # Avoid attaching to an existing backend or collecting another session.
    with socket.socket() as s:
        s.bind(("127.0.0.1", 9876))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        profile = Path(tmp) / "Salieri"
        profile.mkdir()
        (profile / "settings.json").write_text(json.dumps(dict(local_only=True, tts_enabled=False)))
        env = {k: v for k, v in os.environ.items()
               if not k.startswith(("SALIERI_", "OPENAI_", "OLLAMA_", "WEBVIEW2_"))}
        env.update(APPDATA=tmp, WEBVIEW2_USER_DATA_FOLDER=str(Path(tmp) / "web"), HF_HUB_OFFLINE="1")
        if args.states:
            env["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = "--remote-debugging-port=0"
        proc = psutil.Popen([str(EXE)], cwd=EXE.parent, env=env)
        try:
            time.sleep(14)
            sample(proc, "idle", args.duration)
            for i in range(args.soak):
                sample(proc, f"soak {i+1}", args.duration)
            if args.states:
                check_states(proc, Path(tmp), args.duration, args.cycles)
        finally:
            if proc.is_running():
                tree = [proc, *proc.children(recursive=True)]
                for child in tree:
                    try:
                        child.terminate()
                    except psutil.NoSuchProcess:
                        pass
                psutil.wait_procs(tree, timeout=4)


if __name__ == "__main__":
    main()
