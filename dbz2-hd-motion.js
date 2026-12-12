/* HD graphics pass for the existing V21 player. Read-only framebuffer input.
   All templates and poses come from this player's own artwork catalogue. */
(() => {
  'use strict';
  const g = window;
  const measurements = {frames:0, analysed:0, bodies:0, cutins:0, effects:0, streams:0, ink:0,
    groupArt:0, groupInk:0, groupEffects:0, loaded:0, failed:0, last:[]};
  const fxPath = id => '/packs/remaster-v96/' + id + '.webp';
  let rules, assets, catalogue, setup, previous, result, groupInstalled = false;
  // Keep the cartridge, title and touch controls ahead of optional artwork.
  // Only images inserted by this layer count against its LRU budget.
  const pending=new Set(), queue=[], retryAt=new Map(), resident=new Map(), families=new Map();
  const budget=10*1024*1024, openingParty=['gohan','krillin','yamcha','blue-enemy'];
  let residentBytes=0, resolveIdle, warmed=false, lastRoster='', rosterNext=0;
  const api = g.DreamHDMotion = {prepare, draw, warm, groupBackground:null, invalidate:null,
    ready:Promise.resolve(), inspect:() =>
    ({...measurements,last:[...measurements.last],pending:pending.size,queued:queue.length,
      resident:resident.size,residentBytes,budget,atlases:pages.filter(Boolean).length,
      rules:rules?.length || 0})};
  const json = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Unavailable motion catalogue');
    return response.json();
  };
  function prepare(pack, index, cache) {
    installGroup();
    return setup ||= Promise.all([pack || json('/packs/dbz2.json'),index || json('/packs/playback-assets.json')])
      .then(([manifest, images]) => {
        catalogue = images.assets;
        assets = cache || new Map();
        rules = manifest.rules.filter(r => (r.motion && r.id !== 'map-spacecraft-v97') || r.heroCutin || r.cutin);
        for (const key of new Set(rules.map(r=>r.image))) {
          const match=/(?:^|\/)(blue-enemy|green-enemy|brown|gold-enemy|pink|helmet|purple|gohan|goku|chiaotzu|yamcha|tien|krillin|piccolo|frieza|nail)-/.exec(key);
          if(!match)continue;
          if(!families.has(match[1]))families.set(match[1],[]);
          families.get(match[1]).push(key);
        }
        for(const list of families.values())list.sort((a,b)=>priority(a)-priority(b));
        return true;
      }).catch(() => false);
  }
  function priority(name){
    return /ready|guard|recoil|fire/.test(name)?0:/cutin/.test(name)?2:1;
  }
  function notify(){try{api.invalidate?.()}catch{}}
  function request(key,urgent=false){
    if(!catalogue || assets.has(key) || pending.has(key) || retryAt.get(key)>Date.now())return;
    const item=catalogue[key];
    if(!item||!/^\/packs\/playback\/[\da-f]+\.webp$/.test(item.url))return;
    const at=queue.indexOf(key);
    if(at>=0){if(urgent&&at)queue.unshift(queue.splice(at,1)[0]);return;}
    if(!resolveIdle)api.ready=new Promise(resolve=>{resolveIdle=resolve;});
    if(urgent)queue.unshift(key);else queue.push(key);
    pump();
  }
  function pump(){
    while(pending.size<2&&queue.length){
      const key=queue.shift();
      if(assets.has(key))continue;
      pending.add(key);load(key);
    }
    if(!queue.length&&!pending.size&&resolveIdle){resolveIdle();resolveIdle=null;}
  }
  async function load(key){
    const item=catalogue[key];
    try {
      const image=new Image();
      image.decoding='async';image.src=item.url;
      await image.decode();
      if(image.width!==item.width || image.height!==item.height)throw Error('Art size');
      if(assets.has(key))return;
      const bytes=image.width*image.height*4;
      while(residentBytes+bytes>budget&&resident.size){
        const [old,entry]=resident.entries().next().value;
        if(assets.get(old)===entry.image)assets.delete(old);
        resident.delete(old);residentBytes-=entry.bytes;
      }
      resident.set(key,{image,bytes});residentBytes+=bytes;
      assets.set(key,image);measurements.loaded++;notify();
    }catch{retryAt.set(key,Date.now()+6000);measurements.failed++;}
    finally{pending.delete(key);pump();}
  }
  function art(key) {
    const image=assets?.get(key);
    if(!image){request(key,true);return null;}
    const entry=resident.get(key);
    if(entry){resident.delete(key);resident.set(key,entry);}
    return image;
  }
  function warm(stage='map',enemies){
    if(!catalogue)return setup?.then(ok=>ok&&warm(stage,enemies));
    if(!warmed){
      warmed=true;
      for(const id of ['enemy-ready','enemy-guard','goku-guard'])request('/packs/motion/'+id+'.webp');
      const party=openingParty.flatMap(id=>families.get(id)||[]).sort((a,b)=>priority(a)-priority(b));
      for(const key of party)if(!priority(key))request(key);
      for(const id of ['blue-impact','orange-impact','orange-explosion','blue-beam','orange-beam'])request(fxPath(id));
      for(const key of party)if(priority(key))request(key);
      // The first encounter poses (type 19) are on the first group sheet.
      sheet(0);
    }
    if(stage==='battle')prepareRoster(enemies||g.DreamLargeBattle?.inspect?.()?.enemies);
    return api.ready;
  }
  function prepareRoster(enemies){
    if(!enemies?.length){lastRoster='';return;}
    const types=[...new Set(enemies.map(e=>e.type))],id=types.join(',');
    if(id===lastRoster)return;
    lastRoster=id;
    for(const type of types){
      for(let pose=1;pose<=3;pose++){
        const name=type+'-'+pose,stamp=stamps.get(name);
        if(stamp!==undefined)sheet(Math.floor(stamp/24));
        const model=poses[name];
        if(!model)continue;
        const key='/packs/motion/'+model+'.webp';
        request(key,true);
        const family=[...families.keys()].find(k=>model.startsWith(k+'-'));
        for(const related of families.get(family)||[])request(related);
      }
    }
  }
  // Menus and overworld graphics can contain exactly the same colours as
  // beams. Only scan the upper playfield after confirming empty combat space.
  const cold = new Set([0x155fd9,0x64b0ff,0xc0dfff]);
  const warmPalette = new Set([0xb53120,0xff8170,0xffccc5]);
  const energy = new Set([0xb53120,0xea9e22,0xf7d8a5,0xff8170,...cold,0x00404d,0x88d800,0xcfef96]);
  const color = (p,i) => (p[i]<<16) | (p[i+1]<<8) | p[i+2];
  function checkField(p) {
    let space=0, tint=0, blue=0, red=0, night=0;
    for (let y=34;y<128;y+=4) for (let i=y*1024+16;i<(y+1)*1024;i+=32) {
      const rgb=color(p,i);
      if (!rgb) space++;
      else if (energy.has(rgb)) tint++;
    }
    if (space<480) return;
    for (let y=2;y<32;y+=4) for (let i=y*1024+16;i<(y+1)*1024;i+=32) {
      const rgb=color(p,i);
      if (!rgb) night++;
      else if (cold.has(rgb)) blue++;
      else if (warmPalette.has(rgb)) red++;
    }
    const streak = blue>=200 ? cold : red>=200 ? warmPalette : null;
    if (!streak && night<175) return;
    return {streak, effects:tint>2 && (!!streak || tint>=14)};
  }
  function sameScene(p) {
    const words = new Uint32Array(p.buffer,p.byteOffset,256*208);
    let same = !!previous;
    if (same) for (let i=0;i<words.length;i++) if (previous[i]!==words[i]) {same=false;break;}
    if (!same) { previous ||= new Uint32Array(words.length); previous.set(words); }
    return same;
  }
  function analyse(p,field) {
    measurements.analysed++;
    const hits = g.DreamPatternTools.findMatches(p,rules);
    const effects = field.effects ? g.DreamEffectTools.match(p) : [];
    measurements.last = hits.map(m => m.id);
    return {hits, effects, streak:field.streak};
  }
  // Only recolour verified full-width speed strips. Keep their changing offsets
  // tied to the sampled cartridge frame, including pause and replay.
  function speedStrips(ctx,p,w,h,palette) {
    const ember = palette===warmPalette;
    for (const base of [0,128]) {
      let colored=0;
      for (let i=base*1024;i<(base+32)*1024;i+=4) {
        const rgb=color(p,i);
        if (rgb && !palette.has(rgb)) return false;
        if (rgb) colored++;
      }
      if (colored<6800) return false;
    }
    ctx.save();
    ctx.scale(w/256,h/240);
    for (const base of [0,128]) {
      ctx.save();
      ctx.translate(0,base ? 160 : 0);
      if (base) ctx.scale(1,-1);
      const gradient=ctx.createLinearGradient(0,0,0,32);
      gradient.addColorStop(0,ember?'#ffdd98':'#a2efff');
      gradient.addColorStop(.35,ember?'#f35d26':'#1688ea');
      gradient.addColorStop(.75,ember?'#761529':'#14265c');
      gradient.addColorStop(1,'#020309');
      ctx.fillStyle=gradient; ctx.fillRect(0,0,256,32);
      for (let y=0;y<32;y++) {
        const row=(base?159-y:y)*1024;
        let first=0;
        while (first<256 && color(p,row+first*4)===color(p,row)) first++;
        const x=(first+y*39)%280;
        const length=32+((19*y+first)%166);
        ctx.fillStyle=y%3 ? '#fff7d98c' : '#040b229c';
        const thick=.32+(y%4)*.12;
        ctx.fillRect(x,y,length,thick);
        if (x+length>280) ctx.fillRect(0,y,x+length-280,thick);
      }
      ctx.restore();
    }
    ctx.restore();
    measurements.streams++;
    return true;
  }
  function effectKey(e) {
    return fxPath(e.aura?'red-aura':e.tint+(e.w>e.h*2.3?'-beam':e.w<36?'-impact':'-explosion'));
  }
  // These three supplied beam images have unique flare and impact ends.
  // Extend only the luminous centre. Preserve the head's aspect and the
  // interrupted path wherever the native effect passes behind a fighter.
  function beam(ctx,e,w,h) {
    const image=art(effectKey(e)), sw=image.width, sh=Math.min(image.height,238),
      start=Math.floor(sw*.42), end=Math.floor(sw*.56), scale=e.h/sh,
      head=(sw-end)*scale, tail=start*scale;
    ctx.save();
    ctx.scale(w/256,h/240);
    ctx.beginPath();
    ctx.rect(e.x,e.y,e.w,e.h);
    ctx.clip();
    if (e.clipOnly || e.protectedBox) {
      ctx.beginPath();
      if (e.clipOnly) for (const [x,y,length] of e.runs) ctx.rect(x,y,length,1);
      else ctx.rect(e.x,e.y,e.w,e.h);
      if (e.protectedBox) ctx.rect(...e.protectedBox);
      ctx.clip(e.protectedBox?'evenodd':'nonzero');
    }
    ctx.fillStyle='#000';ctx.fillRect(e.x,e.y,e.w,e.h);
    if (ctx.dreamBackdrop) g.DreamSceneryTools.restore(ctx,256,240);
    let left=0,right=0;
    for (const [x,top,bottom] of e.outline) {
      if (x<e.x+e.w/3) left+=bottom-top;
      if (x>e.x+e.w*2/3) right+=bottom-top;
    }
    if (left>right*1.2) {ctx.translate(e.x+e.w,e.y);ctx.scale(-1,1);}
    else ctx.translate(e.x,e.y);
    ctx.globalCompositeOperation='screen';
    ctx.drawImage(image,0,0,start,sh,0,0,tail,e.h);
    ctx.drawImage(image,start,0,end-start,sh,tail-.15,0,e.w-tail-head+.3,e.h);
    ctx.drawImage(image,end,0,sw-end,sh,e.w-head,0,head,e.h);
    ctx.restore();
  }
  // In a confirmed arena only, look for isolated actors absent from the
  // illustrated atlas. Reject clipped or overlapping silhouettes. Preserve
  // the source colour indexes and close interior gaps left by transparent sky.
  const strips=new Map();
  function actorInk(p,hits,fx) {
    const ranges=[],occupied=new Uint8Array(256);
    for (const r of hits) if (r.motion) occupied.fill(1,r.region[0],r.region[0]+r.region[2]);
    for (const e of fx) occupied.fill(1,e.x,e.x+e.w);
    const words=new Uint32Array(p.buffer,p.byteOffset,32768), black=words[0];
    if ((black & 0xffffff)!==0) return ranges;
    let left=-1,right=-1,top=128,bottom=-1,count=0;
    for (let x=0;x<=259;x++) {
      if (x<256 && !occupied[x]) {
        for (let i=x;i<32768;i+=256) if (words[i]!==black) {
          if (left===-1) left=x;
          right=x; top=Math.min(top,i>>>8); bottom=Math.max(bottom,i>>>8); count++;
        }
      }
      if (left<0 || x-right<4) continue;
      const sw=right-left+3,sh=bottom-top+3;
      if (count>=48 && count<1650 && sw>=10 && sh>=10 && sw<=57 && sh<=58 &&
          top>=9 && bottom<127 && left>1 && right<254 && !occupied[left-1] && !occupied[right+1]) {
        const ox=left-1,oy=top-1;
        let hash=2166136261;
        for (let j=0;j<sh;j++) for (let i=0;i<sw;i++) hash=Math.imul(hash^words[(j+oy)*256+i+ox],16777619);
        const key=sw+'x'+sh+'-'+hash;
        if (!strips.has(key)) {
          const pixels=new Uint32Array(sw*sh);
          for (let j=0;j<sh;j++) for (let i=0;i<sw;i++) {
            const n=(j+oy)*256+i+ox, c=words[n];
            if (c!==black) pixels[j*sw+i]=c;
          }
          const image=scaledInk(pixels,sw,sh);
          if (strips.size>=36) strips.delete(strips.keys().next().value);
          strips.set(key,image);
        }
        ranges.push({x:ox,y:oy,w:sw,h:sh,image:strips.get(key)});
      }
      left=-1;right=-1;top=128;bottom=-1;count=0;
    }
    return ranges;
  }
  function drawInk(ctx,p,w,h) {
    const ranges=result.ink ||= actorInk(p,result.hits,result.effects);
    if (!ranges.length) return false;
    ctx.save();
    ctx.beginPath();
    for (const r of ranges) ctx.rect(r.x*w/256,r.y*h/240,r.w*w/256,r.h*h/240);
    ctx.clip();
    g.DreamSceneryTools.restore(ctx,w,h);
    for (const r of ranges) ctx.drawImage(r.image,r.x*w/256,r.y*h/240,r.w*w/256,r.h*h/240);
    ctx.restore(); measurements.ink+=ranges.length;
    return true;
  }
  function draw(ctx,p,w,h) {
    if (!rules || p?.length!==245760 || !g.DreamPatternTools) return false;
    measurements.frames++;
    const now=performance.now();
    if(g.DreamLargeBattle?.inspect && now>=rosterNext){
      rosterNext=now+350;
      const roster=g.DreamLargeBattle.inspect();
      if(roster?.enemies?.length)warm('battle',roster.enemies);
      else lastRoster='';
    }
    const field=checkField(p);
    if (!field) {measurements.last=[];return false;}
    if (!sameScene(p) || !result) result=analyse(p,field);
    const {hits,effects,streak}=result;
    if(!warmed && (hits.length||ctx.dreamBackdrop))warm('map');
    const arena = !streak && !!ctx.dreamBackdrop && !!g.DreamSceneryTools && !!g.document;
    if (!hits.length && !effects.length && !streak && !arena) return false;
    let painted=false;
    ctx.save(); ctx.imageSmoothingEnabled=true;
    try {
      if (arena) painted=drawInk(ctx,p,w,h);
      if (streak) painted=speedStrips(ctx,p,w,h,streak);
      const loaded=effects.filter(e=>art(effectKey(e)));
      const auras=loaded.filter(e=>e.aura);
      if (auras.length) g.DreamEffectTools.draw(ctx,auras,w,h,assets);
      for (const r of hits) {
        const img=art(r.image);
        if (!img) continue;
        g.DreamDrawTools.sprite(ctx,img,r,w,h,p);
        if (r.motion) measurements.bodies++; else measurements.cutins++;
        painted=true;
      }
      for (const e of loaded) if (!e.aura) {
        if (e.w>e.h*2.3) beam(ctx,e,w,h);
        else g.DreamEffectTools.draw(ctx,[e],w,h,assets);
      }
      measurements.effects+=loaded.length;
      return painted || !!loaded.length;
    } finally {ctx.restore();}
  }

  // V21 has a separate group canvas. The keys below were matched directly
  // to its verified transparent crops using the project's exact pose hashes.
  const poses = {
    '12-1':'brown-soldier-back','12-2':'brown-soldier-ready',
    '13-1':'green-enemy-diagonal','13-2':'green-enemy-look-up',
    '14-1':'helmet-soldier-guard','17-1':'pink-soldier-recoil',
    '19-1':'blue-enemy-look-up-corrected','19-2':'blue-enemy-ready-corrected',
    '33-1':'frieza-ready','33-2':'frieza-guard','35-1':'frieza-third-guard',
    '36-1':'frieza-final-guard','41-2':'frieza-second-ready','41-3':'frieza-second-guard'
  };
  const inkCache=new WeakMap();
  // Preserve the native pose and palette when no verified illustration
  // matches. Interpolate hard diagonal edges before compositing the outline.
  function enlarge(data,w,h) {
    const out=new Uint32Array(w*h*4), stride=2*w;
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const i=y*w+x,j=y*2*stride+2*x,m=data[i],
        t=y?data[i-w]:m, b=y+1<h?data[i+w]:m,
        l=x?data[i-1]:m, r=x+1<w?data[i+1]:m, edge=t!==b && l!==r;
      out[j]=edge && l===t ? l : m;
      out[j+1]=edge && t===r ? r : m;
      out[j+stride]=edge && l===b ? l : m;
      out[j+stride+1]=edge && r===b ? r : m;
    }
    return out;
  }
  function ink(sprite) {
    if (inkCache.has(sprite)) return inkCache.get(sprite);
    const w=sprite.width,h=sprite.height;
    if (w<1 || w>64 || h<1 || h>64) return sprite;
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(sprite,0,0);
    const words=new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer);
    const image=scaledInk(words,w,h);
    inkCache.set(sprite,image);
    return image;
  }
  function scaledInk(words,w,h) {
    const canvas=document.createElement('canvas');canvas.width=w*4;canvas.height=h*4;
    const ctx=canvas.getContext('2d');
    // The original sprites keyed black to transparent for a black sky.
    // Restore the ink contour and enclosed shadows against brighter arenas.
    const ink=new Uint32Array(words);
    for (let i=0;i<words.length;i++) if (!words[i] &&
      ((i%w && words[i-1]) || (i%w!==w-1 && words[i+1]) || words[i-w] || words[i+w])) ink[i]=0xff201109;
    const exterior=new Uint8Array(ink.length), stack=[];
    function visit(i) {if (!ink[i] && !exterior[i]) {exterior[i]=1;stack.push(i);}}
    for (let x=0;x<w;x++) {visit(x);visit((h-1)*w+x);}
    for (let y=0;y<h;y++) {visit(y*w);visit(y*w+w-1);}
    while (stack.length) {
      const i=stack.pop();
      if (i%w) visit(i-1);
      if (i%w!==w-1) visit(i+1);
      if (i>=w) visit(i-w);
      if (i+w<ink.length) visit(i+w);
    }
    for (let i=0;i<words.length;i++) if (!exterior[i] && !ink[i]) ink[i]=0xff201109;
    const scaled=enlarge(enlarge(ink,w,h),w*2,h*2);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(scaled.buffer),4*w,4*h),0,0);
    return canvas;
  }
  // Atlas order follows the player's verified V21 contact sheet, including
  // the gap for type 34. Bounds include two pixels of antialiased edging.
  const bounds=[[54,48,179,190],[309,51,189,181],[562,50,157,189],[815,50,160,184],[1061,50,180,185],[1321,46,167,194],[67,292,160,188],[314,290,166,197],[545,290,181,191],[841,301,139,163],[1049,292,185,196],[1339,301,146,166],[48,549,162,188],[303,546,185,199],[583,561,130,146],[834,542,141,209],[1082,551,155,195],[1328,555,155,155],[73,796,139,198],[319,808,147,161],[541,808,205,187],[816,806,162,171],[1078,814,142,174],[1308,807,204,190],[47,57,162,180],[310,63,144,157],[530,62,215,175],[823,64,151,173],[1088,68,133,145],[1333,69,161,156],[50,319,160,156],[300,308,166,188],[545,317,176,170],[817,318,149,160],[1068,312,169,182],[1332,322,151,150],[69,567,122,167],[286,561,186,176],[554,566,169,167],[812,574,168,147],[1065,564,184,176],[1333,577,150,139],[47,827,167,157],[296,812,188,181],[552,815,182,171],[813,826,154,143],[1053,806,190,189],[1331,821,146,161],[24,28,204,208],[278,36,206,183],[565,35,186,200],[807,35,169,202],[1052,34,210,205],[1318,28,180,210],[24,284,203,196],[289,298,188,173],[556,296,169,180],[794,290,185,188],[1064,292,190,186],[1326,296,171,188],[23,534,192,216],[285,550,204,187],[546,531,195,213],[808,542,167,205],[1057,540,196,208],[1304,542,210,196],[31,794,201,210],[288,807,189,181],[519,785,238,214],[794,802,192,172],[1052,802,216,200]];
  const stamps=new Map(),pages=[];
  [1,1,3,3,2,3,2,1,2,2,3,3,3,2,3,3,3,3,3,3,3,3,2,3,0,1,1,1,1,1,3,3].forEach((count,i)=>{
    for(let j=1;j<=count;j++)stamps.set((10+i)+'-'+j,stamps.size);
  });
  // Never decode all three 6 MiB group sheets during emulator boot.
  // At most one is in flight, and the renderer keeps the original resolution.
  const sheets=[],retrySheet=[];
  let sheetTail=Promise.resolve();
  function sheet(i){
    if(i<0||i>2||!Number.isInteger(i)||typeof Image==='undefined')return Promise.resolve(false);
    if(retrySheet[i]>Date.now())return Promise.resolve(false);
    return sheets[i] ||= sheetTail=sheetTail.then(async()=>{
      try{
        const image=new Image();image.decoding='async';
        image.src='/packs/dbz2-hd-a'+(i+1)+'.webp';await image.decode();
        if(image.width!==1536||image.height!==1024)throw Error('Sheet size');
        pages[i]=image;notify();return true;
      }catch{
        sheets[i]=null;retrySheet[i]=Date.now()+6000;measurements.failed++;return false;
      }
    });
  }
  Object.defineProperty(api,'rosterReady',{get:()=>Promise.all([0,1,2].map(sheet))});
  function groupSprite(ctx,source,args) {
    const file=source?.src?.split('/').pop();
    if (!file || args.length!==4) return false;
    const [x,y,w,h]=args;
    const m=/^type-(\d+)-native-pose-(\d+)\.png$/.exec(file);
    const native=/^body-type-(\d+)\.png$/.exec(file);
    const effect={'wave.png':'blue-impact','impact1.png':'orange-impact','impact2.png':'orange-explosion'}[file];
    if (!m && !native && !effect) return false;
    if(m||native){
      const id=m?m[1]+'-'+m[2]:native[1]+'-1',ix=stamps.get(id),page=pages[Math.floor(ix/24)];
      if(page&&bounds[ix]){
        const [sx,sy,sw,sh]=bounds[ix],factor=Math.min(w/sw,h/sh),dw=sw*factor,dh=sh*factor;
        ctx.save();ctx.imageSmoothingEnabled=true;
        ctx.drawImage(page,sx,sy,sw,sh,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
        ctx.restore();measurements.groupArt++;return true;
      }
      if(ix!==undefined)sheet(Math.floor(ix/24));
    }
    const key=m ? poses[m[1]+'-'+m[2]] : native && native[1] !=='41' ? poses[native[1]+'-1'] : null;
    const image=effect ? art(fxPath(effect)) : key && art('/packs/motion/'+key+'.webp');
    if (effect && !image) return false;
    const sprite=image || ink(source);
    const scale=Math.min(w/sprite.width,h/sprite.height),dw=sprite.width*scale,dh=sprite.height*scale;
    ctx.save(); ctx.imageSmoothingEnabled=true;
    if (effect) {ctx.globalCompositeOperation='screen';measurements.groupEffects++;}
    else if (image) measurements.groupArt++;
    else {
      measurements.groupInk++;
      ctx.shadowColor='#05091f';ctx.shadowBlur=3;ctx.shadowOffsetY=1;
    }
    ctx.drawImage(sprite,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
    ctx.restore();
    return true;
  }
  function installGroup() {
    const visual=g.DreamGroupBlastVisual;
    if (groupInstalled || !visual?.draw) return;
    groupInstalled=true;
    const original=visual.draw;
    visual.draw=function(ctx,w,h,scene) {
      warm('battle',scene?.enemies);
      // Limit interception to the dedicated visual pass. No prototype patches,
      // state writes, timing changes or replacement of the native result HUD.
      let background=false;
      const view=new Proxy(ctx,{
        get(target,prop) {
          if (prop==='drawImage') return (source,...args)=>{
            try {if (groupSprite(target,source,args)) return;} catch {}
            target.drawImage(source,...args);
          };
          if (prop==='clip') return (...args)=>{
            if (background || !api.groupBackground) return target.clip(...args);
            background=true;
            target.save();
            try {
              // Terrain extends two pixels below the actors' safe clipping box.
              const outline=new Path2D();
              outline.rect(0,30,256,110);
              target.clip(outline);
              target.imageSmoothingEnabled=true;
              api.groupBackground(target,visual.inspect().lastDraw?.backdrop,scene);
            } catch {} finally {target.restore();}
            target.clip(...args);
          };
          const value=target[prop];
          return typeof value==='function'?value.bind(target):value;
        },
        set(target,prop,value) {target[prop]=value;return true;}
      });
      return original.call(this,view,w,h,scene);
    };
  }
  installGroup();
})();
