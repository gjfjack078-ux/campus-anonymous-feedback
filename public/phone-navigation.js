/* 学生手机导航。首页作为返回起点，主要栏目共享一层，详情保持来源。 */
(() => {
  'use strict';
  const mobile = matchMedia('(max-width:767px)');
  if (!mobile.matches || !document.body.classList.contains('student-scope')) return;
  const key = 'echo.phone.navigation.';
  const rootPaths = new Set(['/student','/student/zone/study','/student/zone/life','/student/featured','/student/letters','/student/votes','/student/me']);
  const documentPath = location.pathname;
  const channelDocument = !!document.querySelector('.mobile-campus nav');
  const urlKey = value => { const url = new URL(value,location.href); return url.pathname+url.search+url.hash; };
  const read = name => { try { return JSON.parse(sessionStorage.getItem(key+name)); } catch { return null; } };
  const write = (name,value) => { try { if (value === null) sessionStorage.removeItem(key+name); else sessionStorage.setItem(key+name,JSON.stringify(value)); } catch {} };
  const state = () => history.state?.echoPhoneNav;
  function replace(meta,url=location.href) {
    history.replaceState({...history.state,echoPhoneNav:meta},'',url);
    last = meta;
  }
  function push(meta,url=location.href) {
    history.pushState({...history.state,echoPhoneNav:meta},'',url);
    last = meta;
  }
  let last = state(), busy = false, fromHistory = false, submittedHome = false, submittedDetail = false;
  if (!last) {
    const intent = read('intent');
    write('intent',null);
    if (intent && Date.now()-intent.time < 30000 && (intent.to === urlKey(location.href) || intent.to === '*')) {
      replace(intent.meta);
      submittedHome = intent.to === '*' && location.pathname === '/student' && !location.search;
      submittedDetail = intent.to === '*' && /^\/student\/(posts|letters)\/[0-9]+$/.test(documentPath) &&
        /\/student\/(posts|letters)\/new$/.test(new URL(document.referrer || location.href).pathname);
    } else {
      const journey = crypto.randomUUID();
      const root = {journey,depth:0,kind:'home'};
      if (location.pathname === '/student' && !location.search && !location.hash) replace(root);
      else {
        const current = location.href;
        replace(root,'/student');
        push({journey,depth:1,kind:rootPaths.has(documentPath)?'tab':'detail'},current);
      }
    }
  }
  // 直接打开账号设置时，保留「我的」作为它的上一级。
  if (location.hash && rootPaths.has(location.pathname) && state()?.kind === 'tab') {
    const current = location.href, meta = state();
    replace(meta,location.pathname+location.search);
    push({...meta,depth:meta.depth+1,kind:'detail'},current);
  }
  function intent(url,meta,replacePage=false) {
    write('intent',{to:urlKey(url),meta,time:Date.now()});
    if (replacePage) location.replace(url); else location.assign(url);
  }
  function ensureHomeDocument() {
    if (location.pathname === '/student' && documentPath !== '/student' && !channelDocument) {
      location.replace(location.href);
      return true;
    }
    return false;
  }
  function resume() {
    const submitted = read('submitted'), restored = state();
    if (submitted && restored && submitted.journey === restored.journey && submitted.depth === restored.depth) {
      write('submitted',null);
      if (Date.now()-submitted.time < 15000) {
        intent(submitted.url,{journey:restored.journey,depth:restored.depth,kind:'detail'},true);
        return true;
      }
    }
    const afterOverlay = read('afterOverlay'), returned = state();
    if (afterOverlay && returned && returned.journey === afterOverlay.journey && returned.depth === afterOverlay.depth) {
      write('afterOverlay',null);
      if (Date.now()-afterOverlay.time < 15000) {
        intent(afterOverlay.url,{journey:returned.journey,depth:returned.depth+1,kind:'detail'});
        return true;
      }
    }
    const pending = read('top');
    const current = state();
    if (!pending || !current || current.depth !== 0 || pending.journey !== current.journey) return false;
    write('top',null);
    if (Date.now()-pending.time > 15000) return false;
    if (pending.url !== '/student') {
      intent(pending.url,{journey:current.journey,depth:1,kind:'tab'});
      return true;
    }
    if (pending.reload) { location.replace('/student'); return true; }
    return ensureHomeDocument();
  }
  function top(url) {
    const current = state();
    if (!current || busy) return;
    if (urlKey(url) === urlKey(location.href)) return;
    busy = true;
    setTimeout(() => busy=false,700);
    if (current.depth === 0) {
      intent(url,{journey:current.journey,depth:1,kind:'tab'});
    } else if (current.depth === 1 && current.kind === 'tab' && urlKey(url) !== '/student') {
      intent(url,{journey:current.journey,depth:1,kind:'tab'},true);
    } else {
      write('top',{journey:current.journey,url:urlKey(url),time:Date.now()});
      history.go(-current.depth);
    }
  }
  function back(fallback='/student') {
    if (busy) return;
    busy = true;
    setTimeout(() => busy=false,400);
    if (state()?.depth > 0) history.back();
    else if (location.pathname !== '/student') location.replace(fallback);
    else history.back();
  }
  // 频道内容由原有同页切换处理，只有历史记录的写入交给此处。
  window.echoPhoneNavigation = {
    channel(url) {
      const current = state(), destination = urlKey(url);
      if (!current || !mobile.matches) { history.replaceState(history.state,'',destination); return; }
      if (destination === '/student' && current.depth > 0) {
        history.go(-current.depth);
      } else if (current.depth === 0 && destination !== '/student') {
        push({journey:current.journey,depth:1,kind:'tab'},destination);
      } else {
        replace({...current,kind:destination === '/student'?'home':'tab'},destination);
      }
    }
  };
  document.addEventListener('click',event => {
    if (!mobile.matches || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const backButton = event.target.closest('[data-back-fallback],[data-compose-back]');
    if (backButton) {
      event.preventDefault(); event.stopImmediatePropagation();
      back(backButton.dataset.backFallback || '/student'); return;
    }
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href,location.href);
    if (url.origin !== location.origin || !/^\/(student(?:\/|$)|change-password$|change-nickname$)/.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    if (urlKey(url) === urlKey(location.href)) {
      event.preventDefault();
      if (link.matches('.bottom-nav a[href="/student"]')) window.scrollTo({top:0,behavior:(matchMedia('(prefers-reduced-motion:reduce)').matches||document.body.classList.contains('phone-lite'))?'instant':'smooth'});
      return;
    }
    const current = state();
    if (!current) return;
    // 原来的频道切换仍负责缓存、滑动和滚动恢复。
    if (channelDocument && link.matches('.mobile-campus nav a,.featured-stream .container > .chip-row a,.bottom-nav a[href="/student"]')) return;
    if (rootPaths.has(url.pathname)) {
      event.preventDefault(); event.stopImmediatePropagation();
      top(url.href); return;
    }
    if (current.kind === 'overlay') {
      event.preventDefault(); event.stopImmediatePropagation();
      write('afterOverlay',{url:url.href,journey:current.journey,depth:current.depth-1,time:Date.now()});
      history.back();
      return;
    }
    write('intent',{to:urlKey(url),meta:{journey:current.journey,depth:current.depth+1,kind:'detail'},time:Date.now()});
  },true);
  // 原有草稿保存及 beforeunload 提示继续保护编辑内容。
  document.addEventListener('submit',event => {
    const current = state();
    if (!current || !mobile.matches || event.target.method?.toLowerCase() !== 'post') return;
    queueMicrotask(() => {
      if (event.defaultPrevented) return;
      write('intent',{to:'*',meta:{journey:current.journey,depth:current.depth+1,kind:'detail'},time:Date.now()});
    });
  },true);
  window.addEventListener('hashchange',() => {
    if (!mobile.matches || state()) return;
    replace({...last,depth:last.depth+1,kind:'detail'});
  });
  window.addEventListener('popstate',() => {
    if (!mobile.matches) return;
    busy = false;
    fromHistory = true;
    // 返回先关闭顶层弹窗，不把同一次操作继续传到下层页面。
    const current = state();
    for (const dialog of document.querySelectorAll('dialog[open]')) {
      if (dialog.id !== current?.overlay) dialog.close();
    }
    const lightbox = document.querySelector('.lightbox:not([hidden])');
    if (lightbox && current?.overlay !== 'echoLightbox') lightbox.querySelector('.lb-close')?.click();
    last = current || last;
    queueMicrotask(() => fromHistory=false);
    if (resume()) return;
    ensureHomeDocument();
  });
  window.addEventListener('pageshow',() => {
    busy = false;
    last = state() || last;
    resume();
  });
  window.addEventListener('beforeunload',event => {
    if (!event.defaultPrevented) return;
    const href = location.href, current = state();
    // 取消离开时，撤销尚未执行的目标，避免下次返回突然跳转。
    setTimeout(() => {
      if (location.href === href && state()?.depth === current?.depth) {
        write('top',null); write('intent',null); write('afterOverlay',null); busy = false;
      }
    },0);
  });
  if (submittedDetail && state()?.depth > 0) {
    write('submitted',{journey:state().journey,depth:state().depth-1,url:location.href,time:Date.now()});
    history.back();
  }
  if (submittedHome && state()?.depth > 0) {
    write('top',{journey:state().journey,url:'/student',time:Date.now(),reload:true});
    history.go(-state().depth);
  }
  // 弹层只占一条临时历史，按钮关闭后同步移除这条记录。
  const overlays = new Map();
  function syncOverlays() {
    if (!mobile.matches) return;
    const active = Array.from(document.querySelectorAll('dialog[open],.lightbox:not([hidden])'));
    const closingCurrent = Array.from(overlays).find(([element,id]) => !active.includes(element) && state()?.overlay === id);
    const opening = active.find(element => !overlays.has(element));
    if (closingCurrent && opening && !fromHistory) {
      const id = opening.id || (opening.classList.contains('lightbox')?'echoLightbox':'echoOverlay'+overlays.size);
      overlays.delete(closingCurrent[0]); overlays.set(opening,id);
      replace({...state(),overlay:id});
    }
    for (const element of active) {
      if (overlays.has(element)) continue;
      const id = element.id || (element.classList.contains('lightbox')?'echoLightbox':('echoOverlay'+overlays.size));
      const current = state();
      if (!current) continue;
      overlays.set(element,id);
      push({journey:current.journey,depth:current.depth+1,kind:'overlay',overlay:id});
    }
    for (const [element,id] of overlays) {
      if (active.includes(element)) continue;
      overlays.delete(element);
      if (!fromHistory && state()?.overlay === id) back();
    }
  }
  new MutationObserver(syncOverlays).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','hidden'],childList:true});
})();