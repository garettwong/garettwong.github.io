/* Continuous Wave HD. Treat the V21 video stream as read-only. The original
   English layer still owns its translations, counters, cursor and text. */
(() => {
  'use strict';
  const g=window, tools=g.DreamPatternTools, scenes=g.DreamSceneryTools;
  const assets=new Map(), jobs=new Map(), missing=new Set();
  const status={live:false,ready:false,frames:0,scenes:0,titles:0,maps:0,cards:0,current:[],errors:0};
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
      im.onload=()=>{
        if(key===titleKey)cover=im;if(key===spaceKey)space=im;
        assets.set(key,im);jobs.delete(key);missing.delete(key);changed++;resolve(im)
      };
      im.onerror=()=>{
        if(!im.dataset.retried){im.dataset.retried='1';setTimeout(()=>{im.src=(index[key]?.url||key)+'?hdRetry=1'},600);return}
        missing.add(key);resolve(null);setTimeout(()=>jobs.delete(key),5000)
      };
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
  const dragonKey='/packs/start-menu-dragon.webp';
  // A small independent boot set keeps the menu and title usable when the
  // much larger optional character catalogue is still in transit.
  index[keyTitle]={url:'/packs/playback/7e1929aeb30f27ffa2bb.webp'};
  index[dragonKey]={url:'/packs/playback/110a69f3530f0b0e0155.webp'};
  const titleKey='/packs/dbz2-hd-title.webp',spaceKey='/packs/dbz2-hd-space.webp';
  const initial=[titleKey,keyTitle,dragonKey,spaceKey,opening];
  api.launchAssets=Promise.all(initial.map(key=>asset(key)));
  let warmed=false;
  function warmWorld(){
    if(warmed)return;
    warmed=true;
    asset('/packs/dbz2-hd-env.webp').then(im=>{
      if(!im)return;
      const mid=Math.floor(im.height*.498);
      for(const [name,y,h] of [['desert',0,mid-2],['namek',mid+3,im.height-mid-3]]){
        const c=canvas(im.width,h);c.getContext('2d').drawImage(im,0,y,im.width,h,0,0,im.width,h);arenas.set(name,c);
      }
      changed++;
    });
    asset('/packs/remaster-v96/temple-arena.webp').then(im=>{if(im)arenas.set('temple',im)});
    api.ready.then(()=>{
      const queue=[...new Set(rules.filter(r=>/story|gohan|krillin|yamcha|blue-enemy/.test(r.id)&&r.image!=='/packs/opening-story.png').map(r=>r.image))];
      const pump=async()=>{while(queue.length)await asset(queue.shift())};
      pump();pump();
    });
  }
  function arena(key) {
    return arenas.get((key||'').includes('temple')?'temple':(key||'').includes('namek')?'namek':'desert');
  }
  if(g.DreamHDMotion)g.DreamHDMotion.invalidate=()=>changed++;
  if(g.DreamHDMotion)g.DreamHDMotion.groupBackground=(ctx,backdrop)=>{
    const im=arena(backdrop?.arena);if(!im)return false;
    const shift=4*Math.sin((backdrop?.travel||0)*Math.PI/128);
    ctx.drawImage(im,-5+shift,29,266,112);return true;
  };
  async function retryJson(path){
    for(let i=0;i<3;i++)try{return await loadJson(path)}
    catch(e){if(i===2)throw e;await new Promise(r=>setTimeout(r,350*3**i))}
  }
  let loadingPack=false;
  async function loadPack(){
    if(loadingPack||status.ready)return;
    loadingPack=true;
    try{
      const [pack,cat]=await Promise.all([retryJson('/packs/dbz2.json'),retryJson('/packs/playback-assets.json')]);
      index=cat.assets;
      rules=tools.validateSearch(pack).rules.filter(r=>!r.motion&&!r.cutin&&!r.heroCutin);
      await g.DreamHDMotion?.prepare(pack,cat,assets);
      status.ready=true;changed++;
    }finally{loadingPack=false}
  }
  const loadScenery=async()=>{
    if(scenery)return;
    scenery=scenes.validate(await retryJson('/packs/scenery.json'));changed++;
  };
  api.ready=Promise.allSettled([api.launchAssets,g.DreamHDMap?.prepare(),loadScenery(),loadPack()])
    .then(results=>{for(const r of results)if(r.status==='rejected'){status.errors++;console.warn('HD preload',r.reason)}});
  const retryMissing=()=>{
    loadPack().catch(()=>{});loadScenery().catch(()=>{});
    for(const key of initial)if(!assets.has(key))asset(key);
  };
  addEventListener('online',retryMissing);
  setTimeout(retryMissing,9000);
  const frame=canvas(512,480),fc=frame.getContext('2d'),dst=fc.createImageData(512,480),out=new Uint32Array(dst.data.buffer);
  // Scale2x preserves one-pixel symbols and diagonal edges between exact art matches.
  function base(ctx,p,w,h,sky) {
    const s=new Uint32Array(p.buffer,p.byteOffset,61440);
    let panel=false;
    for(let i=0;i<61440;i+=257)if(s[i]===0xfffe2775){panel=true;break}
    if(sky&&!panel){
      const raw=g.dreamArtwork;
      if(raw?.ctx&&raw.scratch){
        raw.ctx.putImageData(new ImageData(p,256,240),0,0);
        ctx.imageSmoothingEnabled=false;ctx.drawImage(raw.scratch,0,0,w,h);ctx.imageSmoothingEnabled=true;
        return;
      }
    }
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
  // Coordinates and star counts tracked from the source frames. Use only
  // complete frame matches so an unrelated dark scene can never be covered.
  const orbitFrames=[[1834443300,[1,128,112]],
    [2755591306,[1,128,112]],
    [1423512351,[1,128,112]],
    [471199995,[1,128,112]],
    [2150628286,[1,128,112,2,128,80]],
    [2178072372,[1,128,112,2,128,80]],
    [2526205653,[1,128,112,2,128,80]],
    [343080409,[1,128,112,2,128,80]],
    [3741226168,[1,128,112,2,128,80,3,96,96]],
    [345859586,[1,128,112,2,128,80,3,96,96]],
    [1558662015,[1,128,112,2,128,80,3,96,96]],
    [2333996695,[1,128,112,2,128,80,3,96,96]],
    [948805911,[1,128,112,2,128,80,3,96,96,4,96,128]],
    [289520127,[1,128,112,2,128,80,3,96,96,4,96,128]],
    [1580959259,[1,128,112,2,128,80,3,96,96,4,96,128]],
    [3968971259,[1,128,112,2,128,80,3,96,96,4,96,128]],
    [3844027963,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144]],
    [3406895011,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144]],
    [1077048087,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144]],
    [2571612111,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144]],
    [54791042,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128]],
    [2364046040,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128]],
    [1887952781,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128]],
    [3229613713,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128]],
    [2473165464,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128,7,160,96]],
    [1981836758,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128,7,160,96]],
    [402717027,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128,7,160,96]],
    [861894531,[1,128,112,2,128,80,3,96,96,4,96,128,5,128,144,6,160,128,7,160,96]],
    [2915432547,[2,128,79,3,95,95,7,160,95,1,128,112,4,95,128,6,160,128,5,128,145]],
    [200299443,[2,128,78,3,94,95,7,161,95,1,128,112,4,94,128,6,161,128,5,128,146]],
    [1362388675,[2,128,77,3,93,94,7,162,94,1,128,112,4,93,129,6,162,129,5,128,147]],
    [361219987,[2,128,76,3,92,94,7,163,94,1,128,112,4,92,129,6,163,129,5,128,148]],
    [653489059,[2,128,75,3,91,93,7,164,93,1,128,112,4,91,130,6,164,130,5,128,149]],
    [1563205747,[2,128,74,3,90,93,7,165,93,1,128,112,4,90,130,6,165,130,5,128,150]],
    [373973251,[2,128,73,3,89,92,7,166,92,1,128,112,4,89,131,6,166,131,5,128,151]],
    [3241226067,[2,128,72,3,88,92,7,167,92,1,128,112,4,88,131,6,167,131,5,128,152]],
    [2711196643,[2,128,71,3,87,91,7,168,91,1,128,112,4,87,132,6,168,132,5,128,153]],
    [2105906147,[2,128,70,3,87,91,7,168,91,1,128,112,4,87,132,6,168,132,5,128,154]],
    [1464985139,[2,128,69,3,86,91,7,169,91,1,128,112,4,86,132,6,169,132,5,128,155]],
    [1778736195,[2,128,68,3,85,90,7,170,90,1,128,112,4,85,133,6,170,133,5,128,156]],
    [2830703123,[2,128,67,3,84,90,7,171,90,1,128,112,4,84,133,6,171,133,5,128,157]],
    [2982352163,[2,128,66,3,83,89,7,172,89,1,128,112,4,83,134,6,172,134,5,128,158]],
    [4038809331,[2,128,65,3,82,89,7,173,89,1,128,112,4,82,134,6,173,134,5,128,159]],
    [1523302787,[2,128,64,3,81,88,7,174,88,1,128,112,4,81,135,6,174,135,5,128,160]],
    [4254874835,[2,128,63,3,80,88,7,175,88,1,128,112,4,80,135,6,175,135,5,128,161]],
    [349114723,[2,128,62,3,79,87,7,176,87,1,128,112,4,79,136,6,176,136,5,128,162]],
    [2096828771,[2,128,61,3,79,87,7,176,87,1,128,112,4,79,136,6,176,136,5,128,163]],
    [837967539,[2,128,60,3,78,86,7,177,86,1,128,112,4,78,137,6,177,137,5,128,164]],
    [138912195,[2,128,59,3,77,86,7,178,86,1,128,112,4,77,137,6,178,137,5,128,165]],
    [1653427859,[2,128,58,3,76,86,7,179,86,1,128,112,4,76,137,6,179,137,5,128,166]],
    [1953800867,[2,128,57,3,75,85,7,180,85,1,128,112,4,75,138,6,180,138,5,128,167]],
    [1982641523,[2,128,56,3,74,85,7,181,85,1,128,112,4,74,138,6,181,138,5,128,168]],
    [4194007555,[2,128,55,3,73,84,7,182,84,1,128,112,4,73,139,6,182,139,5,128,169]],
    [3755182675,[2,128,54,3,72,84,7,183,84,1,128,112,4,72,139,6,183,139,5,128,170]],
    [4170049763,[2,128,53,3,71,83,7,184,83,1,128,112,4,71,140,6,184,140,5,128,171]],
    [343533795,[2,128,52,3,71,83,7,184,83,1,128,112,4,71,140,6,184,140,5,128,172]],
    [4269096243,[2,128,51,3,70,82,7,185,82,1,128,112,4,70,141,6,185,141,5,128,173]],
    [2373807427,[2,128,50,3,69,82,7,186,82,1,128,112,4,69,141,6,186,141,5,128,174]],
    [2964222227,[2,128,49,3,68,81,7,187,81,1,128,112,4,68,142,6,187,142,5,128,175]],
    [184064035,[2,128,48,3,67,81,7,188,81,1,128,112,4,67,142,6,188,142,5,128,176]],
    [1938623987,[2,128,47,3,66,81,7,189,81,1,128,112,4,66,142,6,189,142,5,128,177]],
    [1960216707,[2,128,46,3,65,80,7,190,80,1,128,112,4,65,143,6,190,143,5,128,178]],
    [3294888915,[2,128,45,3,64,80,7,191,80,1,128,112,4,64,143,6,191,143,5,128,179]],
    [3000784995,[2,128,44,3,63,79,7,192,79,1,128,112,4,63,144,6,192,144,5,128,180]],
    [1527273571,[2,128,43,3,63,79,7,192,79,1,128,112,4,63,144,6,192,144,5,128,181]],
    [680907699,[2,128,42,3,62,78,7,193,78,1,128,112,4,62,145,6,193,145,5,128,182]],
    [103319235,[2,128,41,3,61,78,7,194,78,1,128,112,4,61,145,6,194,145,5,128,183]],
    [919078803,[2,128,40,3,60,77,7,195,77,1,128,112,4,60,146,6,195,146,5,128,184]],
    [2626704291,[2,128,39,3,59,77,7,196,77,1,128,112,4,59,146,6,196,146,5,128,185]],
    [3183845491,[2,128,38,3,58,76,7,197,76,1,128,112,4,58,147,6,197,147,5,128,186]],
    [877461763,[2,128,37,3,57,76,7,198,76,1,128,112,4,57,147,6,198,147,5,128,187]],
    [2764894035,[2,128,36,3,56,76,7,199,76,1,128,112,4,56,147,6,199,147,5,128,188]],
    [3068851171,[2,128,35,3,55,75,7,200,75,1,128,112,4,55,148,6,200,148,5,128,189]],
    [316077027,[2,128,34,3,55,75,7,200,75,1,128,112,4,55,148,6,200,148,5,128,190]],
    [2983749171,[2,128,33,3,54,74,7,201,74,1,128,112,4,54,149,6,201,149,5,128,191]],
    [32275523,[2,128,32,3,53,74,7,202,74,1,128,112,4,53,149,6,202,149,5,128,192]],
    [572319267,[2,122,32,7,200,69,3,51,78,1,128,112,6,203,145,4,54,153,5,134,192]],
    [211811019,[2,116,32,7,198,65,3,50,83,1,128,112,6,204,140,4,56,157,5,139,191]],
    [1959898931,[2,111,33,7,196,62,3,49,89,1,128,112,6,205,136,4,58,160,5,144,190]],
    [3465476971,[2,106,34,7,193,58,3,49,94,1,128,112,6,205,131,4,61,164,5,149,189]],
    [2078446547,[2,101,35,7,190,55,3,49,100,1,128,112,6,205,125,4,64,166,5,154,188]],
    [3999347051,[2,97,37,7,187,53,3,49,106,1,128,112,6,205,119,4,67,169,5,158,186]],
    [1508078259,[2,93,39,7,183,51,3,50,112,1,128,112,6,204,114,4,71,171,5,162,184]],
    [1172665699,[2,90,42,7,179,49,6,203,109,1,128,112,3,51,117,4,75,173,5,165,181]],
    [927751859,[2,87,45,7,175,48,6,202,104,1,128,112,3,53,121,4,80,174,5,168,178]],
    [3064234051,[2,84,48,7,170,47,6,200,100,1,128,112,3,54,125,4,84,175,5,171,175]],
    [2196667563,[7,164,46,2,82,52,6,197,96,1,128,112,3,57,129,5,173,171,4,90,175]],
    [923794091,[7,159,46,2,80,56,6,195,92,1,128,112,3,59,133,5,175,167,4,95,176]],
    [2524658907,[7,153,46,2,79,61,6,192,89,1,128,112,3,62,136,5,176,162,4,101,175]],
    [1193511171,[7,147,46,2,78,66,6,188,86,1,128,112,3,66,139,5,177,157,4,107,175]],
    [2427707443,[7,142,47,2,77,71,6,185,84,1,128,112,3,69,141,5,178,152,4,112,174]],
    [3617788059,[7,137,49,2,77,77,6,181,82,1,128,112,3,74,143,5,179,147,4,117,173]],
    [2469886867,[7,133,50,6,176,80,2,77,83,1,128,112,5,179,141,3,78,145,4,122,171]],
    [3479372843,[7,128,52,6,171,79,2,77,88,1,128,112,5,178,135,3,83,146,4,126,169]],
    [8387995,[7,125,55,6,166,78,2,78,93,1,128,112,5,177,130,3,88,147,4,129,166]],
    [3244338411,[7,121,57,6,160,77,2,79,98,1,128,112,5,176,125,3,94,147,4,133,164]],
    [3263323195,[7,118,60,6,154,77,2,80,103,1,128,112,5,175,120,3,100,147,4,136,160]],
    [4246362891,[7,116,64,6,149,77,2,82,107,1,128,112,5,173,116,3,105,147,4,138,157]],
    [266850435,[7,113,68,6,143,78,2,84,111,1,128,112,5,171,112,3,111,147,4,141,153]],
    [2426822771,[7,112,72,6,139,79,5,168,109,1,128,112,2,87,114,3,116,146,4,143,149]],
    [3806190891,[7,110,77,6,134,80,5,165,106,1,128,112,2,90,117,3,120,144,4,144,144]],
    [3585898859,[7,109,82,6,130,82,5,162,103,1,128,112,2,93,120,4,145,139,3,124,142]],
    [1158652563,[6,126,84,7,108,87,5,158,101,1,128,112,2,97,122,4,146,133,3,128,140]],
    [2683981675,[6,123,86,7,108,93,5,154,99,1,128,112,2,101,124,4,146,128,3,131,138]],
    [1542834347,[6,120,89,5,149,98,7,108,99,1,128,112,4,146,122,2,106,125,3,134,135]],
    [3166764219,[6,117,92,5,144,97,7,108,105,1,128,112,4,146,117,2,111,126,3,137,132]],
    [2758965379,[6,115,96,5,139,96,7,109,110,1,128,112,4,145,112,2,116,127,3,139,128]],
    [3124921323,[5,134,96,6,113,100,4,144,108,1,128,112,7,110,115,3,141,124,2,122,128]],
    [3573437547,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [3748479060,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [401828250,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [3716236375,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [1870085598,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [1112060035,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [506070659,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [231499907,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [2705154691,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [3748327555,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [2555397763,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [803121283,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [953918083,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [3574411395,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [3002500739,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [2827249992,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [712102721,[5,128,96,6,112,104,4,143,104,1,128,112,7,112,120,3,143,120,2,128,128]],
    [1686955749,[5,117,85,4,136,89,6,97,97,1,112,112,7,97,127,3,136,135,2,117,139]],
    [2028920763,[5,106,74,4,129,74,6,82,90,1,96,112,7,82,134,2,106,150,3,129,150]],
    [3018570851,[4,122,59,5,95,63,6,67,83,1,80,112,7,67,141,2,95,161,3,122,165]],
    [2044801515,[4,115,44,5,84,52,6,52,76,1,64,112,7,52,148,2,84,172,3,115,180]],
    [2028180907,[4,108,29,5,73,41,6,37,69,1,48,112,7,37,155,2,73,183,3,108,195]],
    [1568624587,[4,101,14,5,62,30,6,22,62,1,32,112,7,22,162,2,62,194,3,101,210]],
    [115716971,[4,94,15,5,51,19,1,16,112,2,51,205,3,94,225]],
    [4090851233,[2,40,216]],
    [2182907703,[5,29,13,2,29,227]],
    [1415209435,[]],
    [844475517,[]],
    [607847805,[]],
    [3524858493,[]],
    [1693547901,[]],
    [3153947773,[]],
    [837076349,[]],
    [3258970458,[]],
    [2152250596,[]],
    [1749329037,[]],
    [1253653596,[]]];
  const revealFrames=new Set([1400362700,2292650131,1691141187,4124770922,88699086,2434602854,2952552270,3848524774,3907249634,34696746,1157875114,3449531106,2134069546,570042346,629654702,1900226106,386434618,735330710,1358109334,1336907414,1927031866,1961493050,3679736086,2172398614,4038649402,436308518,2884930086,2380761638,3218770470,1103989286,331385382,900958758,2812709414,1771670054,2072807974,4241771950,3475188890,475064382,4182850878,4166380826,1960353050,1110430782,57512510,151224894,1733368986,3867043250,3362234730,2063034442,548471498,2567548066,2899731274,1935679778,1642082722,2196322890,1016302994,2197383086,4142976198,3378130758,1032823902,2892359846,1450710238,1669935398,835850846,480987814,1917595358,495352870,3029928286,2926832550,1585811958,187392630,873434854,83671260,3979378700,3344714858,1487241558,1934564670,2459400079,3728478661,886795303,1871057867,2700099889,739091175,749998663,229082551,651908247,2218244973,3137996749,979198573,1969448445,1677148925,3091376685,2997591095,4175812988,2902883115,97206116,1924927007,761409920,1081693603,769954339,1853739891,542436083,4263064211,533145072]);
  const orbitIndex=new Map(orbitFrames.map(([hash],i)=>[hash,i]));
  const globes=[];
  function radiantOrb(count){
    if(globes[count])return globes[count];
    const tile=canvas(256,256),q=tile.getContext('2d');
    q.translate(128,128);
    const disc=(r,fill,x=0,y=0)=>{q.beginPath();q.arc(x,y,r,0,Math.PI*2);q.fillStyle=fill;q.fill()};
    const ramp=(x,y,r,stops)=>{
      const t=q.createRadialGradient(x,y,0,0,0,r);
      for(const [pos,col] of stops)t.addColorStop(pos,col);
      return t;
    };
    disc(128,ramp(0,0,128,[[0,'#ffeebc'],[.38,'#ffb322db'],[.61,'#fd66123e'],[1,'#ff551100']]));
    disc(56,'#ffc654');disc(54,'#852500');
    disc(52,ramp(-11,17,52,[[0,'#fffdb2'],[.39,'#ffdc39'],[.76,'#ff890a'],[.94,'#ed4802'],[1,'#ffc85c']]));
    const layouts=[[],[[0,0]],[[-13,-12],[13,12]],[[0,-17],[-16,11],[16,11]],
      [[0,-21],[-22,0],[22,0],[0,21]],[[-17,-18],[17,-18],[0,0],[-17,18],[17,18]],
      [[0,-26],[23,-13],[23,13],[0,26],[-23,13],[-23,-13]],
      [[0,-26],[23,-13],[23,13],[0,26],[-23,13],[-23,-13],[0,0]]];
    for(const [x,y] of layouts[count]){
      q.beginPath();
      for(let i=0;i<10;i++){
        const a=-Math.PI/2+i*Math.PI/5,r=(count<3?14:count<6?11:10)*(i%2?.44:1);
        q.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);
      }
      q.closePath();q.fillStyle='#c81e08';q.strokeStyle='#9a1006';q.lineWidth=1.2;q.fill();q.stroke();
    }
    q.rotate(-.62);
    q.fillStyle='#fffbe9ee';q.beginPath();q.ellipse(1,-40,16,5,0,0,2*Math.PI);q.fill();
    disc(4,'#fffdf9',-22,-33);
    q.strokeStyle='#fff7b5af';q.lineWidth=3;q.beginPath();q.arc(0,0,46,.48,1.34);q.stroke();
    globes[count]=tile;return tile;
  }
  function orbit(ctx,w,h,n){
    ctx.save();ctx.scale(w/256,h/240);
    ctx.fillStyle='#020715';ctx.fillRect(0,0,256,240);
    if(space)ctx.drawImage(space,(space.width-space.height*256/240)*.5,0,space.height*256/240,space.height,0,0,256,240);
    const pos=orbitFrames[n][1],duringEntry=n<28;
    const radius=pos.length>=6?Math.hypot(pos[4]-128,pos[5]-112):32;
    const field=ctx.createRadialGradient(128,120,0,128,120,168);
    field.addColorStop(0,'#1034767a');field.addColorStop(.44,'#0d245600');field.addColorStop(1,'#000318a8');
    ctx.fillStyle=field;ctx.fillRect(0,0,256,240);
    const grow=duringEntry?1.66:Math.max(1,Math.min(1.66,1.66-(radius-36)*.014));
    const size=Math.min(13,Math.max(7.3,radius*.42))*2*128/56;
    for(let i=0;i<pos.length;i+=3){
      const x=128+(pos[i+1]-128)*grow,y=120+(pos[i+2]-112)*grow;
      const t=duringEntry&&i===pos.length-3?[.19,.38,.75,1][n%4]:1;
      ctx.globalAlpha=t;
      const s=size*(.62+t*.38);
      ctx.drawImage(radiantOrb(pos[i]),x-s/2,y-s/2,s,s);
    }
    ctx.globalAlpha=1;
    if(n>=109){
      ctx.font='italic 800 68px Georgia,serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const tint=ctx.createLinearGradient(0,86,0,149);
      tint.addColorStop(0,'#fff0b6');tint.addColorStop(.33,'#fff');tint.addColorStop(.72,'#b8c8e5');tint.addColorStop(1,'#f6f9ff');
      ctx.strokeStyle='#0c123d';ctx.lineWidth=2;ctx.fillStyle=tint;
      const x=268-(n-109)*8;
      ctx.strokeText('II',x,120);ctx.fillText('II',x,120);
    }
    ctx.restore();
  }
  function title(ctx,w,h,logo,splash) {
    ctx.save();ctx.scale(w/256,h/240);
    ctx.fillStyle='#080d19';ctx.fillRect(0,0,256,240);
    if(cover)ctx.drawImage(cover,0,0,256,240);
    else if(space)ctx.drawImage(space,0,0,256,240);
    const shade=ctx.createLinearGradient(0,0,0,240);
    for(const [t,c] of [[0,'#01050cfa'],[.19,'#060919b0'],[.32,'#05081500'],[.79,'#05081500'],[1,'#030514fa']])shade.addColorStop(t,c);
    ctx.fillStyle=shade;ctx.fillRect(0,0,256,240);
    ctx.save();ctx.globalCompositeOperation='screen';
    if(logo)ctx.drawImage(logo,80,54,664,261,51,4,154,49);
    ctx.restore();
    ctx.textAlign='center';ctx.textBaseline='middle';
    if(!logo){ctx.font='900 italic 19px Arial';ctx.fillStyle='#fff5d1';ctx.fillText('DRAGON BALL Z II',128,30)}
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
    if(dragon)ctx.drawImage(dragon,24,80,208,160);ctx.restore();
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
      if(!status.live){
        const bootHash=tools.pixelHash(p,[0,0,256,240]);
        if(bootHash===2623200709||bootHash===2178751941||bootHash===1037966789){
          title(c,w,h,assets.get(keyTitle),true);lastScene='title';ctx.drawImage(layer,0,0);return lastScene;
        }
        status.live=true;
      }
      const black=p[0]===0&&p[1]===0&&p[2]===0;
      const found=rules.length?tools.findMatches(p,rules):[];
      if(!rules.length&&black){
        if(tools.pixelHash(p,[0,72,256,88])===221878671)found.push({id:'title-panel',titleScene:true});
        else if(tools.pixelHash(p,[24,80,208,64])===1063593215)found.push({id:'start-menu-dragon',menuScene:true});
      }
      // The dialogue advance arrow also animates a few pixels in the last
      // four rows of this panel. Match the entire stable area independently.
      if(p[0]===117&&p[1]===39&&p[2]===254&&tools.pixelHash(p,[80,32,96,60])===666153664&&
         !found.some(r=>r.image==='/packs/opening-story.png')){
        found.push({id:'opening-story-v21',image:'/packs/opening-story.png',region:[80,32,96,64]});
      }
      status.current=found.map(r=>r.id);
      const isTitle=found.some(r=>r.titleScene),isMenu=found.some(r=>r.menuScene);
      const key=!isMenu&&!isTitle&&black?tools.pixelHash(p,[0,0,256,240]):0;
      const phase=orbitIndex.get(key);
      const intro=key===3410564963||key===1319199292||key===3255958269||revealFrames.has(key);
      const logo=assets.get(keyTitle),dragon=assets.get('/packs/start-menu-dragon.webp');
      lastScene='';
      if(phase!==undefined){
        orbit(c,w,h,phase);lastScene='title';
      }else if(isTitle||intro){
        title(c,w,h,logo,intro);
        lastScene='title';
      } else {
        const bg=scenery&&scenes.match(p,scenery);
        if(bg||isMenu||found.length)warmWorld();
        base(c,p,w,h,bg);
        if(isMenu){menu(c,w,h,logo,dragon);lastScene='menu'}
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
          if(map){status.maps++;warmWorld();g.DreamHDMotion?.warm('map')}
          if(bg)g.DreamHDMotion?.warm('battle');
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
  // This document contains only the HD player. Keep the edition's translated
  // text and battle overlays, but never put a raw upload on the visible layer.
  const inherited=g.CT2English.EnglishPlayer.prototype;
  const normalPresent=inherited.present;
  inherited.present=function(p){
    if(!(this instanceof g.DBZSourceEnglish.EnglishPlayer))return normalPresent.call(this,p);
    this.lastPixels=p;
    const native=this.canvas;
    if(!native?.width||!native.height)return;
    const rect=native.getBoundingClientRect(),ratio=g.EJS_emulator?.gameManager?.getVideoDimensions('aspect')||4/3;
    const cw=native.width,ch=native.height,vw=Math.min(cw,ch*ratio),vh=vw/ratio;
    const left=rect.left+rect.width*(cw-vw)/(2*cw),top=rect.top+(cw<ch?0:rect.height*(ch-vh)/(2*ch));
    const rw=rect.width*vw/cw,rh=rect.height*vh/ch;
    // Two 1024 x 960 compositing surfaces are enough for the phone display.
    const scale=Math.min(4,Math.max(3,Math.ceil(rw*(g.devicePixelRatio||1)/256)));
    const width=scale*256,height=scale*240;
    if(this.overlay.width!==width||this.overlay.height!==height){this.overlay.width=width;this.overlay.height=height}
    const geometry=[left,top,rw,rh].join('/');
    if(this._hdRect!==geometry||this.overlay.style.display!=='block'){
      Object.assign(this.overlay.style,{left:left+'px',top:top+'px',width:rw+'px',height:rh+'px',display:'block'});
      this._hdRect=geometry;
    }
    this.metrics.textRuns=this.text.draw(this.out,p,width,height).length;
    this.metrics.frames++;this.metrics.resolution=[width,height];
    if(!this._hdShown){document.body.classList.add('hd-has-frame');this._hdShown=true}
  };
  const proto=g.DBZSourceEnglish.EnglishText.prototype,write=proto.draw;
  proto.draw=function(ctx,pixels,w,h) {
    const mode=attempt('artwork',()=>paint(ctx,pixels,w,h));
    if(mode===undefined){first=true;base(ctx,pixels,w,h,false)}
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
          const key=thumbs.get(im),hd=assets.get(key);
          if(key&&!hd)asset(key);
          if(hd){ctx.imageSmoothingEnabled=true;return raw.call(ctx,hd,...args)}
        }
        return raw.call(ctx,im,...args);
      };
      try{return draw.call(this,ctx,p,w,h)}finally{ctx.drawImage=raw}
    };
  }
})();
