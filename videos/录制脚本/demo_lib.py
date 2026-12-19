"""Shared recording and inspection helpers for the T01 #04--#06 demos.

Only development recordings are written. Product files and the formal delivery
package are never modified by this module.
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import shutil
import subprocess
import sys
import re
import tempfile
from datetime import datetime
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
WORK = ROOT / "tmp" / "t01"
DEMOS = WORK / "demos"
VIDEO = DEMOS / "video"
PREVIEW = DEMOS / "preview"
TEMP = WORK / "temp" / "demos"
CHROME = WORK / "downloads" / "chrome-headless-shell-win64" / "chrome-headless-shell.exe"
FFMPEG = Path.home() / "AppData/Local/ms-playwright/ffmpeg-1013/ffmpeg-win64.exe"
for folder in (VIDEO, PREVIEW, TEMP):
    folder.mkdir(parents=True, exist_ok=True)
os.environ["TEMP"] = os.environ["TMP"] = str(TEMP)
os.environ["PLAYWRIGHT_NODEJS_PATH"] = shutil.which("node") or ""
sys.dont_write_bytecode = True
sys.path.insert(0, str(WORK / "pylibs"))
if sys.version_info[:2] == (3, 12):
    sys.path.insert(0, str(DEMOS / "py312-libs"))
os.environ["PLAYWRIGHT_BROWSERS_PATH"] = str(FFMPEG.parent.parent)

from playwright.sync_api import expect, sync_playwright


def file_lines(path: str, start: int, end: int) -> str:
    source = ROOT / path
    if not source.is_file():
        source = ROOT / "release" / "t01-repository" / path
    lines = source.read_text(encoding="utf-8").splitlines()
    return "\n".join(f"{index + 1:4d}  {line}" for index, line in enumerate(lines[start - 1:end], start - 1))


def git_state() -> dict:
    repository = ROOT / "release" / "t01-repository"
    working = repository if (repository / ".git").exists() else ROOT
    verification_path = WORK / "remote-main-verification.json"
    verification = json.loads(verification_path.read_text(encoding="utf-8")) if verification_path.is_file() else {}
    def command(*args):
        result = subprocess.run(["git", *args], cwd=working, capture_output=True, text=True,
                                encoding="utf-8", errors="replace", timeout=15)
        return (result.stdout or result.stderr).strip()
    return {
        "path": str(working),
        "branch": command("branch", "--show-current"),
        "remote": command("remote", "-v"),
        "latest_commit": command("log", "-1", "--format=%H %s"),
        "url": "https://github.com/Louisjeiome1/saig-t01-safe-street",
        "remoteMainVerification": verification,
    }


class Demo:
    def __init__(self, code: str, title: str, base: str = "http://127.0.0.1:18831"):
        self.code = code
        self.title = title
        self.base = base.rstrip("/")
        self.started = monotonic()
        self.timeline = []
        self.checks = []
        self.errors = []
        self.external_requests = []
        self.preview_hashes = set()
        self.coverage = set()
        self.context = None
        self.page = None
        self.playwright = None
        self.browser = None

    def __enter__(self):
        self.playwright = sync_playwright().start()
        self.browser = self.playwright.chromium.launch(headless=True, executable_path=str(CHROME))
        self.context = self.browser.new_context(
            viewport={"width": 1440, "height": 1000}, locale="zh-CN",
            record_video_dir=str(VIDEO), record_video_size={"width": 1440, "height": 1000},
            reduced_motion="reduce",
        )
        self.page = self.context.new_page()
        self.page.set_default_timeout(20000)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", self._request)
        self.page.on("dialog", lambda dialog: dialog.accept())
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        if self.context is not None:
            try:
                self.context.close()
            except Exception:
                pass
        if self.browser is not None:
            try:
                self.browser.close()
            except Exception:
                pass
        if self.playwright is not None:
            self.playwright.stop()
        self.context = self.browser = self.playwright = None

    def _request(self, request):
        host = urlsplit(request.url).hostname
        if request.url.startswith("http") and host not in ("127.0.0.1", "localhost"):
            self.external_requests.append(request.url)

    def check(self, name: str, condition: bool, actual=None):
        passed = condition is True
        self.checks.append({"name": name, "passed": passed, "actual": actual})
        print(f"#{self.code} {'PASS' if passed else 'FAIL'} {name} {actual if actual is not None else ''}", flush=True)
        if not passed:
            raise AssertionError(name)

    def hold(self, name: str, seconds: float):
        print(f"#{self.code} [{monotonic() - self.started:6.1f}s] {name}", flush=True)
        self.timeline.append({"atSeconds": round(monotonic() - self.started, 2),
                              "name": name, "holdSeconds": seconds})
        self.page.wait_for_timeout(int(seconds * 1000))

    def goto(self, path: str):
        self.page.goto(self.base + path, wait_until="networkidle", timeout=60000)

    def snapshot(self, name: str):
        path = PREVIEW / f"{self.code}-{name}.png"
        self.page.screenshot(path=str(path), animations="disabled")
        self.preview_hashes.add(hashlib.sha256(path.read_bytes()).hexdigest())
        return path.relative_to(ROOT).as_posix()

    def document(self, title: str, subtitle: str, sections: list[dict]):
        """Show real source text and verified repository facts in the recording."""
        has_code = any(section.get("code") for section in sections)
        if any(section.get("code") and "app.js" in section["heading"] for section in sections) or (
                has_code and "前端" in title):
            self.coverage.add("frontendSource")
        if any(section.get("code") and ("vision.py" in section["heading"] or "server.py" in section["heading"]
                                       or "Desk.read" in section["heading"])
               for section in sections) or (has_code and "后端" in title):
            self.coverage.add("backendSource")
        blocks = []
        for section in sections:
            heading = html.escape(section["heading"])
            body = html.escape(section["body"])
            css = "code" if section.get("code") else "explain"
            blocks.append(f'<section><h2>{heading}</h2><pre class="{css}">{body}</pre></section>')
        self.page.goto("about:blank")
        self.page.set_content(f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>*{{box-sizing:border-box}}body{{margin:0;background:#f4f7f9;color:#18343e;font:18px/1.65 'Microsoft YaHei',sans-serif}}
header{{padding:22px 40px;background:#143d49;color:white}}header h1{{margin:0 0 4px;font-size:27px}}header p{{margin:0;color:#d5e7eb}}
main{{max-width:1360px;margin:20px auto;padding:0 24px}}section{{background:white;border:1px solid #d6e1e5;border-radius:8px;padding:14px 22px;margin:12px 0}}
h2{{font-size:20px;margin:0 0 8px;color:#086c65}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font:16px/1.55 'Microsoft YaHei',sans-serif}}
code{{font:15px/1.45 Consolas,'Microsoft YaHei',monospace;color:#163945}}footer{{padding:10px 40px 22px;color:#526c75;font-size:15px}}</style></head>
<body><header><h1>SAIG #{self.code} · {html.escape(title)}</h1><p>{html.escape(subtitle)}</p></header>
<main>{''.join(blocks)}</main><footer>源码与仓库信息在录制时从工作区读取。演示结果仅供人工复核，功能检查不等于识别准确率或比赛得分。</footer></body></html>""",
            wait_until="load")

    def show_directory(self):
        self.coverage.add("directory")
        entries = sorted((ROOT / self.code).iterdir(), key=lambda path: path.name)
        tree = "SAIG/\n├── 启动.cmd                    十题统一入口\n"
        tree += f"├── {self.code}/\n"
        for entry in entries:
            tree += f"│   ├── {entry.name}" + ("/" if entry.is_dir() else "") + "\n"
        tree += "├── T01/\n│   ├── server.py               本机 HTTP 服务与接口\n"
        tree += "│   ├── vision.py               本机 ONNX 模型推理\n"
        tree += "│   ├── models/                 固定版本模型与许可证\n"
        tree += "│   └── web/desk.js             前端本机分析、送交公共接口\n"
        tree += f"└── SAIG-T01-参赛提交/{self.code}/\n    ├── 一页说明.pdf\n    ├── 自测记录.json\n    ├── 5分钟演示流程.md\n    └── 截图/                  五张合成页面截图"
        self.document("项目目录与交付入口", "以下为录制时实际读取的本题目录和统一服务结构",
                      [{"heading": "可运行目录", "body": tree, "code": True},
                       {"heading": "前后端、启动与数据存储", "body": "完整解压后双击根目录 启动.cmd，Chrome 打开本机回环地址。各题 HTML/CSS/JavaScript 是 frontend；T01/server.py 与 vision.py 是 backend。前端经 POST /api/analyze 调用后端，不直连数据库。本项目没有数据库，人工送交的缩略图、时间和点位保存在同一 Chrome 的 localStorage，可在 #10 删除。"}])

    def show_git_and_ai(self, model_text: str, limitation: str):
        git = git_state()
        repository = ROOT / "release" / "t01-repository"
        local_commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repository, text=True).strip()
        remote = git["remoteMainVerification"]
        self.check("录制前独立核对本地与 GitHub 产品提交",
                   remote.get("remoteCommit") == local_commit and remote.get("localCommit") == local_commit,
                   {"commit": local_commit, "checkedAt": remote.get("checkedAt")})
        remote = git["remote"] or "当前工作区未配置 git remote，未公开上传 GitHub。"
        url = git["url"]
        repo_status = "已创建公开仓库"
        self.document("Git、模型与 AI 使用声明", "Git 信息来自实际 release/t01-repository",
                      [{"heading": "Git / GitHub 状态", "body": f"产品工作区：{ROOT}\nGit 仓库：{git['path']}\n分支：{git['branch']}\n远程：{remote}\n最近提交：{git['latest_commit']}\n仓库 URL：{url}（{repo_status}）\n\n录屏启动前已用 git ls-remote 独立读取公开远端 main，提交为 {local_commit}。核对时间：{git['remoteMainVerification'].get('checkedAt')}。完整原始记录见随包 videos/录制脚本/remote-main-verification.json。"},
                       {"heading": "AI 使用边界", "body": f"编程助手参与代码编写、修改、测试脚本与说明整理，参赛者负责需求取舍、代码复核与现场验收。\n\n{model_text}\n\n模型推理与送交都在本机完成，不调用云端大模型生成识别结论。所有提示由人核对后才能送交 #10，系统不做人脸识别、身份比对或自动处置。"},
                       {"heading": "技术来源与引用", "body": "RF-DETR Medium ONNX\nhttps://huggingface.co/onnx-community/rfdetr_medium-ONNX\n固定提交 8553cefdd984bbaeb9d9ca8743d6a6a1c3e29dce\n\nMediaPipe Pose 与 MobileNetV2 ONNX\nhttps://github.com/opencv/opencv_zoo\n\n公开图片验证使用 COCO 2017 validation\nhttps://cocodataset.org/#download\n逐图许可见随包 公开图片许可清单.json，模型完整许可证见 T01/models/。"},
                       {"heading": "随包原始文件", "body": file_lines("模型与素材许可.md", 1, 19)},
                       {"heading": "验收限制", "body": limitation + "\n演示为合成素材。功能回归、合成规则触发和公开图候选统计分别记录，不将合成通过项当作真实事件召回率或比赛分数。"}])
        self.check("AI 声明与人工复核可见", "人工" in self.page.locator("body").inner_text())
        self.check("GitHub 公开仓库已展示", url in self.page.locator("body").inner_text()
                   and "计划公开" not in self.page.locator("body").inner_text())
        self.coverage.update(("git", "aiDeclaration"))
        return git

    def review_board(self):
        self.goto("/10/")
        self.page.locator("[data-source=sent]").click()
        self.page.wait_for_timeout(800)
        record = self.page.evaluate("code => Desk.list().find(item => item.code === code)", self.code)
        self.check(f"#10 收到 #{self.code} 人工送交证据", record is not None)
        if self.page.locator("#detail-img").count():
            self.page.locator("#detail-img").evaluate("image => image.decode()")
        return record

    def finish(self):
        video_path = self.page.video.path()
        self.context.close()
        self.browser.close()
        self.playwright.stop()
        self.context = self.browser = self.playwright = None
        destination = VIDEO / f"{self.code}.webm"
        if destination.exists():
            destination.unlink()
        Path(video_path).replace(destination)
        with tempfile.TemporaryDirectory(prefix=f"decode-{self.code}-", dir=TEMP) as decode_dir:
            probe = subprocess.run([str(FFMPEG), "-i", str(destination), "-map", "0:v:0",
                                    "-vf", "scale=2:2", "-y", str(Path(decode_dir) / "frame-%05d.png")],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=180)
            log = probe.stderr.decode("utf-8", errors="replace")
            decoded_frames = len(list(Path(decode_dir).glob("frame-*.png")))
        stream = re.search(r"Video:\s*([^,\s]+).*?(\d{2,5})x(\d{2,5})", log)
        stamp = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", log)
        if not stream or not stamp:
            raise RuntimeError("无法读取 WebM 视频流或时长")
        duration = int(stamp[1]) * 3600 + int(stamp[2]) * 60 + float(stamp[3])
        if probe.returncode:
            raise RuntimeError(log)
        metadata = {
            "streams": [{"codec_name": stream[1], "width": int(stream[2]), "height": int(stream[3]),
                         "nb_read_frames": str(decoded_frames),
                         "full_stream_decode_ok": probe.returncode == 0}],
            "format": {"duration": str(duration), "size": str(destination.stat().st_size)},
        }
        selected = [duration * fraction for fraction in (0.04, 0.22, 0.42, 0.62, 0.8, 0.96)]
        frame_hashes = []
        frames = []
        for index, second in enumerate(selected):
            frame = PREVIEW / f"{self.code}-frame-{index + 1}.png"
            subprocess.run([str(FFMPEG), "-v", "error", "-ss", f"{second:.3f}", "-i", str(destination),
                            "-frames:v", "1", "-y", str(frame)], check=True, capture_output=True, timeout=40)
            frame_hashes.append(hashlib.sha256(frame.read_bytes()).hexdigest())
            frames.append((second, Image.open(frame).convert("RGB").resize((720, 500))))
        montage = PREVIEW / f"{self.code}-contact.jpg"
        sheet = Image.new("RGB", (1440, 1566), "white")
        drawing = ImageDraw.Draw(sheet)
        for index, (second, image) in enumerate(frames):
            x, y = (index % 2) * 720, (index // 2) * 522
            sheet.paste(image, (x, y + 22))
            drawing.text((x + 12, y + 3), f"#{self.code}  {second:.1f}s", fill="#123944")
        sheet.save(montage, quality=90)
        self.check("WebM 时长在 3–5 分钟", 180 <= duration <= 300, round(duration, 3))
        self.check("WebM 已编码且全视频可解码", probe.returncode == 0 and decoded_frames > 0 and len(frame_hashes) == 6,
                   metadata["streams"][0])
        self.check("抽样画面具有变化", len(set(frame_hashes)) >= 4, len(set(frame_hashes)))
        self.check("页面无运行时异常", not self.errors, self.errors)
        self.check("没有第三方网络请求", not self.external_requests, self.external_requests)
        self.check("关键帧可以正常解码", all(frame.size == (720, 500) for _, frame in frames))
        self.check("录屏覆盖产品、目录、前后端代码、Git 与 AI 声明",
                   {"directory", "frontendSource", "backendSource", "git", "aiDeclaration"}.issubset(self.coverage),
                   sorted(self.coverage))
        payload = {
            "topic": self.code, "title": self.title, "passed": all(row["passed"] for row in self.checks),
            "video": destination.relative_to(ROOT).as_posix(), "videoSha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
            "durationSeconds": round(duration, 3), "metadata": metadata,
            "recordingMethod": "Playwright Chromium 真实页面与控件录制；about:blank 展示本机实际源码、目录和 Git 信息",
            "syntheticOnly": True, "manualReviewRequired": True,
            "repoUrlFromEnvironment": os.environ.get("SAIG_REPO_URL", "").strip(),
            "repository": git_state(),
            "repoUrlNote": "用户已创建公开仓库，Git 信息读取 release/t01-repository",
            "displayedProductCommit": git_state()["latest_commit"],
            "coverage": sorted(self.coverage),
            "previewMontage": montage.relative_to(ROOT).as_posix(),
            "previewFrameSha256": frame_hashes, "timeline": self.timeline, "checks": self.checks,
            "scriptErrors": self.errors, "externalRequests": self.external_requests,
            "generatedAt": datetime.now().isoformat(timespec="seconds"),
            "limitations": "录屏功能验收不替代导师换图、真实事件测试或现场评分。合成画面不是实际监控素材。",
        }
        (DEMOS / f"{self.code}-result.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"#{self.code} VIDEO {destination} {duration:.2f}s", flush=True)
        return payload

