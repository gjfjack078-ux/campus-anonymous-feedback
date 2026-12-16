// 登录相关页面（/login、/admin/login、/change-password）动画增强：
//  1) 微粒层：柔光小点极慢上浮、左右轻摆、随生命周期淡入淡出，指针靠近被轻柔推开后缓慢回归；
//  2) 纸飞机巡航：纸飞机沿平滑曲线横穿页面，尾部跟随渐隐拖尾（“把话送出去”的意象）；
//  3) 视差：背景极光光斑层随鼠标轻微偏移；
//  4) 卡片倾斜：登录卡片随鼠标 3D 微倾斜 + 高光同步滑动；
//  5) 微粒加速：提交时短暂加速，模拟“信件寄出”；
//  6) 副标语逐字浮现。
// 纯原生、零依赖；requestAnimationFrame 驱动，页面不可见时暂停；
// 系统开启“减少动态效果”时只静态绘制一帧、不循环、不监听指针、不拆分副标语。
(function () {
  'use strict';

  var canvas = document.getElementById('authParticles');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var reduced = window.matchMedia &&
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
     (document.getElementById('loginStudentNo') && window.matchMedia('(max-width: 767px)').matches));
  var finePointer = window.matchMedia &&
    window.matchMedia('(pointer: fine)').matches;

  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var W = window.innerWidth;
  var H = window.innerHeight;

  var COUNT = W <= 640 ? 36 : 72;                 // 微粒数量：桌面约 72，移动端减半

  var GREEN = '160, 190, 172';                    // 淡绿
  var WHITE = '255, 255, 255';                     // 白
  var glowCache = Object.create(null);
  var BASE_FRAME = 1000 / 60;

  // 只在离屏小画布上计算发光，主画布每帧复用位图。
  function particleGlow(hue, radius) {
    var r = Math.round(radius * 2) / 2;
    var key = hue + ':' + r + ':' + DPR;
    if (glowCache[key]) return glowCache[key];
    var sprite = document.createElement('canvas');
    sprite.width = sprite.height = Math.round(40 * DPR);
    var paint = sprite.getContext('2d');
    paint.setTransform(DPR, 0, 0, DPR, 0, 0);
    paint.fillStyle = 'rgb(' + hue + ')';
    paint.shadowColor = 'rgba(' + GREEN + ',0.85)';
    paint.shadowBlur = 8;
    paint.beginPath();
    paint.arc(20, 20, r, 0, Math.PI * 2);
    paint.fill();
    glowCache[key] = sprite;
    return sprite;
  }

  /* ---------- 通用工具 ---------- */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ---------- 微粒 ---------- */
  var dots = [];
  var pointer = { x: -99999, y: -99999 };
  var boost = 0;                                    // 提交加速系数（0~1）

  function makeDot(reseed) {
    return {
      r: rnd(1, 2.5),
      hue: Math.random() < 0.5 ? GREEN : WHITE,
      alpha: rnd(0.35, 0.6),
      bx: rnd(0, W),
      by: rnd(0, H),
      vy: rnd(0.06, 0.16),
      swayAmp: rnd(6, 18),
      swayFreq: rnd(0.0006, 0.0014),
      phase: rnd(0, Math.PI * 2),
      life: rnd(30000, 60000),
      age: reseed ? 0 : rnd(0, 30000),
      ox: 0, oy: 0
    };
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function drawDot(dot, t) {
    var p = (dot.age % dot.life) / dot.life;
    var fade = Math.sin(Math.PI * p);
    if (fade <= 0.02) return;
    var alpha = dot.alpha * fade;
    var x = dot.bx + Math.sin(t * dot.swayFreq + dot.phase) * dot.swayAmp + dot.ox;
    var y = dot.by + dot.oy;
    if (y < -20 || y > H + 20) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(particleGlow(dot.hue, dot.r), x - 20, y - 20, 40, 40);
    ctx.globalAlpha = 1;
  }

  function pushAway(dot, step) {
    var dx = (dot.bx + dot.ox) - pointer.x;
    var dy = (dot.by + dot.oy) - pointer.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var R = 110;
    if (dist < R && dist > 0.001) {
      var f = (1 - dist / R) * 1.6 * step;
      dot.ox += (dx / dist) * f;
      dot.oy += (dy / dist) * f;
    }
    var m = Math.sqrt(dot.ox * dot.ox + dot.oy * dot.oy);
    if (m > 42) { dot.ox = dot.ox / m * 42; dot.oy = dot.oy / m * 42; }
  }

  function springBack(dot, step) {
    var decay = Math.pow(0.965, step);
    dot.ox *= decay;
    dot.oy *= decay;
  }

  /* ---------- 纸飞机巡航 ---------- */
  var planeT = 0;                                   // 0~1 路径进度
  var PLANE_DURATION = 18000;                       // 单次横穿 18 秒
  var trail = [];                                   // 拖尾点 {x,y,alpha}
  var P0 = { x: 0, y: 0 }, P1 = { x: 0, y: 0 }, P2 = { x: 0, y: 0 }, P3 = { x: 0, y: 0 };

  function updatePath() {
    P0 = { x: -60, y: H * 0.78 };
    P1 = { x: W * 0.22, y: H * 0.62 };
    P2 = { x: W * 0.72, y: H * 0.38 };
    P3 = { x: W + 60, y: H * 0.22 };
  }
  function bezierPoint(t) {
    var u = 1 - t;
    return {
      x: u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x,
      y: u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y
    };
  }
  function bezierTangent(t) {
    var u = 1 - t;
    return {
      x: 3 * u * u * (P1.x - P0.x) + 6 * u * t * (P2.x - P1.x) + 3 * t * t * (P3.x - P2.x),
      y: 3 * u * u * (P1.y - P0.y) + 6 * u * t * (P2.y - P1.y) + 3 * t * t * (P3.y - P2.y)
    };
  }
  function drawPlane(x, y, angle, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#7FA98F';
    ctx.shadowColor = 'rgba(160, 190, 172, ' + (alpha * 0.85).toFixed(3) + ')';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(18, 0);      // 机头
    ctx.lineTo(-6, -11);    // 上翼
    ctx.lineTo(-10, 0);     // 机尾中折
    ctx.lineTo(-6, 11);     // 下翼
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, 0);
    ctx.stroke();
    ctx.restore();
  }
  function updatePlane(dt) {
    planeT += dt / PLANE_DURATION;
    if (planeT > 1) planeT -= 1;
    var p = bezierPoint(planeT);
    var tg = bezierTangent(planeT);
    var angle = Math.atan2(tg.y, tg.x);
    // 拖尾点
    trail.push({ x: p.x, y: p.y, alpha: 1 });
    for (var i = trail.length - 1; i >= 0; i--) {
      trail[i].alpha -= 0.035 * dt / BASE_FRAME;
      if (trail[i].alpha <= 0) trail.splice(i, 1);
    }
    // 拖尾（从旧到新，渐隐）
    for (var k = 0; k < trail.length; k++) {
      var pt = trail[k];
      var a = pt.alpha;
      ctx.beginPath();
      ctx.fillStyle = 'rgba(160, 190, 172,' + (a * 0.4).toFixed(3) + ')';
      ctx.arc(pt.x, pt.y, 1 + a * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // 纸飞机主体
    drawPlane(p.x, p.y, angle, 0.85);
  }

  /* ---------- 视差 + 卡片倾斜 ---------- */
  var auroraEl = document.querySelector('.aurora');
  var cardEl = document.querySelector('.auth-card');
  var cardRect = null;
  // 当前值（lerp 平滑）
  var parX = 0, parY = 0, tiltX = 0, tiltY = 0, hx = 50, hy = 50;
  // 目标值
  var tparX = 0, tparY = 0, ttiltX = 0, ttiltY = 0, thx = 50, thy = 50;
  var lastAurora, lastCard, lastHx, lastHy, lastGlow;

  function updateTargets() {
    if (!finePointer || pointer.x < -9999) {
      tparX = 0; tparY = 0; ttiltX = 0; ttiltY = 0; thx = 50; thy = 50;
      return;
    }
    // 视差：鼠标相对屏幕中心的偏移，光斑层反向轻移（±12px）
    tparX = ((pointer.x - W / 2) / (W / 2)) * -12;
    tparY = ((pointer.y - H / 2) / (H / 2)) * -12;
    // 卡片倾斜：相对卡片中心的偏移，±2.5deg
    if (cardEl) {
      if (!cardRect) cardRect = cardEl.getBoundingClientRect();
      var cx = cardRect.left + cardRect.width / 2;
      var cy = cardRect.top + cardRect.height / 2;
      var dx = clamp((pointer.x - cx) / (cardRect.width / 2), -1, 1);
      var dy = clamp((pointer.y - cy) / (cardRect.height / 2), -1, 1);
      ttiltX = -dy * 2.5;
      ttiltY = dx * 2.5;
      thx = 50 + dx * 45;
      thy = 50 + dy * 45;
    }
  }
  function applyTransforms() {
    if (auroraEl && finePointer) {
      var auroraTransform = 'translate3d(' + parX.toFixed(2) + 'px,' + parY.toFixed(2) + 'px,0)';
      if (auroraTransform !== lastAurora) auroraEl.style.transform = lastAurora = auroraTransform;
    }
    if (cardEl && finePointer) {
      var cardTransform = 'perspective(900px) rotateX(' + tiltX.toFixed(2) + 'deg) rotateY(' + tiltY.toFixed(2) + 'deg)';
      if (cardTransform !== lastCard) cardEl.style.transform = lastCard = cardTransform;
      var highlightX = hx.toFixed(1) + '%', highlightY = hy.toFixed(1) + '%';
      if (highlightX !== lastHx) cardEl.style.setProperty('--hx', lastHx = highlightX);
      if (highlightY !== lastHy) cardEl.style.setProperty('--hy', lastHy = highlightY);
    }
  }

  /* ---------- 流星 / 光丝 ---------- */
  var meteors = [];
  var meteorTimer = rnd(2000, 5000);

  function spawnMeteor() {
    var fromLeft = Math.random() < 0.5;
    var ang = (fromLeft ? rnd(18, 32) : rnd(148, 162)) * Math.PI / 180; // 斜向缓划
    var speed = rnd(0.10, 0.22);                                        // px/ms，很慢
    meteors.push({
      x: rnd(W * 0.05, W * 0.95),
      y: rnd(-40, H * 0.25),
      vx: Math.cos(ang) * speed,
      vy: Math.abs(Math.sin(ang)) * speed,
      life: 0,
      maxLife: rnd(7000, 11000),
      alpha: rnd(0.16, 0.3)
    });
  }

  function updateMeteors(dt) {
    meteorTimer -= dt;
    if (meteorTimer <= 0) {
      spawnMeteor();
      meteorTimer = rnd(6000, 14000);      // 偶尔来一两条
    }
    for (var i = meteors.length - 1; i >= 0; i--) {
      var m = meteors[i];
      m.life += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      var fade = Math.sin(Math.PI * (m.life / m.maxLife));
      if (m.life >= m.maxLife || m.y > H + 60) { meteors.splice(i, 1); continue; }
      // 光丝：亮头 + 渐隐尾迹
      var tailX = m.x - m.vx * 90;
      var tailY = m.y - m.vy * 90;
      var grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
      var a = m.alpha * fade;
      grad.addColorStop(0, 'rgba(168, 196, 178,' + a.toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(168, 196, 178,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
      // 亮头微光
      ctx.beginPath();
      ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.9).toFixed(3) + ')';
      ctx.arc(m.x, m.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------- 鼠标跟随柔光 ---------- */
  var glowEl = null;
  var gx = -400, gy = -400;               // lerp 当前位置
  function ensureGlow() {
    if (!finePointer || reduced) return;
    glowEl = document.createElement('div');
    glowEl.className = 'cursor-glow';
    glowEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(glowEl);
    gx = pointer.x; gy = pointer.y;
  }

  /* ---------- 主循环 ---------- */
  var running = false;
  var lastNow = 0;
  var elapsed = 0;
  var frameId = null;

  function frame(now) {
    frameId = null;
    if (!running) return;
    var dt = Math.min(now - lastNow, 100);
    var step = dt / BASE_FRAME;
    lastNow = now;
    elapsed += dt;
    ctx.clearRect(0, 0, W, H);

    // 流星 / 光丝
    updateMeteors(dt);

    // 微粒加速：boost 缓慢衰减，上浮速度最多 ×4
    boost *= Math.pow(0.96, step);
    var speedMul = 1 + boost * 3;
    for (var i = 0; i < dots.length; i++) {
      var dot = dots[i];
      dot.age += dt;
      if (dot.age > dot.life) dot = dots[i] = makeDot(true);
      dot.by -= dot.vy * dt * speedMul;
      if (dot.by < -20) { dot.by = H + 20; dot.bx = rnd(0, W); }
      pushAway(dot, step);
      springBack(dot, step);
      drawDot(dot, elapsed);
    }

    // 纸飞机巡航（reduced 下不飞）
    if (!reduced) updatePlane(dt);

    // 视差 + 卡片倾斜 lerp + 鼠标柔光
    if (finePointer) {
      var parBlend = 1 - Math.pow(0.94, step);
      var tiltBlend = 1 - Math.pow(0.92, step);
      parX += (tparX - parX) * parBlend;
      parY += (tparY - parY) * parBlend;
      tiltX += (ttiltX - tiltX) * tiltBlend;
      tiltY += (ttiltY - tiltY) * tiltBlend;
      hx += (thx - hx) * tiltBlend;
      hy += (thy - hy) * tiltBlend;
      applyTransforms();

      if (glowEl) {
        var glowBlend = 1 - Math.pow(0.93, step);
        gx += (pointer.x - gx) * glowBlend;
        gy += (pointer.y - gy) * glowBlend;
        var glowTransform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
        if (glowTransform !== lastGlow) glowEl.style.transform = lastGlow = glowTransform;
        if (pointer.x > -999 && !glowEl.classList.contains('is-on')) glowEl.classList.add('is-on');
      }
    }

    frameId = requestAnimationFrame(frame);
  }

  /* ---------- 指针事件 ---------- */
  function onPointer(e) {
    var x = e.clientX, y = e.clientY;
    if (e.touches && e.touches.length) { x = e.touches[0].clientX; y = e.touches[0].clientY; }
    pointer.x = x; pointer.y = y;
    updateTargets();
  }
  function offPointer() {
    pointer.x = -99999; pointer.y = -99999;
    updateTargets();
  }

  /* ---------- 副标语逐字浮现 ---------- */
  function splitTagline() {
    var el = document.querySelector('.brand-tagline');
    if (!el || reduced) return;
    var text = el.textContent.trim();
    if (!text) return;
    el.classList.remove('a-in');                 // 整段入场交给逐字动画接管，避免闪烁
    el.style.animationDelay = '0ms';
    el.setAttribute('aria-label', text);
    el.textContent = '';
    Array.from(text).forEach(function (ch, i) {
      var span = document.createElement('span');
      span.className = 'tag-char';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = ch;
      span.style.setProperty('--i', i);
      el.appendChild(span);
    });
  }

  /* ---------- 暴露给提交流程 ---------- */
  window.__authParticles = {
    boost: function () { boost = 1; }
  };

  /* ---------- 初始化 ---------- */
  function init() {
    resize();
    updatePath();
    if (finePointer && cardEl) cardRect = cardEl.getBoundingClientRect();
    for (var i = 0; i < COUNT; i++) dots.push(makeDot(false));
  }

  init();
  splitTagline();
  ensureGlow();

  if (reduced) {
    // 减少动态效果：只画一帧微粒，不循环、不监听、不拆分、不飞纸飞机
    ctx.clearRect(0, 0, W, H);
    for (var j = 0; j < dots.length; j++) drawDot(dots[j], 4000);
    return;
  }

  window.addEventListener('resize', function () {
    resize();
    updatePath();
    if (finePointer && cardEl) cardRect = cardEl.getBoundingClientRect();
    COUNT = window.innerWidth <= 640 ? 36 : 72;
    while (dots.length > COUNT) dots.pop();
    while (dots.length < COUNT) dots.push(makeDot(false));
  });
  window.addEventListener('mousemove', onPointer, { passive: true });
  window.addEventListener('touchmove', onPointer, { passive: true });
  window.addEventListener('mouseout', offPointer);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      running = false;
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
    } else if (!running) {
      running = true;
      lastNow = performance.now();
      frameId = requestAnimationFrame(frame);
    }
  });

  running = !document.hidden;
  lastNow = performance.now();
  if (running) frameId = requestAnimationFrame(frame);
})();
