"""Verify the public product commit before recording, outside the timed demo."""
import argparse
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
REPOSITORY = ROOT / "release/t01-repository"
OUTPUT = ROOT / "tmp/t01/remote-main-verification.json"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--product-commit", required=True)
    args = parser.parse_args()
    environment = os.environ.copy()
    environment.update({
        "HTTP_PROXY": "http://127.0.0.1:7897",
        "HTTPS_PROXY": "http://127.0.0.1:7897",
        "NO_PROXY": "127.0.0.1,localhost",
    })
    local_commit = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=REPOSITORY, text=True,
    ).strip()
    if local_commit != args.product_commit:
        raise SystemExit(f"Local HEAD changed before recording: {local_commit}")
    remote_output = ""
    for attempt in range(1, 5):
        result = subprocess.run(
            ["git", "ls-remote", "origin", "refs/heads/main"], cwd=REPOSITORY,
            capture_output=True, text=True, timeout=60, env=environment,
        )
        if result.returncode == 0:
            remote_output = result.stdout.strip()
            break
        if attempt < 4:
            time.sleep(2)
    if not remote_output:
        raise SystemExit("Public remote verification failed after four attempts.")
    remote_commit = remote_output.split()[0]
    if remote_commit != args.product_commit:
        raise SystemExit(f"Public main does not match the recorded product: {remote_commit}")
    payload = {
        "repository": "https://github.com/Louisjeiome1/saig-t01-safe-street",
        "method": "git ls-remote origin refs/heads/main before timed browser recording",
        "localCommit": local_commit,
        "remoteCommit": remote_commit,
        "matchesRecordedProduct": True,
        "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "attempts": attempt,
    }
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
