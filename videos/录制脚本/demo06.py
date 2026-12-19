"""Record #06 with explicit limits on general-knife and long-knife claims."""
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import DEMOS, Demo, file_lines


def make_import_image():
    folder = DEMOS / "assets"
    folder.mkdir(exist_ok=True)
    path = folder / "06-import.png"
    image = Image.new("RGB", (960, 540), "#d3dee5")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 365, 960, 540), fill="#8a9a8b")
    draw.text((24, 24), "AI SYNTHETIC DEMO / LOCAL MODEL INPUT", fill="#153d48")
    draw.ellipse((390, 110, 440, 160), fill="#cba769")
    draw.line((415, 160, 415, 315), fill="#b89c67", width=20)
    draw.line((415, 200, 470, 270), fill="#b89c67", width=14)
    draw.line((415, 315, 370, 395), fill="#b89c67", width=17)
    draw.line((415, 315, 455, 395), fill="#b89c67", width=17)
    draw.line((465, 266, 552, 176), fill="#c4c8ca", width=13)
    draw.line((542, 187, 566, 165), fill="#675040", width=14)
    image.save(path)
    return path


def run():
    image = make_import_image()
    with Demo("06", "管制刀具类物品识别", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/06/")
        demo.check("本机识别服务就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.hold("页面明确标注仅作提示、需人工复核", 12)
        page.select_option("#sceneSelect", "0")
        demo.check("合成刀具候选有来源标识", "[合成]" in page.locator("#resultBox").inner_text())
        demo.hold("S1 合成刀具候选、置信度与默认抓拍时间", 12)
        page.locator(".t06-result-item").first.click()
        demo.check("点选结果打开局部放大", page.locator("#zoomBox").is_visible())
        demo.hold("点击候选打开局部放大图，由人核对细节", 12)
        page.evaluate("() => {const slider=document.getElementById('threshSlider');slider.value='90';slider.dispatchEvent(new Event('input'));}")
        demo.check("提高阈值后候选被排除", "排除" in page.locator("#resultBox").inner_text())
        demo.hold("置信度阈值提高到 90%，候选低于阈值", 10)
        page.evaluate("() => {const slider=document.getElementById('threshSlider');slider.value='25';slider.dispatchEvent(new Event('input'));}")
        page.select_option("#sceneSelect", "2")
        demo.check("雨伞场景显示排除理由", "排除" in page.locator("#resultBox").inner_text())
        demo.hold("切换雨伞对照，显示形状和局部纹理排除理由", 12)
        page.select_option("#sceneSelect", "6")
        demo.check("混合场景保留候选与排除项", "疑似刀具" in page.locator("#resultBox").inner_text() and "排除" in page.locator("#resultBox").inner_text())
        demo.hold("混合合成场景同时呈现刀具候选与雨伞排除", 12)
        page.fill("#captureAt", "2026-12-20T21:05:30")
        page.dispatch_event("#captureAt", "change")
        page.select_option("#camera", "C2")
        page.wait_for_function("() => document.querySelector('#resultBox').innerText.includes('2026-12-20 21:05:30')")
        page.wait_for_function("() => document.querySelector('#resultBox').innerText.includes('C2')")
        demo.check("抓拍时间和点位更新", "2026-12-20 21:05:30" in page.locator("#resultBox").inner_text() and "C2" in page.locator("#resultBox").inner_text(),
                   page.locator("#resultBox").inner_text())
        demo.hold("操作人修正抓拍时间与点位，画面和结果同步", 12)
        page.set_input_files("#fileInput", str(image))
        page.wait_for_function("() => document.querySelector('#fileLabel').textContent.includes('已载入')", timeout=70000)
        demo.check("本机真实模型接口返回", "ms" in page.locator("#fileLabel").inner_text())
        demo.hold("导入合成静态图，真实调用本机 RF-DETR 与 MobileNetV2", 16)
        demo.hold("本次导入只展示实际返回，不以合成预设推断检出结果", 10)
        page.select_option("#sceneSelect", "6")
        page.fill("#captureAt", "2026-12-20T21:05:30")
        page.dispatch_event("#captureAt", "change")
        page.locator(".t06-result-item").first.click()
        demo.hold("返回合成混合场景，准备送交合成证据供人工复核", 8)
        page.click("#btnSendReview")
        page.wait_for_timeout(500)
        demo.check("送交复核写入日志", "复核" in page.locator("#logList").inner_text())
        demo.hold("操作人确认送交，日志记录复核动作", 9)
        record = demo.review_board()
        demo.check("证据时间沿用输入时间", record["at"] == "2026-12-20T21:05:30", record["at"])
        demo.hold("#10 核对合成证据、抓拍时间、点位和候选置信度", 12)
        demo.show_directory()
        demo.hold("真实目录、启动入口、一页说明与五张截图", 12)
        demo.document("前端源码", "06/app.js：合成规则演示与本机模型候选分开处理",
                      [{"heading": "合成演示计分入口（实际文件节选）", "body": file_lines("06/app.js", 427, 450), "code": True},
                       {"heading": "本地图片真实调用本机接口", "body": file_lines("06/app.js", 452, 505), "code": True}])
        demo.hold("前端合成规则只用于演示，本地图片通过 Desk.read", 17)
        demo.document("局部放大与人工送交", "候选置信度不能代替实物定性",
                      [{"heading": "局部放大（06/app.js 第 397–422 行）", "body": file_lines("06/app.js", 397, 422), "code": True},
                       {"heading": "送交保存抓拍时间", "body": file_lines("06/app.js", 572, 601), "code": True},
                       {"heading": "公共 Desk.link 人工确认", "body": file_lines("T01/web/desk.js", 134, 190), "code": True}])
        demo.hold("证据图、置信度、时间和点位只在人工确认后保存", 14)
        demo.document("本机识别后端", "T01/server.py 与 T01/vision.py：同源图片分析接口",
                      [{"heading": "POST /api/analyze", "body": file_lines("T01/server.py", 111, 146), "code": True},
                       {"heading": "刀具候选及辅助类别", "body": file_lines("T01/vision.py", 243, 270), "code": True}])
        demo.hold("图片在本机后端调用 ONNX，返回候选供人工核对", 12)
        demo.show_git_and_ai("本地图片由 RF-DETR Medium 生成一般 knife 类别候选，MobileNetV2 辅助类别过滤，二者均 Apache-2.0。单张导入图保留模型返回的刀具候选进入人工复核，不使用多视图合并权重压低独有候选。合成场景使用项目内几何与纹理评分脚本，不代表实物识别性能。模型来源、固定版本、哈希和许可证在正式包。",
                              "阈值 25% 的一般刀具定位自测为 sample 9/10、holdout 15/18、reserve 2/7。reserve 刀具框最长边 18–42 像素，远处小刀具定位明显不足。这些数据不能证明道具长刀召回达到 80%，也不能据此判断管制属性或持有人身份。")
        demo.hold("Git、AI 声明、实测数字与长刀指标尚未证实", 20)
        return demo.finish()


if __name__ == "__main__":
    run()
