"""Record topic 01 through real browser controls and local inference."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo01_03_lib import Recorder, arguments, coco_samples


def run():
    args = arguments()
    images = coco_samples(3)
    with Recorder("01", "大客流风险识别与预警", args.port, args.out) as demo:
        page = demo.page
        demo.goto("/")
        demo.hold("十题统一入口与本地离线运行", 5, "产品介绍")
        demo.goto("/01/")
        demo.check("本机模型服务就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.check("合成客流序列明确标识", "AI 合成示意" in page.locator("#origin").inner_text())
        demo.hold("区域人数、密度、双向过线和十分钟趋势", 25, "产品介绍")
        demo.show_directory()
        demo.show_source("01/app.js", 85, 130, "T01/vision.py", 155, 197)
        demo.show_git()
        demo.return_to_product()

        page.select_option("#scene", "queue")
        demo.check("入口积压触发高密度提示", page.locator("#level").inner_text() in ("橙色", "红色"))
        demo.hold("切换入口积压场景，观察密度与分级提示", 14, "完整演示")
        page.fill("#area", "40")
        page.check("#boxes")
        demo.hold("调整区域面积，显示匿名检测框", 12, "完整演示")
        page.click("#draw")
        box = page.locator("#view").bounding_box()
        for x, y in ((.16, .12), (.75, .14), (.68, .84), (.23, .84)):
            page.mouse.click(box["x"] + box["width"] * x, box["y"] + box["height"] * y)
        page.click("#finish")
        demo.check("多边形选区已保存", "已按点位保存选区" in page.locator("#zoneHelp").inner_text())
        demo.hold("手绘统计区域，按底边中点重新计数", 12, "完整演示")
        page.click("#full")
        page.select_option("#direction", "left")
        page.fill("#gap", "120")
        demo.hold("切换进入方向并按秒换算帧间隔", 10, "完整演示")
        page.fill("#red", "1")
        page.click("#saveThresholds")
        demo.check("阈值设置已生效", page.locator("#level").inner_text() == "红色")
        demo.hold("保存红色分界值，提示仅供人工复核", 9, "完整演示")
        page.click("#default")
        page.select_option("#direction", "right")
        page.fill("#gap", "30")
        page.fill("#at", "2026-12-19T12:00:00")
        page.set_input_files("#images", [str(path) for path in images])
        page.locator("#origin").filter(has_text="模型实测").wait_for(timeout=70000)
        demo.check("三张本地图片完成真实模型调用", "本地图片" in page.locator("#origin").inner_text())
        demo.check("返回识别耗时", "ms" in page.locator("#elapsed").inner_text())
        demo.hold("导入三张公开图片，由本机 ONNX 模型逐张分析", 24, "完整演示")
        page.click("#previous")
        demo.check("历史回看不会使用未来帧", page.locator("#prediction").inner_text() == "—")
        demo.hold("回看上一张，人数只基于已查看帧", 8, "完整演示")
        page.click("#next")
        page.select_option("#scene", "queue")
        page.check("#boxes")
        page.click("#review")
        page.wait_for_timeout(800)
        demo.check("合成证据已手工送交", any(row["code"] == "01" for row in page.evaluate("Desk.list()")))
        demo.hold("回到合成场景，由操作人确认送交 #10", 9, "完整演示")
        demo.board()
        demo.hold("#10 展示同一画面、点位、来源与图片时间", 13, "完整演示")
        demo.confirm_on_board(12)
        demo.show_ai_declaration(
            "本地图片由 RF-DETR Medium 生成人体候选框。前端进行区域计数、双向过线与线性趋势外推。合成画面用于功能演练，不是模型识别准确率样本。",
            "普通与密集图片人数误差仍需按验收总表分别核对，密集场景误差可能超过 10%。公开静态图片不是同一摄像头连续抓拍，现场换图与趋势验证尚待导师完成。",
        )
        return demo.finish()


if __name__ == "__main__":
    run()
