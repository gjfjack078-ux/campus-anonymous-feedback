// 登录相关页面（/login、/admin/login、/change-password）微粒层：
// “被温柔接住的声音”——柔光小点极慢上浮、左右轻摆、随生命周期淡入淡出；
// 指针靠近时被轻柔推开，之后缓慢回到原本的漂浮轨迹。
// 纯原生 Canvas、零依赖；requestAnimationFrame 驱动，页面不可见时暂停；
// 系统开启“减少动态效果”时只静态绘制一帧、不循环、不监听指针。
(function () {
  'use strict';

  var canvas = document.getElementById('authParticles');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  var reduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var W = window.innerWidth;
  var H = window.innerHeight;

  // 数量：桌面约 72（60–90 区间），640px 以下减半
  var COUNT = W <= 640 ? 36 : 72;

  var PURPLE = '201, 184, 255';   // 淡紫
  var WHITE = '255, 255, 255';    // 白（配淡紫柔光）

  var dots = [];
  var pointer = { x: -99999, y: -99999 };

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function makeDot(reseed) {
    var r = rnd(1, 2.5);                                  // 半径 1–2.5 → 直径 2–5px
    var dot = {
      r: r,
      hue: Math.random() < 0.5 ? PURPLE : WHITE,
      alpha: rnd(0.35, 0.6),
      bx: rnd(0, W),                                      // 漂浮轨迹基准 x
      by: rnd(0, H),                                      // 漂浮轨迹基准 y
      vy: rnd(0.06, 0.16),                                // 极慢上浮速度
      swayAmp: rnd(6, 18),                                // 左右摆幅
      swayFreq: rnd(0.0006, 0.0014),                      // 摆动频率
      phase: rnd(0, Math.PI * 2),
      life: rnd(30000, 60000),                             // 生命周期 30–60 秒
      age: reseed ? 0 : rnd(0, 30000),
      ox: 0, oy: 0                                        // 指针推开的偏移
    };
    return dot;
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function drawDot(dot, t) {
    // 生命周期的淡入淡出
    var p = (dot.age % dot.life) / dot.life;
    var fade = Math.sin(Math.PI * p);
    if (fade <= 0.02) return;
    var alpha = dot.alpha * fade;

    var x = dot.bx + Math.sin(t * dot.swayFreq + dot.phase) * dot.swayAmp + dot.ox;
    var y = (dot.by - dot.vy * (t / 16.7)) + dot.oy;

    // 越过顶部后从底部重新进入
    var yy = y % (H + 40);
    if (yy < -20) yy += H + 40;
    if (yy < -20 || yy > H + 20) return;

    ctx.beginPath();
    ctx.fillStyle = 'rgba(' + dot.hue + ',' + alpha.toFixed(3) + ')';
    ctx.shadowColor = 'rgba(' + PURPLE + ',' + (alpha * 0.85).toFixed(3) + ')';
    ctx.shadowBlur = 8;
    ctx.arc(x, yy, dot.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function pushAway(dot) {
    var dx = (dot.bx + dot.ox) - pointer.x;
    var dy = (dot.by + dot.oy) - pointer.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var R = 110;
    if (dist < R && dist > 0.001) {
      var f = (1 - dist / R) * 1.6;                       // 柔和推力
      dot.ox += (dx / dist) * f;
      dot.oy += (dy / dist) * f;
    }
    // 偏移上限，避免堆积
    var ox = dot.ox, oy = dot.oy;
    var m = Math.sqrt(ox * ox + oy * oy);
    if (m > 42) { dot.ox = ox / m * 42; dot.oy = oy / m * 42; }
  }

  function springBack(dot) {
    dot.ox *= 0.965;                                      // 缓慢回到原轨迹
    dot.oy *= 0.965;
  }

  var running = false;
  var lastNow = 0;
  var elapsed = 0;

  function frame(now) {
    if (!running) return;
    var dt = Math.min(now - lastNow, 100);                // 暂停后恢复时钳制，避免跳变
    lastNow = now;
    elapsed += dt;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < dots.length; i++) {
      var dot = dots[i];
      dot.age += dt;
      if (dot.age > dot.life) dots[i] = makeDot(true);    // 生命周期结束后重生
      pushAway(dot);
      springBack(dot);
      drawDot(dot, elapsed);
    }
    requestAnimationFrame(frame);
  }

  function init() {
    resize();
    for (var i = 0; i < COUNT; i++) dots.push(makeDot(false));
  }

  function onPointer(e) {
    var x = e.clientX, y = e.clientY;
    if (e.touches && e.touches.length) { x = e.touches[0].clientX; y = e.touches[0].clientY; }
    pointer.x = x; pointer.y = y;
  }
  function offPointer() { pointer.x = -99999; pointer.y = -99999; }

  init();

  if (reduced) {
    // 减少动态效果：只画一帧，不循环、不监听
    ctx.clearRect(0, 0, W, H);
    for (var j = 0; j < dots.length; j++) drawDot(dots[j], 4000);
    return;
  }

  window.addEventListener('resize', function () {
    resize();
    COUNT = window.innerWidth <= 640 ? 36 : 72;
    while (dots.length > COUNT) dots.pop();
    while (dots.length < COUNT) dots.push(makeDot(false));
  });
  window.addEventListener('mousemove', onPointer, { passive: true });
  window.addEventListener('touchmove', onPointer, { passive: true });
  window.addEventListener('mouseout', offPointer);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      running = false;                                    // 页面不可见时暂停
    } else if (!running) {
      running = true;
      lastNow = performance.now();
      requestAnimationFrame(frame);
    }
  });

  running = true;
  lastNow = performance.now();
  requestAnimationFrame(frame);
})();
