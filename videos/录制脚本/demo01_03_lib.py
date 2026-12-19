"""Real browser recording utilities for SAIG topics 01 through 03."""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[3]
WORK = ROOT / "tmp" / "t01"
DEMOS = WORK / "demos"
CHROME = WORK / "downloads/chrome-headless-shell-win64/chrome-headless-shell.exe"
PLAYWRIGHT_CACHE = Path(os.environ.get("SAIG_PLAYWRIGHT_CACHE", r"C:\Users\chen\AppData\Local\ms-playwright"))
FFMPEG = PLAYWRIGHT_CACHE / "ffmpeg-1013/ffmpeg-win64.exe"
REPOSITORY = ROOT / "release/t01-repository"
os.environ["PLAYWRIGHT_NODEJS_PATH"] = shutil.which("node") or ""
os.environ["PLAYWRIGHT_BROWSERS_PATH"] = str(PLAYWRIGHT_CACHE)
sys.dont_write_bytecode = True
sys.path.insert(0, str(WORK / "pylibs"))
from playwright.sync_api import sync_playwright


def arguments():
    parser = argparse.ArgumentParser(description="录制真实本机页面、源码与人工复核流程")
    parser.add_argument("--port", type=int, default=18831)
    parser.add_argument("--out", type=Path, default=DEMOS)
    return parser.parse_args()


def file_lines(path, start, end):
    source = ROOT / path
    if not source.is_file():
        source = REPOSITORY / path
    lines = source.read_text(encoding="utf-8").splitlines()
    return "\n".join(f"{number:4d}  {line}" for number, line in enumerate(lines[start - 1:end], start))


def coco_samples(count=3):
    data = json.loads((WORK / "coco/sample.json").read_text(encoding="utf-8"))
    names = data["cases"]["pedestrian"] + data["cases"]["crowd"]
    files = [WORK / "coco" / name for name in dict.fromkeys(names)]
    files = [path for path in files if path.suffix.lower() == ".jpg" and path.is_file()]
    assert len(files) >= count, "缺少本地识别演示图片"
    return files[:count]


