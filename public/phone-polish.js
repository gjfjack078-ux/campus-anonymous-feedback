(() => {
  'use strict';
  const mobile = matchMedia('(max-width:767px)');
  const body = document.body;
  const form = document.getElementById('phoneLetterForm');
  let letterDirty = false, letterSending = false;
  if (form) {
    const original = form.querySelector('button[type=submit]');
    const send = document.querySelector('[data-letter-send]');
    send.addEventListener('click',() => { if (!original.disabled) form.requestSubmit(original); });
    new MutationObserver(() => {
      send.disabled = original.disabled;
      send.textContent = original.disabled ? '发送中…' : '发送';
    }).observe(original,{attributes:true,attributeFilter:['disabled']});
    for (const event of ['input','change']) form.addEventListener(event,() => letterDirty=true);
    form.addEventListener('submit',event => {
      letterSending = true;
      queueMicrotask(() => { if (event.defaultPrevented) letterSending=false; });
    });
    window.addEventListener('beforeunload',event => {
      if (mobile.matches && letterDirty && !letterSending) { event.preventDefault(); event.returnValue=''; }
    });
  }
  for (const id of ['commentImages','letterImages']) {
    const input = document.getElementById(id);
    if (!input) continue;
    const label = document.querySelector('label.phone-attachment[for="'+id+'"] [data-attachment-label]');
    const sync = () => label.textContent = input.files.length ? '已选 '+input.files.length+' 张图片' : '添加图片';
    input.addEventListener('change',sync); sync();
  }
  const favorite = document.querySelector('.post-card .favorite-btn .act-ic svg');
  const bookmark = document.querySelector('.phone-reply-bar [data-proxy=favorite] svg');
  const originalIcon = favorite?.innerHTML;
  const tags = document.getElementById('postTags');
  const tagHome = tags?.parentElement;
  const selected = document.querySelector('.phone-selected-topics');
  let manual;
  if (tags && selected) {
    manual = document.createElement('details'); manual.className='phone-manual-topics';
    const summary = document.createElement('summary'); summary.textContent='手动输入话题';
    manual.append(summary);
    selected.after(manual);
    function syncTags() {
      selected.replaceChildren();
      const names=tags.value.split(/\s+/).map(s=>s.replace(/^#+/,'')).filter(Boolean);
      for (const name of [...new Set(names)]) {
        const button=document.createElement('button'); button.type='button'; button.textContent='#'+name+' ×';
        button.setAttribute('aria-label','移除话题'+name);
        button.addEventListener('click',() => {
          tags.value=names.filter(n=>n!==name).map(n=>'#'+n).join(' ');
          tags.dispatchEvent(new Event('input',{bubbles:true}));
        });
        selected.append(button);
      }
    }
    tags.addEventListener('input',syncTags); syncTags();
  }
  const times = Array.from(document.querySelectorAll('.vote-card .vc-time')).map(el=>({el,text:el.textContent}));
  function updateTimes() {
    for (const {el,text} of times) {
      const end=new Date(el.dateTime), ms=end-Date.now();
      const active=el.closest('.vote-card').querySelector('.vs-active'), pending=el.closest('.vote-card').querySelector('.vs-pending');
      if (!mobile.matches || !Number.isFinite(ms) || ms<=0 || (!active&&!pending)) { el.textContent=text; continue; }
      const minutes=Math.ceil(ms/60000), hours=Math.ceil(minutes/60);
      const duration=hours>=24?Math.ceil(hours/24)+' 天':minutes>=60?hours+' 小时':minutes+' 分钟';
      el.textContent=(pending?'距开始还有 ':'距截止还有 ')+duration;
      el.title=text.trim();
    }
  }
  function update() {
    body.classList.toggle('phone-polished',mobile.matches);
    if (favorite && bookmark) {
      favorite.innerHTML=mobile.matches?bookmark.innerHTML:originalIcon;
      favorite.classList.toggle('is-fill',favorite.closest('button').getAttribute('aria-pressed')==='true');
    }
    if (tags && manual) {
      manual.hidden = !mobile.matches;
      if (mobile.matches) manual.append(tags); else tagHome.prepend(tags);
    }
    updateTimes();
  }
  update(); mobile.addEventListener('change',update);
  if (times.length) setInterval(updateTimes,60000);
})();