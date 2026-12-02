// 浪漫粒子动画：散开重组的彩色爱心 + 发光玫瑰
// 作为登录页 / 首页的背景装饰，纯 Canvas 实现，无外部依赖
// 尊重 prefers-reduced-motion：偏好减少动效时，静态绘制一次、不循环
(function (global) {
  'use strict';

  function initRomanticParticles(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let w = 0, h = 0;
    function resize() {
      w = canvas.width = canvas.offsetWidth || window.innerWidth;
      h = canvas.height = canvas.offsetHeight || window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    // 浪漫色系（爱心粉红为主，玫瑰偏紫红）
    const COLORS = ['#ff6ec7', '#ff5c7a', '#ff8a9b', '#ffa8c5', '#c56cff', '#ffd166', '#ff7b9c', '#ff4d6d'];
    const ROSE_COLORS = ['#ff4d8d', '#ff2e7e', '#e83e8c', '#d63384', '#ff5c9e'];

    // 心形参数方程（原点居中，y 轴向上）
    function heartOutline() {
      const pts = [];
      const step = Math.PI / 24;
      for (let t = 0; t < Math.PI * 2; t += step) {
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        pts.push({ x: x, y: y });
      }
      return pts;
    }

    // 玫瑰线方程（四叶玫瑰 / quadrifolium）：r = cos(2θ)，产生 4 片发光花瓣
    function roseOutline() {
      const pts = [];
      const step = Math.PI / 40;
      for (let t = 0; t < Math.PI * 2; t += step) {
        const r = Math.cos(2 * t);           // 可正可负，负值处花瓣自然闭合
        const x = 12 * r * Math.cos(t);
        const y = -12 * r * Math.sin(t);
        pts.push({ x: x, y: y });
      }
      return pts;
    }

    // 生成目标形状：中心大爱心 + 发光玫瑰 + 两侧小爱心
    function buildTargets() {
      const heart = heartOutline();
      const rose = roseOutline();
      const s = Math.min(w, h);
      return [
        { points: heart, cx: w * 0.5, cy: h * 0.46, scale: s / 18 },           // 主爱心
        { points: rose, cx: w * 0.5, cy: h * 0.66, scale: s / 26, isRose: true }, // 发光玫瑰
        { points: heart, cx: w * 0.26, cy: h * 0.40, scale: s / 40 },          // 左小爱心
        { points: heart, cx: w * 0.74, cy: h * 0.40, scale: s / 40 }           // 右小爱心
      ];
    }

    let targets = buildTargets();
    window.addEventListener('resize', () => { resize(); targets = buildTargets(); });

    // 粒子数量随屏幕大小调整（移动端少一些，保证流畅）
    const count = Math.min(280, Math.max(140, Math.floor((w * h) / 8500)));

    // 每个粒子绑定一个形状的某个轮廓点作为"聚集目标"，另有一个"散开"随机位置
    const particles = [];
    for (let i = 0; i < count; i++) {
      const target = targets[i % targets.length];
      const tp = target.points[i % target.points.length];
      const palette = target.isRose ? ROSE_COLORS : COLORS;
      particles.push({
        target: target,
        tx: target.cx + tp.x * target.scale,
        ty: target.cy + tp.y * target.scale,
        sx: Math.random() * w, sy: Math.random() * h,   // 散开位置
        size: 1.2 + Math.random() * 2.4,
        color: palette[(Math.random() * palette.length) | 0],
        tw: Math.random() * Math.PI * 2,                // 抖动相位
        isRose: !!target.isRose
      });
    }

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function draw(now, eased) {
      ctx.clearRect(0, 0, w, h);

      // 发光玫瑰光晕：玫瑰中心偏下的呼吸光
      const glowX = w * 0.5, glowY = h * 0.66;
      const glowR = Math.min(w, h) * 0.24 * (0.85 + 0.15 * Math.sin(now / 600));
      const grad = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, glowR);
      grad.addColorStop(0, 'rgba(255,46,126,0.22)');
      grad.addColorStop(0.55, 'rgba(197,108,255,0.09)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const px = p.sx + (p.tx - p.sx) * eased;
        const py = p.sy + (p.ty - p.sy) * eased;
        // 微小抖动，让形状有"活"的感觉；玫瑰粒子发光更强
        const jitter = eased > 0.5 ? (1 - eased) * 2.2 : eased * 2.2;
        const dx = Math.sin(now / 500 + p.tw) * jitter;
        const dy = Math.cos(now / 700 + p.tw) * jitter;

        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.isRose ? 14 : 6;
        ctx.beginPath();
        ctx.arc(px + dx, py + dy, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (reduced) {
      // 减少动效：静态绘制一次完整形状，不做散开重组循环
      draw(performance.now(), 1);
      return;
    }

    const start = performance.now();
    function frame(now) {
      // 一个完整循环约 8 秒：散开(前半) → 重组(后半)
      const t = ((now - start) / 8000) % 1;
      const eased = 0.5 - 0.5 * Math.cos(t * Math.PI * 2); // 平滑往返
      draw(now, eased);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  global.initRomanticParticles = initRomanticParticles;
})(window);
