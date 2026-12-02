// 首页背景微粒：极淡紫色光点缓慢上浮，鼠标靠近被轻轻推开、离开后回位。
// 透明度上限 50%；prefers-reduced-motion 时只画一帧静态。
(function () {
  'use strict';

  var canvas = document.getElementById('homeParticles');
  if (!canvas) return;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var dots = [];
  var mouse = { x: -9999, y: -9999 };

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  var N = Math.min(46, Math.max(18, Math.round(window.innerWidth / 30)));
  for (var i = 0; i < N; i++) {
    dots.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1 + Math.random() * 2.2,          // 半径 1~3.2
      vy: 0.15 + Math.random() * 0.35,     // 上浮速度
      a: 0.15 + Math.random() * 0.35,      // 透明度 0.15~0.5
      ox: 0, oy: 0                          // 被鼠标推开的偏移（弹性回位）
    });
  }

  window.addEventListener('mousemove', function (e) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  }, { passive: true });
  window.addEventListener('mouseout', function () {
    mouse.x = -9999;
    mouse.y = -9999;
  });

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      d.y -= d.vy;
      if (d.y < -10) {
        d.y = canvas.height + 10;
        d.x = Math.random() * canvas.width;
      }
      // 鼠标靠近（100px 内）轻轻推开，离开后回位
      var dx = d.x - mouse.x, dy = d.y - mouse.y;
      var dist2 = dx * dx + dy * dy;
      if (dist2 < 100 * 100) {
        var dist = Math.sqrt(dist2) || 1;
        var push = (100 - dist) / 100 * 14;
        d.ox += (dx / dist * push - d.ox) * 0.08;
        d.oy += (dy / dist * push - d.oy) * 0.08;
      } else {
        d.ox *= 0.92;
        d.oy *= 0.92;
      }
      ctx.beginPath();
      ctx.arc(d.x + d.ox, d.y + d.oy, d.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(124, 92, 255, ' + d.a + ')';
      ctx.fill();
    }
  }

  if (reduced) {
    draw(); // 只画一帧静态
  } else {
    (function loop() {
      draw();
      requestAnimationFrame(loop);
    })();
  }
})();
