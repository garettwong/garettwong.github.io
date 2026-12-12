/* Live card compositor. Reads the current native 4x6 tiles only.
   No state estimates, input interception or changes to the player's hand. */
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
  let latest = [], painted = [], fontReady = false;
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
  // Earlier native previews use the original 16x16 pip / kanji pairs.
  const pipRanks=[1353249455,3817189047,980270755,3014512423,343933723,2723681287,363264662,3722177257];
  const kanjiRanks=[1185289422,913108616,756802989,3426702603,853918524,2682596396,2104703144,521116450];
  function rank(p,i,top) {
    if(top && hash(p,i+16,8,16)===2950067965 && (p[i]&0xffffff)===0xfe2775)
      return pipRanks.indexOf(hash(p,i,16,16))+1;
    if(!top && hash(p,i,8,16)===433043765 && (p[i+8+15*256+15]&0xffffff)===0xfe2775)
      return kanjiRanks.indexOf(hash(p,i+8,16,16))+1;
    const a=hash(p,i,8,16), b=hash(p,i+8,8,16), c=hash(p,i+16,8,16);
    const short=top ? c===2950067965 : a===433043765;
    const hundreds=short ? 0 : digits.get(a);
    const tens=digits.get(short && top ? a : b), ones=digits.get(short && top ? b : c);
    if (!(ones>=0) || tens===undefined || !(short || (hundreds===1 || hundreds===2))) return 0;
    if (short ? tens===0 : tens<0) return 0;
    const n=hundreds*100+Math.max(0,tens)*10+ones;
    return n<=256 ? n : 0;
  }
  // During a hit the HUD can shift up one pixel. The extended BP printer
  // also uses a digit at the left edge of the first duel card (row 3).
  const bpTiles = new Set([783693173,1427501082,2673541675,848615584,2170943151,
     1651070805,1589172881,2169145626,3234656354,1845790391]);
  function readFace(p,x,y,s) {
    if (hash(p,s+24,8,8)!==3897651133 || hash(p,s+40*256,8,8)!==1283060931) return;
    for (let row=0; row<3; row++) {
      const left=hash(p,s+(16+8*row)*256,8,8);
      if (left!==1400564037 && !(x===96 && y>=175 && y<=177 && row===1 && bpTiles.has(left))) return;
      if (hash(p,s+(8+8*row)*256+24,8,8)!==1097800581) return;
    }
    const h=hash(p,s+16*256+8,16,16);
    // The enemy card can show ranks with an intentionally empty crest.
    const mark=h===923343557 ? '' : crests.get(h);
    if (mark===undefined) return;
    const attack=rank(p,s,true), defense=rank(p,s+32*256+8,false);
    if (attack && defense) return {x,y,attack,defense,mark};
  }

  function faceFor({attack,defense,mark,back,badge},scale) {
    const dragon=back && window.DreamHD?.image?.('/packs/start-menu-dragon.webp');
    const key=[attack,defense,mark,back,badge,!!dragon,scale].join('/');
    if (faces.has(key)) return faces.get(key);
    const canvas=document.createElement('canvas');
    canvas.width=32*scale;canvas.height=(badge?16:48)*scale;
    const c=canvas.getContext('2d');
    c.scale(scale,scale);
    const gradient=(x,y,w,h,...stops)=>{
      const g=c.createLinearGradient(x,y,x+w,y+h);
      stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));return g;
    };
    const poly=(fill,...xy)=>{
      c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
      c.closePath();c.fillStyle=fill;c.fill();
    };
    const frame=(inset,r,fill)=>{
      const x=inset,y=inset,a=32-inset,b=(badge?16:48)-inset;
      poly(fill,x+r,y,a-r,y,a,y+r,a,b-r,a-r,b,x+r,b,x,b-r,x,y+r);
    };
    const round=(x,y,r,fill)=>{
      c.beginPath();c.arc(x,y,r,0,2*Math.PI);if(fill){c.fillStyle=fill;c.fill();}
    };
    const star=(x,y,r,fill)=>{
      const v=[];for(let j=0;j<10;j++){
        const a=j*Math.PI/5,f=r*(j%2 ? .45 : 1);v.push(x+Math.sin(a)*f,y-Math.cos(a)*f);
      }
      poly(fill,...v);
    };
    const ink='#090f20', gold=gradient(4,0,21,46,'#ad672d','#ffeda3','#c78642','#fff2be','#e89638','#ffdf8a');
    const paper=gradient(5,14,22,19,'#db9b48','#fff0bb','#fff9e2','#ffeabe','#d89f54');
    const seal=({'亀':['#f38628','#ad3519'],'界':['#2ba6e0','#104aa3'],'惑':['#22bfb2','#00625f'],
                 '魔':['#ad74fb','#4d2386'],'必':['#f64936','#9b0e22']})[mark]||['#395579','#101d35'];
    const glaze=gradient(5,badge?0:14,22,badge?16:20,...seal);
    const write=(txt,y,size,max,fill)=>{
      c.font='600 '+size+'px '+(fontReady?'DreamCardSeal,':'')+'"Hiragino Mincho ProN","Yu Mincho","PMingLiU",serif';
      c.textBaseline='middle';c.textAlign='center';c.fillStyle=fill;c.fillText(txt,16,y,max);
    };
    c.fillStyle=ink;c.fillRect(0,0,32,badge?16:48);
    frame(.86,1.95,gold);frame(1.67,1.55,ink);
    if (badge) {
      frame(1.9,1.4,glaze);
      for(const x of [5,27]) poly(gold,x-1.65,8,x,5.6,x+1.65,8,x,10.4);
      write(mark,8.35,12.6,15,'#fff8dc');
    } else {
      // Brocade and foil are painted once per face. The foreground type,
      // central school and rank pictograms occupy independent vertical bands.
      c.save();
      frame(1.96,1.3,back?gradient(0,4,26,40,'#ac151c','#ea5031','#6c0e1c'):glaze);c.clip();
      c.strokeStyle='rgba(255,238,176,.34)';c.lineWidth=.38;c.beginPath();
      for(let j=-10;j<=12;j++){
        c.moveTo(j*5,0);c.lineTo(j*5+40,48);c.moveTo(j*5,0);c.lineTo(j*5-40,48);
      }
      c.stroke();
      if(back){
        for(let k=0;k<2;k++){
          c.save();
          if(k){c.translate(32,48);c.rotate(Math.PI)}
          poly(gold,3,3,29,3,16,11.4);
          poly(ink,5,3.45,27,3.45,16,10.5);
          star(16,6.55,2.45,gold);
          for(const x of [10.8,21.2])round(x,5.4,.6,gold);
          c.restore();
        }
        round(16,24,13.7,ink);round(16,24,13.1,gold);round(16,24,12.45,ink);
        if(dragon){
          c.save();round(16,24,12.1);c.clip();
          c.drawImage(dragon,290,0,252,244,3.4,11.7,25.2,24.6);c.restore();
        }else{
          round(16,24,10.5,gradient(10,14,11,20,'#fff58f','#ff990f','#e7431b'));
          star(16,24,6.6,'#b01816');round(11.8,17.6,1.4,'#fffce1');
        }
      }else{
        poly(gold,0,0,32,0,32,14.8,25,14.8,16,13,7,14.8,0,14.8);
        poly(gradient(0,0,29,7,'#df431c','#a81316','#630d1b'),0,0,32,0,32,14,25,14,16,12.3,7,14,0,14);
        poly(gold,0,48,32,48,32,33.2,25,33.2,16,35,7,33.2,0,33.2);
        poly(gradient(30,35,-28,11,'#255da6','#102f68','#0d1b36'),0,48,32,48,32,34,25,34,16,35.7,7,34,0,34);
        for(const x of [3.7,28.3])poly(gold,x-1.2,24,x,19.4,x+1.2,24,x,28.6);
        round(16,24,10.75,ink);round(16,24,10.35,gold);round(16,24,9.8,ink);
        round(16,24,9.4,mark?paper:glaze);
        if(mark)write(mark,24.35,14.55,16.3,mark==='必'?'#bb161b':ink);
        c.textBaseline='alphabetic';c.textAlign='center';
        const value=(n,x,y)=>{
          // WebKit can drop a second constrained fillText on a clipped canvas.
          // Scale locally instead, keeping all three numerals visible.
          c.save();c.translate(x,y);c.font='900 12px Arial, sans-serif';
          const text=String(n), width=c.measureText(text)?.width || 0;
          if(width>18.7)c.scale(18.7/width,1);
          c.fillStyle='#2d0c11';c.fillText(text,.12,.42);
          c.fillStyle='#fffce8';c.fillText(text,0,0);c.restore();
        };
        const upper=attack>=100?6:attack>=10?7.8:10, lower=defense>=100?26:defense>=10?24.2:22;
        star(upper,8.1,4.15,'#721411');star(upper,8,3.92,'#fff4c1');
        star(upper,8,3.12,gradient(upper,6,0,5,'#ffed83','#ff9e00'));
        poly('#dafbff',lower-3.15,36.65,lower,36,lower+3.15,36.65,lower+2.9,40.45,lower+2.2,41.85,lower,43.35,lower-2.2,41.85,lower-2.9,40.45);
        poly('#49b3fc',lower-2.45,37.15,lower,36.65,lower+2.45,37.15,lower+2.2,40.45,lower,42.55,lower-2.2,40.45);
        poly('#2374c3',lower,36.65,lower+2.45,37.15,lower+2.2,40.45,lower,42.55);
        value(attack,attack>=100?19.6:attack>=10?19.85:19.35,12.05);
        if(defense)value(defense,defense>=100?12.4:defense>=10?12.15:12.65,44.45);
      }
      c.restore();
    }
    if(faces.size>=48)faces.delete(faces.keys().next().value);
    faces.set(key,canvas);return canvas;
  }

  // Two darkened versions of the card back appear while a turn fades out.
  // Validate all 1,536 pixels after palette reduction before replacing it.
  function darkBack(p,start,light) {
    const red=light===0x004e99?0x00076c:-1;
    let h=2166136261;
    for(let y=0;y<48;y++,start+=256)for(let i=start;i<start+32;i++){
      const c=p[i]&0xffffff,v=c===0?0:c===light?1:c===red?2:-1;
      if(v<0)return false;
      h=Math.imul(h^v,16777619);
    }
    return (h>>>0)===(red<0?3126366744:3356783194);
  }

  // Deal animations upload rows in batches. Each completed strip can be
  // replaced independently. Never paint an unfinished band or infer a value.
  const reverseRows=[1237395230,1641264212,4249886286,2687284481,3720474207,395504151];
  function deal(p,x,y,s,paint) {
    if(hash(p,s,8,8)===2587637627){
      let lines=0;
      while(lines<48 && hash(p,s+lines*256,32,8)===reverseRows[lines/8])lines+=8;
      if(lines)paint({x,y,back:true,lines});
      return;
    }
    if(hash(p,s+24,8,8)!==3897651133 || hash(p,s+8*256+24,8,8)!==1097800581)return;
    const attack=rank(p,s,true);if(!attack)return;
    let mark='';
    if([16,24].every(i=>hash(p,s+i*256,8,8)===1400564037 && hash(p,s+i*256+24,8,8)===1097800581))
      mark=crests.get(hash(p,s+16*256+8,16,16)) || '';
    const lines=mark?32:16;
    paint({x,y,attack,mark,lines});
  }

  // The read-only Scouter helper has a separate post-frame draw. Preserve its
  // 24 outcome IDs, duplicate outcomes, lock timing and choice index. A stale
  // poll must not cover an already flipped face or the next scene.
  const fateNames=['Vegeta','Vegeta','Bulma','Korin','Bulma','Korin','Oolong','Oolong',
    'Yemma','Porunga','Ginyu','Frieza','Roshi','Roshi','Roshi','Grandpa',
    'Guldo','Guldo','Grandpa','Miss','Oolong','Cui','Ginyu','Miss'];
  const fateArt={Vegeta:'vegeta-story',Bulma:'bulma-portrait',Korin:'korin-portrait',
    Oolong:'oolong-portrait',Yemma:'yemma-portrait',Porunga:'porunga-portrait',
    Ginyu:'ginyu-story',Frieza:'frieza-hud',Grandpa:'grandpa-gohan-portrait',Cui:'cui-story'};
  // Full 32x48 palette-independent fingerprints of the supplied native atlas.
  const revealed=new Map([[2265614170,'Vegeta'],[341968314,'Bulma'],[2453426556,'Korin'],
    [1272483429,'Oolong'],[4261332890,'Yemma'],[1216921611,'Porunga'],[3682577593,'Ginyu'],
    [1301557753,'Frieza'],[2848338908,'Roshi'],[3723303516,'Grandpa'],[1082873167,'Guldo'],
    [4123862295,'Miss'],[4076080189,'Cui'],[188146425,'Bulma']]);
  function fateHash(p,start){
    const ids=new Map();let h=2166136261;
    for(let j=0;j<48;j++,start+=256)for(let k=start;k<start+32;k++){
      const v=p[k]&0xffffff;
      if(!ids.has(v)){if(ids.size>=8)return -1;ids.set(v,ids.size);}
      h=Math.imul(h^ids.get(v),16777619);
    }
    return h>>>0;
  }
  // Two portraits are absent from the image pack. These scale-independent
  // drawings follow the glasses, beard and four-eye markings in the atlas.
  function fateDrawing(c,name,poly,round,gradient){
    const line=(fill,d,width=.46)=>{
      const path=new Path2D(d);
      if(fill){c.fillStyle=fill;c.fill(path)}
      if(width){c.strokeStyle='#211526';c.lineWidth=width;c.stroke(path)}
    };
    const oval=(x,y,a,b,col,stroke=.42,angle=0)=>{
      c.beginPath();c.ellipse(x,y,a,b,angle,0,2*Math.PI);
      c.fillStyle=col;c.fill();
      if(stroke){c.strokeStyle='#211526';c.lineWidth=stroke;c.stroke()}
    };
    if(name==='Roshi'){
      const skin=gradient(11,6,8,24,'#fff0ba','#ffbd82','#cf6232');
      const beard=gradient(8,20,11,14,'#fffef4','#f8f6e9','#afb7c3');
      oval(5.5,19,2.6,4.1,skin);oval(26.5,19,2.6,4.1,skin);
      oval(16,16,10.7,11.4,skin);
      oval(13,7.8,2.8,1.05,'rgba(255,255,255,.61)',0,-.4);
      line(beard,'M6.6 20 Q5 28 9 29 L9 31 11 30 Q14 35 16 35 Q21 34 23 30 L24 31 24 29 Q28 27 25 20Z');
      oval(16,25.5,4.1,3.6,'#601530');oval(16,27.2,2.55,1.4,'#ed6473',0);
      line(beard,'M16 20 Q10 18 6 25 L9 24 8 26 Q14 25 16 23 Q19 25 24 26 L23 24 26 25 Q22 19 16 20Z');
      line(skin,'M15 17 Q12 22 16 22 Q19 22 17 18');
      c.fillStyle='#c5182b';c.fillRect(11,16,10,1);
      for(const x of [10.2,21.8]){
        oval(x,16.8,5.55,5.55,'#d72032');oval(x,16.8,4.45,4.4,gradient(x,13,0,8,'#332446','#050d22'));
        round(x-1.7,15.1,1.05,'#fff');round(x-.15,14.25,.38,'#fff');
      }
    }else if(name==='Guldo'){
      const skin=gradient(5,5,22,28,'#dbff97','#84ce52','#347d2e');
      oval(16,21,13.3,12.2,skin);
      line(skin,'M5 23 C4 8 8 6 16 6 C25 6 28 10 27 23 Q28 31 16 31 Q5 31 5 23Z');
      oval(16,9.2,5.5,1.7,'#cbf699',0);
      for(const x of [4.5,27.5]){oval(x,17,2.1,3.75,'#f8ffbf');round(x,17,.95,'#251b21');}
      for (const [x,d] of [[10.3,1],[21.7,-1]]){
        oval(x,18,4.4,3.5,'#fffee8',.52,d*.28);round(x+d*.4,18.35,1.35,'#1e1020');round(x+.2,17.9,.35,'#fff');
      }
      line(skin,'M5.6 13 Q9 12 15.5 16 L13 17 Q10 15 5.6 14Z');
      line(skin,'M26.4 13 Q23 12 16.5 16 L19 17 Q22 15 26.4 14Z');
      line(null,'M13 22 Q16 20 19 22 M10 24 Q16 27 22 24 M13 27 Q16 28 19 27');
      line('#fff8cb','M2 25 Q16 39 30 25 L30 35 2 35Z');
    }else if(name==='Miss'){
      round(16,19.5,10.75,'#862632');
      line('#fff3d5','M8 14 10.5 11.5 16 17 21.5 11.5 24 14 18.5 19.5 24 25 21.5 27.5 16 22 10.5 27.5 8 25 13.5 19.5Z',0);
    }
  }
  function fateFace(name,scale) {
    const hd=window.DreamHD, path=fateArt[name]&&'/packs/'+fateArt[name]+'.webp';
    const art=path&&hd?.image?.(path);
    if(path&&!art)hd?.want?.(path);
    const key='fate/'+name+'/'+scale;
    if(faces.has(key))return faces.get(key);
    const f=document.createElement('canvas');f.width=32*scale;f.height=48*scale;
    const c=f.getContext('2d');c.scale(scale,scale);
    const gradient=(x,y,w,h,...colors)=>{
      const g=c.createLinearGradient(x,y,x+w,y+h);
      colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
    };
    const poly=(fill,...xy)=>{
      c.beginPath();c.moveTo(xy[0],xy[1]);for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
      c.closePath();c.fillStyle=fill;c.fill();
    };
    const round=(x,y,r,col)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=col;c.fill()};
    const gold=gradient(1,1,30,45,'#b06a29','#ffef9c','#db9640','#fff6c4','#d98632');
    const gem=({Bulma:'#008f91',Korin:'#4378a9',Frieza:'#702c93',Ginyu:'#59298c',
       Oolong:'#ad4074',Porunga:'#096547',Guldo:'#468732',Miss:'#881528'})[name]||'#aa381d';
    c.fillStyle='#050e1b';c.fillRect(0,0,32,48);
    poly(gold,3,.7,29,.7,31.3,3,31.3,45,29,47.3,3,47.3,.7,45,.7,3);
    poly('#101832',3,1.6,29,1.6,30.4,3,30.4,45,29,46.4,3,46.4,1.6,45,1.6,3);
    c.fillStyle=gradient(0,0,30,42,'#12192b',gem,'#10152d');c.fillRect(2,2,28,44);
    c.save();c.beginPath();c.rect(2,4,28,30);c.clip();
    if(art){
      const w=art.naturalWidth||art.width,h=art.naturalHeight||art.height;
      const s=Math.min(w,h),zoom=['Bulma','Korin','Grandpa','Yemma','Oolong'].includes(name) ? .86 : 1;
      c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
      c.drawImage(art,(w-s*zoom)/2,0,s*zoom,s*zoom,1,4,30,30);
    }else if(path){
      c.fillStyle='#fff3d5';c.font='bold 17px Georgia,serif';c.textAlign='center';c.fillText(name[0],16,25);
    }else fateDrawing(c,name,poly,round,gradient);
    c.restore();
    c.fillStyle=gold;c.fillRect(2,3.45,28,.6);c.fillRect(2,34,28,.7);
    for(const x of [2.4,29.6])poly(gold,x-1.45,34.3,x,32.75,x+1.45,34.3,x,35.85);
    c.save();c.translate(16,43.1);c.textAlign='center';c.font='700 8px Arial, sans-serif';
    const w=c.measureText(name).width;if(w>26)c.scale(26/w,1);
    c.fillStyle='#080c1a';c.fillText(name,.14,.38);c.fillStyle='#fff8da';c.fillText(name,0,0);c.restore();
    if(!path||art){if(faces.size>=48)faces.delete(faces.keys().next().value);faces.set(key,f);}
    return f;
  }
  let preview=false,lastReveal=null;
  const gridFade=new Map([[0xa5d8f7,0],[0x229eea,.28],[0x004e99,.58],[0x001d56,.81]]);
  function revealFate(p,paint) {
    preview=false;
    const grid=painted.filter(c=>c.back&&!c.lines&&(c.y===40||c.y===104)&&c.x>=48&&c.x%48===0);
    if(grid.length===8){preview=!grid.some(c=>c.fade);lastReveal=null;return;}
    if(grid.length&&grid.length<7){lastReveal=null;return;}
    // The native chosen portrait is 32x32 plus two plain eight-pixel bars.
    // Check the exact bars and the full fingerprint before replacing a face.
    if(!grid.length){
      const a=p[40*256+48]&0xffffff;
      if(a!==0xa4003b&&a!==0x229eea){lastReveal=null;return;}
    }
    for(const y of [40,104])for(const x of [48,96,144,192]){
      const s=y*256+x,color=p[s]&0xffffff;
      if(color===0xa4003b && (p[s+258]&0xffffff)===0x229eea && fateHash(p,s)===1684946909){
        paint({back:true,x,y,fade:.28});continue;
      }
      if(!gridFade.has(color)||(p[s+31]&0xffffff)!==color||(p[s+47*256]&0xffffff)!==color||
          (p[s+47*256+31]&0xffffff)!==color||(p[s+7*256+15]&0xffffff)!==color)continue;
      if(!grid.length&&color===0xa5d8f7)continue;
      // In the two darkest ticks the palette collapses to 2–3 colours.
      // Only carry a confirmed face at this same square while all seven
      // other slots still have their exact faded dragon backs.
      const fadedSame=grid.length===7&&gridFade.get(color)>.5&&lastReveal?.x===x&&lastReveal?.y===y;
      const name=revealed.get(fateHash(p,s))||(fadedSame?lastReveal.name:null);
      if(name){lastReveal={x,y,name};paint({x,y,fate:name,fade:gridFade.get(color)});}
    }
  }
  const scouter=window.DreamScouter;
  if(scouter)scouter.draw=function(ctx,w,h) {
    if(!preview)return;
    const board=scouter.inspect?.();
    if(!board||board.cards.length!==8||board.cards.some(v=>!fateNames[v]))return;
    const scale=Math.min(6,Math.max(3,Math.ceil(w/256)));
    ctx.save();ctx.scale(w/256,h/240);ctx.imageSmoothingEnabled=true;
    const space=window.DreamHD?.space;
    board.cards.forEach((id,i)=>{
      const x=48+(i%4)*48,y=40+Math.floor(i/4)*64;
      // The cursor blinks independently of the board polling interval.
      // Restore its narrow lane before painting the stable selection.
      if(space){
        const a=space.width/256,b=space.height/240;
        ctx.drawImage(space,(x+10)*a,(y-10)*b,12*a,10*b,x+10,y-10,12,10);
      }
      ctx.drawImage(fateFace(fateNames[id],scale),x,y,32,48);
      if(i===board.selected){
        ctx.lineWidth=2.5;ctx.strokeStyle='#080e20';ctx.strokeRect(x-2,y-2,36,52);
        ctx.lineWidth=1.5;ctx.strokeStyle='#fff096';ctx.strokeRect(x-2,y-2,36,52);
        ctx.beginPath();ctx.moveTo(x+12,y-9);ctx.lineTo(x+20,y-9);ctx.lineTo(x+16,y-4);ctx.closePath();
        ctx.lineWidth=1;ctx.strokeStyle='#090f20';ctx.fillStyle='#fff096';ctx.stroke();ctx.fill();
      }
    });
    if(board.phase===3){
      ctx.fillStyle='#101f36';ctx.fillRect(67,166,170,53);
      ctx.textAlign='left';ctx.font='700 8px Arial, sans-serif';
      ctx.fillStyle='#ffe49d';ctx.fillText('All 8 cards revealed.',76,185);
      ctx.fillStyle='#fff';ctx.fillText('Press B to choose a card.',76,201);
    }
    ctx.restore();
  };

  function draw(ctx,pixels,w,h) {
    latest=[];painted=[];preview=false;
    if (!pixels || pixels.byteLength!==256*240*4 || pixels.byteOffset%4) return false;
    const p=new Uint32Array(pixels.buffer,pixels.byteOffset,256*240);
    const scale=Math.min(6,Math.max(3,Math.ceil(w/256)));
    const paint=card=>{
      painted.push(card);
      const x=card.x*w/256, y=card.y*h/240, width=32*w/256, height=(card.badge?16:48)*h/240;
      const face=card.fate?fateFace(card.fate,scale):faceFor(card,scale);
      if(card.lines)ctx.drawImage(face,0,0,face.width,card.lines*scale,x,y,width,card.lines*h/240);
      else ctx.drawImage(face,x,y,width,height);
      if(card.fade){
        ctx.save();ctx.fillStyle='rgba(0,0,0,'+card.fade+')';ctx.fillRect(x,y,width,height);ctx.restore();
      }
    };
    for(let y=0;y<=192;y+=8){
      for(let x=0;x<=224;x+=8){
        const s=y*256+x;
        const light=p[s+280]&0xffffff;
        if((light===0x004e99||light===0x001d56) && (p[s+24]&0xffffff)===0 && darkBack(p,s,light)){
          paint({x,y,back:true,fade:light===0x004e99 ? .58 : .81});x+=24;continue;
        }
        if((p[s+24]&0xffffff)!==0xfe2775 || light!==0xa5d8f7)continue;
        if((p[s]&0xffffff)===0xfe2775 && hash(p,s,8,8)===2587637627 && hash(p,s,32,48)===2698707028){
          paint({x,y,back:true});x+=24;continue;
        }
        const face=readFace(p,x,y,s);
        if(!face){deal(p,x,y,s,paint);continue;}
        const {attack,defense,mark}=face;
        latest.push({x,attack,defense,mark});paint(face);x+=24;
      }
    }
    for(const y of [175,177])for(const x of [96,128]){
      const face=readFace(p,x,y,y*256+x);if(!face)continue;
      const {attack,defense,mark}=face;latest.push({x,attack,defense,mark});paint(face);
    }
    for(const [x,y] of [[16,208],[208,208],[16,207],[208,207],[16,209],[208,209],[32,64]]){
      const mark=crests.get(hash(p,y*256+x+8,16,16));if(mark)paint({x,y,mark,badge:true});
    }
    revealFate(p,paint);
    return painted.length>0;
  }
  window.DreamHDCards={draw,inspect:()=>latest.map(c=>({...c})),audit:()=>painted.map(c=>({...c}))};
})();
