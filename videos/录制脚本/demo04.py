"""Record #04 using real page controls and the local image-analysis service."""
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import ROOT, DEMOS, Demo, file_lines


def make_import_image():
    folder = DEMOS / "assets"
    folder.mkdir(exist_ok=True)
    path = folder / "04-import.png"
    image = Image.new("RGB", (960, 540), "#dce9ee")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 380, 960, 540), fill="#b0c5b4")
    draw.text((28, 24), "AI SYNTHETIC DEMO / SINGLE FRAME", fill="#173e4a")
    for center in (400, 560):
        draw.ellipse((center - 18, 110, center + 18, 146), outline="#176c67", width=6)
        draw.line((center, 146, center, 280), fill="#176c67", width=7)
        draw.line((center, 180, center - 65, 220), fill="#176c67", width=7)
        draw.line((center, 180, center + 65, 220), fill="#176c67", width=7)
        draw.line((center, 280, center - 40, 365), fill="#176c67", width=7)
        draw.line((center, 280, center + 40, 365), fill="#176c67", width=7)
    image.save(path)
    return path


def run():
    image = make_import_image()
    with Demo("04", "激烈肢体冲突提示", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/")
        demo.hold("十题本机入口，确认无需公网", 8)
        demo.goto("/04/")
        demo.check("本机模型服务就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.hold("本题标题、匿名关节提示和人工复核入口", 14)
        page.select_option("#camera", "C2")
        page.fill("#gap", "0.7")
        page.fill("#motionThreshold", "0.065")
        page.fill("#at", "2026-12-19T23:59:57")
        page.click("#run")
        demo.check("合成冲突形成风险提示", page.locator("#link").is_enabled())
        demo.check("前后各五帧加中心帧共 11 张", page.locator("#strip canvas").count() == 11)
        demo.hold("设置点位、帧间隔、起始时间和运动阈值后分析", 16)
        page.locator("#eventCard").scroll_into_view_if_needed()
        demo.check("跨日中心帧时间正确", "2026-12-20 00:00:00.5" in page.locator("#eventCard").inner_text())
        demo.hold("中心帧、点位、跨日时间和运动指标", 14)
        page.locator("#strip").scroll_into_view_if_needed()
        demo.hold("前后各五张抓拍，中心触发帧突出显示", 14)
        page.evaluate("window.scrollTo(0,0)")
        page.select_option("#kind", "play")
        page.click("#run")
        demo.check("打闹对照不触发", not page.locator("#link").is_enabled())
        demo.hold("打闹对照撤下事件证据", 9)
        page.select_option("#kind", "dance")
        page.click("#run")
        demo.check("舞蹈对照不触发", not page.locator("#link").is_enabled())
        demo.hold("同步舞蹈对照", 9)
        page.select_option("#kind", "hug")
        page.click("#run")
        demo.hold("拥抱对照", 9)
        page.select_option("#kind", "interrupted")
        page.click("#run")
        demo.check("姿态中断不拼接证据", "时序证据不足" in page.locator("#result").inner_text())
        demo.hold("姿态中断只报告证据不足，不能拼接抓拍", 12)
        page.set_input_files("#files", str(image))
        page.wait_for_function("() => document.querySelector('#sourceLabel').textContent.includes('本地图片')", timeout=70000)
        page.click("#run")
        demo.check("真实本机分析返回且不作事件定性", page.locator("#view").get_attribute("aria-label").startswith("本地图片"))
        demo.check("单张图片缺少连续时序", not page.locator("#link").is_enabled())
        demo.hold("导入合成静态图，实际调用本机模型；单张不足以判断连续行为", 18)
        page.select_option("#source", "demo")
        page.select_option("#kind", "fight")
        page.click("#run")
        demo.hold("回到明确标识的合成冲突序列，准备人工送交", 10)
        page.click("#link")
        page.wait_for_timeout(600)
        demo.hold("操作人确认保存画面、时间和点位", 8)
        record = demo.review_board()
        demo.check("证据标题标识合成演练", "合成演练" in record["title"])
        demo.hold("#10 查看本题证据、时间、点位与来源", 12)
        demo.show_directory()
        demo.hold("真实项目目录、启动入口、说明和截图", 15)
        demo.document("前端源码", "04/app.js：匿名关节配对、连续窗口与不对称运动",
                      [{"heading": "04/app.js 第 268–378 行（实际文件节选）", "body": file_lines("04/app.js", 268, 378), "code": True}])
        demo.hold("阅读相邻帧人物配对与运动计算", 14)
        demo.document("本机模型接口", "T01/web/desk.js 与 T01/vision.py：静态图只在回环地址分析",
                      [{"heading": "公共前端 Desk.read", "body": file_lines("T01/web/desk.js", 77, 100), "code": True},
                       {"heading": "后端 ONNX 会话与分析", "body": file_lines("T01/vision.py", 141, 160) + "\n\n" + file_lines("T01/vision.py", 244, 266), "code": True}])
        demo.hold("前端调用本机接口，后端加载 RF-DETR 和 MediaPipe Pose", 14)
        demo.show_git_and_ai("本地图片由 RF-DETR Medium 生成人体候选，MediaPipe Pose 生成匿名关节。合成演练的关节序列与运动窗口规则由项目脚本生成。两个模型均按 Apache-2.0 使用，固定来源、版本、哈希和许可证在正式包中。",
                              "真实冲突与正常接触事件集尚未建立。当前合成触发与 39 项浏览器功能检查不能证明真实冲突召回率达到 80%，单张处理速度需由导师换图复测。")
        demo.hold("Git 实际状态、AI 辅助声明与未完成的现场验证", 20)
        return demo.finish()


if __name__ == "__main__":
    run()
