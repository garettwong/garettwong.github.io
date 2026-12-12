/* Continuous Wave HD. Treat the V21 video stream as read-only. The original
   English layer still owns its translations, counters, cursor and text. */
(() => {
  'use strict';
  const g=window, tools=g.DreamPatternTools, scenes=g.DreamSceneryTools;
  const assets=new Map(), jobs=new Map(), missing=new Set();
  const status={ready:false,frames:0,scenes:0,titles:0,maps:0,cards:0,current:[],errors:0};
  let rules=[],scenery=null,index={},space=null,cover=null,changed=0;
  const arenas=new Map(), loadJson=async path=>{
    const res=await fetch(path);
    if(!res.ok)throw Error(path);
    return res.json();
  };
  function attempt(key,fn) {
    try{return fn()}catch(e){
      if(!missing.has(key)){console.warn('HD layer unavailable',key,e);missing.add(key);status.errors++}
    }
  }
  function asset(key) {
    if(assets.has(key))return Promise.resolve(assets.get(key));
    if(jobs.has(key))return jobs.get(key);
    const job=new Promise((resolve)=>{
      const im=new Image();
      im.decoding='async';
      im.onload=()=>{assets.set(key,im);changed++;resolve(im)};
      im.onerror=()=>{missing.add(key);resolve(null)};
      im.src=index[key]?.url||key;
    });
    jobs.set(key,job);return job;
  }
  function canvas(w,h) {
    const c=document.createElement('canvas');c.width=w;c.height=h;return c;
  }
  const api=g.DreamHD={status,get space(){return space},inspect:()=>({...status,assets:assets.size,missing:[...missing]})};
  const keyTitle='/packs/remaster-v96/title-restored.webp';
  const opening='/packs/dbz2-hd-opening.webp';
  asset(opening);
  asset('/packs/dbz2-hd-title.webp').then(im=>cover=im);
  asset('/packs/dbz2-hd-space.webp').then(im=>space=im);
  asset('/packs/dbz2-hd-env.webp').then(im=>{
    if(!im)return;
    const mid=Math.floor(im.height*.498);
    for(const [name,y,h] of [['desert',0,mid-2],['namek',mid+3,im.height-mid-3]]){
      const c=canvas(im.width,h);c.getContext('2d').drawImage(im,0,y,im.width,h,0,0,im.width,h);arenas.set(name,c);
    }
    changed++;
  });
  asset('/packs/remaster-v96/temple-arena.webp').then(im=>{if(im)arenas.set('temple',im)});
  function arena(key) {
    return arenas.get((key||'').includes('temple')?'temple':(key||'').includes('namek')?'namek':'desert');
  }
  if(g.DreamHDMotion)g.DreamHDMotion.groupBackground=(ctx,backdrop)=>{
    const im=arena(backdrop?.arena);if(!im)return false;
    const shift=4*Math.sin((backdrop?.travel||0)*Math.PI/128);
    ctx.drawImage(im,-5+shift,29,266,112);return true;
  };
  api.ready=Promise.allSettled([
    g.DreamHDMap?.prepare(),
    loadJson('/packs/scenery.json').then(p=>{scenery=scenes.validate(p);changed++}),
    Promise.all([loadJson('/packs/dbz2.json'),loadJson('/packs/playback-assets.json')]).then(async([pack,cat])=>{
      index=cat.assets;
      rules=tools.validateSearch(pack).rules.filter(r=>!r.motion&&!r.cutin&&!r.heroCutin);
      changed++;
      const queue=[...new Set([keyTitle,'/packs/start-menu-dragon.webp','/packs/opening-story.png',...rules.filter(r=>r.openingRepair||r.storyPanel).map(r=>r.image),...rules.map(r=>r.image)])];
      g.DreamHDMotion?.prepare(pack,cat,assets);
      await Promise.all(Array.from({length:4},async()=>{while(queue.length)await asset(queue.shift())}));
      status.ready=true;
    })
  ]).then(results=>{for(const r of results)if(r.status==='rejected'){status.errors++;console.warn('HD preload',r.reason)}});
  const frame=canvas(512,480),fc=frame.getContext('2d'),dst=fc.createImageData(512,480),out=new Uint32Array(dst.data.buffer);
  // Scale2x preserves one-pixel symbols and diagonal edges between exact art matches.
  function base(ctx,p,w,h,sky) {
    const s=new Uint32Array(p.buffer,p.byteOffset,61440);
    let panel=false;
    for(let i=0;i<61440;i+=257)if(s[i]===0xfffe2775){panel=true;break}
    if(sky&&!panel)return;
    for(let y=0;y<240;y++){
      const row=y<<8,up=y===0?row:row-256,down=y===239?row:row+256;
      for(let x=0;x<256;x++){
        const i=row+x,j=(y<<10)+x+x;
        const c=s[i],t=s[up+x],b=s[down+x],l=x?s[i-1]:c,r=x<255?s[i+1]:c;
        if(t!==b&&l!==r) {
          out[j]=l===t?l:c;out[j+1]=t===r?r:c;
          out[j+512]=l===b?l:c;out[j+513]=b===r?r:c;
        } else out[j]=out[j+1]=out[j+512]=out[j+513]=c;
      }
    }
    if(panel){
      for(let j=0;j<out.length;j++)if(out[j]===0xfffe2775)out[j]=0;
      if(space)ctx.drawImage(space,0,0,w,h);
      else{ctx.fillStyle='#0e1932';ctx.fillRect(0,0,w,h)}
    }
    fc.putImageData(dst,0,0);ctx.imageSmoothingEnabled=false;ctx.drawImage(frame,0,0,w,h);ctx.imageSmoothingEnabled=true;
  }
  function title(ctx,w,h,logo,splash) {
    ctx.save();ctx.scale(w/256,h/240);
    ctx.fillStyle='#080d19';ctx.fillRect(0,0,256,240);
    ctx.drawImage(cover,0,0,256,240);
    const shade=ctx.createLinearGradient(0,0,0,240);
    for(const [t,c] of [[0,'#01050cfa'],[.19,'#060919b0'],[.32,'#05081500'],[.79,'#05081500'],[1,'#030514fa']])shade.addColorStop(t,c);
    ctx.fillStyle=shade;ctx.fillRect(0,0,256,240);
    ctx.save();ctx.globalCompositeOperation='screen';
    if(logo)ctx.drawImage(logo,80,54,664,261,51,4,154,49);
    ctx.restore();
    ctx.textAlign='center';ctx.textBaseline='middle';
    const label=splash?'CONTINUOUS WAVE   /   HD':'PRESS START';
    ctx.font='800 8px Arial,sans-serif';const tw=ctx.measureText(label).width+22;
    ctx.fillStyle='#101321ea';ctx.strokeStyle='#ffc66e';ctx.lineWidth=.65;
    ctx.beginPath();ctx.roundRect(128-tw/2,205,tw,16,8);ctx.fill();ctx.stroke();
    ctx.fillStyle='#ffe2a3';ctx.fillText(label,128,213.4);
    ctx.fillStyle='#f2eadc';ctx.font='600 5.7px Arial,sans-serif';ctx.fillText('© 1991',128,230);
    ctx.restore();status.titles++;
  }
  function menu(ctx,w,h,logo,dragon) {
    ctx.save();ctx.scale(w/256,h/240);
    // Preserve the actual switching options and both blinking cursors.
    ctx.beginPath();ctx.rect(0,0,256,240);ctx.rect(48,152,160,48);ctx.clip('evenodd');
    ctx.fillStyle='black';ctx.fillRect(0,0,256,240);
    if(space)ctx.drawImage(space,0,0,256,240);
    ctx.globalCompositeOperation='screen';
    if(logo)ctx.drawImage(logo,80,52,664,264,55,7,146,51);
    ctx.font='bold 7px Arial';ctx.fillStyle='#ffd780';ctx.textAlign='center';
    ctx.fillText("FRIEZA'S FURY!     /     CONTINUOUS WAVE HD",128,68);
    ctx.drawImage(dragon,24,80,208,160);ctx.restore();
  }
  const last=new Uint32Array(61440), layer=canvas(1,1), c=layer.getContext('2d',{alpha:false});
  let version=-1,lastScene='',lastAt=0,first=true;
  function paint(ctx,p,w,h) {
    status.frames++;
    const now=performance.now(),src=new Uint32Array(p.buffer,p.byteOffset,61440);
    let same=!first&&version===changed&&layer.width===w&&layer.height===h&&now-lastAt<150;
    if(same)for(let i=0;i<61440;i++)if(last[i]!==src[i]){same=false;break}
    if(same){ctx.drawImage(layer,0,0);return lastScene}
    first=false;version=changed;last.set(src);lastAt=now;
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    c.save();
    try{
      c.imageSmoothingEnabled=true;c.dreamBackdrop=null;
      const found=tools.findMatches(p,rules);
      // The dialogue advance arrow also animates a few pixels in the last
      // four rows of this panel. Match the entire stable area independently.
      if(p[0]===117&&p[1]===39&&p[2]===254&&tools.pixelHash(p,[80,32,96,60])===666153664&&
         !found.some(r=>r.image==='/packs/opening-story.png')){
        found.push({id:'opening-story-v21',image:'/packs/opening-story.png',region:[80,32,96,64]});
      }
      status.current=found.map(r=>r.id);
      const isTitle=found.some(r=>r.titleScene),isMenu=found.some(r=>r.menuScene);
      const intro=!isTitle&&status.frames<390&&p[0]===0&&tools.pixelHash(p,[0,0,256,240])===3255958269;
      const logo=assets.get(keyTitle),dragon=assets.get('/packs/start-menu-dragon.webp');
      lastScene='';
      if((isTitle||intro)&&cover){
        title(c,w,h,logo,intro);
        lastScene='title';
      } else {
        const bg=scenery&&scenes.match(p,scenery);
        c.drawImage(ctx.canvas,0,0);
        base(c,p,w,h,bg);
        if(isMenu&&dragon){menu(c,w,h,logo,dragon);lastScene='menu'}
        else {
          if(bg){
            const im=arena(bg.image);
            if(im&&!bg.reveal){
              const m={...bg,layers:null};
              scenes.backdrop(c,im,m,p,w,h,assets);
              scenes.draw(c,im,m,w,h);status.scenes++;
            }
          }
          const map=!bg&&attempt('map',()=>g.DreamHDMap?.draw(c,p,w,h));
          if(map)status.maps++;
          if(!map)attempt('motion',()=>g.DreamHDMotion?.draw(c,p,w,h));
          for(const rule of found){
            if(rule.image==='/packs/opening-story.png'&&assets.has(opening)){
              c.save();c.scale(w/256,h/240);
              c.fillStyle='#0a1326';c.fillRect(0,0,256,98);
              const im=assets.get(opening);
              c.drawImage(im,0,115,im.width,im.height-210,0,0,256,98);
              c.fillStyle='#f8bc6a';c.fillRect(0,97,256,1);
              c.restore(); continue;
            }
            if(rule.id==='kai-planet')g.DreamMapTools.drawKai(c,p,w,h);
            const im=assets.get(rule.image);
            if(!im){asset(rule.image);continue}
            if(rule.titleScene||rule.menuScene)continue;
            g.DreamDrawTools.sprite(c,im,rule,w,h,p);
          }
        }
      }
      ctx.drawImage(layer,0,0);
    }finally{c.restore()}
    return lastScene;
  }
  const proto=g.DBZSourceEnglish.EnglishText.prototype,write=proto.draw;
  proto.draw=function(ctx,pixels,w,h) {
    const mode=attempt('artwork',()=>paint(ctx,pixels,w,h));
    // The English subtitle is already typeset in the HD menu heading.
    const reader=mode==='menu'?{scan:p=>{
      const {cells,blocks}=this.scan(p);
      return {cells,blocks:blocks.filter(v=>v.kind!=='subtitle')};
    }}:this;
    const lines=mode==='title'?[]:write.call(reader,ctx,pixels,w,h);
    if(attempt('cards',()=>g.DreamHDCards?.draw(ctx,pixels,w,h)))status.cards++;
    return lines;
  };
  // Replace matched thumbnails in the large-roster renderer before it composes
  // counters. Its native portraits are local 32x32 canvases, one per enemy type.
  const battle=g.DreamLargeBattle, thumbs=new WeakMap();
  if(battle){
    const draw=battle.draw;
    battle.draw=function(ctx,p,w,h){
      if(!rules.length)return draw.call(this,ctx,p,w,h);
      const raw=ctx.drawImage;
      ctx.drawImage=function(im,...args){
        if(im instanceof HTMLCanvasElement&&im.width===32&&im.height===32){
          if(!thumbs.has(im))attempt('roster',()=>{
            const bytes=im.getContext('2d').getImageData(0,0,32,32).data;
            let hash=2166136261;
            for(const b of bytes)hash=Math.imul(hash^b,16777619);
            hash>>>=0;
            const match=rules.find(r=>r.pixelHash===hash&&r.region[2]===32&&r.region[3]===32);
            thumbs.set(im,match?.image);
          });
          const hd=assets.get(thumbs.get(im));
          if(hd){ctx.imageSmoothingEnabled=true;return raw.call(ctx,hd,...args)}
        }
        return raw.call(ctx,im,...args);
      };
      try{return draw.call(this,ctx,p,w,h)}finally{ctx.drawImage=raw}
    };
  }
})();
