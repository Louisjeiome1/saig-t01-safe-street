"""Record topic 02 using actual page interactions and model inference."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo01_03_lib import Recorder, arguments, coco_samples


def run():
    args = arguments()
    images = coco_samples(2)
    with Recorder("02", "车流统计与穿行识别", args.port, args.out) as demo:
        page = demo.page
        demo.goto("/")
        demo.hold("十题统一入口与本地离线运行", 5, "产品介绍")
        demo.goto("/02/")
        demo.check("本机模型服务就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.check("混合通行识别三类目标", all(int(page.locator("#" + field).inner_text()) > 0
                                             for field in ("statMotor", "statNonmotor", "statPerson")))
        demo.hold("三类目标、连续轨迹、车流与人工复核", 25, "产品介绍")
        demo.show_directory()
        demo.show_source("02/app.js", 586, 640, "T01/vision.py", 155, 197)
        demo.show_git()
        demo.return_to_product()

        for _ in range(6):
            page.click("#btnNext")
        demo.check("连续帧形成轨迹与测速", "米/秒" in page.locator("#trackList").inner_text())
        demo.hold("逐帧推进混合通行，显示轨迹与速度", 15, "完整演示")
        page.select_option("#demoSelect", "zone")
        page.click("#btnDemo")
        for _ in range(14):
            page.click("#btnNext")
        alerts = page.locator("#alertList").inner_text()
        demo.check("禁行区出现待复核提示", "进入禁行区" in alerts)
        demo.hold("车辆驶入禁行区，生成带帧号的证据", 18, "完整演示")
        page.locator("#alertList button", has_text="确认").first.click()
        demo.check("操作人确认提示", page.locator("#statConfirmed").inner_text() == "1")
        page.locator("#alertList button", has_text="送交 #10").first.click()
        page.wait_for_timeout(700)
        demo.check("禁行证据保存到本机", any(row["code"] == "02" for row in page.evaluate("Desk.list()")))
        demo.hold("人工确认后送交 #10，保留原始画面", 10, "完整演示")
        page.select_option("#demoSelect", "fast")
        page.click("#btnDemo")
        for _ in range(16):
            page.click("#btnNext")
        demo.check("高速穿行形成提示", "高速穿行" in page.locator("#alertList").inner_text())
        demo.hold("切换两轮车高速穿行，显示速度与靠近行人提示", 16, "完整演示")
        page.select_option("#demoSelect", "mixed")
        page.click("#btnDemo")
        page.click("#btnClearZones")
        page.click("#btnDraw")
        box = page.locator("#frame").bounding_box()
        page.mouse.move(box["x"] + box["width"] * .3, box["y"] + box["height"] * .55)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * .6, box["y"] + box["height"] * .75, steps=8)
        page.mouse.up()
        page.click("#btnDraw")
        page.click("#btnSaveZones")
        demo.check("禁行区绘制并保存", "已保存到本机" in page.locator("#zoneStatus").inner_text())
        demo.hold("拖拽绘制禁行区并保存到本机浏览器", 12, "完整演示")
        page.set_input_files("#fileInput", [str(path) for path in images])
        page.locator("#sourceLabel").filter(has_text="本地图片").wait_for(timeout=90000)
        page.locator("#sourceLabel").filter(has_text="实测").wait_for(timeout=90000)
        demo.check("公开图片经本机模型分析", "实测" in page.locator("#sourceLabel").inner_text())
        demo.check("本地换图移除合成区域与穿线，保留人工绘制区域",
                   page.evaluate("window.__t02.state.zones.length > 0 && window.__t02.state.zones.every(zone => !zone.demo) && !window.__t02.state.line && window.__t02.state.demoZones.length === 0"))
        demo.hold("导入公开图片，由本机模型返回候选目标", 20, "完整演示")
        page.click("#btnClearZones")
        demo.check("人工清空已绘制区域", page.evaluate("window.__t02.state.zones.length === 0 && !window.__t02.state.line"))
        demo.hold("演示人工清空区域，模型不会把合成规则带入本地图片", 8, "完整演示")
        page.click("#btnReset")
        demo.board()
        demo.hold("#10 核对禁行证据、点位、来源和送交时间", 11, "完整演示")
        demo.confirm_on_board(10)
        demo.show_ai_declaration(
            "本地图片由 RF-DETR Medium 生成机动车、非机动车与行人候选。前端按相邻帧关联轨迹，执行穿线、禁行区与速度规则。合成场景使用像素规则演算，画面明确标注。",
            "最大独立交通测试组未达到 85% 目标准确率。合成序列的禁行召回和一小时无误报不等于真实监控指标，轨迹遮挡与类别混淆仍需人工复核。",
        )
        return demo.finish()


if __name__ == "__main__":
    run()
