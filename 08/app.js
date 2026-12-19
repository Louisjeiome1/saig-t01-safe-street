(function () {
  "use strict";

  Desk.mount("08", "特殊装束与遮面提示", "识别全脸遮挡和超大件包裹持续停留");

  var places = { C1: "西门", C2: "林荫路", C3: "中央广场", C4: "东桥" };

  var mainCanvas = document.getElementById("mainCanvas");
  var ctx = mainCanvas.getContext("2d");
  var watermark = document.querySelector(".t08-watermark");

  var CW = 960, CH = 540;
  mainCanvas.width = CW;
  mainCanvas.height = CH;

  var state = {
    mode: null, demoSceneIdx: -1, demoFrameIdx: 0,
    fileImages: [], fileObjects: [], fileFrameIdx: 0,
    activeIdx: -1, processing: false, alertFired: false,
    camera: "C1", fileDateStr: "", fileIntervalMin: 5, fileBaseMs: 0,
    triggerFrame: -1
  };
  var logEntries = [];

  var DEMO_BASE_HOUR = 23, DEMO_BASE_MINUTE = 15, DEMO_FRAME_SECONDS = 30;

  function pad2(value) { return (value < 10 ? "0" : "") + value; }

  function demoBase() {
    var base = new Date();
    base.setHours(DEMO_BASE_HOUR, DEMO_BASE_MINUTE, 0, 0);
    return base;
  }

  function fileBase() {
    if (state.fileDateStr) {
      var typed = new Date(state.fileDateStr);
      if (!isNaN(typed.getTime())) return typed;
    }
    if (state.fileBaseMs > 0) return new Date(state.fileBaseMs);
    return new Date();
  }

  function frameAt(frameIdx) {
    if (state.mode === "demo" && state.demoSceneIdx >= 0) {
      return new Date(demoBase().getTime() + frameIdx * DEMO_FRAME_SECONDS * 1000);
    }
    if (state.mode === "file") {
      return new Date(fileBase().getTime() + frameIdx * (state.fileIntervalMin || 5) * 60000);
    }
    return new Date();
  }

  function stampText(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate()) +
      " " + pad2(date.getHours()) + ":" + pad2(date.getMinutes()) + ":" + pad2(date.getSeconds());
  }

  function atValue(date) { return stampText(date).replace(" ", "T"); }

  function currentFrameIdx() { return state.mode === "demo" ? state.demoFrameIdx : state.fileFrameIdx; }

  /* ================================================================
     Demo scenes — no clothing/identity/ethnic/religious labels.
     Geometric candidates only. ctype: cover/parcel/exclude
     ================================================================ */

  function mkFrame(pd, cd) { return { personDraws: pd, candidates: cd }; }

  var demoScenes = [
    {
      id: "s1", name: "S1 · 全脸头套持续（合成）", expectAlert: true,
      frames: [
        mkFrame([{x:360,y:420,vis:"full-head-cover"}],
          [{cx:360,cy:340,rw:14,rh:18,ctype:"cover",score:0.91,reason:"头部区域颜色均匀深黑，无面部特征像素"}]),
        mkFrame([{x:358,y:420,vis:"full-head-cover"}],
          [{cx:358,cy:340,rw:14,rh:18,ctype:"cover",score:0.89,reason:"与前帧位置差2px，同区域深色持续"}]),
        mkFrame([{x:361,y:420,vis:"full-head-cover"}],
          [{cx:361,cy:340,rw:14,rh:18,ctype:"cover",score:0.92,reason:"连续三帧同区域深色无面部特征，满足持续停留"}])
      ]
    },
    {
      id: "s2", name: "S2 · 超大件包裹持续（合成）", expectAlert: true,
      frames: [
        mkFrame([{x:420,y:420,vis:"large-parcel"}],
          [{cx:420,cy:390,rw:44,rh:42,ctype:"parcel",score:0.85,reason:"矩形区域88x84px，无人体轮廓特征"}]),
        mkFrame([{x:418,y:420,vis:"large-parcel"}],
          [{cx:418,cy:390,rw:44,rh:42,ctype:"parcel",score:0.86,reason:"连续出现相同尺寸矩形区域"}]),
        mkFrame([{x:422,y:420,vis:"large-parcel"}],
          [{cx:422,cy:390,rw:44,rh:42,ctype:"parcel",score:0.88,reason:"连续三帧同区域无人体轮廓，满足持续停留"}])
      ]
    },
    {
      id: "s3", name: "S3 · 面部可见 — 不触发（合成）", expectAlert: false,
      frames: [
        mkFrame([{x:360,y:420,vis:"face-visible"}],
          [{cx:360,cy:340,rw:14,rh:16,ctype:"exclude",score:0.03,reason:"面部轮廓完整可见，肤色像素占比>60%，无需提示"}]),
        mkFrame([{x:362,y:420,vis:"face-visible"}],
          [{cx:362,cy:340,rw:14,rh:16,ctype:"exclude",score:0.04,reason:"面部完整可见，无需提示"}]),
        mkFrame([{x:358,y:420,vis:"face-visible"}],
          [{cx:358,cy:340,rw:14,rh:16,ctype:"exclude",score:0.03,reason:"面部完整可见，无需提示"}])
      ]
    },
    {
      id: "s4", name: "S4 · 普通口罩 — 不触发（合成）", expectAlert: false,
      frames: [
        mkFrame([{x:370,y:420,vis:"mask-only"}],
          [{cx:370,cy:346,rw:12,rh:9,ctype:"exclude",score:0.06,reason:"眼部及以上可见，仅口鼻区域被口罩遮挡"}]),
        mkFrame([{x:371,y:420,vis:"mask-only"}],
          [{cx:371,cy:346,rw:12,rh:9,ctype:"exclude",score:0.05,reason:"仅口罩，非全脸遮挡"}]),
        mkFrame([{x:369,y:420,vis:"mask-only"}],
          [{cx:369,cy:346,rw:12,rh:9,ctype:"exclude",score:0.07,reason:"仅口罩，非全脸遮挡"}])
      ]
    },
    {
      id: "s5", name: "S5 · 帽子+口罩 — 不触发（合成）", expectAlert: false,
      frames: [
        mkFrame([{x:380,y:420,vis:"hat-mask"}],
          [{cx:380,cy:334,rw:16,rh:14,ctype:"exclude",score:0.08,reason:"眼部可见，帽子+口罩组合非全脸遮挡"}]),
        mkFrame([{x:382,y:420,vis:"hat-mask"}],
          [{cx:382,cy:334,rw:16,rh:14,ctype:"exclude",score:0.07,reason:"眼部可见，非全脸遮挡"}]),
        mkFrame([{x:378,y:420,vis:"hat-mask"}],
          [{cx:378,cy:334,rw:16,rh:14,ctype:"exclude",score:0.09,reason:"眼部可见，非全脸遮挡"}])
      ]
    },
    {
      id: "s6", name: "S6 · 单帧头套 — 不满足持续（合成）", expectAlert: false,
      frames: [
        mkFrame([{x:360,y:420,vis:"full-head-cover"}],
          [{cx:360,cy:340,rw:14,rh:18,ctype:"cover",score:0.91,reason:"检测到全脸遮挡但仅单帧，需连续3帧出现"}])
      ]
    },
    {
      id: "s7", name: "S7 · 头套持续+他人正常（合成）", expectAlert: true,
      frames: [
        mkFrame([{x:310,y:420,vis:"full-head-cover"},{x:500,y:420,vis:"face-visible"}],
          [{cx:310,cy:340,rw:14,rh:18,ctype:"cover",score:0.90,reason:"人物A全脸遮挡"},
           {cx:500,cy:340,rw:14,rh:16,ctype:"exclude",score:0.03,reason:"人物B面部可见"}]),
        mkFrame([{x:312,y:420,vis:"full-head-cover"},{x:515,y:420,vis:"face-visible"}],
          [{cx:312,cy:340,rw:14,rh:18,ctype:"cover",score:0.88,reason:"人物A持续全脸遮挡"},
           {cx:515,cy:340,rw:14,rh:16,ctype:"exclude",score:0.04,reason:"人物B面部可见"}]),
        mkFrame([{x:308,y:420,vis:"full-head-cover"},{x:530,y:420,vis:"face-visible"}],
          [{cx:308,cy:340,rw:14,rh:18,ctype:"cover",score:0.93,reason:"人物A三帧全脸遮挡，满足持续停留"},
           {cx:530,cy:340,rw:14,rh:16,ctype:"exclude",score:0.03,reason:"人物B面部可见"}])
      ]
    }
  ];

  /* ================================================================
     Drawing
     ================================================================ */

  function drawStreet() {
    var sky = ctx.createLinearGradient(0, 0, 0, 380);
    sky.addColorStop(0, "#141430");
    sky.addColorStop(1, "#2a2a50");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CW, 380);
    ctx.fillStyle = "#5C4A3A";
    ctx.fillRect(0, 380, CW, 160);
    ctx.fillStyle = "#4A5A2A";
    ctx.fillRect(0, 370, CW, 15);
    ctx.fillStyle = "#2A4020";
    ctx.fillRect(40, 200, 120, 195);
    ctx.fillStyle = "#5C3A1A";
    ctx.fillRect(55, 240, 90, 55);
    ctx.fillStyle = "#4A7A9A";
    ctx.fillRect(60, 246, 35, 22);
    ctx.fillRect(100, 246, 35, 22);
    ctx.fillStyle = "#5C3A1A";
    ctx.fillRect(280, 250, 14, 155);
    ctx.fillStyle = "#1A5A1A";
    ctx.beginPath();
    ctx.arc(287, 240, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#333";
    ctx.fillRect(0, 420, CW, 120);
    ctx.fillStyle = "#555";
    ctx.fillRect(0, 420, CW, 2);
    ctx.font = "bold 13px Inter,Microsoft YaHei,sans-serif";
    ctx.fillStyle = "#ccc";
    ctx.fillText("Camera " + state.camera + " " + places[state.camera], CW - 260, 26);
    ctx.fillText(currentTimeStr(), CW - 260, 46);
  }

  function currentTimeStr() {
    if (state.mode === "demo" || state.mode === "file") return stampText(frameAt(currentFrameIdx()));
    return stampText(new Date());
  }

  function drawPerson(x, y, visType) {
    ctx.lineWidth = 3;
    ctx.lineCap = "round";

    if (visType === "full-head-cover") {
      ctx.fillStyle = "#1a1a1a";
      ctx.beginPath();
      ctx.arc(x, y - 82, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(x - 9, y - 90, 18, 10);
    } else if (visType === "mask-only") {
      ctx.fillStyle = "#DAA520";
      ctx.beginPath();
      ctx.arc(x, y - 82, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e0e0e0";
      ctx.fillRect(x - 7, y - 76, 14, 6);
    } else if (visType === "hat-mask") {
      ctx.fillStyle = "#DAA520";
      ctx.beginPath();
      ctx.arc(x, y - 82, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4169E1";
      ctx.beginPath();
      ctx.ellipse(x, y - 94, 15, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e0e0e0";
      ctx.fillRect(x - 7, y - 76, 14, 6);
    } else if (visType === "large-parcel") {
      ctx.fillStyle = "#7A5A3A";
      ctx.fillRect(x - 30, y - 56, 60, 70);
      ctx.strokeStyle = "#4A3A2A";
      ctx.lineWidth = 3;
      ctx.strokeRect(x - 30, y - 56, 60, 70);
      ctx.fillStyle = "#A07040";
      ctx.fillRect(x - 5, y - 56, 10, 70);
      return;
    } else {
      ctx.fillStyle = "#DAA520";
      ctx.beginPath();
      ctx.arc(x, y - 82, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    if (visType !== "large-parcel") {
      ctx.strokeStyle = "#DAA520";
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
    }
  }

  /* ================================================================
     Render
     ================================================================ */

  function render() {
    ctx.clearRect(0, 0, CW, CH);
    if (state.mode === "demo" && state.demoSceneIdx >= 0) {
      var scene = demoScenes[state.demoSceneIdx];
      var frame = scene.frames[state.demoFrameIdx];
      drawStreet();
      if (frame && frame.personDraws) {
        for (var p = 0; p < frame.personDraws.length; p++) {
          drawPerson(frame.personDraws[p].x, frame.personDraws[p].y, frame.personDraws[p].vis);
        }
      }
      drawDemoGeom(frame ? frame.candidates : []);
      watermark.classList.add("show");
    } else if (state.mode === "file" && state.fileImages.length) {
      var idx = state.fileFrameIdx;
      if (idx >= 0 && idx < state.fileImages.length && state.fileImages[idx]) {
        var img = state.fileImages[idx];
        var scale = Math.min(CW / img.width, CH / img.height);
        var w = Math.round(img.width * scale);
        var h = Math.round(img.height * scale);
        var ox = Math.round((CW - w) / 2);
        var oy = Math.round((CH - h) / 2);
        ctx.drawImage(img, ox, oy, w, h);
        drawRealGeom(idx, ox, oy, w, h);
        watermark.classList.remove("show");
      }
    } else {
      ctx.fillStyle = "#eef1f4";
      ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = "#8899a6";
      ctx.font = "16px Inter,Microsoft YaHei,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("选择合成演示场景或上传一组本地图片开始检测", CW / 2, CH / 2);
      ctx.textAlign = "start";
      watermark.classList.remove("show");
    }
  }

  function drawDemoGeom(candidates) {
    if (!candidates) return;
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      var x = c.cx - c.rw, y = c.cy - c.rh, w = c.rw * 2, h = c.rh * 2;
      var color;
      if (c.ctype === "cover") color = "#ac421c";
      else if (c.ctype === "parcel") color = "#f59e0b";
      else color = "#22c55e";

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);

      var label = (c.ctype === "cover" ? "全脸遮挡 " : c.ctype === "parcel" ? "大件包裹 " : "不需提示 ");
      label += Math.round(c.score * 100) + "%";
      var tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = color;
      ctx.fillRect(x, Math.max(0, y - 22), tw, 22);
      ctx.fillStyle = c.ctype === "exclude" ? "#000" : "#fff";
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

  function drawRealGeom(frameIdx, ox, oy, iw, ih) {
    var objs = state.fileObjects[frameIdx];
    if (!objs || !objs.length) return;

    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      var x = ox + o.x * iw, y = oy + o.y * ih, w = o.w * iw, h = o.h * ih;
      var color = o.ctype === "cover" ? "#ac421c" : o.ctype === "parcel" ? "#f59e0b" : "#22c55e";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);

      var label = (o.ctype === "cover" ? "全脸遮挡 " : o.ctype === "parcel" ? "大件包裹 " : "不需提示 ");
      label += Math.round(o.score * 100) + "%";
      var tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = color;
      ctx.fillRect(x, Math.max(oy, y - 22), tw, 22);
      ctx.fillStyle = o.ctype === "exclude" ? "#000" : "#fff";
      ctx.font = "11px Inter,Microsoft YaHei,sans-serif";
      ctx.fillText(label, x + 5, y - 7);
    }
  }

  /* ================================================================
     Sustained presence check across frames
     ================================================================ */

  function getCandidatesForFrame(frameIdx) {
    if (state.mode === "demo" && state.demoSceneIdx >= 0) {
      var scene = demoScenes[state.demoSceneIdx];
      if (frameIdx < scene.frames.length) {
        var cands = scene.frames[frameIdx].candidates;
        var result = [];
        for (var ci = 0; ci < cands.length; ci++) {
          if (cands[ci].ctype === "cover" || cands[ci].ctype === "parcel") {
            result.push(cands[ci]);
          }
        }
        return result;
      }
    }
    if (state.mode === "file" && state.fileObjects.length) {
      if (frameIdx < state.fileObjects.length) {
        var objs = state.fileObjects[frameIdx] || [];
        var result2 = [];
        for (var oi = 0; oi < objs.length; oi++) {
          if (objs[oi].ctype === "cover" || objs[oi].ctype === "parcel") {
            result2.push(objs[oi]);
          }
        }
        return result2;
      }
    }
    return [];
  }

  function totalFrames() {
    if (state.mode === "demo" && state.demoSceneIdx >= 0) {
      return demoScenes[state.demoSceneIdx].frames.length;
    }
    if (state.mode === "file") {
      return state.fileImages.length;
    }
    return 0;
  }

  function checkSustained() {
    var minFrames = parseInt(document.getElementById("minFrames").value, 10) || 3;
    var total = totalFrames();
    if (total < minFrames) return [];

    // 相邻帧之间才允许配对，位置和尺寸都要接近，避免把不同对象串成一条轨迹。
    var MAX_STEP = 0.1;
    var MAX_SIZE_RATIO = 1.8;

    function candidatesAt(frame, ctype) {
      var mapped = [];
      var source = getCandidatesForFrame(frame);
      for (var i = 0; i < source.length; i++) {
        var item = source[i];
        if (item.ctype !== ctype) continue;
        if (state.mode === "demo") {
          mapped.push({
            frame: frame,
            x: item.cx / CW,
            y: item.cy / CH,
            w: item.rw * 2 / CW,
            h: item.rh * 2 / CH
          });
        } else {
          mapped.push({
            frame: frame,
            x: item.x + item.w / 2,
            y: item.y + item.h / 2,
            w: item.w,
            h: item.h
          });
        }
      }
      return mapped;
    }

    function sameObject(first, second) {
      if (Math.hypot(first.x - second.x, first.y - second.y) > MAX_STEP) return false;
      var wide = Math.max(first.w, second.w) / Math.max(1e-6, Math.min(first.w, second.w));
      var tall = Math.max(first.h, second.h) / Math.max(1e-6, Math.min(first.h, second.h));
      return wide <= MAX_SIZE_RATIO && tall <= MAX_SIZE_RATIO;
    }

    var results = [];
    for (var ctype of ["cover", "parcel"]) {
      var active = [];
      var finished = [];
      for (var frame = 0; frame < total; frame++) {
        var candidates = candidatesAt(frame, ctype);
        var pairs = [];
        active.forEach(function (track, trackIndex) {
          candidates.forEach(function (candidate, candidateIndex) {
            var last = track[track.length - 1];
            if (!sameObject(last, candidate)) return;
            pairs.push({
              trackIndex: trackIndex,
              candidateIndex: candidateIndex,
              distance: Math.hypot(last.x - candidate.x, last.y - candidate.y)
            });
          });
        });
        pairs.sort(function (a, b) { return a.distance - b.distance; });
        var usedTracks = new Set();
        var usedCandidates = new Set();
        var next = [];
        for (var pair of pairs) {
          if (usedTracks.has(pair.trackIndex) || usedCandidates.has(pair.candidateIndex)) continue;
          usedTracks.add(pair.trackIndex);
          usedCandidates.add(pair.candidateIndex);
          next.push(active[pair.trackIndex].concat(candidates[pair.candidateIndex]));
        }
        active.forEach(function (track, trackIndex) {
          if (!usedTracks.has(trackIndex)) finished.push(track);
        });
        for (var index = 0; index < candidates.length; index++) {
          if (!usedCandidates.has(index)) next.push([candidates[index]]);
        }
        active = next;
      }
      finished = finished.concat(active);

      var longest = null;
      for (var t = 0; t < finished.length; t++) {
        if (finished[t].length < minFrames) continue;
        if (!longest || finished[t].length > longest.length) longest = finished[t];
      }
      if (longest) {
        results.push({
          ctype: ctype,
          run: longest.length,
          startFrame: longest[0].frame,
          endFrame: longest[longest.length - 1].frame,
          frame: longest[longest.length - 1].frame
        });
      }
    }
    return results;
  }

  function frameTime(index) {
    if (index === null || index === undefined || index < 0) return null;
    return atValue(frameAt(index));
  }

  /* ================================================================
     Alert
     ================================================================ */

  function evaluateAlert() {
    if (!document.getElementById("alertToggle").checked) return;
    if (state.alertFired) return;

    var sustained = checkSustained();
    if (!sustained.length) return;

    // 以触发帧的抓拍时间判断时段，避免序列跨时段时用当前帧误判。
    var triggerFrame = sustained[0].frame;
    if (!isInTimeWindow(triggerFrame)) return;

    state.alertFired = true;
    state.triggerFrame = triggerFrame;
    document.getElementById("sustainedBadge").hidden = false;

    var types = [];
    for (var s = 0; s < sustained.length; s++) {
      types.push(sustained[s].ctype === "cover" ? "全脸遮挡" : "大件包裹");
    }
    var runs = [];
    for (var r = 0; r < sustained.length; r++) {
      runs.push(sustained[r].run);
    }
    addLog("alert", types.join("+") + "持续停留 · 最长连续" + Math.max.apply(null, runs) +
      "帧 · " + stampText(frameAt(triggerFrame)));
    updateResultPanel();
  }

  function isInTimeWindow(frameIdx) {
    var start = document.getElementById("timeStart").value;
    var end = document.getElementById("timeEnd").value;
    if (!start || !end) return true;

    var judgeFrame = frameIdx;
    if (judgeFrame === null || judgeFrame === undefined || judgeFrame < 0) {
      judgeFrame = state.triggerFrame >= 0 ? state.triggerFrame : currentFrameIdx();
    }
    var moment = state.mode === "demo" || state.mode === "file" ? frameAt(judgeFrame) : new Date();
    var h = moment.getHours();
    var m = moment.getMinutes();

    var t = h * 60 + m;
    var sp = start.split(":").map(Number);
    var ep = end.split(":").map(Number);
    var s = sp[0] * 60 + sp[1];
    var e = ep[0] * 60 + ep[1];

    if (s <= e) return t >= s && t <= e;
    return t >= s || t <= e;
  }

  function clearResults() {
    state.alertFired = false;
    state.triggerFrame = -1;
    state.activeIdx = -1;
    document.getElementById("sustainedBadge").hidden = true;
    updateResultPanel();
    render();
  }

  /* ================================================================
     Demo loading
     ================================================================ */

  function loadDemo(idx) {
    state.mode = "demo";
    state.demoSceneIdx = idx;
    state.demoFrameIdx = 0;
    state.fileImages = [];
    state.fileObjects = [];
    state.fileFrameIdx = 0;
    state.fileDateStr = "";
    state.activeIdx = -1;
    state.alertFired = false;
    document.getElementById("sustainedBadge").hidden = true;
    state.triggerFrame = -1;
    updateFrameNav();
    updateResultPanel();
    render();
    evaluateAlert();
  }

  function updateFrameNav() {
    var prev = document.getElementById("btnPrevFrame");
    var next = document.getElementById("btnNextFrame");
    var info = document.getElementById("frameInfo");
    var total = totalFrames();
    var idx;
    if (state.mode === "demo") {
      idx = state.demoFrameIdx;
    } else {
      idx = state.fileFrameIdx;
    }
    info.textContent = (idx + 1) + " / " + total;
    prev.disabled = idx === 0;
    next.disabled = idx >= total - 1;
  }

  /* ================================================================
     Multi-file loading via Desk.read
     ================================================================ */

  async function loadFiles(files) {
    if (state.processing) return;
    state.processing = true;
    document.getElementById("fileLabel").textContent = "分析中…";

    var dtEl = document.getElementById("fileDateTime");
    var dateStr = dtEl ? dtEl.value : "";
    var intervalEl = document.getElementById("fileInterval");
    var interval = intervalEl ? parseInt(intervalEl.value, 10) || 5 : 5;
    state.fileDateStr = dateStr;
    state.fileIntervalMin = interval;
    var sorted = files.slice().sort(function (a, b) {
      return a.name.localeCompare(b.name, "zh-CN", { numeric: true });
    });
    // 未填首张时间时，用本次导入的第一帧文件时间作为序列基准，保证画面与证据时间同源。
    state.fileBaseMs = sorted[0] && sorted[0].lastModified > 0 ? sorted[0].lastModified : 0;

    var images = [];
    var allObjects = [];
    var totalMs = 0;

    for (var i = 0; i < sorted.length; i++) {
      try {
        var result = await Desk.read(sorted[i], { mode: "08" });
        images.push(result.image);
        totalMs += result.ms;

        var objs = result.objects || [];
        var hints = result.hints || [];

        var frameObjs = [];
        for (var j = 0; j < objs.length; j++) {
          var o = objs[j];
          frameObjs.push({
            x: o.x, y: o.y, w: o.w, h: o.h,
            score: o.score || 0,
            ctype: "exclude",
            reason: "模型检出 " + o.type + " 置信度" + (o.score ? Math.round(o.score * 100) + "%" : ""),
            source: "本机模型"
          });
        }
        for (var k = 0; k < hints.length; k++) {
          var h = hints[k];
          var ctype = "exclude";
          if (h.type === "cover") ctype = "cover";
          else if (h.type === "parcel") ctype = "parcel";
          frameObjs.push({
            x: h.x, y: h.y, w: h.w, h: h.h,
            score: h.score || 0,
            ctype: ctype,
            reason: h.reason || "",
            source: "本机模型"
          });
        }
        allObjects.push(frameObjs);
      } catch (err) {
        Desk.toast("第" + (i + 1) + "张分析失败：" + (err.message || err));
        images.push(null);
        allObjects.push([]);
      }
    }

    state.mode = "file";
    state.demoSceneIdx = -1;
    state.fileImages = images;
    state.fileObjects = allObjects;
    state.fileFrameIdx = 0;
    state.activeIdx = -1;
    state.alertFired = false;
    state.processing = false;
    document.getElementById("sustainedBadge").hidden = true;

    document.getElementById("fileLabel").textContent = sorted.length + " 张 · " + totalMs + "ms";
    updateFrameNav();
    updateResultPanel();
    render();
    evaluateAlert();

    var allNull = true;
    for (var ai = 0; ai < images.length; ai++) { if (images[ai]) { allNull = false; break; } }
    if (allNull) Desk.toast("未能分析任何图片");
  }

  /* ================================================================
     Result panel
     ================================================================ */

  function updateResultPanel() {
    var box = document.getElementById("resultBox");
    var actions = document.getElementById("reviewActions");

    var candidates = [];
    if (state.mode === "demo" && state.demoSceneIdx >= 0) {
      var scene = demoScenes[state.demoSceneIdx];
      var frame = scene.frames[state.demoFrameIdx];
      candidates = frame ? frame.candidates : [];
    } else if (state.mode === "file" && state.fileObjects.length) {
      candidates = state.fileObjects[state.fileFrameIdx] || [];
    }

    var frameIdx = state.mode === "demo" ? state.demoFrameIdx : state.fileFrameIdx;
    var html = "";
    if (state.mode === "demo" || state.mode === "file") {
      html += "<div class=\"muted\">抓拍时间 " + stampText(frameAt(frameIdx)) + " · 点位 " +
        state.camera + " " + places[state.camera] + "</div>";
    }

    if (!candidates.length) {
      box.innerHTML = html + "<span class=\"muted\">当前帧无候选区域</span>";
      actions.hidden = true;
      return;
    }

    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      var ctype = c.ctype || "exclude";
      var cssClass = ctype === "cover" ? "" : (ctype === "parcel" ? "parcel" : "excluded");
      var label = ctype === "cover" ? "全脸遮挡" : (ctype === "parcel" ? "大件包裹" : "不需提示");
      var color = ctype === "cover" ? "var(--warn)" : (ctype === "parcel" ? "#f59e0b" : "#22c55e");
      html += "<div class=\"t08-result-item " + cssClass + "\" data-idx=\"" + i + "\">";
      html += "<span class=\"t08-conf\" style=\"color:" + color + "\">" + label + " " + Math.round(c.score * 100) + "%</span>";
      if (c.cx === undefined && c.x !== undefined) {
        html += " <span class=\"muted\">[" + (c.source || "") + "]</span>";
      }
      html += "<div class=\"t08-reason\">" + (c.reason || "") + "</div>";
      html += "</div>";
    }
    box.innerHTML = html;

    var items = box.querySelectorAll(".t08-result-item");
    for (var it = 0; it < items.length; it++) {
      items[it].addEventListener("click", function () {
        var ix = parseInt(this.dataset.idx, 10);
        state.activeIdx = ix;
        var allItems = box.querySelectorAll(".t08-result-item");
        for (var j = 0; j < allItems.length; j++) allItems[j].classList.remove("active");
        this.classList.add("active");
        render();
      });
    }

    var sustained = checkSustained();
    actions.hidden = !(sustained.length && state.alertFired);
  }

  /* ================================================================
     Review / dismiss
     ================================================================ */

  function sendToReview() {
    if (!document.getElementById("alertToggle").checked) {
      Desk.toast("请先开启提示开关");
      return;
    }
    var sustained = checkSustained();
    if (!sustained.length || !state.alertFired) {
      Desk.toast("没有已触发的连续出现提示");
      return;
    }
    var evidenceFrame = state.triggerFrame >= 0 ? state.triggerFrame : sustained[0].endFrame;
    if (!isInTimeWindow(evidenceFrame)) {
      Desk.toast("触发时刻不在设定时段内");
      return;
    }
    // 送交的证据图固定为本次持续提示的末帧，时间也用同一帧的抓拍时间。
    if (state.mode === "demo") state.demoFrameIdx = evidenceFrame;
    if (state.mode === "file") state.fileFrameIdx = evidenceFrame;
    render();
    updateFrameNav();
    var evCanvas = document.createElement("canvas");
    evCanvas.width = CW;
    evCanvas.height = CH;
    var evCtx = evCanvas.getContext("2d");
    evCtx.drawImage(mainCanvas, 0, 0);

    var title = "特殊装束与遮面提示";
    var parts = [];
    for (var s = 0; s < sustained.length; s++) {
      parts.push((sustained[s].ctype === "cover" ? "全脸遮挡" : "大件包裹") + " 连续" + sustained[s].run + "帧");
    }
    var detail = (parts.join("；") + " · 抓拍 " + stampText(frameAt(evidenceFrame)) +
      " · " + state.camera + " " + places[state.camera]).slice(0, 180);

    if (Desk.link({ title: title, detail: detail, camera: state.camera, canvas: evCanvas, at: frameTime(evidenceFrame) })) {
      addLog("review", "送交复核 #10 · " + parts.join("，"))
    };
  }

  function dismissAlert() {
    addLog("dismiss", "标记误报");
    state.alertFired = false;
    state.triggerFrame = -1;
    state.activeIdx = -1;
    document.getElementById("sustainedBadge").hidden = true;
    updateResultPanel();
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
      var css = e.tag === "review" ? "t08-tag-review" : e.tag === "dismiss" ? "t08-tag-dismiss" : e.tag === "alert" ? "t08-tag-alert" : "t08-tag-demo";
      var tagLabel = e.tag === "review" ? "复核" : e.tag === "dismiss" ? "误报" : e.tag === "alert" ? "提示" : "演示";
      h += "<li><span class=\"t08-tag " + css + "\">" + tagLabel + "</span>" + e.time + " " + e.msg + "</li>";
    }
    list.innerHTML = h;
  }

  /* ================================================================
     Init
     ================================================================ */

  function init() {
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

    document.getElementById("fileInput").addEventListener("change", function () {
      var files = Array.from(this.files || []);
      if (!files.length) return;
      var names = [];
      for (var n = 0; n < files.length; n++) names.push(files[n].name);
      document.getElementById("fileLabel").textContent = names.join(", ");
      loadFiles(files);
    });

    document.getElementById("alertToggle").addEventListener("change", function () {
      var txt = document.querySelector(".t08-switch-text");
      txt.textContent = this.checked ? "提示已开启" : "提示默认关闭";
      txt.className = "t08-switch-text " + (this.checked ? "on" : "off");
      clearResults();
      if (this.checked) evaluateAlert();
    });

    document.getElementById("timeStart").addEventListener("change", function () {
      clearResults();
      if (document.getElementById("alertToggle").checked) evaluateAlert();
    });

    document.getElementById("timeEnd").addEventListener("change", function () {
      clearResults();
      if (document.getElementById("alertToggle").checked) evaluateAlert();
    });

    document.getElementById("minFrames").addEventListener("change", function () {
      clearResults();
      if (document.getElementById("alertToggle").checked) evaluateAlert();
    });
    document.getElementById("fileDateTime").addEventListener("change", function () {
      state.fileDateStr = this.value;
      updateResultPanel();
      render();
    });
    document.getElementById("fileInterval").addEventListener("change", function () {
      state.fileIntervalMin = parseInt(this.value, 10) || 5;
    });

    document.getElementById("btnPrevFrame").addEventListener("click", function () {
      if (state.mode === "demo" && state.demoFrameIdx > 0) {
        state.demoFrameIdx--;
        state.activeIdx = -1;
        updateFrameNav();
        updateResultPanel();
        evaluateAlert();
        render();
      } else if (state.mode === "file" && state.fileFrameIdx > 0) {
        state.fileFrameIdx--;
        state.activeIdx = -1;
        updateFrameNav();
        updateResultPanel();
        evaluateAlert();
        render();
      }
    });

    document.getElementById("btnNextFrame").addEventListener("click", function () {
      var total = totalFrames();
      if (state.mode === "demo" && state.demoFrameIdx < total - 1) {
        state.demoFrameIdx++;
        state.activeIdx = -1;
        updateFrameNav();
        updateResultPanel();
        evaluateAlert();
        render();
      } else if (state.mode === "file" && state.fileFrameIdx < total - 1) {
        state.fileFrameIdx++;
        state.activeIdx = -1;
        updateFrameNav();
        updateResultPanel();
        evaluateAlert();
        render();
      }
    });

    document.getElementById("btnReset").addEventListener("click", function () {
      state.mode = null;
      state.demoSceneIdx = -1;
      state.demoFrameIdx = 0;
      state.fileImages = [];
      state.fileObjects = [];
      state.fileFrameIdx = 0;
      state.fileDateStr = "";
      state.fileBaseMs = 0;
      state.activeIdx = -1;
      state.alertFired = false;
      state.processing = false;
      document.getElementById("sustainedBadge").hidden = true;
      document.getElementById("fileLabel").textContent = "未选择文件";
      document.getElementById("sceneSelect").value = "";
      document.getElementById("resultBox").innerHTML = "<span class=\"muted\">尚未检测</span>";
      document.getElementById("reviewActions").hidden = true;
      document.getElementById("fileInput").value = "";
      updateFrameNav();
      render();
    });

    document.getElementById("btnSendReview").addEventListener("click", sendToReview);
    document.getElementById("btnDismiss").addEventListener("click", dismissAlert);

    document.getElementById("btnClearLog").addEventListener("click", function () {
      logEntries = [];
      renderLog();
    });

    render();
  }

  init();
})();
