"""Record topic 03 with explicit synthetic-event and local-image boundaries."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo01_03_lib import Recorder, arguments, coco_samples


def run():
    args = arguments()
    images = coco_samples(3)
    with Recorder("03", "有人晕倒、跌倒识别", args.port, args.out) as demo:
        page = demo.page
        demo.goto("/")
        demo.hold("十题统一入口与本地离线运行", 5, "产品介绍")
        demo.goto("/03/")
        demo.check("本机姿态模型服务就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.check("持续倒地演练产生人工复核提示", page.locator("#link").is_enabled())
        demo.check("两张时序抓拍可见", page.locator("#captures canvas").count() == 2)
        demo.hold("匿名关节、连续倒地阈值与前后两张证据", 25, "产品介绍")
        demo.show_directory()
        demo.show_source("03/app.js", 469, 519, "T01/vision.py", 155, 197)
        demo.show_git()
        demo.return_to_product()

        page.select_option("#camera", "C4")
        page.fill("#at", "2026-12-19T23:59:50")
        page.fill("#gap", "0.8")
        page.fill("#threshold", "10")
        page.click("#run")
        demo.check("跨日时间对准触发帧", "2026-12-20 00:00:00.4" in page.locator("#eventCard").inner_text())
        demo.hold("设置点位、0.8 秒间隔和 10 秒阈值，检查跨日时间", 20, "完整演示")
        page.locator("#captures").scroll_into_view_if_needed()
        demo.hold("连续起点与触发抓拍对应同一轨迹", 12, "完整演示")
        page.evaluate("window.scrollTo(0,0)")
        page.select_option("#kind", "sit")
        demo.check("坐姿对照不触发", not page.locator("#link").is_enabled())
        demo.hold("坐姿对照撤下事件卡与送交入口", 10, "完整演示")
        page.select_option("#kind", "tie")
        demo.check("系鞋带对照不触发", not page.locator("#link").is_enabled())
        demo.hold("系鞋带对照不误报为持续倒地", 10, "完整演示")
        page.select_option("#kind", "interrupt")
        demo.check("中途起身分段计时", "倒地片段 2" in page.locator("#metrics").inner_text())
        demo.hold("中途起身，两段倒地分开计时", 12, "完整演示")
        page.select_option("#kind", "multi")
        demo.check("多人场景按连续轨迹触发", "关联轨迹 2" in page.locator("#metrics").inner_text())
        demo.hold("多人场景只采用符合阈值的连续轨迹", 12, "完整演示")
        page.set_input_files("#files", [str(path) for path in images])
        page.locator("#sourceLabel").filter(has_text="本地图片").wait_for(timeout=140000)
        page.click("#run")
        demo.check("真实本机姿态分析返回耗时", "ms" in page.locator("#metrics").inner_text())
        demo.check("独立静态图片不作倒地事件定性", not page.locator("#link").is_enabled())
        demo.hold("导入三张公开图片，调用本机检测与姿态模型", 24, "完整演示")
        page.select_option("#source", "demo")
        page.select_option("#kind", "fall")
        page.click("#run")
        page.click("#link")
        page.wait_for_timeout(700)
        demo.check("人工送交合成倒地证据", any(row["code"] == "03" for row in page.evaluate("Desk.list()")))
        demo.hold("回到明确标识的合成序列，由操作人送交复核", 10, "完整演示")
        record = demo.board()
        demo.check("证据标题保留合成演练标识", "合成演练" in record["title"])
        demo.hold("#10 核对合成来源、时间、点位与证据图", 11, "完整演示")
        demo.confirm_on_board(10)
        demo.show_ai_declaration(
            "本地图片由 RF-DETR Medium 生成人体候选，MediaPipe Pose 生成匿名关节。前端使用躯干方向、关键点位置与相邻帧关联判断连续倒地。合成关节序列仅用于规则演练。",
            "真实晕倒、跌倒与正常动作事件集尚未建立。当前合成触发与浏览器功能检查不能证明真实事件召回率达到 85%。公开静态图片只验证本机推理，不形成真实连续事件。",
        )
        return demo.finish()


if __name__ == "__main__":
    run()
