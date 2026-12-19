"""Record #10 after nine genuine source-page Desk submissions."""
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_lib import Demo, ROOT, WORK, file_lines

sys.path.insert(0, str(WORK))
from verify10 import CANVASES, check_evidence, prepare_source


def deliver(demo, code):
    """Use the normal source-page controls and the real Desk.link confirmation."""
    page = demo.page
    prepare_source(page, demo.base, code)
    expected = page.locator(CANVASES[code]).evaluate("""canvas => {
        const scale = Math.min(1, 880 / canvas.width, 590 / canvas.height);
        const thumb = document.createElement('canvas');
        thumb.width = Math.round(scale * canvas.width);
        thumb.height = Math.round(scale * canvas.height);
        const ctx = thumb.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, thumb.width, thumb.height);
        ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
        return thumb.toDataURL('image/jpeg', 0.78);
    }""")
    before = page.evaluate("Desk.list().map(item => item.id)")
    page.get_by_role("button", name=re.compile("送交.*复核")).click()
    page.wait_for_function("count => Desk.list().length === count + 1", arg=len(before))
    record = page.evaluate("Desk.list()[0]")
    demo.check(f"#{code} 通过正常页面确认并真实写入 Desk",
               record["code"] == code and record["id"] not in before and record["image"] == expected)
    demo.hold(f"#{code} 操作人确认送交当前合成证据、时间和点位", 4)
    page.goto(demo.base + "/10/", wait_until="networkidle")
    page.click("[data-source=sent]")
    page.select_option("#origin", code)
    page.locator(".entry10").first.click()
    check_evidence(page, record)
    demo.check(f"#10 收到 #{code} 的同一证据", page.locator("#detail-id").inner_text() == "编号 " + record["id"])
    demo.hold(f"看板核对 #{code} 证据编号、题号、点位、时间和图片", 3)
    return record


def review(demo, action, note):
    page = demo.page
    page.fill("#operator", "A01")
    page.fill("#note", note)
    page.click(f"[data-action={action}]")
    demo.check("操作前显示记录上下文和值班代号", "A01" in page.locator("#context10").inner_text())
    demo.hold("复核操作需要再次确认，保留记录编号、操作说明和值班代号", 5)
    page.click("#commit10")
    page.wait_for_timeout(400)


