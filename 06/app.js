(function () {
  "use strict";

  Desk.mount("06", "管制刀具类物品识别", "识别画面中手持或露出的长刀类物品，排除雨伞、自拍杆等常见长条物");

  var places = { C1: "西门", C2: "林荫路", C3: "中央广场", C4: "东桥" };

  var mainCanvas = document.getElementById("mainCanvas");
  var ctx = mainCanvas.getContext("2d");
  var zoomCanvas = document.getElementById("zoomCanvas");
  var zctx = zoomCanvas.getContext("2d");
  var zoomBox = document.getElementById("zoomBox");
  var zoomLabel = zoomBox.querySelector(".t06-zoom-label");
  var watermark = document.querySelector(".t06-watermark");

  var CW = 960, CH = 540;
  mainCanvas.width = CW;
  mainCanvas.height = CH;

  var state = {
    mode: null, image: null, detections: [],
    activeIdx: -1, processing: false, demoSceneIdx: -1,
    camera: "C1", serverMs: 0, fileCount: 0, captureAt: null
  };
  var logEntries = [];

  function pad2(value) { return (value < 10 ? "0" : "") + value; }

  function stampText() {
    var t = state.captureAt;
    if (!t) return "未记录";
    return t.getFullYear() + "-" + pad2(t.getMonth() + 1) + "-" + pad2(t.getDate()) +
      " " + pad2(t.getHours()) + ":" + pad2(t.getMinutes()) + ":" + pad2(t.getSeconds());
  }

  function atValue() { return stampText().replace(" ", "T"); }

  function isoLocal(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate()) +
      "T" + pad2(date.getHours()) + ":" + pad2(date.getMinutes()) + ":" + pad2(date.getSeconds());
  }

  function syncCapture() {
    var value = document.getElementById("captureAt").value;
    var captured = new Date(value);
    if (!value || isNaN(captured.getTime()) || captured.getTime() <= 0) {
      Desk.toast("请填写有效的抓拍时间");
      return false;
    }
    state.captureAt = captured;
    return true;
  }

  function setCapture(value) {
    document.getElementById("captureAt").value = value;
    syncCapture();
  }

  /* ================================================================
     Demo scenes — synthetic drawing with candidate regions.
     ================================================================ */

  var demoScenes = [
    {
      id: "s1", name: "S1 · 手持长刀（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(400, 420, "knife-long"); },
      candidates: [
        { cx: 430, cy: 355, rw: 14, rh: 52, aspect: 3.7, edgeAlign: 0.91, metalRatio: 0.52, posScore: 0.88, desc: "手持区域" }
      ]
    },
    {
      id: "s2", name: "S2 · 腰间短刀（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(360, 420, "knife-short"); },
      candidates: [
        { cx: 345, cy: 385, rw: 28, rh: 14, aspect: 0.50, edgeAlign: 0.78, metalRatio: 0.38, posScore: 0.72, desc: "腰间区域" }
      ]
    },
    {
      id: "s3", name: "S3 · 雨伞 – 应排除（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(400, 420, "umbrella"); },
      candidates: [
        { cx: 420, cy: 335, rw: 30, rh: 62, aspect: 2.07, edgeAlign: 0.51, metalRatio: 0.08, posScore: 0.80, desc: "手持区域" }
      ]
    },
    {
      id: "s4", name: "S4 · 自拍杆 – 应排除（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(380, 420, "selfie"); },
      candidates: [
        { cx: 395, cy: 345, rw: 10, rh: 58, aspect: 5.8, edgeAlign: 0.94, metalRatio: 0.26, posScore: 0.75, desc: "手持区域" }
      ]
    },
    {
      id: "s5", name: "S5 · 长面包 – 应排除（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(420, 420, "bread"); },
      candidates: [
        { cx: 440, cy: 388, rw: 36, rh: 16, aspect: 0.44, edgeAlign: 0.22, metalRatio: 0.04, posScore: 0.70, desc: "手持区域" }
      ]
    },
    {
      id: "s6", name: "S6 · 折扇 – 应排除（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(350, 420, "fan"); },
      candidates: [
        { cx: 370, cy: 388, rw: 24, rh: 22, aspect: 1.09, edgeAlign: 0.35, metalRatio: 0.05, posScore: 0.70, desc: "手持区域" }
      ]
    },
    {
      id: "s7", name: "S7 · 混合：一人持刀+一人雨伞（合成）",
      draw: function () { drawStreet("#87CEEB"); drawPerson(320, 420, "knife-long"); drawPerson(520, 420, "umbrella"); },
      candidates: [
        { cx: 350, cy: 355, rw: 14, rh: 52, aspect: 3.7, edgeAlign: 0.91, metalRatio: 0.52, posScore: 0.88, desc: "人物A手持" },
        { cx: 540, cy: 335, rw: 30, rh: 62, aspect: 2.07, edgeAlign: 0.51, metalRatio: 0.08, posScore: 0.80, desc: "人物B手持" }
      ]
    }
  ];

  /* ================================================================
     Drawing
     ================================================================ */

  function drawStreet(skyTop) {
    var sky = ctx.createLinearGradient(0, 0, 0, 380);
    sky.addColorStop(0, skyTop);
    sky.addColorStop(1, "#B0C4DE");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CW, 380);
    ctx.fillStyle = "#8B7355";
    ctx.fillRect(0, 380, CW, 160);
    ctx.fillStyle = "#6B8E23";
    ctx.fillRect(0, 370, CW, 15);
    ctx.fillStyle = "#556B2F";
    ctx.fillRect(40, 200, 120, 195);
    ctx.fillStyle = "#8B4513";
    ctx.fillRect(55, 240, 90, 55);
    ctx.fillStyle = "#87CEEB";
    ctx.fillRect(60, 246, 35, 22);
    ctx.fillRect(100, 246, 35, 22);
    ctx.fillStyle = "#8B4513";
    ctx.fillRect(280, 250, 14, 155);
    ctx.fillStyle = "#228B22";
    ctx.beginPath();
    ctx.arc(287, 240, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#333";
    ctx.fillRect(0, 420, CW, 120);
    ctx.fillStyle = "#555";
    ctx.fillRect(0, 420, CW, 2);
    ctx.font = "bold 13px Inter,Microsoft YaHei,sans-serif";
    ctx.fillStyle = "#e0e0e0";
    ctx.fillText("Camera " + state.camera + " " + places[state.camera], CW - 260, 26);
    ctx.fillText(stampText(), CW - 260, 46);
  }

  function drawPerson(x, y, held) {
    ctx.strokeStyle = "#DAA520";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.fillStyle = "#DAA520";
    ctx.beginPath();
    ctx.arc(x, y - 82, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y - 71);
    ctx.lineTo(x, y - 28);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 54);
    ctx.lineTo(x - 16, y - 38);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 54);
    ctx.lineTo(x + 16, y - 38);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 28);
    ctx.lineTo(x - 11, y + 22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 28);
    ctx.lineTo(x + 11, y + 22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 11, y + 22);
    ctx.lineTo(x - 13, y + 62);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 11, y + 22);
    ctx.lineTo(x + 13, y + 62);
    ctx.stroke();

    if (held === "knife-long") {
      ctx.strokeStyle = "#B0B0B0";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + 16, y - 38);
      ctx.lineTo(x + 58, y - 78);
      ctx.stroke();
      ctx.strokeStyle = "#7A4A2A";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 50, y - 68);
      ctx.lineTo(x + 62, y - 82);
      ctx.stroke();
    } else if (held === "knife-short") {
      ctx.strokeStyle = "#C0C0C0";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - 16, y - 36);
      ctx.lineTo(x - 30, y - 18);
      ctx.stroke();
      ctx.fillStyle = "#7A4A2A";
      ctx.fillRect(x - 34, y - 28, 10, 14);
    } else if (held === "umbrella") {
      ctx.strokeStyle = "#4169E1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 16, y - 38);
      ctx.lineTo(x + 22, y - 96);
      ctx.stroke();
      ctx.fillStyle = "#4169E1";
      ctx.beginPath();
      ctx.arc(x + 22, y - 102, 20, Math.PI, 0);
      ctx.fill();
    } else if (held === "selfie") {
      ctx.strokeStyle = "#333";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 16, y - 38);
      ctx.lineTo(x + 32, y - 88);
      ctx.stroke();
      ctx.fillStyle = "#222";
      ctx.fillRect(x + 28, y - 94, 12, 16);
    } else if (held === "bread") {
      ctx.fillStyle = "#D2691E";
      ctx.beginPath();
      ctx.ellipse(x + 24, y - 34, 22, 9, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (held === "fan") {
      ctx.fillStyle = "#FF6347";
      ctx.beginPath();
      ctx.arc(x + 20, y - 34, 14, Math.PI * 0.5, Math.PI * 2.5);
      ctx.fill();
      ctx.strokeStyle = "#8B4513";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 20, y - 34);
      ctx.lineTo(x + 20, y - 18);
      ctx.stroke();
    }
  }

  /* ================================================================
     Geometry-based knife scoring
     ================================================================ */

  function scoreKnife(cand) {
    var a = cand.aspect || 1;
    var e = cand.edgeAlign || 0;
    var m = cand.metalRatio || 0;
    var p = cand.posScore || 0.5;

    var aspectScore;
    if (a >= 2.5 && a <= 9) {
      aspectScore = Math.max(0, 1 - Math.abs(a - 5) / 5);
    } else if (a >= 0.2 && a <= 0.6) {
      aspectScore = 0.7;
    } else {
      aspectScore = 0.1;
    }

    var edgeScore = e;
    var colorScore = m >= 0.25 ? Math.min(1, (m - 0.25) / 0.5) : 0;
    var posWeight = p >= 0.6 ? 1 : p;

    var combined = aspectScore * 0.30 + edgeScore * 0.30 + colorScore * 0.25 + posWeight * 0.15;

    if (a >= 1.5 && a <= 3.5 && e < 0.65 && m < 0.15) combined *= 0.3;
    if (a > 5 && m < 0.3) combined *= 0.4;
    if (a < 1.3 && m < 0.1) combined *= 0.15;

    return Math.min(1, Math.max(0, Math.round(combined * 100) / 100));
  }

  function explainScore(cand, score) {
    var lines = [];
    var a = cand.aspect || 1;
    if (a >= 2.5 && a <= 9) lines.push("长宽比 " + a.toFixed(1) + " 符合刀具特征");
    else if (a >= 0.2 && a <= 0.6) lines.push("长宽比 " + a.toFixed(2) + " 接近短刀比例");
    else lines.push("长宽比 " + a.toFixed(1) + " 不在刀具典型范围");

    if (cand.edgeAlign >= 0.75) lines.push("边缘方向一致性高(" + Math.round(cand.edgeAlign * 100) + "%)");
    else if (cand.edgeAlign < 0.55) lines.push("边缘发散(" + Math.round(cand.edgeAlign * 100) + "%)，类弧形物");
    else lines.push("边缘方向中等(" + Math.round(cand.edgeAlign * 100) + "%)");

    if (cand.metalRatio >= 0.3) lines.push("金属色占比高(" + Math.round(cand.metalRatio * 100) + "%)");
    else lines.push("金属色占比低(" + Math.round(cand.metalRatio * 100) + "%)，类非金属物");

    return lines.join("；");
  }

  /* ================================================================
     Render
     ================================================================ */

  function render() {
    ctx.clearRect(0, 0, CW, CH);
    if (state.mode === "demo" && state.demoSceneIdx >= 0) {
      demoScenes[state.demoSceneIdx].draw();
      drawDetections();
      watermark.classList.add("show");
    } else if (state.mode === "file" && state.image) {
      var scale = Math.min(CW / state.image.width, CH / state.image.height);
      var w = Math.round(state.image.width * scale);
      var h = Math.round(state.image.height * scale);
      var ox = Math.round((CW - w) / 2);
      var oy = Math.round((CH - h) / 2);
      ctx.drawImage(state.image, ox, oy, w, h);
      drawRealDetections(ox, oy, w, h);
      watermark.classList.remove("show");
    } else {
      ctx.fillStyle = "#eef1f4";
      ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = "#8899a6";
      ctx.font = "16px Inter,Microsoft YaHei,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("选择合成演示场景或上传本地图片开始检测", CW / 2, CH / 2);
      ctx.textAlign = "start";
      watermark.classList.remove("show");
    }
  }

  function drawDetections() {
    var dets = state.detections;
    if (!dets.length) return;
    var thresh = parseInt(document.getElementById("threshSlider").value, 10) / 100;

    for (var i = 0; i < dets.length; i++) {
      var d = dets[i];
      var x = d.x * CW, y = d.y * CH, w = d.w * CW, h = d.h * CH;
      var isKnife = d.score >= thresh;
      var color = isKnife ? "#ac421c" : "#f59e0b";

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);

      var label = (isKnife ? "疑似刀具 " : "排除 ") + Math.round(d.score * 100) + "%";
      var tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = color;
      ctx.fillRect(x, Math.max(0, y - 22), tw, 22);
      ctx.fillStyle = isKnife ? "#fff" : "#000";
      ctx.font = "11px Inter,Microsoft YaHei,sans-serif";
      ctx.fillText(label, x + 5, y - 7);

      if (i === state.activeIdx) {
        ctx.strokeStyle = "#006c65";
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
      }
    }
  }

  function drawRealDetections(ox, oy, iw, ih) {
    var dets = state.detections;
    if (!dets.length) return;
    var thresh = parseInt(document.getElementById("threshSlider").value, 10) / 100;

    for (var i = 0; i < dets.length; i++) {
      var d = dets[i];
      var x = ox + d.x * iw, y = oy + d.y * ih, w = d.w * iw, h = d.h * ih;
      var isKnife = d.score >= thresh;
      var color = isKnife ? "#ac421c" : "#f59e0b";

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);

      var label = (isKnife ? "疑似刀具 " : "排除 ") + Math.round(d.score * 100) + "%";
      var tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = color;
      ctx.fillRect(x, Math.max(oy, y - 22), tw, 22);
      ctx.fillStyle = isKnife ? "#fff" : "#000";
      ctx.font = "11px Inter,Microsoft YaHei,sans-serif";
      ctx.fillText(label, x + 5, y - 7);
    }
  }

  /* ================================================================
     Zoom
     ================================================================ */

  function showZoom(det) {
    if (!det) { zoomBox.hidden = true; return; }
    var cx, cy, crw, crh;
    if (state.mode === "demo") {
      cx = det.x * CW; cy = det.y * CH; crw = det.w * CW; crh = det.h * CH;
    } else {
      var scale = Math.min(CW / state.image.width, CH / state.image.height);
      var iw = state.image.width * scale, ih = state.image.height * scale;
      var ox = (CW - iw) / 2, oy = (CH - ih) / 2;
      cx = ox + det.x * iw; cy = oy + det.y * ih; crw = det.w * iw; crh = det.h * ih;
    }
    var margin = 40;
    var sx = Math.max(0, Math.round(cx - margin));
    var sy = Math.max(0, Math.round(cy - margin));
    var sw = Math.min(CW - sx, Math.round(crw + margin * 2));
    var sh = Math.min(CH - sy, Math.round(crh + margin * 2));
    var zW = 240, zH = 180;
    zctx.clearRect(0, 0, zW, zH);
    zctx.drawImage(mainCanvas, sx, sy, sw, sh, 0, 0, zW, zH);
    var scorePct = Math.round(det.score * 100);
    zoomLabel.textContent = "局部放大 · " + scorePct + "% · 来源:" + (det.source || "合成");
    zoomBox.hidden = false;
  }

  function hideZoom() { zoomBox.hidden = true; }

  /* ================================================================
     Demo detection via geometric rules
     ================================================================ */

  function runDemoDetection(scene) {
    return scene.candidates.map(function (cand) {
      var score = scoreKnife(cand);
      return {
        x: (cand.cx - cand.rw) / CW, y: (cand.cy - cand.rh) / CH,
        w: (cand.rw * 2) / CW, h: (cand.rh * 2) / CH,
        score: score, reason: explainScore(cand, score),
        desc: cand.desc, source: "合成"
      };
    });
  }

  function loadDemo(idx) {
    state.mode = "demo";
    state.demoSceneIdx = idx;
    state.image = null;
    state.activeIdx = -1;
    state.serverMs = 0;
    state.fileCount = 0;
    setCapture("2026-12-19T09:00:00");
    hideZoom();
    state.detections = runDemoDetection(demoScenes[idx]);
    updateResultPanel();
    render();
  }

  /* ================================================================
     File loading — uses Desk.read hints ONLY (not objects).
     ================================================================ */

  async function loadFile(file) {
    if (state.processing) return;
    state.processing = true;
    document.getElementById("fileLabel").textContent = "分析中…";
    try {
      var result = await Desk.read(file, { mode: "06" });
      state.mode = "file";
      state.demoSceneIdx = -1;
      state.image = result.image;
      state.activeIdx = -1;
      state.serverMs = result.ms;
      state.fileCount = 1;
      // 抓拍时间以操作人填写的值为准；未填写时退回图片文件时间，画面、结果与送交记录共用同一时间。
      if (!document.getElementById("captureAt").value) {
        setCapture(isoLocal(file.lastModified > 0 ? new Date(file.lastModified) : new Date()));
      }
      if (!syncCapture()) return;
      hideZoom();

      // Use hints only — type "knife" from the server model
      var hints = result.hints || [];
      var dets = [];
      for (var i = 0; i < hints.length; i++) {
        var h = hints[i];
        if (h.type === "knife") {
          dets.push({
            x: h.x, y: h.y, w: h.w, h: h.h,
            score: h.score !== undefined ? h.score : 0,
            reason: h.reason || "模型提示疑似刀具",
            source: "本机模型",
            type: "knife"
          });
        }
      }

      state.detections = dets;
      document.getElementById("fileLabel").textContent = "已载入1张 · " + result.ms + "ms";
      updateResultPanel();
      render();

      if (!dets.length) {
        Desk.toast("本机模型未检出刀具类物品（" + result.ms + "ms）");
      }
    } catch (err) {
      Desk.toast("分析失败：" + (err.message || err));
      document.getElementById("fileLabel").textContent = "分析失败";
    } finally {
      state.processing = false;
    }
  }

  /* ================================================================
     Result panel
     ================================================================ */

  function updateResultPanel() {
    var box = document.getElementById("resultBox");
    var actions = document.getElementById("reviewActions");
    var thresh = parseInt(document.getElementById("threshSlider").value, 10) / 100;

    if (!state.detections.length) {
      box.innerHTML = "<span class=\"muted\">未检测到候选区域</span>";
      actions.hidden = true;
      return;
    }

    var knifeHits = [];
    var excluded = [];
    for (var i = 0; i < state.detections.length; i++) {
      var d = state.detections[i];
      if (d.score >= thresh) knifeHits.push(d);
      else excluded.push(d);
    }

    var html = "";
    html += "<div class=\"muted\">抓拍时间 " + stampText() + " · 点位 " + state.camera + " " +
      places[state.camera] + "</div>";
    for (var k = 0; k < knifeHits.length; k++) {
      var d = knifeHits[k];
      var idx = state.detections.indexOf(d);
      html += "<div class=\"t06-result-item\" data-idx=\"" + idx + "\">";
      html += "<span class=\"t06-conf\" style=\"color:var(--warn)\">疑似刀具 " + Math.round(d.score * 100) + "%</span>";
      if (d.source) html += " <span class=\"muted\">[" + d.source + "]</span>";
      html += "<div class=\"t06-reason\">" + d.reason + "</div>";
      html += "</div>";
    }
    for (var e = 0; e < excluded.length; e++) {
      var d2 = excluded[e];
      var idx = state.detections.indexOf(d2);
      html += "<div class=\"t06-result-item excluded\" data-idx=\"" + idx + "\">";
      html += "<span class=\"t06-conf\" style=\"color:#f59e0b\">排除 " + Math.round(d2.score * 100) + "%</span>";
      if (d2.source) html += " <span class=\"muted\">[" + d2.source + "]</span>";
      html += "<div class=\"t06-reason\">" + d2.reason + "</div>";
      html += "</div>";
    }
    box.innerHTML = html;

    var items = box.querySelectorAll(".t06-result-item");
    for (var it = 0; it < items.length; it++) {
      items[it].addEventListener("click", function () {
        var ix = parseInt(this.dataset.idx, 10);
        state.activeIdx = ix;
        showZoom(state.detections[ix]);
        render();
        for (var jj = 0; jj < items.length; jj++) items[jj].classList.remove("active");
        this.classList.add("active");
      });
    }

    actions.hidden = knifeHits.length === 0;
  }

  /* ================================================================
     Send to review
     ================================================================ */

  function sendToReview() {
    if (!syncCapture()) return;
    var thresh = parseInt(document.getElementById("threshSlider").value, 10) / 100;
    var knifeHits = state.detections.filter(function (d) { return d.score >= thresh; });
    if (!knifeHits.length) { Desk.toast("没有超过阈值的疑似项"); return; }

    var evCanvas = document.createElement("canvas");
    evCanvas.width = CW;
    evCanvas.height = CH;
    var evCtx = evCanvas.getContext("2d");
    evCtx.drawImage(mainCanvas, 0, 0);

    var top = knifeHits[0];
    var title = "疑似刀具 " + Math.round(top.score * 100) + "%";
    var parts = [];
    for (var i = 0; i < knifeHits.length; i++) {
      parts.push("疑似度" + Math.round(knifeHits[i].score * 100) + "%");
    }
    var detail = (parts.join("；") + " · 抓拍 " + stampText() +
      " · " + state.camera + " " + places[state.camera]).slice(0, 180);

    if (Desk.link({ title: title, detail: detail, camera: state.camera, canvas: evCanvas, at: atValue() })) {
      addLog("review", "送交复核 #10 · " + title);
    }
  }

  function dismissAlert() {
    var thresh = parseInt(document.getElementById("threshSlider").value, 10) / 100;
    var knifeHits = state.detections.filter(function (d) { return d.score >= thresh; });
    if (!knifeHits.length) return;
    addLog("dismiss", "标记误报 · " + knifeHits.length + " 项 · 抓拍 " + stampText());
    state.activeIdx = -1;
    hideZoom();
    render();
  }

  /* ================================================================
     Log
     ================================================================ */

  function addLog(tag, msg) {
    logEntries.unshift({ tag: tag, msg: msg, time: new Date().toLocaleTimeString("zh-CN", { hour12: false }) });
    if (logEntries.length > 100) logEntries.length = 100;
    renderLog();
  }

  function renderLog() {
    var list = document.getElementById("logList");
    if (!logEntries.length) {
      list.innerHTML = "<li class=\"empty muted\">暂无记录</li>";
      return;
    }
    var h = "";
    for (var i = 0; i < logEntries.length; i++) {
      var e = logEntries[i];
      var css = e.tag === "review" ? "t06-tag-review" : e.tag === "dismiss" ? "t06-tag-dismiss" : "t06-tag-demo";
      var tagLabel = e.tag === "review" ? "复核" : e.tag === "dismiss" ? "误报" : "演示";
      h += "<li><span class=\"t06-tag " + css + "\">" + tagLabel + "</span>" + e.time + " " + e.msg + "</li>";
    }
    list.innerHTML = h;
  }

  /* ================================================================
     Init
     ================================================================ */

  function init() {
    setCapture("2026-12-19T09:00:00");
    var sel = document.getElementById("sceneSelect");
    for (var i = 0; i < demoScenes.length; i++) {
      var opt = document.createElement("option");
      opt.value = i;
      opt.textContent = demoScenes[i].name;
      sel.appendChild(opt);
    }

    sel.addEventListener("change", function () {
      if (this.value === "") return;
      loadDemo(parseInt(this.value, 10));
    });

    document.getElementById("camera").addEventListener("change", function () {
      state.camera = this.value;
      updateResultPanel();
      render();
    });
    document.getElementById("captureAt").addEventListener("change", function () {
      if (syncCapture()) {
        updateResultPanel();
        render();
      }
    });

    document.getElementById("fileInput").addEventListener("change", function () {
      var files = Array.from(this.files || []).sort(function (a, b) {
        return a.name.localeCompare(b.name, "zh-CN", { numeric: true });
      });
      if (!files.length) return;
      document.getElementById("fileLabel").textContent = "已选择" + files.length + "张";
      loadFile(files[0]);
    });

    document.getElementById("threshSlider").addEventListener("input", function () {
      document.getElementById("threshVal").textContent = this.value;
      updateResultPanel();
      render();
    });

    document.getElementById("btnReScan").addEventListener("click", function () {
      if (state.mode === "demo" && state.demoSceneIdx >= 0) {
        state.detections = runDemoDetection(demoScenes[state.demoSceneIdx]);
        updateResultPanel();
        render();
      }
    });

    document.getElementById("btnReset").addEventListener("click", function () {
      state.mode = null;
      state.image = null;
      state.detections = [];
      state.activeIdx = -1;
      state.demoSceneIdx = -1;
      state.serverMs = 0;
      state.fileCount = 0;
      state.captureAt = null;
      setCapture("2026-12-19T09:00:00");
      hideZoom();
      document.getElementById("fileLabel").textContent = "未选择文件";
      document.getElementById("sceneSelect").value = "";
      document.getElementById("resultBox").innerHTML = "<span class=\"muted\">尚未检测</span>";
      document.getElementById("reviewActions").hidden = true;
      document.getElementById("fileInput").value = "";
      render();
    });

    document.getElementById("btnSendReview").addEventListener("click", sendToReview);
    document.getElementById("btnDismiss").addEventListener("click", dismissAlert);

    document.getElementById("btnClearLog").addEventListener("click", function () {
      logEntries = [];
      renderLog();
    });

    mainCanvas.addEventListener("mousemove", function (e) {
      if (!state.detections.length) return;
      var rect = mainCanvas.getBoundingClientRect();
      var mx = (e.clientX - rect.left) * (CW / rect.width);
      var my = (e.clientY - rect.top) * (CH / rect.height);

      function cx(d) {
        if (state.mode === "file" && state.image) {
          var scale = Math.min(CW / state.image.width, CH / state.image.height);
          var iw = state.image.width * scale;
          return (CW - iw) / 2 + d.x * iw;
        }
        return d.x * CW;
      }
      function cy(d) {
        if (state.mode === "file" && state.image) {
          var scale = Math.min(CW / state.image.width, CH / state.image.height);
          var ih = state.image.height * scale;
          return (CH - ih) / 2 + d.y * ih;
        }
        return d.y * CH;
      }
      function cw(d) {
        if (state.mode === "file" && state.image) {
          return d.w * (state.image.width * Math.min(CW / state.image.width, CH / state.image.height));
        }
        return d.w * CW;
      }
      function ch(d) {
        if (state.mode === "file" && state.image) {
          return d.h * (state.image.height * Math.min(CW / state.image.width, CH / state.image.height));
        }
        return d.h * CH;
      }

      var found = -1;
      for (var i = state.detections.length - 1; i >= 0; i--) {
        var d = state.detections[i];
      var padX = Math.max(36, cw(d) * 0.75);
      var padY = Math.max(70, ch(d) * 0.75);
      if (mx >= cx(d) - padX && mx <= cx(d) + cw(d) + padX && my >= cy(d) - padY && my <= cy(d) + ch(d) + padY) {
          found = i;
          break;
        }
      }
      if (found !== state.activeIdx) {
        state.activeIdx = found;
        if (found >= 0) showZoom(state.detections[found]);
        else hideZoom();
        render();
      }
    });

    mainCanvas.addEventListener("mouseleave", function () {
      if (state.activeIdx >= 0) { state.activeIdx = -1; hideZoom(); render(); }
    });

    render();
  }

  init();
})();
