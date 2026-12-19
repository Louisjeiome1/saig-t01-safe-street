"""Record #09 with real Chinese queries, exports and a Desk submission."""
import os
import sys
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import Demo, file_lines


def run():
    with Demo("09", "一句话检索抓拍图片", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/09/")
        demo.check("本机服务与 #09 入口就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.hold("赛题 #09：用中文描述时间、点位、衣着和物件，检索合成图库供人工复核", 12)
        demo.check("默认示例返回衣着与黑包相符候选", page.locator(".result").count() == 6)
        demo.hold("默认问题检索红衣黑包，结果保留点位、抓拍时间和外观说明", 12)
        page.fill("#query", "在东桥，早上八点到九点之间，找穿米色衣服、手拿绿手包的行人")
        page.click("#search-btn")
        demo.check("自然中文时间与外观查询命中预期帧",
                   page.locator(".result").count() == 1 and "08:16:00" in page.locator(".result").inner_text())
        demo.hold("输入早晨时段、东桥、米色衣服和绿色手提包，页面列出已识别条件", 15)
        page.fill("#query", "C4 晚上十一点半到凌晨一点之间，米色外套配蓝裤子、手拿着绿色手提包")
        page.click("#search-btn")
        demo.check("跨夜时间窗只保留对应候选",
                   page.locator(".result").count() == 1 and "23:47:00" in page.locator(".result").inner_text())
        demo.hold("跨夜时间按每天本地时段处理，条件不会与无关目标拼接", 13)
        page.fill("#query", "不要穿红色上衣的人")
        page.click("#search-btn")
        demo.check("否定条件明确拒绝而非猜测", page.locator(".result").count() == 0
                   and "暂不支持" in page.locator("#terms").inner_text())
        demo.hold("否定、排除、多选与未知条件会显示原因，不输出误导候选", 10)
        page.fill("#query", "红色上衣")
        page.select_option("#camera", "C2")
        page.fill("#from-time", "2026-12-18T16:00:00")
        page.fill("#to-time", "2026-12-18T18:50:00")
        page.click("#search-btn")
        demo.check("点位和时间筛选取交集", page.locator(".result").count() == 2)
        demo.hold("叠加 C2 与起止时间筛选，候选缩至两张", 11)
        with page.expect_download() as event:
            page.click("#export-images")
        download = event.value
        with ZipFile(download.path()) as archive:
            demo.check("一键导出真实 ZIP 且两张 JPEG 完整",
                       len(archive.namelist()) == 2 and archive.testzip() is None
                       and all(archive.read(name).startswith(b"\xff\xd8") for name in archive.namelist()))
        download.delete()
        demo.hold("导出当前候选 ZIP，文件名仅使用序号，不携带原始文件名", 10)
        page.get_by_role("button", name="查看与复核").first.click()
        demo.check("放大候选可核对完整抓拍时间与外观", page.locator("#detail").is_visible())
        demo.hold("打开候选详情，人工确认后才允许送交 #10", 10)
        page.click("#review")
        page.wait_for_function("Desk.list().length === 1")
        record = page.evaluate("Desk.list()[0]")
        demo.check("Desk 保存当前候选及 C2 点位", record["code"] == "09" and record["camera"] == "C2")
        saved = demo.review_board()
        demo.check("#10 显示相同证据编号与检索说明", saved["id"] == record["id"] and saved["code"] == "09")
        demo.hold("复核看板读取真实送交记录，候选仍需人工定性", 11)
        demo.show_directory()
        demo.hold("真实项目目录、公共前后端、单题启动和交付文件", 15)
        demo.document("前端关键逻辑", "09/app.js：中文条件解析与索引检索",
                      [{"heading": "parse：显式拒绝不支持的条件", "body": file_lines("09/app.js", 345, 383), "code": True},
                       {"heading": "请求与结果链路", "body": "输入查询词 → parse() 生成时间、点位和外观条件 → find() 在合成或本地索引中筛选 → 展示可识别条件和候选。批量换图经 Desk.read POST /api/analyze?mode=09，前端不连接数据库。"}])
        demo.hold("阅读真实中文解析源码，说明支持范围与拒绝机制", 18)
        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        demo.hold("解析结果必须可见，候选只供人工核对", 7)
        demo.document("本机后端服务", "T01/server.py 与 T01/vision.py：同源图片分析接口",
                      [{"heading": "POST /api/analyze", "body": file_lines("T01/server.py", 111, 146), "code": True},
                       {"heading": "衣物与物件颜色提取", "body": file_lines("T01/vision.py", 243, 258), "code": True}])
        demo.hold("本机服务接收图片并调用 ONNX，检索在浏览器内完成", 20)
        demo.show_git_and_ai(
            "本地换图使用 RF-DETR Medium ONNX 产生外观候选并提取颜色。中文解析、时间筛选、物件归属、排序和 ZIP 导出由本项目 JavaScript 实现，没有调用云端大模型替用户编造查询结果。RF-DETR Medium 使用 Apache-2.0，来源和哈希随包记录。编程助手参与代码、测试和文档，参赛者负责复核。",
            "自然语言支持范围以页面词典为准，不是任意语义理解。否定、多选、未识别条件会拒绝检索。固定合成图库的前五命中不代表真实图片检索性能，物件归属和颜色需要人工复核，也未完成导师现场换图。")
        demo.hold("Git/GitHub、AI 辅助开发声明和中文解析支持边界", 20)
        return demo.finish()


if __name__ == "__main__":
    run()
