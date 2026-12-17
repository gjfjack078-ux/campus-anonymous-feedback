// 登录相关页面共享交互（/login、/admin/login、/change-password）：
//  1) 密码显示 / 隐藏（交叉淡入）
//  2) 浮动标签兜底：浏览器自动填充不触发 :placeholder-shown，用 JS 值检测补 .has-value
//  3) 登录按钮点击水波纹
//  4) 提交流程：按钮加载 → 卡片淡出 → 微粒加速；成功整页淡出后再跳转；
//     失败原地替换卡片内容（错误提示柔和滑入），不整页刷新
// 纯原生、零依赖；fetch 失败自动回退为普通表单提交
(function () {
  'use strict';

  var reduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 密码显示 / 隐藏 ---------- */
  function bindPwToggles() {
    document.querySelectorAll('.pw-toggle').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () {
        var input = btn.parentElement.querySelector('input');
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.classList.toggle('is-shown', show);
        btn.setAttribute('aria-label', (show ? '隐藏' : '显示') + (btn.dataset.passwordLabel || '密码'));
      });
    });
  }

  /* ---------- 浮动标签兜底（含自动填充） ---------- */
  function bindFloatLabels() {
    var fields = document.querySelectorAll('.float-field input');
    function updateAll() {
      fields.forEach(function (inp) {
        var f = inp.closest('.float-field');
        if (f) f.classList.toggle('has-value', inp.value.length > 0);
      });
    }
    fields.forEach(function (inp) {
      if (inp.dataset.bound) return;
      inp.dataset.bound = '1';
      inp.addEventListener('input', function () {
        inp.closest('.float-field').classList.toggle('has-value', inp.value.length > 0);
      });
    });
    updateAll();
    // 自动填充可能在加载后数秒内发生：前 5 秒内轮询兜底
    var checks = 0;
    var timer = setInterval(function () {
      updateAll();
      if (++checks >= 10) clearInterval(timer);
    }, 500);
  }

  /* ---------- 按钮点击水波纹 ---------- */
  function bindRipples() {
    document.querySelectorAll('.auth-submit').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function (e) {
        if (reduced) return;
        var rect = btn.getBoundingClientRect();
        var size = Math.max(rect.width, rect.height) * 2;
        var r = document.createElement('span');
        r.className = 'ripple';
        r.style.width = r.style.height = size + 'px';
        r.style.left = (e.clientX - rect.left - size / 2) + 'px';
        r.style.top = (e.clientY - rect.top - size / 2) + 'px';
        btn.appendChild(r);
        setTimeout(function () { r.remove(); }, 650);
      });
    });
  }

  /* ---------- 提交流程（fetch + 成功淡出 + 失败原地更新） ---------- */
  // 用 document 捕获阶段监听：先于 main.js 的 bubble 处理器 preventDefault，
  // 使 main.js 的“禁用按钮 + 改文字”逻辑自动跳过，按钮态由本文件的 is-loading 管理
  function bindForms() {
    if (bindForms.bound) return;
    bindForms.bound = true;
    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!(form instanceof HTMLFormElement) || !form.classList.contains('auth-form')) return;
      e.preventDefault();

        var btn = form.querySelector('.auth-submit');
        var card = form.closest('.auth-card');
        if (btn && btn.disabled) return;
        if (btn) {
          btn.classList.add('is-loading');
          btn.disabled = true;
          btn.setAttribute('aria-busy', 'true');
        }
        if (card) card.classList.add('is-sending');
        if (window.__authParticles) window.__authParticles.boost();

        // 直接读取输入框当前值构造提交体（比 FormData 更可靠）
        var data = new URLSearchParams();
        form.querySelectorAll('input[name]').forEach(function (inp) {
          if (inp.type === 'checkbox' || inp.type === 'radio') {
            if (inp.checked) data.append(inp.name, inp.value);
          } else {
            data.append(inp.name, inp.value);
          }
        });

        fetch(form.action, {
          method: 'POST',
          body: data,
          redirect: 'manual',
          credentials: 'same-origin'
        }).then(function (res) {
          // 登录成功：服务端 302 → fetch 以 opaqueredirect 呈现
          if (res.type === 'opaqueredirect' || res.status === 0 ||
              (res.status >= 300 && res.status < 400)) {
            var phoneFlight = !reduced && document.getElementById('loginStudentNo') && matchMedia('(max-width:767px)').matches;
            if (phoneFlight) document.body.classList.add('phone-flight');
            else document.body.classList.add('page-leaving');   // 整页柔和淡出
            setTimeout(function () {
              // 成功跳转优先使用表单声明的 data-success-url（改密页按角色区分）；
              // 未声明时回退到 form.action，保持登录页既有分流不变
              var next = form.dataset.successUrl || form.action;
              if (document.getElementById('loginStudentNo') && matchMedia('(max-width:767px)').matches) location.replace(next);
              else location.href = next;
            }, phoneFlight ? 620 : 460);
            return null;
          }
          // 登录失败：服务端重渲染页面 → 原地替换卡片，错误提示滑入
          return res.text().then(function (html) {
            var doc = new DOMParser().parseFromString(html, 'text/html');
            var newCard = doc.querySelector('.auth-card');
            if (newCard && card) {
              card.classList.remove('is-sending');
              card.innerHTML = newCard.innerHTML;
              if (window.__rebindAuth) window.__rebindAuth();
              var notice = card.querySelector('[data-form-error]') || card.querySelector('input');
              if (notice) notice.focus();
            } else {
              throw new Error('无法读取提交结果');
            }
          });
        }).catch(function () {
          if (card) card.classList.remove('is-sending');
          if (btn) {
            btn.classList.remove('is-loading');
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
          }
          var error = form.querySelector('.field-error');
          if (!error) {
            error = document.createElement('p');
            error.className = 'field-error';
            error.setAttribute('role', 'alert');
            error.tabIndex = -1;
            form.insertBefore(error, btn);
          }
          error.textContent = '暂时无法确认提交结果，请稍后重试。';
          error.focus();
        });
    }, true);
  }

  function bindLoginGlassPointer() {
    var card = document.querySelector('.echo-login .auth-card');
    if (!card || card.dataset.glassPointerBound || reduced) return;
    card.dataset.glassPointerBound = '1';
    var frame = 0;
    card.addEventListener('pointermove', function (event) {
      if (frame) return;
      frame = window.requestAnimationFrame(function () {
        var rect = card.getBoundingClientRect();
        card.style.setProperty('--login-pointer-x', ((event.clientX - rect.left) / rect.width * 100) + '%');
        card.style.setProperty('--login-pointer-y', ((event.clientY - rect.top) / rect.height * 100) + '%');
        frame = 0;
      });
    }, { passive: true });
    card.addEventListener('pointerleave', function () {
      card.style.setProperty('--login-pointer-x', '50%');
      card.style.setProperty('--login-pointer-y', '0%');
    });
  }

  function bindAll() {
    bindPwToggles();
    bindFloatLabels();
    bindRipples();
    bindForms();
    bindLoginGlassPointer();
  }
  bindAll();
  window.__rebindAuth = bindAll;   // 卡片内容被替换后重新绑定
})();
