/* HD terrain layer. Source is the current native RGBA frame, never emulator memory. */
(() => {
  'use strict';
  const files = new Map(), pending = new Set(), queue = [];
  const token = '/packs/remaster-v97/map-token.webp';
  const atlas = n => '/packs/map/space-' + n + '.webp';
  const ring = atlas('14'), planet = atlas('25'), spiral = atlas('08');
  const planets = new Set([114,125,343,344,359,362,370,371,380,385,386,411]);
  const galaxies = new Set([108,318,320,327,328,341,351,352,353,360,372,375,376,388]);
  const cells = new Set([306,308,325,338]);
  const rim = new Set([303,305,307,309,310,311,316,317,335,357,363,364,365,366,403]);
  const tops = new Set([120,121,122,124,322,333,372,385]);
  // V21's animated star palette and the extra bottom row exposed during travel.
  // These are full 16 x 16 RGBA fingerprints, only used inside verified map rows.
  const extra = new Map([
    [204932549,304],[1390297883,336],[2661138293,336],[2180529863,336],
    [4153616611,336],[6783178,300],[3965818673,318],[2697672392,319],
    [2564692413,315],[954381565,322],[3645674261,336],[2439400477,336]
  ]);
  const ships = new Set([794379776,321667280,3487646992,1639181381,370080224,
    2251979067,795615546,734021665,120501955,2915086909,2855102135]);
  // Verified against the corresponding complete party badge, including its ink.
  const walkers=new Map([[2310154463,'/packs/gohan-story.webp'],[2333148828,'/packs/tien-hud.webp']]);
  const rgb = (p,x,y) => {const i=(y*256+x)*4;return p[i]*65536+p[i+1]*256+p[i+2];};
  let config, ready, active = 0, revision = 0;
  let layer, prev, lastRevision, lastSky, lastResult = false;
  function pump(){
    while (active < 4 && queue.length) {
      const path = queue.shift(), img = new Image();
      active++;
      img.decoding = 'async';
      img.onload = () => {
        // Bound decoded memory even for the large transparent spacecraft master.
        try {
          const s = Math.min(1,128/Math.max(img.naturalWidth,img.naturalHeight));
          const c = document.createElement('canvas');
          c.width=Math.max(1,Math.round(img.naturalWidth*s));
          c.height=Math.max(1,Math.round(img.naturalHeight*s));
          const g=c.getContext('2d');
          g.imageSmoothingQuality='high';
          g.drawImage(img,0,0,c.width,c.height);
          files.set(path,c);revision++;
        } finally {active--;pump();}
      };
      img.onerror=()=>{active--;pump();};
      img.src=path;
    }
  }
  function want(path){
    if(!path || pending.has(path))return;
    pending.add(path);queue.push(path);pump();
  }
  function prepare() {
    if(ready)return ready;
    ready=fetch('/packs/map.json?v=97').then(r=>r.ok?r.json():null).then(rows=>{
      config=window.DreamMapTools.validate(rows);
      [token,ring,planet,spiral].forEach(want);
      return true;
    }).catch(()=>false);
    return ready;
  }
  function equalFrame(p){
    if(!prev || p.byteOffset%4)return false;
    const a=new Uint32Array(p.buffer,p.byteOffset,61440);
    for(let i=0;i<a.length;i++)if(prev[i]!==a[i])return false;
    return true;
  }
  // The cheap reject is only an optimisation. Matching requires full tile hashes
  // or the original pack's exact palette topology across the entire tile.
  function terrain(p){
    let count=0;
    for(let y=3;y<157;y+=7)for(let x=5;x<252;x+=7){
      const v=rgb(p,x,y);
      if((v===0x48cdde||v===0xea9e22||v===0x994e00||v===0x64b0ff||
          v===0x155fd9||v===0x388700||v===0x88d800) && ++count>=16)return true;
    }
    return false;
  }
  function disc(c,x,y,r){
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
  }
  function board(c,t) {
    const {x,y,id}=t,dy=id===308?0:1;
    c.fillStyle='#0b1935';c.fillRect(x,y,16,16);
    c.fillStyle='#e6f9ff';c.fillRect(x,y+dy,16,16-dy);
    c.fillStyle='#223f69';c.fillRect(x+1,y+dy+1,14,15-dy);
    c.fillStyle='#0b1935';c.fillRect(x+1.5,y+dy+1.5,13,14-dy);
    c.fillStyle='#5a88b5';disc(c,x+8,y+8.5,1.1);
    c.fillStyle='#e6f9ff';disc(c,x+8,y+8.5,.46);
  }
  function drawShip(c,t,p) {
    const img=files.get(token);if(!img)return;
    const {x,y}=t;
    const glow=c.createRadialGradient(x+8,y+8,1,x+8,y+8,9);
    glow.addColorStop(0,'#4175d6');glow.addColorStop(1,'#0b1935');
    c.fillStyle=glow;c.fillRect(x,y,16,16);
    c.drawImage(img,x+.5,y+.5,15,15);
    // A cursor can be on the moving ship. Keep every blinking selection pixel.
    for(let j=y;j<y+16;j++)for(let i=x;i<x+16;i++){
      const a=rgb(p,i,j);
      if(a===0xff8170||a===0xffccc5){
        c.fillStyle=a===0xff8170?'#ff8170':'#ffccc5';c.fillRect(i,j,1,1);
      }
    }
  }
  function leader(c,tiles,p){
    const seed=tiles.find(t=>!t.edge);
    if(!seed)return;
    const filled=new Set(tiles.map(t=>t.y*256+t.x));
    for(let y=seed.y%16;y<=224;y+=16)for(let x=seed.x%16;x<=240;x+=16){
      if(filled.has(y*256+x))continue;
      const key=walkers.get(window.DreamPatternTools.pixelHash(p,[x,y,16,16]));
      if(!key)continue;
      const img=files.get(key);
      if(!img){want(key);return;}
      c.save();
      c.fillStyle='#ffc865';disc(c,x+8,y+8,8);
      c.fillStyle='#132343';disc(c,x+8,y+8,7.3);
      c.clip();c.drawImage(img,x+.6,y+.6,14.8,14.8);c.restore();
      return;
    }
  }
  // During a sub-tile camera pan the left and right slivers are not complete
  // hashes. Admit only sparse star colours. Leave partial UI and planets alone.
  function edgeStars(c,p,x,y,w){
    if(!w)return;
    let dark=0;
    for(let j=y;j<y+16;j++)for(let i=x;i<x+w;i++){
      const v=rgb(p,i,j);
      if(!v)dark++;
      else if(v!==0x155fd9&&v!==0x64b0ff&&v!==0xea9e22&&v!==0x994e00)return;
    }
    if(dark>=w*10)c.rect(x,y,w,16);
  }
  function planetArt(id){
    return files.get(galaxies.has(id)?spiral:([114,359,371].includes(id)?ring:planet));
  }
  function object(c,t,p) {
    const {x,y,id}=t;
    const galaxy=galaxies.has(id),body=planets.has(id);
    const img=(body||galaxy)&&planetArt(id);
    if(img){
      let green=false,warm=false;
      for(let j=Math.max(y,0);j<Math.min(240,y+16);j+=2)for(let i=Math.max(0,x);i<Math.min(256,x+16);i+=2){
        const v=rgb(p,i,j);
        if(v===0x388700||v===0x88d800)green=true;
        if(v===0x994e00||v===0xea9e22)warm=true;
      }
      c.save();c.globalCompositeOperation='screen';
      c.drawImage(img,x,y,16,16);
      if(green){
        c.globalCompositeOperation='color';c.fillStyle='#64ed95';
        disc(c,x+8,y+8,galaxy?7:6.85);
      }else if(galaxy&&warm){
        c.globalCompositeOperation='color';c.fillStyle='#fca358';disc(c,x+8,y+8,7);
      }
      if(id===343){c.globalCompositeOperation='lighter';c.fillStyle='#fb9e36ad';disc(c,x+8,y+8,7);}
      c.restore();
    }
    if(tops.has(id)){c.fillStyle='#e6f9ff';c.fillRect(x,y,16,1);}
  }
  function space(c,tiles,p,sky){
    const seed=tiles.find(t=>!t.edge);
    const xy=new Set(),rows=new Map(),back=[],bodies=[],route=[],craft=[];
    function add(t){
      if(t.ship){craft.push(t);return;}
      if(cells.has(t.id)){route.push(t);return;}
      if((planets.has(t.id)||galaxies.has(t.id))&&!planetArt(t.id))return;
      back.push(t);
      if(planets.has(t.id)||galaxies.has(t.id)||tops.has(t.id))bodies.push(t);
    }
    for(const t of tiles){
      if(t.edge)continue;
      xy.add(t.y*256+t.x);
      if(t.spaceTile)rows.set(t.y,(rows.get(t.y)||0)+1);
    }
    for(const t of tiles)if(t.spaceTile||rim.has(t.id))add(t);
    // Never infer an overlay outside a known space-map row, such as the card HUD.
    for(const [y,n] of rows)if(n>=4)for(let x=seed.x%16;x<=240;x+=16){
      if(xy.has(y*256+x))continue;
      const h=window.DreamPatternTools.pixelHash(p,[x,y,16,16]);
      if(ships.has(h))add({x,y,ship:true});
      else if(extra.has(h))add({x,y,id:extra.get(h)});
    }
    // One continuous astronomical background, cut to the verified tiles; planets
    // and route steps are still anchored to the game's own camera coordinates.
    c.save();c.beginPath();
    for(const t of back)c.rect(t.x,t.y,16,16);
    const left=seed.x%16;
    if(left)for(const [y,n] of rows)if(n>=4){
      edgeStars(c,p,0,y,left);edgeStars(c,p,240+left,y,16-left);
    }
    c.clip();
    const ratio=sky.naturalWidth/sky.naturalHeight;
    const w=Math.max(256,240*ratio),h=w/ratio;
    c.drawImage(sky,(256-w)/2,(240-h)/2,w,h);
    for(const t of bodies)object(c,t,p);
    // Retain the playable boundary without turning it into a tiled gold wall.
    for(const {id,x,y} of back)if(rim.has(id)){
      c.fillStyle='#02102661';c.fillRect(x,y,16,16);
      c.fillStyle='#fcce82cc';
      if(id===307)c.fillRect(x+14,y,.6,16);
      if(id===316||id===335)c.fillRect(x,y+1,16,.6);
    }
    c.restore();
    for(const t of route)board(c,t);
    for(const t of craft)drawShip(c,t,p);
    return back.length>0;
  }
  function draw(ctx,p,width,height){
    if(!config || !p || p.byteLength!==245760 || !width || !height)return false;
    const sky=window.DreamHD?.space;
    if(revision===lastRevision&&sky===lastSky&&(!layer||layer.width===width&&layer.height===height)&&equalFrame(p)){
      if(lastResult)ctx.drawImage(layer,0,0);
      return lastResult;
    }
    lastResult=false;
    if(!terrain(p)){prev=null;return false;}
    prev||=new Uint32Array(61440);
    new Uint8Array(prev.buffer).set(p);
    lastRevision=revision;lastSky=sky;
    const tiles=window.DreamMapTools.match(p,config);
    if(tiles.length<12)return false;
    const isSpace=sky?.naturalWidth>0&&sky.naturalHeight>0&&tiles.filter(t=>t.spaceTile).length>=20;
    layer||=document.createElement('canvas');
    if(layer.width!==width||layer.height!==height){layer.width=width;layer.height=height;}
    const c=layer.getContext('2d');
    c.clearRect(0,0,width,height);c.save();
    try{
      c.scale(width/256,height/240);
      c.imageSmoothingEnabled=true;c.imageSmoothingQuality='medium';
      if(isSpace)lastResult=space(c,tiles,p,sky);
      for(const t of tiles){
        if(isSpace&&(t.spaceTile||rim.has(t.id)))continue;
        const img=files.get(t.image);
        if(!img){want(t.image);continue;}
        c.drawImage(img,t.x,t.y,16,16);
        if(t.preserveWhite){
          c.fillStyle='#fff';
          for(let y=Math.max(0,t.y);y<Math.min(240,t.y+16);y++)
            for(let x=Math.max(0,t.x);x<Math.min(256,t.x+16);x++)
              if(rgb(p,x,y)===0xffffff)c.fillRect(x,y,1,1);
        }
        lastResult=true;
      }
      if(!isSpace&&lastResult&&!tiles.some(t=>t.spaceTile))leader(c,tiles,p);
    }finally{c.restore();}
    if(lastResult)ctx.drawImage(layer,0,0);
    return lastResult;
  }
  window.DreamHDMap={prepare,draw};
})();
