"""Record #07 through the real product controls without changing product code."""
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import Demo, file_lines


def run():
    with Demo("07", "人与物图片轨迹溯源", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/07/")
        demo.check("本机服务与 #07 入口就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.hold("赛题 #07：从衣着或随身物件寻找相似抓拍，所有候选均须人工复核", 12)
        demo.check("十二张合成图覆盖四个虚拟点位", page.locator("#library button").count() == 12)
        demo.check("默认候选按完整抓拍时间升序", page.locator("#timeline time, #timeline button").count() == 4)
        demo.hold("默认查询图与四点位候选；画面明确标注合成图，不代表真实跨摄像头识别性能", 14)
        page.click("#import")
        demo.check("本地批量导入需要点位、起始时间和帧间隔", page.locator("#batch").is_visible())
        demo.hold("授权静态图片通过统一本机接口分析，页内图库不持久保存原始图片", 12)
        page.click("#import")
        page.locator("#map button").last.click()
        demo.check("点位按钮联动候选证据", "C4" in page.locator("#caption").inner_text())
        demo.hold("点击东桥点位，地图、时间线和证据图使用同一候选索引", 12)
        page.locator("#timeline button").nth(1).click()
        demo.check("时间线反向选择林荫路", "C2" in page.locator("#caption").inner_text())
        demo.hold("从时间线选择另一帧，核对点位、完整日期时间和外观", 12)
        page.locator(".desk-toast").first.wait_for(state="hidden", timeout=10000)
        canvas = page.locator("#photo").bounding_box()
        page.locator("#photo").click(position={"x": canvas["width"] * 0.84, "y": canvas["height"] * 0.71})
        demo.check("点选独立行李箱目标", page.input_value("#kind") == "suitcase", page.inner_text("#caption"))
        page.select_option("#color", "灰")
        page.click("#search")
        demo.check("物件独立检索保留对应外观候选", "灰行李箱" in page.locator("#caption").inner_text())
        demo.hold("改查灰色行李箱，类别与颜色只作为外观条件，不与无关人物自动串联", 15)
        page.locator("#map button").first.click()
        demo.check("物件候选同样支持地图切换", "C1" in page.locator("#caption").inner_text())
        demo.hold("逐张人工核对候选，外观相似不能确认同一人或同一物", 10)
        page.click("#review")
        page.wait_for_function("Desk.list().length === 1")
        record = page.evaluate("Desk.list()[0]")
        demo.check("确认后由 Desk 保存本题、点位、时间和 JPEG 证据",
                   record["code"] == "07" and record["image"].startswith("data:image/jpeg;base64,"))
        demo.hold("操作人确认后送交 #10，未确认不会写入复核记录", 8)
        saved = demo.review_board()
        demo.check("#10 证据编号、来源题号和说明一致",
                   saved["id"] == record["id"] and saved["code"] == "07" and "行李箱" in saved["title"])
        demo.hold("复核看板读取同一条真实 Desk 送交记录", 12)
        demo.show_directory()
        demo.hold("展示真实项目目录、统一启动服务、单题页面和交付入口", 15)
        demo.document("前端关键逻辑", "07/app.js：物件关联与按时间生成候选",
                      [{"heading": "indexFrame：物件只关联到合理范围内的行人", "body": file_lines("07/app.js", 86, 119), "code": True},
                       {"heading": "search：先按外观取前五，再按抓拍时间绘制轨迹", "body": file_lines("07/app.js", 293, 310), "code": True},
                       {"heading": "请求与结果链路", "body": "页面按钮和点选 → 07/app.js 整理目标 → 批量换图时经 T01/web/desk.js POST /api/analyze?mode=07 → 本机模型返回候选框与颜色 → search() 按外观条件和时间组织候选。前端不连接数据库。"}])
        demo.hold("阅读真实前端源码，说明物件归属与检索流程", 18)
        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        demo.hold("候选只供复核，不能将合成命中表述为真实跨镜召回", 7)
        demo.document("本机后端服务", "T01/server.py 与 T01/vision.py：同源校验和 ONNX 分析",
                      [{"heading": "POST /api/analyze", "body": file_lines("T01/server.py", 111, 146), "code": True},
                       {"heading": "模型输出与颜色特征", "body": file_lines("T01/vision.py", 155, 197), "code": True}])
        demo.hold("后端读取静态图片，在本机内存中调用模型并返回 JSON", 20)
        demo.show_git_and_ai(
            "本地换图使用 RF-DETR Medium ONNX 生成行人、车辆与随身物件候选，再提取衣物和物件颜色。合成图库由项目 Canvas 绘制。RF-DETR Medium 使用 Apache-2.0，固定提交、模型哈希与技术来源记录在正式包的模型与素材许可文件中。编程助手参与开发和验收，参赛者负责人工判断与提交。",
            "页面先按外观相似度取前五，再按抓拍时间绘制轨迹。同源变换 8 源共 32 个视图的前五找回为 25/32，低于 80% 目标，也不能证明真实跨摄像头性能。合成候选找回、固定图像索引速度和浏览器检查不等于真实跨镜准确率。点位和时间由操作人填写，遮挡、光照和物件归属均需人工复核。")
        demo.hold("Git/GitHub 对应信息、AI 辅助开发声明与真实场景验证边界", 20)
        return demo.finish()


if __name__ == "__main__":
    run()
