// 手机端增强。正常链接和原表单始终是操作入口，离开手机断点时恢复。
(() => {
  'use strict';
  const one = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => Array.from(root.querySelectorAll(s));
  const body = document.body;
  const mobile = matchMedia('(max-width: 767px)');
  // 手机软键盘会改变可见高度，有些浏览器还会上移可见区域。
  if (body.classList.contains('echo-letter')) {
    const viewport = window.visualViewport;
    function fitLetter() {
      if (!mobile.matches) return;
      const height = viewport?.height || window.innerHeight;
      const messages = one('#letterDetail .msg-scroll');
      const atEnd = messages && messages.scrollHeight - messages.scrollTop - messages.clientHeight < 5;
      body.style.setProperty('--letter-height', height + 'px');
      body.style.setProperty('--letter-top', (viewport?.offsetTop || 0) + 'px');
      body.classList.toggle('letter-compact', height < 500);
      if (atEnd) messages.scrollTop = messages.scrollHeight;
    }
    viewport?.addEventListener('resize', fitLetter);
    viewport?.addEventListener('scroll', fitLetter);
    window.addEventListener('resize', fitLetter);
    window.addEventListener('pageshow', fitLetter);
    fitLetter();
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const light = navigator.connection?.saveData || navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 4;
  const motion = () => mobile.matches && !reduced.matches && !light;
  const ease = 'cubic-bezier(.22,1,.36,1)';
  const play = (el, frames, duration) => {
    if (motion() && el?.animate) el.animate(frames, { duration, easing:ease });
  };
  function phase() {
    const h = new Date().getHours();
    body.dataset.sky = h < 5 || h >= 20 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'noon' : 'evening';
  }
  const read = key => { try { return JSON.parse(sessionStorage.getItem('echo.phone.' + key)); } catch { return null; } };
  function write(key, value) {
    try { sessionStorage.setItem('echo.phone.' + key, JSON.stringify(value)); } catch {}
  }
  const nav = one('.mobile-campus nav');
  const channels = nav ? all('a:not([aria-label])', nav) : [];
  let current = channels.findIndex(a => a.hasAttribute('aria-current'));
  const dock = one('.bottom-nav');
  const tabs = dock ? all('a', dock) : [];
  const active = tabs.findIndex(a => a.classList.contains('on'));
  let gesture;
  function clearGesture() {
    gesture = null;
    nav?.style.removeProperty('--drag');
  }
  function route(link) {
    write('route', { to:link.pathname + link.search, time:Date.now(), active, current });
  }
  for (const link of tabs) {
    link.addEventListener('click', event => {
      if (mobile.matches && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.defaultPrevented) route(link);
    });
  }
  function installChannels() {
    const main = one('.ig-main');
    const slot = () => one(':scope > .ig-feed, :scope > .zone-feed, :scope > .container', main);
    if (!slot()) return;
    const path = () => location.pathname + location.search;
    let visible = path(), sequence = 0, warming, peek, frame, swapped = false;
    const pages = new Map(), flights = new Map(), positions = new Map();
    const indexFor = url => channels.findIndex(link => link.pathname === url.pathname);
    const remember = () => positions.set(visible,scrollY);
    // 同一文档内的历史记录由各频道自行恢复滚动位置。
    const originalRestoration = history.scrollRestoration;
    if (mobile.matches) history.scrollRestoration='manual';
    function cached(key) {
      const item = pages.get(key);
      return item && Date.now()-item.at < 45000 ? item : null;
    }
    function request(key) {
      if (cached(key)) return Promise.resolve(cached(key));
      if (flights.has(key)) return flights.get(key);
      const cancel = new AbortController();
      const timer = setTimeout(() => cancel.abort(),8000);
      const promise = fetch(key,{headers:{'X-Echo-Channel':'1'},signal:cancel.signal,cache:'no-store'})
        .then(async res => {
          if (!res.ok || !res.headers.get('X-Echo-Channel')) throw Error('channel unavailable');
          const template = document.createElement('template');
          template.innerHTML = await res.text();
          const root = template.content.firstElementChild;
          if (!root?.matches('.ig-feed,.zone-feed,.container')) throw Error('invalid channel');
          const item = {root,at:Date.now(),title:decodeURIComponent(res.headers.get('X-Echo-Title'))+' · 校园回响',
            unread:Number(res.headers.get('X-Echo-Unread'))};
          if (flights.get(key) === promise) {
            if (pages.size >= 6) pages.delete(pages.keys().next().value);
            pages.set(key,item);
          }
          return item;
        }).finally(() => {
          clearTimeout(timer);
          if (flights.get(key) === promise) flights.delete(key);
        });
      flights.set(key,promise);
      return promise;
    }
    function warm() {
      clearTimeout(warming);
      if (!mobile.matches || light || /2g/.test(navigator.connection?.effectiveType || '')) return;
      warming = setTimeout(() => {
        if (document.hidden || !mobile.matches) return;
        for (const n of [current-1,current+1]) {
          if (channels[n]) request(channels[n].pathname).catch(()=>{});
        }
      },650);
    }
    function resetPreview() {
      cancelAnimationFrame(frame);
      peek?.remove();
      peek = null;
      main.style.removeProperty('transform');
      clearGesture();
    }
    function drag(dx, n) {
      if (!motion()) return;
      const target = channels[n];
      const delta = target.offsetLeft + target.offsetWidth/2 - channels[current].offsetLeft - channels[current].offsetWidth/2;
      nav.style.setProperty('--drag',delta*Math.min(1,Math.abs(dx)/110)+'px');
      const item = cached(target.pathname);
      const shift = Math.sign(dx)*Math.min(innerWidth,Math.abs(dx)*(item ? 1 : .25));
      if (item && !peek) {
        peek = document.createElement('div');
        peek.inert = true;
        peek.className = 'phone-peek' + (n===3?' featured-stream':'');
        peek.style.top = nav.getBoundingClientRect().bottom+'px';
        const clone = item.root.cloneNode(true);
        for (const el of all('[id]',clone)) el.removeAttribute('id');
        clone.removeAttribute('id');
        clone.style.transform = 'translateY(-'+Math.max(0,(positions.get(target.pathname)||0))+'px)';
        peek.append(clone);
        body.append(peek);
      }
      main.style.transform = 'translateX('+shift+'px)';
      if (peek) peek.style.transform = 'translateX('+(shift-Math.sign(dx)*innerWidth)+'px)';
    }
    async function change(url, back=false, offset=0) {
      const n = indexFor(url), key = url.pathname+url.search;
      const ticket = ++sequence;
      remember();
      if (key===visible || n<0) { resetPreview(); main.removeAttribute('aria-busy'); return; }
      main.setAttribute('aria-busy','true');
      try {
        const item = await request(key);
        if (ticket!==sequence || !mobile.matches) return;
        const direction = Math.sign(n-current);
        const old = slot();
        resetPreview();
        // 已加载到第二页的列表也保留在内存，往返不重复请求。
        if (!one('.load-more:disabled',old)) {
          for (const menu of all('.feed-more[open]',old)) menu.open=false;
          pages.set(visible,{root:old,title:document.title,at:Date.now(),unread:null});
        }
        old.replaceWith(item.root);
        if (!back) { if (window.echoPhoneNavigation) window.echoPhoneNavigation.channel(key); else history.pushState({echoChannel:true},'',key); }
        visible = key;
        swapped = true;
        current = n;
        document.title = item.title;
        body.classList.toggle('featured-stream',n===3);
        body.classList.toggle('echo-section',n===3);
        body.classList.toggle('echo-zone',n===1 || n===2);
        channels.forEach((link,i) => {
          if (i===n) link.setAttribute('aria-current','page');
          else link.removeAttribute('aria-current');
        });
        const compose = one('.bn-compose');
        compose.href = '/student/posts/new'+(n===0?'?zone=study&from=home':n===2?'?zone=life':'');
        if (item.unread!==null) notify(item.unread);
        document.dispatchEvent(new Event('echo:channel'));
        window.scrollTo({top:positions.get(key)||0,behavior:'instant'});
        const start = direction*(offset ? Math.max(0,innerWidth-Math.abs(offset)) : 24);
        play(item.root,[{transform:'translateX('+start+'px)',opacity:.88},{transform:'none',opacity:1}],offset?210:165);
        warm();
      } catch {
        if (ticket===sequence) {
          resetPreview();
          if (window.echoPhoneFeedback) window.echoPhoneFeedback.channelError(() => change(url,back,offset));
          else if (back) location.reload(); else location.assign(url.href);
        }
      } finally {
        if (ticket===sequence) { main.removeAttribute('aria-busy'); resetPreview(); }
      }
    }
    document.addEventListener('click', e => {
      if (!mobile.matches || e.defaultPrevented || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest('.mobile-campus nav a,.featured-stream .container > .chip-row a,.bottom-nav a[href="/student"]');
      if (!a || indexFor(a)<0) return;
      e.preventDefault();
      change(a);
    });
    window.addEventListener('popstate',() => {
      if (!mobile.matches || indexFor(location)<0 || path()===visible) return;
      change(location,true);
    });
    window.addEventListener('pagehide',() => {
      sequence++;
      pages.clear(); flights.clear(); clearTimeout(warming); resetPreview();
      main.removeAttribute('aria-busy');
      history.scrollRestoration=originalRestoration;
    });
    window.addEventListener('pageshow',event => {
      if (event.persisted && mobile.matches) { history.scrollRestoration='manual'; warm(); }
    });
    mobile.addEventListener('change',() => {
      if (!mobile.matches) {
        resetPreview();
        sequence++;
        main.removeAttribute('aria-busy');
        history.scrollRestoration=originalRestoration;
        if (swapped) location.reload();
      } else { history.scrollRestoration='manual'; warm(); }
    });
    document.addEventListener('echo:toggle',e => {
      const card = e.detail.button.closest('[data-thread]');
      if (!card) return;
      flights.clear();
      const selector = '[data-'+e.detail.kind+'="'+card.dataset.thread+'"]';
      for (const {root} of pages.values()) {
        const other = one(selector,root);
        if (!other || other===e.detail.button) continue;
        other.classList.toggle('active',e.detail.active);
        other.setAttribute('aria-pressed',String(e.detail.active));
        one('.act-ic svg',other).classList.toggle('is-fill',e.detail.active);
        one('.num',other).textContent = one('.num',e.detail.button).textContent;
      }
    });
    main.addEventListener('touchstart',e => {
      resetPreview();
      const t=e.touches[0];
      if (!mobile.matches || main.hasAttribute('aria-busy') || e.touches.length!==1 ||
          t.clientX<24 || t.clientX>innerWidth-24 ||
          e.target.closest('input,textarea,select,button,summary,dialog,.ig-tags,.menu-list,.chip-row') ||
          one('details[open].feed-more') || getSelection()?.toString()) return;
      gesture={x:t.clientX,y:t.clientY};
    },{passive:true});
    main.addEventListener('touchmove',e => {
      if (!gesture) return;
      if (e.touches.length!==1) return resetPreview();
      const dx=e.touches[0].clientX-gesture.x, dy=e.touches[0].clientY-gesture.y;
      if (Math.abs(dx)+Math.abs(dy)<10) return;
      const n=current-Math.sign(dx);
      if (Math.abs(dx)<Math.abs(dy)*1.6 || !channels[n] || (gesture.next && gesture.next!==channels[n])) return resetPreview();
      if (e.cancelable) e.preventDefault();
      if (!gesture.next) request(channels[n].pathname).catch(()=>{});
      gesture.next=channels[n];
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>drag(dx,n));
    },{passive:false});
    main.addEventListener('touchcancel',resetPreview);
    main.addEventListener('touchend',e => {
      if (!gesture) return;
      const dx=e.changedTouches[0].clientX-gesture.x;
      const next=gesture.next;
      if (next && next===channels[current-Math.sign(dx)] && Math.abs(dx)>64) {
        if (e.cancelable) e.preventDefault();
        const offset=peek?dx:0;
        if (!peek) resetPreview();
        change(next,false,offset);
      } else resetPreview();
    });
    warm();
  }
  if (current >= 0) installChannels();
  window.addEventListener('pageshow', e => {
    if (!mobile.matches) return;
    phase();
    const previous = read('route');
    write('route', null);
    if (e.persisted || previous?.to !== location.pathname + location.search || Date.now()-previous.time > 15000) return;
    if (active >= 0 && previous.active >= 0 && active !== previous.active) {
      const lens = document.createElement('i');
      lens.className = 'phone-lens';
      lens.setAttribute('aria-hidden','true');
      if (motion() && lens.animate) {
        const a = tabs[active], b = tabs[previous.active];
        a.append(lens);
        a.classList.add('moving-lens');
        const dx = b.offsetLeft - a.offsetLeft;
        const slide = lens.animate([
          {transform:'translateX('+dx+'px)'},
          {transform:'translateX('+(dx*.45)+'px) scale(1.17,.92)',offset:.5},
          {transform:'translateX('+(-Math.sign(dx)*2)+'px) scale(.97,1.03)',offset:.88},
          {transform:'none'}
        ],{duration:340,easing:'cubic-bezier(.23,.65,.35,1)'});
        slide.onfinish = slide.oncancel = () => { lens.remove(); a.classList.remove('moving-lens'); };
      }
    }
  });

  function notify(count) {
    const bell=one('.mobile-brand a[href="/student/notifications"]');
    if (!bell) return;
    const dot=one('.mobile-dot',bell);
    if (!count) dot?.remove();
    else if (!dot) {
      const badge=document.createElement('i');
      badge.className='mobile-dot';
      bell.append(badge);
    }
    if (count>Number(read('unread')||0)) {
      play(one('svg',bell),[0,-14,12,-6,0].map(deg=>({transform:'rotate('+deg+'deg)'})),480);
    }
    write('unread',count);
  }
  const bell=one('[data-alert-count]');
  if (mobile.matches && bell) notify(Number(bell.dataset.alertCount));
  document.addEventListener('echo:toggle', e => {
    const button=e.detail.button, icon=one('.act-ic',button);
    const {kind,active}=e.detail;
    if (!motion()) return;
    play(one('.num',button),[{opacity:.3,transform:'translateY(4px)'},{opacity:1,transform:'none'}],220);
    if (!active) { play(icon,[{transform:'scale(.75)'},{transform:'none'}],160); return; }
    if (kind==='like') {
      play(icon,[{transform:'scale(.8)'},{transform:'scale(1.23)'},{transform:'none'}],330);
      const wave=document.createElement('i');
      wave.className='echo-wave';
      icon.append(wave);
      setTimeout(()=>wave.remove(),520);
    } else play(icon,[{transform:'translateY(-7px)',opacity:.3},{transform:'translateY(2px)',opacity:1},{transform:'none'}],310);
  });
  const published=one('.phone-published');
  if (published && mobile.matches) {
    body.append(published);
    published.hidden=false;
    setTimeout(()=>published.remove(),2100);
  }
  function foldLetter() {
    const sent=one('.echo-letter .toast-sent');
    if (!sent || !motion()) return;
    const paper=document.createElement('i');
    paper.className='folding-paper';
    sent.prepend(paper);
    play(paper,[{opacity:1,transform:'none'},{opacity:1,transform:'rotate(-15deg) scale(.82) skew(-14deg)'},{opacity:0,transform:'rotate(-25deg) scale(.25)'}],450);
    setTimeout(()=>paper.remove(),450);
    play(one('svg',sent),[
      {opacity:0,transform:'scale(.35)'},{opacity:0,offset:.14},
      {opacity:1,transform:'none',offset:.4},{opacity:1,transform:'none',offset:.65},
      {opacity:0,transform:'translate(76px,-64px) rotate(12deg)'}
    ],1450);
  }
  foldLetter();
  if (motion()) {
    play(one('.thread-page .post-card'),[{opacity:.45,transform:'translateY(10px) scale(.985)'},{opacity:1,transform:'none'}],240);
    const state=one('#voteState');
    if (state) new MutationObserver(()=>play(one('.voted-ic',state),[{transform:'scale(.76)'},{transform:'none'}],270)).observe(state,{childList:true});
  }
  const editor = one('#composeForm');
  if (editor) {
    one('[data-compose-back]').onclick = () => one('.container > .student-back').click();
    one('[data-compose-publish]').onclick = () => one('.compose-submit',editor).click();
    const publish = one('.compose-submit',editor);
    const identity = one('[name=is_anonymous]',editor);
    const hint = document.createElement('small');
    one('.phone-compose-head strong').append(hint);
    function syncIdentity() { hint.textContent = identity.checked ? '匿名发布' : '实名发布'; }
    identity.addEventListener('change',syncIdentity);
    window.addEventListener('pageshow',syncIdentity);
    syncIdentity();
    const title = one('#postTitle'), content = one('#postContent');
    const normal = [title.placeholder,content.placeholder];
    function syncEditor() {
      title.placeholder = mobile.matches ? '添加标题（选填）' : normal[0];
      content.placeholder = mobile.matches ? '此刻，你想分享什么？' : normal[1];
    }
    syncEditor();
    mobile.addEventListener('change',syncEditor);
    new MutationObserver(() => { one('[data-compose-publish]').disabled = publish.disabled; })
      .observe(publish,{attributes:true,attributeFilter:['disabled']});
    for (const button of all('[data-tool]',editor)) button.onclick = () => {
      const id = button.dataset.tool;
      if (id === 'draft') {
        one('[data-save-draft]',editor).click();
        one('[data-draft-status]',editor).scrollIntoView({block:'center'});
      } else if (id === 'kindLabel') {
        one('.post-kind',editor).scrollIntoView({block:'center',behavior:motion()?'smooth':'instant'});
        play(one('.post-kind',editor), [{backgroundColor:'var(--lens)'},{backgroundColor:'transparent'}],700);
      } else document.getElementById(id).click();
    };
  }

  const bar = one('.phone-reply-bar');
  if (bar) {
    const dialog = one('.phone-reply-dialog');
    const field = one('#commentContent');
    const section = field.closest('section');
    const column = section.closest('.container');
    dialog.append(section);
    section.classList.remove('reveal');
    function alignBar() {
      if (mobile.matches) return;
      const rect = column.getBoundingClientRect();
      bar.style.setProperty('--column-left',rect.left+'px');
      bar.style.setProperty('--column-width',rect.width+'px');
    }
    alignBar();
    new ResizeObserver(alignBar).observe(column);
    window.addEventListener('resize',alignBar);
    bar.classList.add('reply-ready');
    function openReply() {
      dialog.showModal();
      field.focus();
    }
    one('[data-reply-open]').onclick = openReply;
    one('.comment-jump').onclick = e => {
      e.preventDefault();
      openReply();
    };
    one('[data-reply-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {

      one('[data-reply-open] span').textContent = field.value.trim() || '写下你的想法…';
    });
    dialog.onclick = e => {
      const rect = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientY < rect.top || e.clientY > rect.bottom || e.clientX < rect.left || e.clientX > rect.right)) dialog.close();
    };
    new MutationObserver(() => {
      if (dialog.open && !field.value && !one('[data-form-error]',section)) dialog.close();
    }).observe(one('#comments'),{childList:true,subtree:true});
    mobile.addEventListener('change', alignBar);
    if (one('[data-form-error]',section)) queueMicrotask(openReply);
    for (const proxy of all('[data-proxy]',bar)) {
      const btn = one('.post-card [data-'+proxy.dataset.proxy+']');
      function sync() {
        proxy.setAttribute('aria-pressed',btn.getAttribute('aria-pressed'));
        proxy.disabled = btn.disabled;
        one('span',proxy).textContent = one('.num',btn).textContent;
      }
      proxy.onclick = () => btn.click();
      new MutationObserver(sync).observe(btn,{attributes:true,childList:true,subtree:true});
      sync();
    }
  }
  function update() {
    clearGesture();
    body.classList.toggle('phone-ready',mobile.matches);
    body.classList.toggle('phone-lite',mobile.matches && (light || reduced.matches));
    if (mobile.matches) phase();
  }
  update();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && mobile.matches) phase();
  });
  mobile.addEventListener('change',update);
  reduced.addEventListener('change',update);
  if (mobile.matches) {
    for (const number of all('.me-stats .ms-num')) {
      const total = Number(number.textContent);
      if (motion() && total > 0) {
        const start = performance.now();
        const step = now => {
          const t = Math.min(1,Math.max(0,(now-start)/420));
          number.textContent = String(Math.round(total*(1-(1-t)**3)));
          if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }
    play(one('.echo-letter .lt-head'),[{opacity:.5,transform:'translateY(8px)'},{opacity:1,transform:'none'}],240);
    for (const el of all('.phone-reply-dialog,.compose-topic-picker,.menu-pop')) {
      el.addEventListener('toggle',() => {
        if (el.open) play(el.matches('details') ? one('.menu-list',el) : el,
          [{opacity:.5,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'none'}],200);
      });
    }
  }
})();
