/* Shared digit transitions for the desktop-clock editor and display runtime. */
(() => {
  'use strict';
  const states = new WeakMap();
  const allowed = new Set(['scroll','flip','fade','blur','elastic','none']);
  const clampDuration = value => Math.max(150,Math.min(850,Number(value)*1000||320));
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const makeLayer = (className,value) => {
    const node=document.createElement('span');node.className=`cn-clock-glyph-layer ${className}`;node.textContent=value;node.setAttribute('aria-hidden','true');return node;
  };
  const animate = (node,keyframes,options) => {
    if(!node?.animate)return null;
    const animation=node.animate(keyframes,{duration:options.duration,easing:options.easing||'cubic-bezier(.2,.8,.2,1)',fill:'both',...(options.delay?{delay:options.delay}:{})});
    animation.onfinish=()=>animation.cancel();
    return animation;
  };
  function animateGlyph(cell,oldValue,newValue,effect,duration) {
    if(effect==='none'||reduced()||document.hidden)return;
    const oldTop=makeLayer('cn-clock-glyph-old-top',oldValue);
    const oldBottom=makeLayer('cn-clock-glyph-old-bottom',oldValue);
    const nextBottom=makeLayer('cn-clock-glyph-new-bottom',newValue);
    const base=cell.querySelector('.cn-clock-glyph-base');
    const layers=[];
    if(effect==='flip'){
      oldTop.className='cn-clock-glyph-layer cn-clock-glyph-flip-old';
      oldTop.textContent=oldValue;
      cell.append(oldTop);
      layers.push(animate(oldTop,[
        {offset:0,transform:'rotateX(0deg)',opacity:1,easing:'cubic-bezier(.35,0,.7,.2)'},
        {offset:.5,transform:'rotateX(-88deg)',opacity:0,easing:'linear'},
        {offset:1,transform:'rotateX(-88deg)',opacity:0}
      ],{duration,easing:'linear'}));
      layers.push(animate(base,[
        {offset:0,transform:'rotateX(88deg)',opacity:0,easing:'linear'},
        {offset:.5,transform:'rotateX(88deg)',opacity:0,easing:'cubic-bezier(.2,.8,.2,1)'},
        {offset:1,transform:'rotateX(0deg)',opacity:1}
      ],{duration,easing:'linear'}));
    } else {
      cell.append(oldBottom);
      if(effect==='scroll'){
        layers.push(animate(oldBottom,[{transform:'translateY(0)'},{transform:'translateY(-105%)'}],{duration}));
        layers.push(animate(base,[{transform:'translateY(105%)'},{transform:'translateY(0)'}],{duration}));
      } else if(effect==='fade'){
        layers.push(animate(oldBottom,[{opacity:1},{opacity:0}],{duration}));
        layers.push(animate(base,[{opacity:0},{opacity:1}],{duration}));
      } else if(effect==='blur'){
        layers.push(animate(oldBottom,[{opacity:1,filter:'blur(0px)'},{opacity:0,filter:'blur(7px)'}],{duration}));
        layers.push(animate(base,[{opacity:0,filter:'blur(7px)'},{opacity:1,filter:'blur(0px)'}],{duration}));
      } else if(effect==='elastic'){
        layers.push(animate(base,[{opacity:.72,transform:'scale(.88)'},{opacity:1,transform:'scale(1)'}],{duration,easing:'cubic-bezier(.2,1.35,.35,1)'}));
      }
    }
    const clean=()=>{for(const animation of layers)if(animation&&animation.playState!=='idle')animation.cancel();oldTop.remove();oldBottom.remove();nextBottom.remove();};
    const active=layers.filter(Boolean);
    if(active.length)Promise.all(active.map(animation=>animation.finished.catch(()=>{}))).then(clean);
    else clean();
  }
  function renderDigits(host,value,{effect='fade',duration=.32,enabled=true}={}){
    if(!host)return;
    value=String(value??'');
    const previous=states.get(host);
    if(previous?.value===value)return;
    const motion=enabled&&allowed.has(effect)?effect:'none';
    const ms=clampDuration(duration),fragment=document.createDocumentFragment(),nodes=[];
    for(let index=0;index<value.length;index++){
      const character=value[index],oldCell=previous?.nodes[index],oldCharacter=previous?.value[index];
      if(character===oldCharacter&&oldCell){oldCell.querySelectorAll('.cn-clock-glyph-layer').forEach(layer=>layer.remove());fragment.append(oldCell);nodes.push(oldCell);continue;}
      const cell=document.createElement('span');cell.className=`cn-clock-digit${character===':'?' is-colon':''}`;cell.dataset.digit=character;
      const base=document.createElement('span');base.className='cn-clock-glyph-base';base.textContent=character;
      if(character===':')base.classList.add('desktop-clock-colon');
      cell.append(base);
      if(oldCharacter!==undefined&&motion!=='none')animateGlyph(cell,oldCharacter,character,motion,ms);
      fragment.append(cell);nodes.push(cell);
    }
    host.replaceChildren(fragment);states.set(host,{value,nodes});host.dataset.value=value;
    host.setAttribute('aria-label',value);
  }
  function animateCanvas(canvas,oldValue,newValue,{effect='fade',duration=.32,enabled=true}={}){
    if(!canvas||oldValue===undefined||oldValue===newValue||!enabled||effect==='none'||reduced()||document.hidden)return;
    const ms=clampDuration(duration),frames={
      scroll:[{opacity:.35,transform:'translateY(28px)'},{opacity:1,transform:'translateY(0)'}],
      flip:[{opacity:.2,transform:'perspective(560px) rotateX(68deg)'},{opacity:1,transform:'perspective(560px) rotateX(0)'}],
      fade:[{opacity:0},{opacity:1}],
      blur:[{opacity:.4,filter:'blur(7px)'},{opacity:1,filter:'blur(0)'}],
      elastic:[{opacity:.72,transform:'scale(.9)'},{opacity:1,transform:'scale(1)'}]
    }[effect];
    if(!frames)return;
    const animation=animate(canvas,frames,{duration:ms,easing:effect==='elastic'?'cubic-bezier(.2,1.25,.35,1)':'cubic-bezier(.2,.8,.2,1)'});
    if(animation)animation.onfinish=()=>animation.cancel();
  }
  window.ClassNoteClockMotion=Object.freeze({renderDigits,animateCanvas,allowedEffects:Object.freeze([...allowed])});
})();