class Recorder:
    def __init__(self, code, title, port, out):
        self.code = code
        self.title = title
        self.base = f"http://127.0.0.1:{port}"
        self.out = Path(out).resolve()
        self.video_dir = self.out / "video"
        self.preview_dir = self.out / "preview"
        self.temp_dir = self.out / "temp" / code
        for folder in (self.out, self.video_dir, self.preview_dir, self.temp_dir):
            folder.mkdir(parents=True, exist_ok=True)
        self.started = monotonic()
        self.timeline = []
        self.checks = []
        self.errors = []
        self.external_requests = []
        self.context = self.browser = self.playwright = self.page = None

    def __enter__(self):
        os.environ["TEMP"] = os.environ["TMP"] = str(self.temp_dir)
        self.playwright = sync_playwright().start()
        self.browser = self.playwright.chromium.launch(executable_path=str(CHROME), headless=True)
        self.context = self.browser.new_context(
            viewport={"width": 1440, "height": 1000}, locale="zh-CN", timezone_id="Asia/Shanghai",
            record_video_dir=str(self.video_dir), record_video_size={"width": 1440, "height": 1000},
            reduced_motion="reduce",
        )
        self.page = self.context.new_page()
        self.page.set_default_timeout(20000)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", self.request)
        self.page.on("dialog", lambda dialog: dialog.accept())
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        if self.context:
            self.context.close()
        if self.browser:
            self.browser.close()
        if self.playwright:
            self.playwright.stop()

    def request(self, request):
        host = urlsplit(request.url).hostname
        if request.url.startswith("http") and host not in ("127.0.0.1", "localhost"):
            self.external_requests.append(request.url)

    def check(self, name, condition, detail=None):
        passed = condition is True
        self.checks.append({"name": name, "passed": passed, "detail": detail})
        print(f"#{self.code} {'PASS' if passed else 'FAIL'} {name} {detail or ''}", flush=True)
        if not passed:
            raise AssertionError(name)

    def hold(self, name, seconds, section):
        at = monotonic() - self.started
        self.timeline.append({"atSeconds": round(at, 3), "name": name,
                              "holdSeconds": seconds, "section": section})
        print(f"#{self.code} [{at:6.1f}s] {section} | {name}", flush=True)
        self.page.wait_for_timeout(int(seconds * 1000))

    def goto(self, path):
        self.page.goto(self.base + path, wait_until="networkidle", timeout=60000)

    def document(self, title, subtitle, sections):
        blocks = []
        for section in sections:
            blocks.append(
                f'<section><h2>{html.escape(section["heading"])}</h2>'
                f'<pre class="{"code" if section.get("code") else "explain"}">'
                f'{html.escape(section["body"])}</pre></section>'
            )
        self.page.goto("about:blank")
        self.page.set_content(f"""<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>*{{box-sizing:border-box}}body{{margin:0;background:#f4f7f9;color:#18343e;font:18px/1.6 'Microsoft YaHei',sans-serif}}
header{{padding:25px 42px;background:#143d49;color:white}}h1{{margin:0 0 4px;font-size:29px}}header p{{margin:0;color:#d5e7eb}}
main{{max-width:1360px;margin:22px auto;padding:0 24px}}section{{background:white;border:1px solid #d6e1e5;border-radius:8px;padding:16px 24px;margin:14px 0}}
h2{{font-size:22px;margin:0 0 10px;color:#086c65}}pre{{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font:19px/1.7 'Microsoft YaHei',sans-serif}}
.code{{font:17px/1.6 Consolas,'Microsoft YaHei',monospace}}footer{{padding:12px 42px;color:#526c75;font-size:17px}}</style></head>
<body><header><h1>SAIG #{self.code} · {html.escape(title)}</h1><p>{html.escape(subtitle)}</p></header>
<main>{''.join(blocks)}</main><footer>本页在录屏中直接展示工作区实际文件内容。功能演示仅供人工复核，不代表识别准确率或比赛得分。</footer></body></html>""",
            wait_until="load")

    def show_directory(self):
        entries = sorted((ROOT / self.code).iterdir(), key=lambda path: path.name)
        tree = "SAIG/\n├── 启动.cmd                    十题统一入口\n"
        tree += f"├── {self.code}/\n"
        for entry in entries:
            tree += f"│   ├── {entry.name}{'/' if entry.is_dir() else ''}\n"
        tree += "├── T01/\n│   ├── server.py               本机 HTTP 服务与接口\n"
        tree += "│   ├── vision.py               本机 ONNX 模型推理\n"
        tree += "│   ├── models/                 固定版本模型与许可证\n"
        tree += "│   └── web/desk.js             公共本机分析与送交接口\n"
        tree += f"└── SAIG-T01-参赛提交/{self.code}/\n    ├── 一页说明.pdf\n    ├── 自测记录.json\n    ├── 5分钟演示流程.md\n    └── 截图/                  五张合成页面截图"
        self.document("项目目录与交付入口", "目录条目在录制时从本题目录读取", [
            {"heading": "本地目录", "body": tree, "code": True},
            {"heading": "前后端、启动与数据存储", "body": "完整解压后双击根目录 启动.cmd，Chrome 打开本机回环地址。各题 HTML/CSS/JavaScript 是 frontend；T01/server.py 与 vision.py 是 backend。前端经 POST /api/analyze 调用后端，不直连数据库。本项目没有数据库，人工送交的缩略图、时间和点位保存在同一 Chrome 的 localStorage，可在 #10 删除。"},
        ])
        self.hold("本地目录、启动入口和离线运行方式", 30, "本地目录")

    def show_source(self, front_path, front_start, front_end, back_path, back_start, back_end):
        self.document("前后端源码", "文件内容在录制时从工作区读取", [
            {"heading": f"前端 {front_path} 第 {front_start}–{front_end} 行", "body": file_lines(front_path, front_start, front_end), "code": True},
            {"heading": f"后端服务 {back_path} 第 {back_start}–{back_end} 行", "body": file_lines(back_path, back_start, back_end), "code": True},
            {"heading": "后端路由 T01/server.py 第 100–146 行", "body": file_lines("T01/server.py", 100, 146), "code": True},
            {"heading": "请求链路与存储", "body": "前端整理图片与条件，经公共 Desk.read 调用 POST /api/analyze。后端检查同源、图片格式和大小，在本机内存中运行 ONNX 模型并返回 JSON。前端不连接数据库，人工确认后才通过 Desk.link 写入本机 localStorage。"},
        ])
        self.hold("前端交互与本机模型接口的真实源码", 30, "前后端源码")

    def show_git(self):
        def command(*args):
            result = subprocess.run(["git", *args], cwd=REPOSITORY, capture_output=True, text=True,
                                    encoding="utf-8", errors="replace", timeout=15)
            return (result.stdout or result.stderr).strip()
        url = os.environ.get("SAIG_REPO_URL", "").strip()
        address = url or "未设置 SAIG_REPO_URL。提交时使用实际可访问的仓库地址。"
        status = "来自 SAIG_REPO_URL" if url else "录屏环境未确认公开状态"
        verification_path = WORK / "remote-main-verification.json"
        verification = json.loads(verification_path.read_text(encoding="utf-8")) if verification_path.is_file() else {}
        body = f"本地目录：{REPOSITORY}\n分支：{command('branch', '--show-current')}\n最近提交：{command('log', '-1', '--oneline')}\nremote：{command('remote', '-v') or '尚未配置'}\n\nGitHub 地址：{address}\n地址状态：{status}\n\n录屏启动前已用 git ls-remote 独立核对公开远端 main：{verification.get('remoteCommit', '尚未核对')}\n核对时间：{verification.get('checkedAt', '尚未核对')}"
        self.document("Git / GitHub", "以下信息由本地 Git 命令读取", [{"heading": "代码仓库", "body": body}])
        self.check("本地提交已读取", re.search(r"最近提交：[0-9a-f]{7,40} ", body) is not None)
        local_commit = command("rev-parse", "HEAD")
        self.check("录制前独立核对视频对应公开提交", url == "https://github.com/Louisjeiome1/saig-t01-safe-street"
                   and verification.get("remoteCommit") == local_commit and verification.get("localCommit") == local_commit)
        self.hold("本地提交、仓库地址与源码提交说明", 30, "Git / GitHub")

    def return_to_product(self):
        self.goto(f"/{self.code}/")
        self.check("返回真实产品页面", self.page.locator("h1").first.is_visible())

    def show_ai_declaration(self, model_text, limitation):
        self.document("AI 使用与验收声明", "参赛者负责需求取舍、代码复核与现场验收", [
            {"heading": "AI 辅助与模型使用", "body": f"编程助手参与代码编写、修改、测试脚本与说明整理。\n\n{model_text}\n\n不调用云端大模型生成识别结论。提示由人核对后送交 #10，不做人脸识别、身份比对或自动处置。"},
            {"heading": "技术来源与引用", "body": "RF-DETR Medium ONNX\nhttps://huggingface.co/onnx-community/rfdetr_medium-ONNX\n固定提交 8553cefdd984bbaeb9d9ca8743d6a6a1c3e29dce\n\nMediaPipe Pose 与 MobileNetV2 ONNX\nhttps://github.com/opencv/opencv_zoo\n\n公开图片验证使用 COCO 2017 validation\nhttps://cocodataset.org/#download\n逐图许可见随包 公开图片许可清单.json，模型完整许可证见 T01/models/。"},
            {"heading": "随包原始文件", "body": file_lines("模型与素材许可.md", 1, 19)},
            {"heading": "验收边界", "body": limitation + "\n合成素材、公开图片与真实事件分别记录。功能检查不能当作真实识别准确率或比赛分数。"},
        ])
        self.hold("AI 使用、隐私边界与待完成的现场验证", 15, "AI 声明")

    def board(self):
        self.goto("/10/")
        self.page.locator("[data-source=sent]").click()
        self.page.wait_for_timeout(800)
        record = self.page.evaluate("code => Desk.list().find(item => item.code === code)", self.code)
        self.check("#10 收到人工送交证据", record is not None)
        self.page.locator("#detail-img").evaluate("image => image.decode()")
        return record

    def confirm_on_board(self, seconds=15):
        page = self.page
        page.fill("#operator", "A01")
        page.fill("#note", "录屏演示：人工核对画面与点位")
        page.click('[data-action="confirmed"]')
        page.click("#commit10")
        page.locator("#detail-status").filter(has_text="已确认").wait_for()
        self.check("人工确认与操作记录已保存", "A01" in page.locator("#history-list").inner_text())
        self.hold("值班员核对后确认，记录操作人和时间", seconds, "完整演示")

    def finish(self, existing_video=None):
        if existing_video:
            destination = Path(existing_video).resolve()
        else:
            source = self.page.video.path()
            self.context.close()
            self.browser.close()
            self.playwright.stop()
            self.context = self.browser = self.playwright = None
            destination = self.video_dir / f"{self.code}.webm"
            if destination.exists():
                destination.unlink()
            Path(source).replace(destination)
        probe = subprocess.run([str(FFMPEG), "-v", "error", "-i", str(destination), "-map", "0:v:0",
                                "-c", "copy", "-f", "webm", "-y", "NUL"], capture_output=True, text=True,
                               encoding="utf-8", errors="replace", timeout=120)
        if probe.returncode:
            raise RuntimeError(probe.stderr)
        info = subprocess.run([str(FFMPEG), "-hide_banner", "-i", str(destination)],
                              capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
        stream = re.search(r"Video:\s*([^,\s]+).*?(\d{2,5})x(\d{2,5})", info.stderr)
        stamp = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", info.stderr)
        if not stream or not stamp:
            raise RuntimeError("无法读取 WebM 视频流或时长")
        duration = int(stamp[1]) * 3600 + int(stamp[2]) * 60 + float(stamp[3])
        selected = [duration * fraction for fraction in (.04, .16, .27, .39, .62, .96)]
        hashes = []
        for index, second in enumerate(selected):
            frame = self.preview_dir / f"{self.code}-frame-{index + 1}.png"
            subprocess.run([str(FFMPEG), "-v", "error", "-ss", f"{second:.3f}", "-i", str(destination),
                            "-frames:v", "1", "-y", str(frame)], check=True, capture_output=True, timeout=40)
            hashes.append(hashlib.sha256(frame.read_bytes()).hexdigest())
        from PIL import Image, ImageDraw
        sheet = Image.new("RGB", (1440, 1060), "#f4f7f9")
        draw = ImageDraw.Draw(sheet)
        for index, second in enumerate(selected):
            with Image.open(self.preview_dir / f"{self.code}-frame-{index + 1}.png") as frame:
                x, y = (index % 2) * 720, (index // 2) * 353
                sheet.paste(frame.convert("RGB").resize((710, 493)), (x + 5, y + 25))
                draw.text((x + 10, y + 5), f"{int(second // 60):02d}:{int(second % 60):02d}", fill="#143d49")
        montage = self.preview_dir / f"{self.code}-contact.jpg"
        sheet.save(montage, quality=90)
        self.check("WebM 时长在 3–5 分钟", 180 <= duration <= 300, round(duration, 3))
        self.check("抽样画面具有变化", len(set(hashes)) == 6, len(set(hashes)))
        self.check("页面无运行时异常", not self.errors, self.errors)
        self.check("没有第三方网络请求", not self.external_requests, self.external_requests)
        frames = [int(value) for value in re.findall(r"frame=\s*(\d+)", probe.stderr)]
        payload = {
            "topic": self.code, "title": self.title, "passed": all(row["passed"] for row in self.checks),
            "video": destination.relative_to(ROOT).as_posix(),
            "videoSha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
            "durationSeconds": round(duration, 3),
            "metadata": {"codec": stream[1], "width": int(stream[2]), "height": int(stream[3]),
                         "decodedFrames": max(frames, default=0), "sizeBytes": destination.stat().st_size},
            "recordingMethod": "Playwright Chromium 真实页面与控件录制；源码说明页直接读取本机文件与 Git 命令输出",
            "manualReviewRequired": True, "repoUrl": os.environ.get("SAIG_REPO_URL", "").strip(),
            "previewMontage": montage.relative_to(ROOT).as_posix(), "previewFrameSha256": hashes,
            "timeline": self.timeline, "checks": self.checks, "scriptErrors": self.errors,
            "externalRequests": self.external_requests, "generatedAt": datetime.now().isoformat(timespec="seconds"),
            "limitations": "录屏功能演示不替代导师换图、真实事件测试或现场评分。",
            "displayedProductCommit": subprocess.check_output(
                ["git", "log", "-1", "--format=%H %s"], cwd=REPOSITORY, text=True,
            ).strip(),
        }
        (self.out / f"{self.code}-result.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"#{self.code} VIDEO {destination} {duration:.3f}s", flush=True)
        return payload
