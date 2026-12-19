"""Record #08 using only the product's two permitted hint categories."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import Demo, file_lines


def change(page, selector, value):
    page.fill(selector, value)
    page.dispatch_event(selector, "change")


def run():
    with Demo("08", "全脸遮挡与超大件包裹持续提示", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/08/")
        demo.check("本机服务与 #08 入口就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.hold("赛题 #08：仅为全脸遮挡和超大件不明包裹提供持续停留候选，结果由人决定", 12)
        page.select_option("#sceneSelect", "0")
        demo.check("提示默认关闭", not page.locator("#alertToggle").is_checked())
        demo.check("关闭时不显示持续提示或送交入口",
                   not page.locator("#sustainedBadge").is_visible() and not page.locator("#reviewActions").is_visible())
        demo.hold("合成全脸遮挡序列已载入，默认关闭状态下不会发出提示", 12)
        page.locator("#alertToggle").check()
        for frame in (2, 3):
            page.click("#btnNextFrame")
            demo.check(f"逐帧浏览到第 {frame} 帧", page.locator("#frameInfo").inner_text().startswith(f"{frame} /"))
        demo.check("满足连续三帧和夜间时段后提示", page.locator("#sustainedBadge").is_visible())
        demo.check("证据时间为连续轨迹末帧", "23:16:00" in page.locator("#resultBox").inner_text())
        demo.hold("人工开启后，同类型、位置与尺寸接近的相邻帧形成连续轨迹", 15)
        change(page, "#timeStart", "08:00")
        change(page, "#timeEnd", "18:00")
        demo.check("白天窗口不提示夜间抓拍", not page.locator("#sustainedBadge").is_visible())
        demo.hold("改为白天时段后，23:16 的触发帧不会进入提示", 10)
        change(page, "#timeStart", "22:00")
        change(page, "#timeEnd", "06:00")
        demo.check("跨日夜间窗口恢复提示", page.locator("#sustainedBadge").is_visible())
        demo.hold("恢复 22:00 至次日 06:00 的跨日窗口", 9)
        page.select_option("#sceneSelect", "2")
        demo.check("面部可见场景不需提示", "不需提示" in page.locator("#resultBox").inner_text())
        demo.check("正常画面对照无持续提示", not page.locator("#sustainedBadge").is_visible())
        demo.hold("面部可见对照只显示不需提示，不根据服饰、身份或风格分类", 11)
        page.select_option("#sceneSelect", "5")
        demo.check("单帧候选不满足持续要求", not page.locator("#sustainedBadge").is_visible())
        demo.hold("单帧候选不会跨无关帧拼接为持续停留", 9)
        page.select_option("#sceneSelect", "0")
        page.locator("#alertToggle").check()
        demo.check("回到合成遮挡序列可再次核对", page.locator("#btnSendReview").is_enabled())
        page.click("#btnSendReview")
        page.wait_for_function("Desk.list().length === 1")
        record = page.evaluate("Desk.list()[0]")
        demo.check("Desk 证据使用第三帧时间",
                   record["code"] == "08" and record["at"].endswith("T23:16:00"))
        demo.hold("操作人确认送交，证据画面和抓拍时间来自同一触发帧", 10)
        saved = demo.review_board()
        demo.check("#10 保存相同的遮挡提示证据",
                   saved["id"] == record["id"] and "全脸遮挡" in saved["detail"])
        demo.hold("看板收到真实 Desk 送交记录，仍需人工确认或标记误报", 11)
        demo.show_directory()
        demo.hold("真实目录、离线模型、启动入口和交付文件", 15)
        demo.document("前端关键逻辑", "08/app.js：相邻帧一对一轨迹关联",
                      [{"heading": "sameObject 与候选配对", "body": file_lines("08/app.js", 452, 505), "code": True},
                       {"heading": "默认关闭与时段门控", "body": "alertToggle 由操作员手动开启。checkSustained 只在相邻帧之间按同类型、空间距离和框尺寸配对。evaluateAlert 使用触发帧抓拍时间判断时段。普通服饰不是提示类别。"}])
        demo.hold("阅读真实前端源码，说明为何不会跨对象或断帧拼接", 18)
        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        demo.hold("查看提示门槛与人工复核边界", 7)
        demo.document("本机后端服务", "T01/server.py 与 T01/vision.py：图片在本机分析",
                      [{"heading": "POST /api/analyze", "body": file_lines("T01/server.py", 111, 146), "code": True},
                       {"heading": "模型候选映射", "body": file_lines("T01/vision.py", 243, 270), "code": True}])
        demo.hold("前端通过回环 API 请求本机模型，后端返回候选与 hints", 20)
        demo.show_git_and_ai(
            "本地换图使用 RF-DETR Medium ONNX 和 MobileNetV2 ONNX 产生候选，页面只把 cover 映射为全脸遮挡，把 parcel 映射为大件包裹。合成序列由项目脚本绘制并预设几何候选。两个模型均按 Apache-2.0 使用，来源和哈希随正式包记录。编程助手参与开发和验收，所有提示由操作员复核。",
            "合成图不能证明真实全脸遮挡或超大包裹识别性能。超大件候选由模型提示判定，页面没有独立包裹尺寸阈值。演示不依据民族、宗教、汉服、cosplay、普通帽子、口罩或其他服饰风格提示，也未进行真实监控验证。")
        demo.hold("Git/GitHub、AI 使用声明和尚未完成的实图能力验证", 20)
        return demo.finish()


if __name__ == "__main__":
    run()
