/* Continuous Wave HD • draw only complete face-up hand cards.
   All ranks come from the current picture, including during an edit or deal.
   The player paints its native selection outline afterwards. */
(() => {
  'use strict';
  const digits = new Map([
    [2820483493,0], [1653963097,1], [891729061,2], [2396980885,3],
    [2214531837,4], [246944149,5], [301682589,6], [1509184421,7],
    [1690480805,8], [3393884173,9], [2813671365,-1]
  ]);
  const crests = new Map([
    [3390881094,'必'],[2336295229,'界'],[3006105356,'惑'],
    [502650148,'亀'],[742604596,'魔']
  ]);
  const faces = new Map();
  let latest = [], fontReady = false;
  if (typeof FontFace !== 'undefined' && document.fonts) {
    const face = new FontFace('DreamCardSeal','url(/fonts/dbz-dialogue.ttf?v=96)',{weight:'600'});
    face.load().then(f => {document.fonts.add(f);fontReady = true;faces.clear();}).catch(()=>{});
  }

  // Palette-normalised FNV-1a. Reject any additional colours, including
  // transient sprites and pointers. These hashes describe the v21 font.
  function hash(p,start,width,height) {
    let h = 2166136261;
    for (let y=0; y<height; y++,start+=256) {
      for (let i=start; i<start+width; i++) {
        const c = p[i] & 0xffffff;
        const n = c===0 ? 0 : c===0xa5d8f7 ? 1 : c===0x7081ff ? 2 : c===0xfe2775 ? 3 : -1;
        if (n<0) return -1;
        h = Math.imul(h^n,16777619);
      }
    }
    return h>>>0;
  }
  function rank(p,i,top) {
    const a=hash(p,i,8,16), b=hash(p,i+8,8,16), c=hash(p,i+16,8,16);
    const short=top ? c===2950067965 : a===433043765;
    const hundreds=short ? 0 : digits.get(a);
    const tens=digits.get(short && top ? a : b), ones=digits.get(short && top ? b : c);
    if (!(ones>=0) || tens===undefined || !(short || (hundreds===1 || hundreds===2))) return 0;
    if (short ? tens===0 : tens<0) return 0;
    const n=hundreds*100+Math.max(0,tens)*10+ones;
    return n<=256 ? n : 0;
  }
  function read(p,x) {
    const s=176*256+x;
    if ((p[s+24]&0xffffff)!==0xfe2775 || (p[s+280]&0xffffff)!==0xa5d8f7) return;
    if (hash(p,s+24,8,8)!==3897651133 || hash(p,s+40*256,8,8)!==1283060931) return;
    for (let row=0;row<3;row++) {
      if (hash(p,s+(8+8*row)*256+24,8,8)!==1097800581 ||
          hash(p,s+(16+8*row)*256,8,8)!==1400564037) return;
    }
    const mark=crests.get(hash(p,s+16*256+8,16,16));
    if (!mark) return;
    const attack=rank(p,s,true), defense=rank(p,s+32*256+8,false);
    if (attack && defense) return {x,attack,defense,mark};
  }

  function faceFor({attack,defense,mark},scale) {
    const key=[attack,defense,mark,scale].join('/');
    if (faces.has(key)) return faces.get(key);
    const canvas=document.createElement('canvas');
    canvas.width=32*scale;canvas.height=48*scale;
    const c=canvas.getContext('2d');
    c.scale(scale,scale);
    const gradient=(x,y,w,h,stops)=>{
      const g=c.createLinearGradient(x,y,x+w,y+h);
      stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));return g;
    };
    const polygon=(fill,...xy)=>{
      c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
      c.closePath();c.fillStyle=fill;c.fill();
    };
    const frame=(inset,r,fill)=>{
      const x=inset,y=inset,a=32-inset,b=48-inset;
      polygon(fill,x+r,y,a-r,y,a,y+r,a,b-r,a-r,b,x+r,b,x,b-r,x,y+r);
    };
    const gold=gradient(3,0,26,48,['#ffe9a5','#b47632','#fff3bf','#ac692a','#f7ce75']);
    c.fillStyle='#080f1f';c.fillRect(0,0,32,48);
    frame(1,2.7,gold);frame(1.85,2.2,gradient(0,0,32,48,['#233b59','#0c192f','#142d47']));
    // Twin rank lanes, warm for attack and blue for defence.
    polygon('#ff8053',3,10,5.3,4.8,7.6,10,5.3,8.9);
    polygon('#7ed7ff',24.9,37,29,37,29,40.3,26.95,42.2,24.9,40.3);
    c.textAlign='center';c.textBaseline='alphabetic';c.font='bold 11.8px Arial,sans-serif';
    c.fillStyle='#ffebc1';c.fillText(String(attack),18.6,12.35,20.4);
    c.fillStyle='#deefff';c.fillText(String(defense),13.4,44.1,20.4);
    c.fillStyle=gold;c.fillRect(2,23.6,28,.8);
    for (const x of [4.5,27.5]) polygon(gold,x-1.7,24,x,22.3,x+1.7,24,x,25.7);
    const disc=(r,fill)=>{c.fillStyle=fill;c.beginPath();c.arc(16,24,r,0,2*Math.PI);c.fill();};
    disc(10.2,'#040e1d');disc(9.65,gold);
    disc(8.85,mark==='必' ? gradient(8,16,15,17,['#ed6036','#a41f1e']) :
      gradient(8,16,15,17,['#fff1cb','#eabe71']));
    c.fillStyle=mark==='必'?'#fff5d6':'#101e34';c.textBaseline='middle';
    c.font='600 13.4px '+(fontReady?'DreamCardSeal,':'')+'"Hiragino Mincho ProN","Yu Mincho","PMingLiU",serif';
    c.fillText(mark,16,24.4,15.7);
    if (faces.size>=32) faces.delete(faces.keys().next().value);
    faces.set(key,canvas);return canvas;
  }

  function draw(ctx,pixels,w,h) {
    latest=[];
    if (!pixels || pixels.byteLength!==256*240*4 || pixels.byteOffset%4) return false;
    const p=new Uint32Array(pixels.buffer,pixels.byteOffset,256*240);
    for (let x=8; x<=224; x+=8) {
      const card=read(p,x);
      if (!card) continue;
      latest.push(card);x+=24;
    }
    if (!latest.length) return false;
    const scale=Math.min(6,Math.max(3,Math.ceil(w/256)));
    for (const card of latest) {
      ctx.drawImage(faceFor(card,scale),card.x*w/256,176*h/240,32*w/256,48*h/240);
    }
    return true;
  }
  window.DreamHDCards={draw,inspect:()=>latest.map(c=>({...c}))};
})();
