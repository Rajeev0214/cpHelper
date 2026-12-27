(function(root){
  const DEFAULT=34,MIN=15,MAX=75,KEY='panel-results-height:v1';
  const clamp=value=>Math.max(MIN,Math.min(MAX,Number.isFinite(value)?value:DEFAULT));
  function dragShare(start,deltaY,height){return clamp(start-(height>0?deltaY/height*100:0));}
  function initialize(doc,storage){
    const split=doc.getElementById('split-workspace'), handle=doc.getElementById('splitter'), results=doc.getElementById('results');
    let saved;try{saved=storage.getItem(KEY);}catch{}
    let share=clamp(saved==null?DEFAULT:Number(saved)),drag=null;
    function apply(value,persist=false){
      share=clamp(value);split.style.setProperty('--results-share',share+'%');handle.setAttribute('aria-valuenow',String(Math.round(share)));
      if(persist)try{storage.setItem(KEY,String(share));}catch{}
    }
    function sync(){handle.hidden=!results.open;}
    results.addEventListener('toggle',sync);sync();apply(share);
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==0||!results.open)return;
      const height=split.getBoundingClientRect().height;
      if(!height)return;
      drag={id:event.pointerId,y:event.clientY,share:results.getBoundingClientRect().height/height*100,height};
      handle.setPointerCapture(event.pointerId);handle.classList.add('dragging');event.preventDefault();
    });
    handle.addEventListener('pointermove',event=>{if(drag?.id===event.pointerId)apply(dragShare(drag.share,event.clientY-drag.y,drag.height));});
    function finish(event){if(drag?.id!==event.pointerId)return;drag=null;handle.classList.remove('dragging');apply(share,true);}
    for(const event of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(event,finish);
    handle.addEventListener('keydown',event=>{
      const step=event.key==='ArrowUp'?5:event.key==='ArrowDown'?-5:0;
      if(!step&&event.key!=='Home'&&event.key!=='End')return;
      event.preventDefault();apply(event.key==='Home'?MIN:event.key==='End'?MAX:share+step,true);
    });
  }
  if(typeof module!=='undefined')module.exports={clamp,dragShare,initialize};
  else initialize(document,localStorage);
})(globalThis);
