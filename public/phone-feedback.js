(() => {
  'use strict';
  const mobile=matchMedia('(max-width:767px)'),reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const motion=()=>mobile.matches&&!reduced.matches&&!document.body.classList.contains('phone-lite');
  function statusButton(source,target,idle,pending) {
    if (!source||!target) return;
    let label=target.querySelector('.phone-button-label');
    if (!label) {
      label=document.createElement('span'); label.className='phone-button-label';
      for (const node of Array.from(target.childNodes)) if(node.nodeType===3)node.remove();
      target.append(label);
    }
    const sync=()=>{
      const busy=source.disabled;
      target.disabled=busy; if(busy)target.setAttribute('aria-busy','true');else target.removeAttribute('aria-busy');
      label.textContent=busy?pending:idle;
    };
    new MutationObserver(sync).observe(source,{attributes:true,attributeFilter:['disabled']});sync();
  }
  statusButton(document.querySelector('.compose-submit'),document.querySelector('[data-compose-publish]'),'发布','发布中…');
  statusButton(document.querySelector('[data-save-draft]'),document.querySelector('[data-tool=draft]'),'存草稿','保存中…');
  // 状态栏在短请求结束前不出现，避免闪烁。
  const main=document.querySelector('.ig-main'),header=document.querySelector('.mobile-campus:has(nav)');
  if (main&&header) {
    const notice=document.createElement('div');notice.className='phone-network-status';notice.hidden=true;
    notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
    const text=document.createElement('span');const retry=document.createElement('button');
    retry.type='button';retry.textContent='重试';retry.hidden=true;notice.append(text,retry);header.append(notice);
    let timer,failed=false;
    function sync() {
      clearTimeout(timer);
      if (!mobile.matches) {notice.hidden=true;return;}
      if (main.hasAttribute('aria-busy')) {
        failed=false;retry.hidden=true;notice.classList.remove('has-error');notice.hidden=true;
        timer=setTimeout(()=>{text.textContent='正在加载…';notice.hidden=false;},220);
      } else if (!failed)notice.hidden=true;
    }
    window.echoPhoneFeedback={channelError(callback){
      clearTimeout(timer);failed=true;notice.hidden=false;notice.classList.add('has-error');
      text.textContent='暂时无法加载';retry.hidden=false;retry.onclick=callback;
    }};
    new MutationObserver(sync).observe(main,{attributes:true,attributeFilter:['aria-busy']});
    mobile.addEventListener('change',sync);
    window.addEventListener('pagehide',()=>clearTimeout(timer));
  }
  let toastTimer;
  document.addEventListener('echo:toggle',event=>{
    if(!mobile.matches||event.detail.kind!=='favorite')return;
    if(!event.detail.active){document.querySelector('.phone-action-notice')?.remove();clearTimeout(toastTimer);return;}
    document.querySelector('.phone-action-notice')?.remove();clearTimeout(toastTimer);
    const notice=document.createElement('div');notice.className='phone-action-notice';notice.setAttribute('role','status');
    const text=document.createElement('span');text.textContent='已收藏';
    const link=document.createElement('a');link.href='/student/favorites';link.textContent='查看收藏';
    notice.append(text,link);document.body.append(notice);
    toastTimer=setTimeout(()=>notice.remove(),3500);
  });
  document.addEventListener('echo:comment-sent',event=>{
    if(!mobile.matches||!event.detail.element)return;
    const element=event.detail.element,dialog=event.detail.form.closest('dialog');
    function reveal() {
      if(!element.isConnected)return;
      element.classList.add('phone-comment-new');
      const rect=element.getBoundingClientRect();
      if(rect.top<16||rect.bottom>innerHeight-96)element.scrollIntoView({block:'center',behavior:motion()?'smooth':'instant'});
      setTimeout(()=>element.classList.remove('phone-comment-new'),1400);
    }
    if(dialog?.open)dialog.addEventListener('close',reveal,{once:true});else reveal();
  });
  // 分类选中背景跟随按钮移动，尺寸改变时重新对齐。
  const tabs=document.querySelector('#composeTopicPicker .topic-picker-tabs');
  if(tabs) {
    const lens=document.createElement('i');lens.className='phone-choice-lens';lens.setAttribute('aria-hidden','true');
    function align() {
      if(!mobile.matches){tabs.classList.remove('phone-gliding-tabs');return;}
      const button=tabs.querySelector('button[aria-pressed=true]');
      if(!button||!tabs.getClientRects().length)return;
      tabs.classList.add('phone-gliding-tabs');
      if(!lens.isConnected)tabs.append(lens);
      const parent=tabs.getBoundingClientRect(),rect=button.getBoundingClientRect();
      lens.style.width=rect.width+'px';lens.style.height=rect.height+'px';
      lens.style.transform='translate('+(rect.left-parent.left)+'px,'+(rect.top-parent.top)+'px)';
      requestAnimationFrame(()=>lens.classList.add('is-ready'));
    }
    new MutationObserver(align).observe(tabs,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed']});
    new ResizeObserver(align).observe(tabs);mobile.addEventListener('change',align);align();
  }
  const cover=document.querySelector('.cover-preview');
  if(cover) {
    let image=cover.style.backgroundImage;
    new MutationObserver(()=>{
      if(cover.style.backgroundImage===image)return;
      image=cover.style.backgroundImage;
      if(!motion()||!cover.getClientRects().length)return;
      cover.getAnimations().forEach(animation=>animation.cancel());
      cover.animate([{opacity:.55,transform:'translateY(2px)'},{opacity:1,transform:'none'}],{duration:260,easing:'ease-out'});
    }).observe(cover,{attributes:true,attributeFilter:['style']});
  }
  // 每个弹层保留自己的 close 方法，系统返回与按钮关闭走同一套收起过程。
  const wrapped=new WeakSet(),closing=new Map();
  function wrap(dialog) {
    if(wrapped.has(dialog))return;wrapped.add(dialog);
    const nativeClose=dialog.close.bind(dialog),nativeOpen=dialog.showModal.bind(dialog);
    dialog.close=function(value){
      if(!dialog.open||closing.has(dialog))return;
      if(!motion()||!dialog.animate){nativeClose(value);return;}
      let animation,timer,done=false;
      const finish=()=>{
        if(done)return;done=true;clearTimeout(timer);closing.delete(dialog);
        dialog.classList.remove('phone-closing');
        if(dialog.open)nativeClose(value);
        animation?.cancel();
      };
      closing.set(dialog,finish);dialog.classList.add('phone-closing');
      const frames=dialog.id==='campusDrawer'?
        [{transform:'translateX(0)',opacity:1},{transform:'translateX(-24px)',opacity:0}]:
        [{transform:'translateY(0)',opacity:1},{transform:'translateY(20px)',opacity:0}];
      animation=dialog.animate(frames,{duration:160,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});
      animation.finished.then(finish,finish);timer=setTimeout(finish,240);
    };
    dialog.showModal=function(){
      for(const finish of Array.from(closing.values()))finish();
      return nativeOpen();
    };
    dialog.addEventListener('cancel',event=>{
      if(event.defaultPrevented||!motion())return;
      event.preventDefault();dialog.close();
    });
  }
  document.querySelectorAll('dialog').forEach(wrap);
  new MutationObserver(records=>{
    for(const record of records)for(const node of record.addedNodes){
      if(node.nodeType!==1)continue;
      if(node.matches('dialog'))wrap(node);node.querySelectorAll('dialog').forEach(wrap);
    }
  }).observe(document.body,{subtree:true,childList:true});
})();