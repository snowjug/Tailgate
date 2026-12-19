import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx


def main() -> None:
    if not Path("frontend/node_modules/vite/bin/vite.js").is_file():
        raise SystemExit("Run make install from the repository root before make demo.")
    for port in (8000, 5173):
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                raise SystemExit(f"Port {port} is already in use; no existing process was changed.")

    def interrupt(signum: int, frame: object) -> None:
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, interrupt)
    children: list[subprocess.Popen[bytes]] = []
    try:
        children.append(
            subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "tailgate.api:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "8000",
                ]
            )
        )
        children.append(
            subprocess.Popen(
                [
                    "node",
                    "node_modules/vite/bin/vite.js",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    "5173",
                    "--strictPort",
                ],
                cwd="frontend",
            )
        )
        with httpx.Client(timeout=1) as client:
            for _ in range(120):
                if any(child.poll() is not None for child in children):
                    raise SystemExit("A demo service exited during startup.")
                try:
                    api = client.get("http://127.0.0.1:8000/api/health")
                    ui = client.get("http://127.0.0.1:5173")
                    if api.status_code == ui.status_code == 200:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(0.5)
            else:
                raise SystemExit("Demo readiness timed out.")
        print(
            "\nTailgate is ready: http://localhost:5173\n"
            "API: http://localhost:8000/docs\n"
            "Scripted mode is labelled; recorded replay also works offline.\n"
            "Press Ctrl+C to stop both owned services.\n",
            flush=True,
        )
        while all(child.poll() is None for child in children):
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        for child in reversed(children):
            if child.poll() is None:
                child.terminate()
        for child in children:
            try:
                child.wait(timeout=10)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()


if __name__ == "__main__":
    main()
