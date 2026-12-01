(() => {
  const icons = { info:'circle-help', warning:'triangle-alert', danger:'octagon-alert' };
  let dialogQueue = Promise.resolve();
  let activeDialog = null;
  let closeActivePopup = null;
  const icon = name => `<img class="ui-icon" src="/assets/icons/${name}.svg" alt="" aria-hidden="true">`;
  function mountFloatingPopover(panel, anchor, maxWidth=360) {
    document.body.append(panel);
    const viewport=window.visualViewport;
    const viewWidth=viewport?.width||window.innerWidth;
    const viewHeight=viewport?.height||window.innerHeight;
    const viewTop=viewport?.offsetTop||0;
    panel.style.position='fixed';panel.style.right='auto';panel.style.bottom='auto';
    if(panel.classList.contains('cn-temporal-popover')&&viewWidth<=600){
      panel.classList.add('is-mobile-sheet');
      panel.style.left='max(12px,env(safe-area-inset-left))';panel.style.width='auto';panel.style.top='auto';panel.style.bottom='auto';
      panel.style.right='max(12px,env(safe-area-inset-right))';
      const positionSheet=()=>{
        if(!panel.isConnected)return;
        const visibleTop=viewport?.offsetTop||0,visibleHeight=viewport?.height||window.innerHeight;
        panel.style.maxHeight=`min(72dvh,${Math.max(160,visibleHeight-32)}px)`;
        const height=panel.getBoundingClientRect().height;
        panel.style.top=`${Math.max(visibleTop+8,visibleTop+visibleHeight-height-8)}px`;
      };
      requestAnimationFrame(positionSheet);
      const reposition=()=>requestAnimationFrame(positionSheet);
      viewport?.addEventListener('resize',reposition);
      viewport?.addEventListener('scroll',reposition);
      window.addEventListener('resize',reposition,{passive:true});
      panel._cnViewportCleanup=()=>{viewport?.removeEventListener('resize',reposition);viewport?.removeEventListener('scroll',reposition);window.removeEventListener('resize',reposition);};
      return;
    }
    const topInset=Math.max(8,viewTop)+8;
    const bottomEdge=viewTop+viewHeight-8;
    const rect=anchor.getBoundingClientRect(),width=Math.min(Math.max(rect.width,220),maxWidth,viewWidth-24);
    const left=Math.max(12,Math.min(viewWidth-width-12,rect.left));
    panel.style.left=`${left}px`;panel.style.width=`${width}px`;
    panel.style.maxHeight=`${Math.max(140,Math.min(360,bottomEdge-topInset-16))}px`;
    requestAnimationFrame(()=>{
      if(!panel.isConnected)return;
      const height=panel.getBoundingClientRect().height;
      const below=bottomEdge-rect.bottom-6,above=rect.top-topInset-6;
      const placeAbove=below<Math.min(height,190)&&above>below;
      const proposed=placeAbove?rect.top-height-6:rect.bottom+6;
      panel.style.top=`${Math.max(topInset,Math.min(bottomEdge-height,proposed))}px`;
    });
  }

  function openDialog({kind='alert', title='ClassNote', message='', value='', placeholder='', confirmText='确定', cancelText='取消', danger=false, required=false, options=[]}={}) {
    const run = () => new Promise(resolve => {
      closeActivePopup?.();
      const dialog = document.createElement('dialog');
      dialog.className = 'cn-interaction-dialog';
      dialog.setAttribute('aria-labelledby','cn-dialog-title');
      const heading = document.createElement('header');
      heading.innerHTML = `${icon(danger ? icons.danger : icons.info)}<h2 id="cn-dialog-title"></h2>`;
      heading.querySelector('h2').textContent = title;
      const body = document.createElement('p'); body.textContent = message;
      const form = document.createElement('form'); form.method = 'dialog'; form.noValidate = true;
      let input = null;
      if (kind === 'prompt') {
        input = document.createElement('input'); input.type = 'text'; input.maxLength = 2000; input.value = value;
        input.placeholder = placeholder; input.required = required; input.autocomplete = 'off'; input.setAttribute('aria-label', title);
        form.append(input);
      } else if(kind==='choose') {
        input=document.createElement('select');input.setAttribute('aria-label',title);
        for(const option of options){const item=document.createElement('option');item.value=String(option.value);item.textContent=String(option.label);input.append(item);}
        if(value!==undefined&&value!=='')input.value=String(value);form.append(input);
      }
      let validationMessage=null;
      if(input){validationMessage=document.createElement('small');validationMessage.className='cn-field-error';validationMessage.hidden=true;form.append(validationMessage);input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');validationMessage.hidden=true;});}
      const actions = document.createElement('footer');
      if (kind !== 'alert') { const cancel = document.createElement('button'); cancel.type='button'; cancel.className='cn-dialog-cancel'; cancel.textContent=cancelText; cancel.addEventListener('click',()=>dialog.close('cancel')); actions.append(cancel); }
      const accept = document.createElement('button'); accept.type='submit'; accept.className=`cn-dialog-confirm${danger?' is-danger':''}`; accept.textContent=confirmText; actions.append(accept);
      form.append(actions); dialog.append(heading,body,form); document.body.append(dialog);
      let settled = false;
      const finish = result => { if (settled) return; settled = true; activeDialog = null; dialog.remove(); resolve(result); };
      dialog.addEventListener('close',()=>finish(dialog.returnValue === 'confirm' ? (['prompt','choose'].includes(kind) ? input?.value ?? '' : true) : ['prompt','choose'].includes(kind) ? null : false),{once:true});
      dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close('cancel');});
      form.addEventListener('submit',event=>{event.preventDefault();if(input&&!input.checkValidity()){input.setAttribute('aria-invalid','true');validationMessage.hidden=false;validationMessage.textContent=input.required?'此项为必填内容。':'请输入有效内容。';input.focus();return;}dialog.close('confirm');});
      dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close('cancel');});
      activeDialog = dialog;
      try { dialog.showModal(); } catch { dialog.setAttribute('open',''); }
      (input || accept).focus({preventScroll:true});
      if(kind==='prompt') input?.select();
    });
    const task = dialogQueue.then(run,run); dialogQueue = task.then(()=>undefined,()=>undefined); return task;
  }

  const ui = window.ClassNoteUI || {};
  ui.confirm = (message, options={}) => openDialog({kind:'confirm',title:options.title||'请确认',message,confirmText:options.confirmText||'继续',cancelText:options.cancelText||'取消',danger:options.danger===true});
  ui.prompt = (message, value='', options={}) => openDialog({kind:'prompt',title:options.title||message,message:options.description||'',value,placeholder:options.placeholder||'',confirmText:options.confirmText||'保存',cancelText:options.cancelText||'取消',required:options.required===true});
  ui.choose = (title, options=[], config={}) => openDialog({kind:'choose',title,message:config.description||'',options,value:config.value??options[0]?.value,confirmText:config.confirmText||'选择',cancelText:config.cancelText||'取消'});
  ui.alert = (message, options={}) => openDialog({kind:'alert',title:options.title||'提示',message,confirmText:options.confirmText||'知道了',danger:options.danger===true});
  ui.activeDialog = () => activeDialog;
  window.ClassNoteUI = ui;

  // Internal state controls and explicitly native controls must not receive a
  // second visible widget when a shared page enhancer scans the document.
  const nativeControlSelector='[data-native-control],.sr-only';
  const isNativeControl=control=>control.matches?.(nativeControlSelector)||Boolean(control.closest?.(nativeControlSelector));
  function enhanceSelect(select) {
    if (select.dataset.cnEnhanced === 'true' || !select.parentElement || isNativeControl(select)) return;
    select.dataset.cnEnhanced='true';
    const wrapper=document.createElement('span');wrapper.className='cn-select';
    select.parentElement.insertBefore(wrapper,select);wrapper.append(select);
    select.classList.add('cn-select-native');
    const button=document.createElement('button');button.type='button';button.className='cn-select-trigger';button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
    const label=document.createElement('span'),chevron=document.createElement('span');chevron.className='cn-select-chevron';chevron.innerHTML=icon('chevron-down');button.append(label,chevron);wrapper.append(button);
    let popover=null, search=null, list=null, selectedSummary=null;
    const sync=()=>{ const selected=[...select.options].filter(option=>option.selected).map(option=>option.textContent.trim());label.textContent=select.multiple?`${selected.length?selected.join('、'):'请选择'}${selected.length>2?`（${selected.length}）`:''}`:(selected[0]||'请选择');button.disabled=select.disabled;button.setAttribute('aria-label',select.getAttribute('aria-label')||select.name||label.textContent); };
    const close=()=>{popover?.remove();popover=null;search=null;list=null;selectedSummary=null;button.setAttribute('aria-expanded','false');if(closeActivePopup===close)closeActivePopup=null;};
    const renderSelected=()=>{if(!selectedSummary)return;selectedSummary.replaceChildren();const chosen=[...select.options].filter(option=>option.selected);if(!chosen.length){selectedSummary.hidden=true;return;}selectedSummary.hidden=false;const count=document.createElement('small');count.textContent=`已选 ${chosen.length} 项`;selectedSummary.append(count);for(const option of chosen.slice(0,8)){const chip=document.createElement('span');chip.className='cn-select-chip';chip.textContent=option.textContent;const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label',`移除${option.textContent}`);remove.textContent='×';remove.addEventListener('click',()=>{option.selected=false;select.dispatchEvent(new Event('change',{bubbles:true}));sync();renderSelected();draw(search?.value||'');});chip.append(remove);selectedSummary.append(chip);}};
    const draw=filter=>{ if(!list)return;list.replaceChildren();const needle=String(filter||'').trim().toLocaleLowerCase();let count=0;
      [...select.options].forEach((option,index)=>{if(option.hidden||option.parentElement?.hidden)return;if(needle&&!option.textContent.toLocaleLowerCase().includes(needle))return;count++;const item=document.createElement('button');item.type='button';item.className='cn-select-option';item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));item.disabled=option.disabled;item.dataset.index=String(index);item.textContent=option.textContent;if(option.selected)item.classList.add('is-selected');item.addEventListener('click',()=>{if(select.multiple){option.selected=!option.selected;item.classList.toggle('is-selected',option.selected);item.setAttribute('aria-selected',String(option.selected));}else{select.selectedIndex=index;sync();close();}select.dispatchEvent(new Event('change',{bubbles:true}));sync();renderSelected();if(!select.multiple)button.focus({preventScroll:true});});list.append(item);});if(!count){const empty=document.createElement('div');empty.className='cn-select-empty';empty.textContent='没有匹配选项';list.append(empty);} };
    const open=()=>{if(select.disabled||popover)return;closeActivePopup?.();popover=document.createElement('div');popover.className='cn-select-popover';popover.setAttribute('role','presentation');if(select.multiple){const tools=document.createElement('div');tools.className='cn-multiselect-tools';const all=document.createElement('button');all.type='button';all.textContent='全选当前结果';all.addEventListener('click',()=>{const needle=String(search?.value||'').trim().toLocaleLowerCase();for(const option of select.options)if(!option.disabled&&!option.hidden&&(!needle||option.textContent.toLocaleLowerCase().includes(needle)))option.selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));sync();renderSelected();draw(search?.value||'');});const clear=document.createElement('button');clear.type='button';clear.textContent='清空';clear.addEventListener('click',()=>{for(const option of select.options)option.selected=false;select.dispatchEvent(new Event('change',{bubbles:true}));sync();renderSelected();draw(search?.value||'');});tools.append(all,clear);popover.append(tools);selectedSummary=document.createElement('div');selectedSummary.className='cn-select-selected';popover.append(selectedSummary);}if(select.options.length>8){search=document.createElement('input');search.type='search';search.placeholder='搜索选项';search.setAttribute('aria-label','搜索选项');search.addEventListener('input',()=>draw(search.value));popover.append(search);}list=document.createElement('div');list.className='cn-select-options';list.setAttribute('role','listbox');list.setAttribute('aria-multiselectable',String(select.multiple));popover.append(list);mountFloatingPopover(popover,button);closeActivePopup=close;button.setAttribute('aria-expanded','true');draw(search?.value||'');renderSelected();search?.focus({preventScroll:true});if(!search)list.querySelector('.cn-select-option:not(:disabled)')?.focus({preventScroll:true});};
    button.addEventListener('click',()=>popover?close():open());button.addEventListener('keydown',event=>{if(['ArrowDown','Enter',' '].includes(event.key)){event.preventDefault();open();}else if(event.key==='Escape')close();});
    wrapper.addEventListener('keydown',event=>{if(!popover||!['ArrowDown','ArrowUp','Escape','Enter'].includes(event.key))return;if(event.key==='Escape'){close();button.focus();return;}const options=[...popover.querySelectorAll('.cn-select-option:not(:disabled)')];const at=options.indexOf(document.activeElement);if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();options[Math.max(0,Math.min(options.length-1,at+(event.key==='ArrowDown'?1:-1)))]?.focus();}});
    document.addEventListener('pointerdown',event=>{if(popover&&!wrapper.contains(event.target)&&!popover.contains(event.target))close();});select.addEventListener('change',sync);select.addEventListener('invalid',event=>{event.preventDefault();button.setAttribute('aria-invalid','true');button.focus({preventScroll:true});});select.form?.addEventListener('reset',()=>requestAnimationFrame(sync));
    const refresh=new MutationObserver(()=>{sync();if(popover)draw(search?.value||'');});refresh.observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected','label']});
    const proto=HTMLSelectElement.prototype, valueDescriptor=Object.getOwnPropertyDescriptor(proto,'value');
    if(valueDescriptor?.get&&valueDescriptor?.set){Object.defineProperty(select,'value',{configurable:true,get(){return valueDescriptor.get.call(this);},set(value){valueDescriptor.set.call(this,value);queueMicrotask(sync);}});}
    sync();
  }
  const pad2=value=>String(value).padStart(2,'0');
  const todayLocal=()=>{const now=new Date();return `${now.getFullYear()}-${pad2(now.getMonth()+1)}-${pad2(now.getDate())}`;};
  const temporalDate=value=>/^\d{4}-\d{2}-\d{2}/.test(String(value||''))?String(value).slice(0,10):todayLocal();
  const temporalTime=value=>/^\d{2}:\d{2}/.test(String(value||''))?String(value).slice(0,5):'08:00';
  const formatDateLabel=value=>{if(!value)return'选择日期';const [year,month,day]=value.split('-').map(Number);return `${year}年${month}月${day}日`;};
  function enhanceTemporal(input){
    if(input.dataset.cnTemporal==='true'||!input.parentElement||isNativeControl(input))return;
    const kind=input.type;if(!['date','time','datetime-local'].includes(kind))return;
    input.dataset.cnTemporal='true';
    const wrap=document.createElement('span');wrap.className=`cn-temporal cn-temporal-${kind}`;input.parentElement.insertBefore(wrap,input);wrap.append(input);input.classList.add('cn-temporal-native');input.tabIndex=-1;
    const trigger=document.createElement('button');trigger.type='button';trigger.className='cn-temporal-trigger';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',input.getAttribute('aria-label')||input.parentElement.textContent.trim()||'选择日期和时间');
    const valueLabel=document.createElement('span'),calendarIcon=document.createElement('img');calendarIcon.className='ui-icon';calendarIcon.alt='';calendarIcon.setAttribute('aria-hidden','true');calendarIcon.src='/assets/icons/'+(kind==='time'?'clock-3':'calendar-days')+'.svg';trigger.append(valueLabel,calendarIcon);wrap.append(trigger);
    let panel=null,cursor='',selectedDate='',hourValue=8,minuteValue=0;
    const getCurrent=()=>input.value||'';
    const display=()=>{const value=getCurrent();if(input.validity.valid){trigger.removeAttribute('aria-invalid');wrap.querySelector('.cn-field-error')?.remove();}if(kind==='date')valueLabel.textContent=value?formatDateLabel(value):'选择日期';else if(kind==='time')valueLabel.textContent=value||'选择时间';else valueLabel.textContent=value?`${formatDateLabel(value.slice(0,10))} · ${value.slice(11,16)}`:'选择日期和时间';trigger.disabled=input.disabled;};
    const emit=()=>{input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));display();};
    const close=()=>{panel?._cnViewportCleanup?.();panel?.remove();panel=null;trigger.setAttribute('aria-expanded','false');if(closeActivePopup===close)closeActivePopup=null;};
    const commitDate=date=>{if(input.min&&date<input.min||input.max&&date>input.max)return false;const value=kind==='date'?date:kind==='datetime-local'?`${date}T${pad2(hourValue)}:${pad2(minuteValue)}`:date;if(kind==='date'||kind==='datetime-local'){input.value=value;emit();}return true;};
    const open=()=>{
      if(input.disabled||panel)return;closeActivePopup?.();panel=document.createElement('div');panel.className='cn-temporal-popover';panel.setAttribute('role','dialog');panel.setAttribute('aria-label',trigger.getAttribute('aria-label'));
      const updateMonth=()=>{if(kind==='time')return;const [year,month]=cursor.split('-').map(Number);monthLabel.textContent=`${year}年 ${month}月`;days.replaceChildren();const first=new Date(year,month-1,1),offset=(first.getDay()+6)%7,total=Math.ceil((offset+new Date(year,month,0).getDate())/7)*7;for(let index=0;index<total;index++){const dayNum=index-offset+1,dayButton=document.createElement('button');dayButton.type='button';dayButton.className='cn-calendar-day';if(dayNum<1||dayNum>new Date(year,month,0).getDate()){dayButton.disabled=true;dayButton.classList.add('is-outside');dayButton.textContent='';}else{const date=`${year}-${pad2(month)}-${pad2(dayNum)}`;dayButton.textContent=String(dayNum);dayButton.dataset.date=date;if(date===temporalDate(getCurrent()))dayButton.classList.add('is-selected');if(date===todayLocal())dayButton.classList.add('is-today');if(input.min&&date<input.min||input.max&&date>input.max)dayButton.disabled=true;dayButton.setAttribute('aria-label',formatDateLabel(date));dayButton.addEventListener('click',()=>{selectedDate=date;cursor=date.slice(0,7);if(kind==='date'){commitDate(date);close();trigger.focus({preventScroll:true});}else updateMonth();});}days.append(dayButton);}};
      const timeControls=()=>{
        const existingTime=kind==='time'?input.value:input.value.slice(11,16);
        if(existingTime)[hourValue,minuteValue]=existingTime.split(':').map(Number);
        const time=document.createElement('div');time.className='cn-temporal-time-controls';
        const heading=document.createElement('span');heading.className='cn-temporal-time-heading';heading.textContent='24小时制';
        const hourField=document.createElement('label');hourField.className='cn-temporal-time-field';
        const hourLabel=document.createElement('span');hourLabel.textContent='小时 · 00–23';
        const hour=document.createElement('input');hour.type='number';hour.min='0';hour.max='23';hour.step='1';hour.inputMode='numeric';hour.setAttribute('aria-label','小时（00至23）');hour.value=pad2(hourValue);
        hourField.append(hourLabel,hour);
        const colon=document.createElement('span');colon.className='cn-temporal-time-separator';colon.textContent=':';colon.setAttribute('aria-hidden','true');
        const minuteField=document.createElement('label');minuteField.className='cn-temporal-time-field';
        const minuteLabel=document.createElement('span');minuteLabel.textContent='分钟 · 00–59';
        const minute=document.createElement('input');minute.type='number';minute.min='0';minute.max='59';minute.step='1';minute.inputMode='numeric';minute.setAttribute('aria-label','分钟（00至59）');minute.value=pad2(minuteValue);
        minuteField.append(minuteLabel,minute);
        const bindTimeInput=(field,max,assign)=>{
          const sync=()=>{const number=Number(field.value);if(Number.isInteger(number)&&number>=0&&number<=max)assign(number);};
          field.addEventListener('input',sync);
          field.addEventListener('wheel',event=>{
            event.preventDefault();
            const current=Number(field.value)||0,next=(current+(event.deltaY<0?1:-1)+max+1)%(max+1);
            field.value=pad2(next);assign(next);
          },{passive:false});
        };
        bindTimeInput(hour,23,value=>{hourValue=value;});
        bindTimeInput(minute,59,value=>{minuteValue=value;});
        const quick=document.createElement('div');quick.className='cn-temporal-quick-times';
        for(const value of ['08:00','09:00','12:00','13:00','15:00','17:00']){
          const button=document.createElement('button');button.type='button';button.textContent=value;button.addEventListener('click',()=>{[hourValue,minuteValue]=value.split(':').map(Number);hour.value=pad2(hourValue);minute.value=pad2(minuteValue);});quick.append(button);
        }
        time.append(heading,hourField,colon,minuteField,quick);return time;
      };
      let monthLabel,days;
      if(kind!=='time'){
        const existing=kind==='date'?input.value:input.value.slice(0,10);selectedDate=existing||todayLocal();cursor=selectedDate.slice(0,7);
        const top=document.createElement('header');top.className='cn-calendar-header';const prev=document.createElement('button'),next=document.createElement('button');prev.type=next.type='button';prev.className=next.className='cn-calendar-nav';prev.textContent='‹';next.textContent='›';prev.setAttribute('aria-label','上个月');next.setAttribute('aria-label','下个月');monthLabel=document.createElement('strong');prev.addEventListener('click',()=>{const [y,m]=cursor.split('-').map(Number),d=new Date(y,m-2,1);cursor=`${d.getFullYear()}-${pad2(d.getMonth()+1)}`;updateMonth();});next.addEventListener('click',()=>{const [y,m]=cursor.split('-').map(Number),d=new Date(y,m,1);cursor=`${d.getFullYear()}-${pad2(d.getMonth()+1)}`;updateMonth();});top.append(prev,monthLabel,next);days=document.createElement('div');days.className='cn-calendar-grid';for(const day of ['一','二','三','四','五','六','日']){const cell=document.createElement('span');cell.className='cn-calendar-weekday';cell.textContent=day;days.append(cell);}panel.append(top,days);days.addEventListener('keydown',event=>{const day=event.target.closest('[data-date]');if(!day||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const change=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:event.key==='ArrowUp'?-7:7;const date=new Date(`${day.dataset.date}T12:00:00`);date.setDate(date.getDate()+change);const nextDate=`${date.getFullYear()}-${pad2(date.getMonth()+1)}-${pad2(date.getDate())}`;const [y,m]=cursor.split('-').map(Number);if(nextDate.slice(0,7)!==cursor){cursor=nextDate.slice(0,7);updateMonth();}days.querySelector(`[data-date="${nextDate}"]`)?.focus();});updateMonth();
      }
      if(kind!=='date')panel.append(timeControls());
      const actions=document.createElement('footer');actions.className='cn-temporal-actions';
      if(input.value&&!input.required){const clear=document.createElement('button');clear.type='button';clear.className='cn-temporal-clear';clear.textContent='清除';clear.addEventListener('click',()=>{input.value='';emit();close();trigger.focus({preventScroll:true});});actions.append(clear);}
      if(kind==='time'){const cancel=document.createElement('button');cancel.type='button';cancel.className='cn-temporal-cancel';cancel.textContent='取消';cancel.addEventListener('click',()=>{close();trigger.focus({preventScroll:true});});actions.append(cancel);}
      const accept=document.createElement('button');accept.type='button';accept.className='cn-temporal-done';accept.textContent='完成';accept.addEventListener('click',()=>{if(kind==='time')input.value=`${pad2(hourValue)}:${pad2(minuteValue)}`;else commitDate(selectedDate);emit();close();trigger.focus({preventScroll:true});});actions.append(accept);panel.append(actions);mountFloatingPopover(panel,trigger,360);closeActivePopup=close;trigger.setAttribute('aria-expanded','true');(kind==='time'?accept:panel.querySelector('.cn-calendar-day:not(:disabled)'))?.focus({preventScroll:true});
    };
    input.addEventListener('invalid',event=>{event.preventDefault();trigger.setAttribute('aria-invalid','true');let error=wrap.querySelector('.cn-field-error');if(!error){error=document.createElement('small');error.className='cn-field-error';wrap.append(error);}error.textContent=input.validationMessage||'请选择有效日期或时间。';trigger.focus({preventScroll:true});});
    trigger.addEventListener('click',()=>panel?close():open());input.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();open();});trigger.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();open();}else if(event.key==='Escape')close();});document.addEventListener('pointerdown',event=>{if(panel&&!wrap.contains(event.target)&&!panel.contains(event.target))close();});input.addEventListener('change',display);input.form?.addEventListener('reset',()=>requestAnimationFrame(display));display();
  }
  const colorPresets=[['黑色','#24262B'],['白色','#FFFFFF'],['红色','#D76A68'],['蓝色','#5E8BC5'],['绿色','#62A58A'],['黄色','#E6C354'],['紫色','#A18BC9'],['橙色','#E3A16A'],['灰色','#929292'],['深灰','#505050'],['墨绿','#253B30'],['深蓝','#202C3C']];
  function enhanceColor(input){
    if(input.dataset.cnColor==='true'||!input.parentElement||isNativeControl(input))return;
    input.dataset.cnColor='true';const wrap=document.createElement('span');wrap.className='cn-color-picker';input.parentElement.insertBefore(wrap,input);wrap.append(input);input.classList.add('cn-color-native');input.tabIndex=-1;
    const trigger=document.createElement('button');trigger.type='button';trigger.className='cn-color-trigger';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',input.getAttribute('aria-label')||input.parentElement.textContent.trim()||'选择颜色');const preview=document.createElement('i'),label=document.createElement('span');preview.className='cn-color-preview';label.className='cn-color-label';trigger.append(preview,label);wrap.append(trigger);
    let panel=null;const display=()=>{preview.style.backgroundColor=input.value||'#000000';label.textContent=String(input.value||'#000000').toUpperCase();trigger.disabled=input.disabled;};
    const update=value=>{if(!/^#[0-9a-f]{6}$/i.test(value))return false;input.value=value.toUpperCase();input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));display();return true;};
    const close=()=>{panel?.remove();panel=null;trigger.setAttribute('aria-expanded','false');if(closeActivePopup===close)closeActivePopup=null;};
    const open=()=>{if(input.disabled||panel)return;closeActivePopup?.();panel=document.createElement('div');panel.className='cn-color-popover';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','选择颜色');const heading=document.createElement('strong');heading.textContent='常用颜色';const grid=document.createElement('div');grid.className='cn-color-swatches';
      const addSwatch=([name,color])=>{const button=document.createElement('button');button.type='button';button.className='cn-color-swatch';button.style.setProperty('--swatch',color);button.title=`${name} ${color}`;button.setAttribute('aria-label',`${name} ${color}`);button.setAttribute('aria-pressed',String(input.value.toUpperCase()===color));if(color.toUpperCase()==='#FFFFFF')button.classList.add('is-light');button.addEventListener('click',()=>{update(color);close();trigger.focus({preventScroll:true});});grid.append(button);};
      [...colorPresets,...readRecentColors().map(value=>['最近使用',value])].forEach(addSwatch);const custom=document.createElement('form');custom.className='cn-color-custom';const hex=document.createElement('input');hex.type='text';hex.maxLength=7;hex.value=input.value.toUpperCase();hex.setAttribute('aria-label','自定义颜色十六进制值');hex.autocomplete='off';hex.spellcheck=false;const apply=document.createElement('button');apply.type='submit';apply.textContent='应用';custom.append(hex,apply);custom.addEventListener('submit',event=>{event.preventDefault();let value=hex.value.trim();if(!value.startsWith('#'))value='#'+value;if(!update(value)){hex.setAttribute('aria-invalid','true');hex.focus();return;}saveRecentColor(value);close();trigger.focus({preventScroll:true});});panel.append(heading,grid,custom);mountFloatingPopover(panel,trigger,340);closeActivePopup=close;trigger.setAttribute('aria-expanded','true');hex.focus({preventScroll:true});hex.select();};
    input.addEventListener('invalid',event=>{event.preventDefault();trigger.setAttribute('aria-invalid','true');let error=wrap.querySelector('.cn-field-error');if(!error){error=document.createElement('small');error.className='cn-field-error';wrap.append(error);}error.textContent=input.validationMessage||'请选择有效日期或时间。';trigger.focus({preventScroll:true});});
    trigger.addEventListener('click',()=>panel?close():open());input.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();open();});input.addEventListener('input',display);input.addEventListener('change',display);input.form?.addEventListener('reset',()=>requestAnimationFrame(display));document.addEventListener('pointerdown',event=>{if(panel&&!wrap.contains(event.target)&&!panel.contains(event.target))close();});display();
  }
  function readRecentColors(){try{const value=JSON.parse(localStorage.getItem('classnote-recent-colors')||'[]');return Array.isArray(value)?value.filter(item=>/^#[0-9a-f]{6}$/i.test(item)).slice(0,6):[];}catch{return[];}}
  function saveRecentColor(value){try{localStorage.setItem('classnote-recent-colors',JSON.stringify([value.toUpperCase(),...readRecentColors().filter(item=>item.toUpperCase()!==value.toUpperCase())].slice(0,6)));}catch{}}
  const controlsWithin=(root,selector)=>[...(root.matches?.(selector)?[root]:[]),...root.querySelectorAll(selector)];
  function scan(root=document){controlsWithin(root,'select').forEach(enhanceSelect);controlsWithin(root,'input[type="date"],input[type="time"],input[type="datetime-local"]').forEach(enhanceTemporal);controlsWithin(root,'input[type="color"]').forEach(enhanceColor);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>scan());else scan();
  new MutationObserver(records=>records.forEach(record=>{
    if(record.type==='attributes'){
      if(record.attributeName==='hidden'&&!record.target.hidden)scan(record.target);
      return;
    }
    record.addedNodes.forEach(node=>{if(node.nodeType===1)scan(node);});
  })).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  document.addEventListener('click',event=>{if(event.target.closest('[data-context-actions]')){event.preventDefault();}});
})();