def run():
    with Demo("10", "统一预警看板与人工复核", os.environ.get("SAIG_BASE_URL", "http://127.0.0.1:18831")) as demo:
        page = demo.page
        demo.goto("/10/")
        demo.check("本机服务与 #10 入口就绪", "本机离线识别" in page.locator(".desk-led").inner_text())
        demo.hold("赛题 #10：集中接收 #01–#09 人工送交的证据，形成复核、处置和日报闭环", 12)
        page.click("[data-source=sent]")
        demo.check("独立录屏上下文的手工送交初始为空", page.evaluate("Desk.list().length") == 0)
        demo.hold("先清空视角核对初始收件，不使用脚本随意构造提示记录", 8)
        records = [deliver(demo, f"{number:02d}") for number in range(1, 10)]
        page.select_option("#origin", "")
        demo.check("九条来源均通过真实 Desk 送交并去重保存",
                   {row["code"] for row in page.evaluate("Desk.list()")} == {f"{n:02d}" for n in range(1, 10)})
        demo.check("手工送交列表同时保留九条证据", page.locator(".entry10").count() == 9)
        demo.hold("九题来源已齐全，列表、证据和区域点位显示同一批真实送交记录", 12)
        page.select_option("#origin", "01")
        page.locator(".entry10").first.click()
        review(demo, "confirmed", "已核对客流合成画面")
        demo.check("人工确认状态已保存", page.locator("#detail-status").inner_text() == "已确认")
        demo.hold("确认 #01 候选后，处置记录写入同一浏览器本机存储", 10)
        review(demo, "resolved", "已完成值班复查")
        demo.check("已确认记录可以完成处置", page.locator("#detail-status").inner_text() == "已处置")
        demo.hold("完成处置，状态流转与操作说明全程留痕", 10)
        page.select_option("#origin", "02")
        page.locator(".entry10").first.click()
        review(demo, "false", "复核后排除此候选")
        demo.check("误报状态独立保存", page.locator("#detail-status").inner_text() == "误报")
        demo.hold("另一来源可标记误报，系统不代替值班人员自动定性", 10)
        page.reload(wait_until="networkidle")
        page.click("[data-source=sent]")
        page.select_option("#origin", "01")
        demo.check("刷新后已处置记录和两条操作历史仍在",
                   page.locator("#detail-status").inner_text() == "已处置"
                   and page.locator("#history-list p").count() == 2)
        demo.hold("刷新页面，九条送交及处置历史从 localStorage 恢复", 10)
        page.select_option("#origin", "")
        page.locator("#daily").scroll_into_view_if_needed()
        page.click("#daily summary")
        demo.check("日报同时汇总送交和今日复核操作", "已完成值班复查" in page.locator("#report-preview").inner_text())
        demo.hold("日报按图片、送交和操作时间统计，规则演练与人工送交分组", 12)
        with page.expect_download() as event:
            page.click("#download-report")
        report = event.value.path().read_text(encoding="utf-8-sig")
        demo.check("导出 TXT 与页面日报一致", report.strip() == page.locator("#report-preview").inner_text().strip())
        event.value.delete()
        demo.hold("导出真实值班日报 TXT，内容与本机保留记录一致", 9)
        demo.show_directory()
        demo.hold("真实项目目录、统一前后端服务、启动入口和交付文件", 15)
        demo.document("前端关键逻辑", "10/app.js：状态流转、串行确认与持久化",
                      [{"heading": "review：核对当前状态后追加操作历史", "body": file_lines("10/app.js", 337, 389), "code": True},
                       {"heading": "真实数据链路", "body": "#01–#09 的 Desk.link 确认 → 同源 localStorage 写入证据 → #10 读取、筛选、复核 → localStorage 保存历史 → 刷新恢复和 TXT 导出。录屏中的九条记录均由正常页面按钮产生。"}])
        demo.hold("阅读真实前端状态流转与本机保存代码", 18)
        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        demo.hold("同源网页锁防止陈旧页面重复提交", 7)
        demo.document("公共服务与后端", "T01/web/desk.js 和 T01/server.py：送交与图片分析各司其职",
                      [{"heading": "Desk.link 生成 JPEG 并写入 localStorage", "body": file_lines("T01/web/desk.js", 138, 177), "code": True},
                       {"heading": "后端仅提供本机静态页面与图片分析", "body": file_lines("T01/server.py", 111, 123) + "\n" + file_lines("T01/server.py", 133, 146), "code": True}])
        demo.hold("证据送交使用浏览器本机存储，图片模型分析走本机后端 API", 20)
        demo.show_git_and_ai(
            "看板本身不调用云端大模型决定提示性质。#01–#09 的本地换图使用随包 RF-DETR Medium、MediaPipe Pose、MobileNetV2，具体题题启用对应模型。合成素材由项目 Canvas/SVG 生成，模型均按 Apache-2.0 使用。编程助手参与开发和测试，值班代号、操作说明与最终处置由人确认。",
            "localStorage 只覆盖同一浏览器、同一回环地址，清理浏览器数据会删除记录。九条送交使用合成演练素材，送交流程真实，内容不是实际事件。看板不连接真实摄像头、外部警情平台或生产数据库，功能检查不等于比赛得分。")
        demo.hold("Git/GitHub、AI 使用声明、本机存储范围与人工复核要求", 20)
        result = demo.finish()
        result["genuineDeskSubmissions"] = [{"code": row["code"], "id": row["id"], "camera": row["camera"], "at": row["at"]} for row in records]
        (ROOT / "tmp/t01/demos/10-result.json").write_text(
            __import__("json").dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return result


if __name__ == "__main__":
    run()
