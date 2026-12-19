"""Record #05 synthetic scenes and real local inference through the UI."""
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import DEMOS, Demo, file_lines


def make_import_images():
    folder = DEMOS / "assets" / "05"
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for frame in range(3):
        path = folder / f"{frame + 1:02d}.png"
        image = Image.new("RGB", (960, 540), "#dbe8ed")
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, 370, 960, 540), fill="#bcc9bd")
        draw.text((20, 20), f"AI SYNTHETIC DEMO / FRAME {frame + 1}", fill="#143c49")
        for index in range(10):
            x = 160 + (index % 5) * 145 + (index // 5) * 25
            y = 245 + (index // 5) * 145
            draw.ellipse((x - 13, y - 90, x + 13, y - 64), fill="#147b76")
            draw.line((x, y - 63, x, y - 4), fill="#147b76", width=15)
            draw.line((x, y - 3, x - 17, y + 36), fill="#147b76", width=8)
            draw.line((x, y - 3, x + 17, y + 36), fill="#147b76", width=8)
        image.save(path)
        paths.append(str(path))
    return paths


def scene(page, name, steps=0):
    page.select_option("#demoSelect", name)
    page.click("#btnDemo")
    page.wait_for_timeout(350)
    for _ in range(steps):
        page.click("#btnNext")


def run():
    files = make_import_images()
    with Demo("05", "异常聚集识别", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/05/")
        demo.check("本机识别服务就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.check("默认正常通行", page.locator("#statState").inner_text() == "正常")
        demo.hold("正常通行合成序列、来源标识和全区人数统计", 14)
        scene(page, "surge", 12)
        demo.check("人数突增提示生成", "人数突增" in page.locator("#alertList").inner_text())
        demo.check("曲线包含触发帧", page.evaluate("window.__t05.state.history.length") > 1)
        demo.hold("逐帧播放至人数突增，曲线同步记录人数", 14)
        page.locator("#alertList").scroll_into_view_if_needed()
        demo.hold("待人工复核提示保留触发时间与增量", 10)
        page.locator("#alertList button", has_text="确认").first.click()
        demo.check("提示可人工确认", page.locator("#statConfirmed").inner_text() == "1")
        demo.hold("操作人确认当前提示，记录复核状态", 8)
        scene(page, "linger", 6)
        demo.check("长时间围聚提示生成", "围聚" in page.locator("#alertList").inner_text())
        page.locator("#alertList").scroll_into_view_if_needed()
        demo.hold("切换持续围聚场景，核对持续时间和人数", 12)
        page.locator("#alertList button", has_text="忽略").first.click()
        demo.check("提示可人工忽略", page.locator("#statIgnored").inner_text() == "1")
        demo.hold("人工判断为忽略，保留操作统计", 7)
        scene(page, "queue")
        while page.locator("#whitelist button", has_text="删除").count():
            page.locator("#whitelist button", has_text="删除").first.click()
        page.click("#btnResetRegion")
        scene(page, "queue")
        while page.locator("#whitelist button", has_text="删除").count():
            page.locator("#whitelist button", has_text="删除").first.click()
        page.click("#btnResetRegion")
        total = int(page.locator("#statCount").inner_text())
        page.select_option("#drawType", "region")
        page.click("#btnDraw")
        box = page.locator("#frame").bounding_box()
        page.mouse.move(box["x"] + box["width"] * 0.12, box["y"] + box["height"] * 0.6)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * 0.46, box["y"] + box["height"] * 0.88, steps=8)
        page.mouse.up()
        page.click("#btnDraw")
        count = int(page.locator("#statCount").inner_text())
        demo.check("框选关注区域缩小统计范围", 0 < count < total,
                   page.evaluate("() => ({total:document.querySelector('#statCount').innerText,region:window.__t05.state.region,whitelist:window.__t05.state.whitelist})"))
        demo.hold("拖拽框选关注区域，只统计区域内落脚点", 13)
        page.select_option("#wlType", "area")
        page.click("#btnAddWl")
        demo.check("排队区域白名单已保存", "区域" in page.locator("#whitelist").inner_text())
        demo.check("白名单排除所选排队区域", int(page.locator("#statCount").inner_text()) == 0)
        demo.hold("将排队区域加入白名单，所选区域人数被排除", 13)
        page.select_option("#wlType", "time")
        page.fill("#wlStart", "23:00")
        page.fill("#wlEnd", "01:00")
        page.click("#btnAddWl")
        page.fill("#startTime", "23:30")
        page.dispatch_event("#startTime", "change")
        demo.check("跨日白名单生效", "白名单生效" in page.locator("#statState").inner_text())
        demo.hold("设置 23:00 至次日 01:00 的时段白名单", 12)
        page.fill("#startTime", "02:00")
        page.dispatch_event("#startTime", "change")
        demo.check("白名单时段外恢复判断", "白名单生效" not in page.locator("#statState").inner_text())
        demo.hold("02:00 已超出白名单时段，恢复正常判断", 9)
        page.set_input_files("#fileInput", files)
        page.wait_for_function("() => document.querySelector('#sourceLabel').textContent.includes('实测')", timeout=100000)
        demo.check("三张合成导入图由本机模型分析", "实测" in page.locator("#sourceLabel").inner_text())
        demo.check("本地换图不保留合成白名单", page.evaluate("window.__t05.state.whitelist.every(item => !item.demo)"))
        demo.hold("导入三张合成静态图，调用本机模型统计人体候选", 14)
        page.click("#btnNext")
        page.click("#btnNext")
        demo.check("本地序列可以推进", page.evaluate("window.__t05.state.index") == 2)
        demo.hold("推进有序图片序列，曲线按设置间隔记录时间", 10)
        while page.locator("#whitelist button", has_text="删除").count():
            page.locator("#whitelist button", has_text="删除").first.click()
        page.click("#btnResetRegion")
        scene(page, "linger", 6)
        demo.check("送交前围聚提示已生成", "围聚" in page.locator("#alertList").inner_text(),
                   page.locator("#statState").inner_text())
        page.locator("#alertList").scroll_into_view_if_needed()
        page.locator("#alertList button", has_text="送交 #10").first.click()
        demo.hold("人工选择逐条提示送交 #10，自动回到触发帧", 10)
        demo.review_board()
        demo.hold("#10 核对本题触发截图、时间与点位", 12)
        demo.show_directory()
        demo.hold("目录、入口、说明和验证记录", 12)
        demo.document("前端源码", "05/app.js：区域、时段白名单与逐条人工送交",
                      [{"heading": "区域过滤与时序判断（实际文件第 422–474 行）", "body": file_lines("05/app.js", 422, 474), "code": True},
                       {"heading": "提示需人工送交", "body": file_lines("05/app.js", 660, 737), "code": True}])
        demo.hold("前端人数过滤、白名单与送交触发帧", 14)
        page.evaluate("window.scrollTo(0,document.body.scrollHeight)")
        demo.hold("人工确认、忽略和送交按钮", 8)
        demo.document("后端本机分析", "T01/server.py 与 T01/vision.py：仅接受回环页面的静态图片",
                      [{"heading": "本机接口与地址约束", "body": file_lines("T01/server.py", 88, 133), "code": True},
                       {"heading": "本机模型输出候选", "body": file_lines("T01/vision.py", 141, 160) + "\n" + file_lines("T01/vision.py", 244, 266), "code": True}])
        demo.hold("本机模型接口，不调用云端识别服务", 14)
        demo.show_git_and_ai("本地图片由 RF-DETR Medium（Apache-2.0）生成人体候选，页面规则按区域计算人数、突增和持续围聚。合成示意使用可复现的像素连通域和明确标注的场景参数。模型固定版本、哈希与许可证见正式包。",
                              "连续图片须来自同一固定视角，时间与区域由操作人核对。合成一小时无提示不等于真实场景每小时误报已达标，真实数据性能与导师现场换图仍待验证。")
        demo.hold("Git、AI 编程辅助、模型许可与人工复核边界", 18)
        return demo.finish()


if __name__ == "__main__":
    run()
