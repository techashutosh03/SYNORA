"""
Sellbird Sidecar Manager for SYNORA.
Runs Sellbird in an isolated Python 3.13 .venv under workspaces/sellbird/
on http://127.0.0.1:5555 without mixing AGPL-3.0 code into SYNORA core.
"""

import os
import socket
import subprocess
import time
from pathlib import Path
from typing import Optional, Dict, Any

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
SELLBIRD_DIR = (REPO_ROOT / "workspaces" / "sellbird").resolve()
SELLBIRD_VENV_BIN = SELLBIRD_DIR / ".venv" / "bin"
SELLBIRD_HOST = "127.0.0.1"
SELLBIRD_PORT = 5555


class SellbirdManager:
    _instance: Optional["SellbirdManager"] = None
    _process: Optional[subprocess.Popen] = None

    @classmethod
    def get_instance(cls) -> "SellbirdManager":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def is_installed(self) -> bool:
        return (SELLBIRD_DIR / "pyproject.toml").exists()

    def is_venv_ready(self) -> bool:
        return (SELLBIRD_VENV_BIN / "sellbird").exists() or (SELLBIRD_VENV_BIN / "python").exists()

    def is_running(self, timeout: float = 0.4) -> bool:
        try:
            with socket.create_connection((SELLBIRD_HOST, SELLBIRD_PORT), timeout=timeout):
                return True
        except (socket.timeout, ConnectionRefusedError, OSError):
            return False

    def get_dashboard_url(self) -> str:
        fallback = f"http://{SELLBIRD_HOST}:{SELLBIRD_PORT}"
        py_bin = SELLBIRD_VENV_BIN / "python"
        if not py_bin.exists():
            return fallback
        try:
            env = os.environ.copy()
            env["SELLBIRD_HOME"] = str(SELLBIRD_DIR)
            res = subprocess.run(
                [str(py_bin), "-m", "sellbird", "dashboard", "--url"],
                cwd=str(SELLBIRD_DIR),
                env=env,
                capture_output=True,
                text=True,
                timeout=5,
            )
            if res.returncode == 0:
                for line in res.stdout.splitlines():
                    candidate = line.strip()
                    if candidate.startswith("http://") or candidate.startswith("https://"):
                        return candidate
        except Exception:
            pass
        return fallback

    def status(self) -> Dict[str, Any]:
        running = self.is_running()
        base_url = f"http://{SELLBIRD_HOST}:{SELLBIRD_PORT}"
        return {
            "installed": self.is_installed(),
            "venv_ready": self.is_venv_ready(),
            "running": running,
            "url": base_url,
            "dashboard_url": self.get_dashboard_url() if running else base_url,
            "workspace": str(SELLBIRD_DIR),
        }

    def start(self, wait_seconds: float = 12.0) -> Dict[str, Any]:
        if self.is_running():
            return {**self.status(), "success": True, "message": "Sellbird is already running."}
        if not self.is_installed() or not self.is_venv_ready():
            return {
                **self.status(),
                "success": False,
                "message": "Sellbird .venv is not ready yet.",
            }

        logs_dir = REPO_ROOT / "logs"
        logs_dir.mkdir(parents=True, exist_ok=True)
        log_file = logs_dir / "sellbird.log"

        py_bin = str(SELLBIRD_VENV_BIN / "python")
        env = {**os.environ, "SELLBIRD_HOME": str(SELLBIRD_DIR)}
        # Ensure .env exists inside sellbird dir
        sb_env = SELLBIRD_DIR / ".env"
        sb_example = SELLBIRD_DIR / ".env.example"
        if not sb_env.exists() and sb_example.exists():
            sb_env.write_text(sb_example.read_text(encoding="utf-8"), encoding="utf-8")

        with open(log_file, "a", encoding="utf-8") as out_fd:
            self._process = subprocess.Popen(
                [py_bin, "-m", "sellbird", "dashboard", "--host", SELLBIRD_HOST, "--port", str(SELLBIRD_PORT)],
                cwd=str(SELLBIRD_DIR),
                stdout=out_fd,
                stderr=subprocess.STDOUT,
                start_new_session=True,
                env=env,
            )

        deadline = time.monotonic() + wait_seconds
        while time.monotonic() < deadline:
            if self.is_running():
                return {**self.status(), "success": True, "message": "Sellbird started."}
            if self._process and self._process.poll() is not None:
                tail = log_file.read_text(encoding="utf-8")[-800:] if log_file.exists() else ""
                return {
                    **self.status(),
                    "success": False,
                    "message": f"Sellbird exited early (code {self._process.poll()}): {tail}",
                }
            time.sleep(0.4)

        return {**self.status(), "success": self.is_running(), "message": "Sellbird starting..."}

    def stop(self) -> Dict[str, Any]:
        if self._process and self._process.poll() is None:
            self._process.terminate()
            try:
                self._process.wait(timeout=3.0)
            except Exception:
                self._process.kill()
            self._process = None
        return {**self.status(), "success": True}


sellbird_manager = SellbirdManager.get_instance()
