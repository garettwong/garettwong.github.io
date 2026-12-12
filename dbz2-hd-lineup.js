/* The enemy roll call scrolls in two strips. Match each face on its own,
   including when the palette steps down before the command screen. */
(() => {
  'use strict';
  const g=window, shapes=new Map(), exact=new Map(), sampled=new Uint32Array(64);
  const first=2166136261, blue='/packs/blue-enemy-hud-corrected.webp';
  const known=new Map([[713287621,[blue,.55]],[902744197,[blue,.23]],
    [4002713052,[blue,1]],[4122675212,[blue,1]]]);
  let previous=null;
  function prepare(pack){
    previous=null;
    shapes.clear();exact.clear();
    for(const r of pack.rules){
      const [x,y,w,h]=r.region;
      if(w!==32||h!==32||r.motion||!r.signature||!(y===112||y===176&&x===208))continue;
      if(r.pixelHash)exact.set(r.pixelHash,r.image);
      // One or more dark tones disappear into black during a palette fade.
      const colors=[...new Set(r.signature)].filter(Boolean);
      for(let mask=1;mask<(1<<colors.length);mask++){
        let key=first;
        const pattern=r.signature.map(c=>(mask&(1<<colors.indexOf(c)))?c:0);
        for(const c of pattern)key=Math.imul(key^Number(!!c),16777619);
        if(!shapes.has(key))shapes.set(key,[]);
        shapes.get(key).push({image:r.image,pattern});
      }
    }
  }
  function lookup(p,at,stride){
    let key=first,lit=0,n=0;
    for(let j=at+stride*2+2;j<at+stride*32;j+=stride*4){
      for(let i=j;i<j+32;i+=4){
        const c=p[i]&0xffffff;
        sampled[n++]=c;lit+=!!c;
        key=Math.imul(key^Number(!!c),16777619);
      }
    }
    if(lit<7)return;
    const candidates=shapes.get(key);
    if(!candidates)return;
    let possible=null,ambiguous=false,brightness=0;
    const options=new Set();
    for(const {image,pattern} of candidates){
      const mapped=new Map();
      let same=true,match=true;
      for(let i=0;i<64;i++){
        const a=pattern[i],c=sampled[i];
        if(!a!==!c||mapped.has(a)&&mapped.get(a)!==c){match=false;break}
        if(!mapped.has(a)){
          mapped.set(a,c);
          const l=Math.round(.299*(c&255)+.587*(c>>8&255)+.114*(c>>16));
          if(l!==a)same=false;
          brightness=Math.max(brightness,l);
        }
      }
      if(match){
        if(same)return [image,1];
        options.add(image);
        if(possible&&possible!==image)ambiguous=true;
        possible=image;
      }
    }
    if(!possible)return;
    if(ambiguous){
      // The pink and blue soldiers have an identical silhouette. Resolve
      // them using the remaining chromatic ink, never greyscale brightness.
      for(const c of sampled){
        const r=c&255,g=c>>8&255,b=c>>16;
        if(Math.max(r,g,b)-Math.min(r,g,b)<25)continue;
        const name=b>r&&b>g?'blue-enemy-hud-corrected':r>g&&r>b?'pink-soldier-hud':'green-enemy-hud';
        const path='/packs/'+name+'.webp';
        if(options.has(path))return [path,Math.min(1,brightness/190)];
      }
      const q=new Uint8Array(p.buffer,p.byteOffset,p.byteLength);
      let hash=first;
      for(let j=at*4;j<(at+stride*32)*4;j+=stride*4)
        for(let i=j;i<j+128;i++)hash=Math.imul(hash^q[i],16777619);
      return known.get(hash>>>0);
    }
    return [possible,Math.min(1,brightness/200)];
  }
  function keyFor(im){
    if(!im||im.width!==32||im.height!==32||!im.getContext)return;
    const bytes=im.getContext('2d').getImageData(0,0,32,32).data;
    let hash=first;
    for(const b of bytes)hash=Math.imul(hash^b,16777619);
    return exact.get(hash>>>0)||known.get(hash>>>0)?.[0]||lookup(new Uint32Array(bytes.buffer),0,32)?.[0];
  }
  function locate(p,found){
    const hits=[];
    for(const {image,region:[x,y,w,h]} of found){
      if(y>=96&&y<=128&&w===32&&h===32&&x>=16&&x<=208&&
          !hits.some(d=>d.x===x))hits.push({x,y,image,alpha:1});
    }
    if(hits.length>=5||!shapes.size)return hits;
    // During the reveal the left and right halves may lag by a pixel or
    // two. Probe complete 32-pixel panels only, bounded by their black rim.
    for(let x=24;x<=200;x++){
      if(hits.some(d=>Math.abs(d.x-x)<32))continue;
      const a=124*256+x;
      if((p[a]|p[a+31]|p[a+1536]|p[a+1567])&0xffffff)continue;
      let ink=0;
      for(let j=a-4096;j<=a+5120&&!ink;j+=2304)
        ink=(p[j+8]|p[j+14]|p[j+20]|p[j+26])&0xffffff;
      if(!ink)continue;
      for(let i=0;i<=32;i++){
        const y=112+(i%2?(i+1)/2:-i/2),start=y*256+x;
        if((p[start+8]|p[start+24]|p[start+7944]|p[start+7960])&0xffffff)continue;
        const result=lookup(p,start,256);
        if(result){hits.push({x,y,image:result[0],alpha:result[1]});x+=31;break}
      }
    }
    return hits;
  }
  function draw(ctx,pixels,w,h,found=[]){
    const p=new Uint32Array(pixels.buffer,pixels.byteOffset,61440);
    // The empty edges distinguish the encounter strip from the field, HUD,
    // card picker and cinematics. Leave any command arrows above it intact.
    for(const y of [109,122,138,148]){
      const at=y*256;
      if((p[at+7]|p[at+20]|p[at+235]|p[at+248])&0xffffff)return false;
    }
    const hash=g.DreamPatternTools.pixelHash,frame=g.DreamHD.status.frames;
    let faces=locate(p,found),repaired=false;
    // A one-frame character-bank switch replaces the portraits with pieces
    // of the text font. Check the two affected tiles and the party panel
    // before carrying anything forward. A blank row is a valid empty roster.
    if(!faces.length&&p[24*256+30]===0xffa5d8f7&&
       hash(pixels,[112,112,8,8])===4064887461&&hash(pixels,[120,112,8,8])===3888974381){
      if(previous?.frame===frame-1&&previous.party===hash(pixels,[32,56,60,8])&&
          previous.name===hash(pixels,[48,24,30,8])){
        faces=previous.faces;
      }else if(hash(pixels,[0,0,256,240])===528458890){
        // On a direct load there is no preceding draw. This exact native
        // frame sits between two identical five-soldier lineups.
        faces=[48,80,112,144,176].map(x=>({x,y:112,image:blue,alpha:1}));
      }
      previous=null;
      repaired=!!faces.length;
    }else if(faces.length&&p[24*256+30]===0xffa5d8f7){
      previous={frame,faces,party:hash(pixels,[32,56,60,8]),name:hash(pixels,[48,24,30,8])};
    }
    if(!faces.length)return false;
    const hd=g.DreamHD,fade=Math.max(...faces.map(d=>d.alpha));
    let intro=true;
    for(let i=0;i<61440;i++){
      if(i===96*256)i=160*256;
      if(p[i]&0xffffff){intro=false;break}
    }
    ctx.save();ctx.scale(w/256,h/240);ctx.imageSmoothingEnabled=true;
    if(intro){
      ctx.fillStyle='#030611';ctx.fillRect(0,0,256,240);
      ctx.globalAlpha=.88*fade;
      if(hd.space)ctx.drawImage(hd.space,0,0,256,240);
      ctx.textAlign='center';ctx.font='700 7px Arial,sans-serif';
      ctx.fillStyle='#f8d999';ctx.fillText('E N C O U N T E R',128,91);
    }
    for(const face of faces){
      const {x,y}=face;
      const arrow=hash(pixels,[x+12,y-10,8,2]);
      face.selected=arrow===1391399773||arrow===19873357;
      face.critical=hash(pixels,[x,y-8,8,8])===1115179685&&hash(pixels,[x+24,y-8,8,8])===2287793505;
    }
    let clear=true;
    for(let y=98;y<160&&clear&&!repaired;y++)for(let x=0;x<256;x++){
      if((p[y*256+x]&0xffffff)&&!faces.some(d=>x>=d.x&&x<d.x+32&&y>=d.y-(d.critical||d.selected?10:0)&&y<d.y+32)){
        clear=false;break;
      }
    }
    // Redraw the band only when no other game elements share it.
    if(clear){
      const band=ctx.createLinearGradient(0,96,0,160);
      band.addColorStop(0,'#030711');band.addColorStop(.5,'#172b48');band.addColorStop(1,'#050913');
      ctx.globalAlpha=fade;ctx.fillStyle=band;ctx.fillRect(0,96,256,64);
      const gilt=ctx.createLinearGradient(5,0,251,0);
      gilt.addColorStop(0,'#dda15d00');gilt.addColorStop(.5,'#ffd491');gilt.addColorStop(1,'#dda15d00');
      ctx.fillStyle=gilt;
      for(const y of [99,156])ctx.fillRect(5,y,246,.5);
    }
    for(const {x,y:imageY,image,alpha,selected,critical} of faces){
      const y=intro&&clear?112:imageY;
      const im=hd.image(image);
      if(!im)hd.want(image);
      ctx.save();ctx.translate(x,y);ctx.globalAlpha=1;
      if(!clear||alpha<1){ctx.fillStyle='#010307';ctx.fillRect(0,0,32,32)}
      ctx.globalAlpha=alpha;
      if(selected||critical){
        if(!clear){ctx.fillStyle='#010307';ctx.fillRect(0,-10,32,10)}
        if(critical){
          ctx.fillStyle='#ffaf87';ctx.font='bold 5.6px Arial';ctx.textAlign='center';
          ctx.fillText('DANGER',16,-3,28);
        }
        if(selected){
          ctx.fillStyle='#ffde86';ctx.beginPath();
          ctx.moveTo(12,critical?-14:-9);ctx.lineTo(20,critical?-14:-9);
          ctx.lineTo(16,critical?-8:-3);ctx.closePath();ctx.fill();
          ctx.beginPath();ctx.roundRect(.5,-.5,31,33,3);ctx.lineWidth=1;ctx.strokeStyle='#ffdf82';ctx.stroke();
        }
      }
      ctx.beginPath();ctx.roundRect(1,0,30,32,3);ctx.clip();
      ctx.fillStyle='#21354f';ctx.fillRect(0,0,32,32);
      if(im)ctx.drawImage(im,0,0,32,32);
      else {
        ctx.fillStyle='#ffe5b3';ctx.font='bold 14px Arial';ctx.textAlign='center';
        ctx.fillText('· · ·',16,20);
      }
      const edge=ctx.createLinearGradient(0,0,0,32);
      edge.addColorStop(0,'#ffecbd');edge.addColorStop(.55,'#8c5f39');edge.addColorStop(1,'#ffce78');
      ctx.strokeStyle=edge;ctx.lineWidth=1.5;ctx.stroke();ctx.restore();
    }
    ctx.restore();return true;
  }
  g.DreamHDLineup={prepare,draw,keyFor};
})();
