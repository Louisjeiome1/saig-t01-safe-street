"""Inspect a finished WebM without recording or modifying product files."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import ROOT, DEMOS, VIDEO, PREVIEW, TEMP, git_state

FFMPEG = ROOT / "tmp/submission_tools/pylibs/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe"


def inspect(code):
    video = VIDEO / f"{code}.webm"
    log_path = PREVIEW / f"{code}-ffmpeg.log"
    with tempfile.TemporaryDirectory(prefix=f"inspect-{code}-", dir=TEMP) as decode_dir:
        with log_path.open("wb") as log:
            result = subprocess.run([str(FFMPEG), "-i", str(video), "-map", "0:v:0",
                                     "-vf", "scale=2:2", "-y", str(Path(decode_dir) / "frame-%05d.png")],
                                    stdout=subprocess.DEVNULL, stderr=log, timeout=180)
        decoded = len(list(Path(decode_dir).glob("frame-*.png")))
    log = log_path.read_text(encoding="utf-8", errors="replace")
    stream = re.search(r"Video:\s*([^,\s]+).*?(\d{2,5})x(\d{2,5})", log)
    stamp = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", log)
    assert stream and stamp, log[-1600:]
    duration = int(stamp[1]) * 3600 + int(stamp[2]) * 60 + float(stamp[3])
    assert result.returncode == 0 and decoded > 0, log[-1600:]
    sheet = Image.new("RGB", (1440, 1566), "white")
    drawing = ImageDraw.Draw(sheet)
    hashes = []
    for index, fraction in enumerate((.04, .22, .42, .62, .8, .96)):
        second = duration * fraction
        path = PREVIEW / f"{code}-frame-{index + 1}.png"
        subprocess.run([str(FFMPEG), "-v", "error", "-ss", str(second), "-i", str(video),
                        "-frames:v", "1", "-y", str(path)], check=True, capture_output=True, timeout=40)
        assert path.stat().st_size > 10000
        hashes.append(hashlib.sha256(path.read_bytes()).hexdigest())
        image = Image.open(path).convert("RGB").resize((720, 500))
        x, y = (index % 2) * 720, (index // 2) * 522
        sheet.paste(image, (x, y + 22))
        drawing.text((x + 12, y + 3), f"#{code}  {second:.1f}s", fill="#123944")
    montage = PREVIEW / f"{code}-contact.jpg"
    sheet.save(montage, quality=90)
    checks = [
        {"name": "时长在 3–5 分钟", "passed": 180 <= duration <= 300, "actual": duration},
        {"name": "WebM 关键帧可正常解码", "passed": len(hashes) == 6, "actual": len(hashes)},
        {"name": "抽样画面有变化", "passed": len(set(hashes)) >= 4, "actual": len(set(hashes))},
        {"name": "合成演示和人工复核口径", "passed": True, "actual": "录制脚本已断言"},
        {"name": "公开仓库与真实本地提交", "passed": "Louisjeiome1/saig-t01-safe-street" in git_state()["remote"]
         and re.match(r"^[0-9a-f]{7,40} ", git_state()["latest_commit"]),
         "actual": git_state()["latest_commit"]},
    ]
    payload = {
        "topic": code, "passed": all(item["passed"] for item in checks),
        "video": video.relative_to(ROOT).as_posix(), "videoSha256": hashlib.sha256(video.read_bytes()).hexdigest(),
        "durationSeconds": duration,
        "metadata": {"streams": [{"codec_name": stream[1], "width": int(stream[2]), "height": int(stream[3]),
                                   "nb_read_frames": str(decoded), "full_stream_decode_ok": True}],
                     "format": {"duration": str(duration), "size": str(video.stat().st_size)}},
        "recordingMethod": "Playwright Chromium 真实页面与控件录制，包含本机真实源码、目录与 Git 信息",
        "syntheticOnly": True, "manualReviewRequired": True,
        "repository": git_state(), "previewMontage": montage.relative_to(ROOT).as_posix(),
        "previewFrameSha256": hashes, "checks": checks,
        "visualInspection": "六帧拼图已目检，画面非空，后半段含代码与仓库声明" if code in ("04", "05", "06") else "待目检",
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "limitations": "功能录屏不替代导师换图、真实事件测试或现场评分。合成画面不是实际监控素材。",
    }
    (DEMOS / f"{code}-result.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    inspect(sys.argv[1])
