/* HD interface for the illustrated cartridge. Native game state and actions
   remain authoritative. Coordinates are expressed in the NES video grid. */
(() => {
 'use strict';
 const g=window, gold='#ffd388', cream='#fff4de', ice='#b4cae5', dim='#7790ad', red='#ff804f', teal='#70e5d0';
 const PAPER=0xffa5d8f7, EDGE=0xff7081ff, PTR=0xff7b1eb7;
 const metrics={panels:0,stats:0,duels:0,groups:0,errors:0},records=new WeakMap();
 const faces=new Map([[165925821,'gohan-story'],[2649283463,'krillin-hud'],[56371403,'tien-hud'],[4062272084,'chiaotzu-hud'],[923121809,'yamcha-hud']]);
 for(const [hash,source] of [[186747449,165925821],[2611485419,2649283463],[155545911,56371403],[2794215024,4062272084],[3029044197,923121809]])faces.set(hash,faces.get(source));
 faces.set(1301805943,'ssj');faces.set(1615998835,'ssj');
 const at=(p,x,y)=>p[(y<<8)+x];
 const isTxt=(t,y)=>t.text&&t.y===y;
 const cell=(l,y,x,end)=>l.filter(t=>isTxt(t,y)&&t.x>=x&&t.x<end).map(t=>t.text).join(' ');
 const pointer=(p,x,y)=>{
   for(let j=y;j<y+8;j++)for(let i=x;i<x+8;i++)if(at(p,i,j)===PTR||at(p,i,j)===0xffc5ccff)return true;
   return false;
 };
 function rect(c,x,y,w,h,r,fill,stroke,sw=.55){
   c.beginPath();c.roundRect(x,y,w,h,r);
   if(fill){c.fillStyle=fill;c.fill()}
   if(stroke){c.strokeStyle=stroke;c.lineWidth=sw;c.stroke()}
 }
 function line(c,x,y,a,b,col='#384760',size=.54){
   c.strokeStyle=col;c.lineWidth=size;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();
 }
 function text(c,msg,x,y,width,size=8.5,color=cream,weight=650,align='left'){
   if(msg==null||msg===''||width<1)return;
   c.textBaseline='middle';c.textAlign=align;c.fillStyle=color;c.font=weight+' '+size+'px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif';
   // WebKit can drop an entire run when a three-digit slot is slightly
   // wider than the column. Fit it explicitly, including the last slot.
   const value=String(msg),length=c.measureText(value).width;
   if(length>width){
     c.save();c.translate(x,y+.3);c.scale(width/length,1);
     c.fillText(value,0,0);c.restore();
   }else c.fillText(value,x,y+.3);
 }
 function shell(c,x,y,w,h){
   // Opaque rectangular underlay also removes every corner of the previous border.
   c.fillStyle='#060e20';c.fillRect(x,y,w,h);
   const grad=c.createLinearGradient(x,y,x+w*.33,y+h);
   grad.addColorStop(0,'#1c3150');grad.addColorStop(.6,'#0f2038');grad.addColorStop(1,'#0a162b');
   rect(c,x+.6,y+.6,w-1.2,h-1.2,3.1,grad,'#ba945c',.68);
   line(c,x+4,y+1,x+Math.min(40,w*.32),y+1,gold,1);
   metrics.panels++;
 }
 function pointerMark(c,x,y,down=false){
   c.save();c.translate(x,y);if(down)c.rotate(Math.PI/2);
   c.beginPath();c.moveTo(-2.5,-3.5);c.lineTo(2.8,0);c.lineTo(-2.5,3.5);c.closePath();c.fillStyle=gold;c.fill();
   c.restore();
 }
 function option(c,x,y,w,msg,on){
   if(on){
     rect(c,x,y-6.8,w,13.6,2.8,'#78402a','#fcac58',.6);
     pointerMark(c,x+5.3,y);
   }
   text(c,msg,x+10,y,w-11.6,8.9,on?'#fff8e9':ice,on?780:650);
 }
 // Native text clears from left to right in 64-pixel batches. During
 // those intermediate frames retain only the immediately preceding matching
 // line. A cold replay with no prior frame can still describe the same event.
 const lastMessage=new WeakMap(),lastCursor=new WeakMap();
 function battleMessage(c,p,l){
   const rows=l.filter(t=>t.text&&t.y>=176&&t.y<=208);
   const prior=lastMessage.get(c);
   if(!rows.length){lastMessage.delete(c);shell(c,17,162,222,62);return}
   let display=rows;
   const first=rows[0];
   if(first.x>=96||first.y>176){
     const tail=t=>prior?.some(u=>u.y===t.y&&u.text.endsWith(t.text));
     if(rows.every(tail))display=prior;
     else if(first.y===176&&first.x===96){
       const start=first.text;
       let msg;
       if(/^(at|t)?tacks all$/.test(start))msg='All enemies are under attack!';
       else if(/^(at|t)?tacks$/.test(start))msg='Attacking '+(rows[1]?.text||'');
       else if(start==='dged the')msg='Attack dodged!';
       else if(/^(too)?k no$/.test(start))msg='No damage!';
       display=msg?[{x:32,y:176,text:msg}]:[];
     }
   }else lastMessage.set(c,rows);
   if(display.length)dialogue(c,p,display,17,162,222,62);
   else shell(c,17,162,222,62);
 }
 function dialogue(c,p,l,x,y,w,h){
   const list=l.filter(t=>t.text&&t.x>=x&&t.x<x+w&&t.y>=y&&t.y<y+h);
   if(!list.length)return;
   const isIntro=y===98;
   const options=list.filter(t=>list.some(r=>t!==r&&t.y===r.y));
   const signature=options.map(t=>t.text).join('/');
   let selected=list.find(t=>pointer(p,t.x-8,t.y));
   if(selected&&signature)lastCursor.set(c,{signature,x:selected.x,y:selected.y,ttl:15});
   if(!selected&&signature){
     const prev=lastCursor.get(c);
     if(prev?.signature===signature&&prev.ttl-- > 0)selected=list.find(t=>t.x===prev.x&&t.y===prev.y);
   }
   shell(c,x,y,w,h);
   const hasTitle=isIntro&&list[0].text==='To Namek';
   for(const t of list){
     const title=hasTitle&&t.y===112,cy=t.y+3.5;
     const other=list.find(v=>v.y===t.y&&v.x>t.x);
     const start=Math.max(x+9,t.x),limit=Math.min(x+w-8,other?other.x-11:256);
     if(selected===t)pointerMark(c,start-5,cy);
     if(title)line(c,start,cy+6,x+w-10,cy+6,'#8b6d46');
     text(c,t.text,start,cy,limit-start,title?10.7:(isIntro?9.75:9.45),title?gold:cream,title?800:580);
   }
   const mx=x<128&&x+w>128?128:x+Math.floor(w/2);
   if(!selected&&(pointer(p,mx-4,y+h-9)||pointer(p,mx-4,y+h-6)))pointerMark(c,mx,y+h-3.6,true);
 }
 function action(c,p,l,choice){
   const opts=l.filter(t=>t.text&&t.x===32&&t.y>=176&&t.y<=208);
   if(!opts.length)return;
   shell(c,17,162,62,62);
   for(const t of opts){
     const sel=choice?choice.kind==='action'&&choice.y===t.y:pointer(p,22,t.y);
     option(c,20,t.y+4,56,t.text,sel);
   }
 }
 function fieldMenu(c,p,l,pixels){
   const opts=l.filter(t=>t.text&&t.x>=96&&t.y>=176&&t.y<=208);
   const crew=[];
   for(let y=168;y<=200;y+=16)for(let x=24;x<=56;x+=16){
     const key=faces.get(g.DreamPatternTools.pixelHash(pixels,[x,y,16,16]));
     if(!key)continue;
     const url=key==='ssj'?'/packs/wide64-v21-nameplates-v2.png':'/packs/'+key+'.webp';
     const im=g.DreamHD?.image?.(url);
     if(!im)g.DreamHD?.want?.(url);
     crew.push({im,x,y,key});
   }
   if(crew.length||opts.length){
     // The field's horizontal split can leak a scanline of the old frame.
     c.fillStyle='#070f21';c.fillRect(0,160,256,2);
   }
   if(crew.length){
     shell(c,17,162,62,62);
     for(const a of crew){
       const x=a.x+(crew.some(f=>f.x===56)?0:8),y=a.y;
       rect(c,x,y,16,16,1.5,'#1a2238','#ad8a5a');
       if(a.im){
         if(a.key==='ssj')c.drawImage(a.im,750,719,400,467,x+.5,y+.5,15,15);
         else c.drawImage(a.im,x+.5,y+.5,15,15);
       }else text(c,a.key==='ssj'?'SS':a.key[0].toUpperCase(),x+8,y+8,14,8.5,gold,750,'center');
     }
   }
   if(!opts.length)return crew.length>0;
   if(!crew.length&&at(p,24,168)===PAPER)shell(c,17,162,62,62);
   shell(c,81,162,158,62);
   for(const t of opts)option(c,t.x-9,t.y+4,64,t.text,pointer(p,t.x-8,t.y));
 }
 function cardPointer(c,p){
   for(let x=80;x<=208;x+=32){
     let count=0;
     for(let y=164;y<176;y++)for(let i=x;i<x+8;i++){
       const k=at(p,i,y);
       if(k===PTR||k===EDGE||k===0xffc5ccff)count++;
     }
     if(count<10)continue;
     c.fillStyle='#070f21';c.fillRect(80,164,160,12);
     pointerMark(c,x+16,170,true);
     return x;
   }
 }
 function skill(c,p,l,pixels){
   // Preserve the independently matched portrait and school badge.
   const known=g.DreamPatternTools.pixelHash(pixels,[32,32,32,32])===8245059;
   const key='/packs/piccolo-hud.webp',im=known&&g.DreamHD?.image?.(key);
   if(known&&!im)g.DreamHD?.want?.(key);
   shell(c,17,18,222,125);
   if(im)c.drawImage(im,32,32,32,32);
   else {
     const piece=document.createElement('canvas');piece.width=piece.height=32;
     const src=piece.getContext('2d');
     src.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer,pixels.byteOffset,245760),256,240),-32,-32);
     c.drawImage(piece,32,32);
   }
   text(c,'BE',48,97,30,9,teal,700,'center');
   text(c,cell(l,104,24,72)||'\u2014',48,109,32,8.5,cream,700,'center');
   line(c,68,25,68,135);
   
   for(const y of [32,48,64,80,96,112,128]){
     const label=cell(l,y,80,200);if(!label)continue;
     const cy=y+4,on=pointer(p,70,y)||pointer(p,72,y);
     if(on)rect(c,71,cy-6.5,164,13,2,'#733b24','#ffbd71');
     text(c,label,80,cy,112,9.3,y===32?gold:cream,y===32?800:640);
     text(c,cell(l,y,200,240),229,cy,34,9.2,gold,720,'right');
     if(y===32)line(c,76,43,230,43,'#907247');
     else if(on)pointerMark(c,75,cy);
   }
 }
 function fullDigits(c,value,x,y,width,size=8.8,col=cream){
   const digits=String(value??'');
   if(digits.length<=11)text(c,digits,x,y,width,size,col,730,'center');
   else{
     text(c,digits.slice(0,-10),x,y-3.6,width,7.35,col,750,'center');
     text(c,digits.slice(-10),x,y+3.6,width,7.35,col,750,'center');
   }
 }
 function status(c,p,l,exact=[],choice,battle){
   const names=[48,112,176].map(x=>l.filter(t=>isTxt(t,24)).flatMap(t=>t.cells||[t]).filter(t=>t.x>=x&&t.x<x+56).map(t=>t.text).join(''));
   if(!names.some(Boolean))return;
   // HP, BP and BE share column positions even when the party scrolls.
   shell(c,15,10,226,85);
   const header=cell(l,16,24,224);
   const heading=/^Enemy .* of /.test(header)?header:'';
   const target=battle?.selected>=0?battle.selected+1+(battle.offset||0):null;
   if(heading){
     const caption=target?'ENEMY  '+target+'  /  '+battle.total:heading;
     text(c,caption,128,15.7,185,6.9,gold,760,'center');
   }
   for(const [label,y,col] of [['HP',41,teal],['BP',64,gold],['BE',83,ice]])text(c,label,29,y,17,8.25,col,800,'center');
   for(let i=0;i<3;i++){
     const x=48+i*64,cx=x+25;
     if(i)line(c,x-7,24,x-7,87);
     if(!names[i])continue;
     const sel=!heading&&(choice?choice.kind==='fighter'&&choice.x===x-8:pointer(p,x-8,24));
     if(sel){rect(c,x-5,21,60,12,2.1,'#804324','#feb75d');pointerMark(c,x,27)}
     text(c,names[i],cx+(sel?2:0),27,sel?47:57,9.45,sel?cream:gold,770,'center');
     const hp=cell(l,32,x,x+56),max=cell(l,40,x,x+56);
     const bar=Math.max(0,Math.min(1,Number(hp)/Number(max)));
     text(c,(hp||'\u2014')+(max?' / '+max:''),cx,40,57,8.5,cream,700,'center');
     rect(c,cx-24,45.5,48,2.2,1.1,'#334866');
     if(bar)rect(c,cx-24,45.5,48*bar,2.2,1.1,bar<.25?red:teal);
     const row=exact.find(r=>r.x===x);
     if(row?.superSaiyan)text(c,row.stageII?'SSJ II \u00d710,000':'SSJ I \u00d7100',cx,53,57,6.4,'#ff9c66',750,'center');
     fullDigits(c,row?.bp??cell(l,56,x,x+56),cx,64,57);
     line(c,cx-25,74,cx+25,74);
     const be=cell(l,72,x,x+56),beMax=cell(l,80,x,x+56);
     text(c,(be||'\u2014')+(beMax?' / '+beMax:''),cx,83,56,8.1,ice,670,'center');
   }
   if(at(p,16,25)===0xff000000)text(c,'\u2039',19,27,6,11,ice,800,'center');
   if(at(p,232,25)===0xff000000)text(c,'\u203a',236,27,6,11,ice,800,'center');
   metrics.stats++;
 }
 function listStats(c,p,l,exact=[]){
   shell(c,0,10,256,215);
   for(const [label,x] of [['HP',102],['BP',164],['BE',218]])text(c,label,x,20,33,8.6,gold,800,'center');
   for(let y=32;y<=224;y+=24){
     const name=cell(l,y,24,80);if(!name)continue;
     const on=pointer(p,16,y),cy=y+7;
     if(on){rect(c,6,cy-10,244,20,3,'#6d3927','#f3a45b');pointerMark(c,14,cy)}
     else line(c,11,cy-11,245,cy-11);
     text(c,name,22,cy,49,9.2,cream,700);
     const hp=cell(l,y,80,136),max=cell(l,y+8,80,136);
     text(c,(hp||'\u2014')+(max?' / '+max:''),102,cy,54,8.5,teal,680,'center');
     fullDigits(c,exact.find(r=>r.y===y)?.bp??cell(l,y,136,192),164,cy,57,8.6);
     const be=cell(l,y,192,240),beMax=cell(l,y+8,192,240);
     text(c,(be||'\u2014')+(beMax?' / '+beMax:''),218,cy,45,8,ice,680,'center');
   }
 }
 function duel(c,p,l,state){
   for(const x of [48,160]){
     const target=g.DreamWide64EnemyInfo;
     const val=state&&target?.nativeHud?.(state.pixels,x)?target.decodeHud(state.data,x===48?0:32):null;
     const hp=val?(val.invulnerable?'INVULN':val.hp):cell(l,184,x,x+48);
     const bp=val?val.bp:cell(l,200,x,x+48);
     const be=cell(l,216,x,x+48);
     c.save();c.beginPath();c.rect(x,176,48,48);c.clip();
     shell(c,x,176,48,48);
     for(const [label,y,col] of [['HP',182,teal],['BP',193,gold],['BE',217,ice]])text(c,label,x+3,y,11,6.9,col,780);
     text(c,hp||hp===0?hp:'\u2014',x+45,182,30,8.25,cream,750,'right');
     fullDigits(c,bp||'\u2014',x+24,201.8,43,8.45);
     line(c,x+3,210.5,x+45,210.5);
     text(c,be||'\u2014',x+45,217,29,8.05,cream,700,'right');
     c.restore();
   }
   metrics.duels++;
 }
 function roster(c,b){
   if(!b||b.original||b.phase<2||b.phase>9||!b.enemies?.length)return;
   const pick=b.enemies.find(e=>e.index===b.selected)||b.enemies.find(e=>e.alive)||b.enemies[0];
   const art=g.DreamHD?.portrait?.(g.DreamLargeBattle.portrait(pick.type));
   c.fillStyle='#060e20';c.fillRect(0,94,256,68);
   text(c,b.total+' OPPONENTS    \u00b7    '+b.remaining+' REMAINING',128,100,246,7.45,gold,750,'center');
   const left=art?45:5,cols=b.total>40?20:10,step=(251-left)/cols;
   const dy=Math.min(26,55/Math.ceil(b.enemies.length/cols)),height=Math.min(17,dy-1);
   if(art){
     rect(c,4,107,38,38,3,'#142744',gold);
     c.drawImage(art,5,108,36,36);
     text(c,'#'+(pick.index+1+(b.offset||0)),23,152,38,8.8,gold,760,'center');
   }
   for(const e of b.enemies){
     const x=left+e.index%cols*step,y=105+Math.floor(e.index/cols)*dy,selected=e.index===b.selected;
     rect(c,x+.35,y,step-.7,height,1.25,selected?'#f7bf65':e.alive?'#1b3657':'#0e182b');
     if(!e.alive)line(c,x+1,y+height-.5,x+step-1,y+.5,'#903f3d');
     text(c,e.index+1+(b.offset||0),x+step/2,y+height/2,step-1.4,cols===20?6.1:7.7,selected?'#30160e':e.alive?cream:dim,720,'center');
   }
   metrics.groups++;
 }
 function reward(c,p,l,value){
   if(value!=null)l=[...l.filter(r=>r.y!==48),{x:32,y:48,text:value+' BP!'}];
   dialogue(c,p,l,17,18,222,78);
   if(cell(l,64,32,230)!=='Training complete!')return;
   const who=cell(l,32,32,230).replace(/ gained$/,'');
   const key=({Gohan:'gohan-story',Krillin:'krillin-hud',Yamcha:'yamcha-hud',Chaozu:'chiaotzu-hud',Tien:'tien-hud',Piccolo:'piccolo-hud'})[who];
   // The underlying training prompt is only partially erased in the source.
   if(cell(l,96,32,230)==='you earn!'){
     c.fillStyle='#070f21';c.fillRect(31,96,74,8);
   }
   if(!key)return;
   const url='/packs/'+key+'.webp',im=g.DreamHD?.image?.(url);
   if(!im)g.DreamHD?.want?.(url);
   shell(c,16,104,56,57);
   if(im)c.drawImage(im,20,108,48,48);
   else text(c,who,44,131,50,10,gold,700,'center');
   c.fillStyle='#070f21';c.fillRect(79,168,25,8);
   shell(c,17,162,62,62);
   text(c,who,48,192,55,9.2,gold,700,'center');
 }
 function tint(c,amount,wide){
   c.fillStyle='rgba(0,0,0,'+amount+')';c.fillRect(15,10,226,85);c.fillRect(17,162,wide?222:62,62);
 }
 function draw(c,pixels,w,h,l){
   records.delete(c);
   
   const p=new Uint32Array(pixels.buffer,pixels.byteOffset,61440);
   const bg=at(p,22,13),shade=bg===0xff004e99 ? .58 : bg===0xff001d56 ? .81 : 0;
   const top=(cell(l,32,24,40).startsWith('H')&&cell(l,56,24,40)==='BP')||(shade&&cell(l,24,48,232));
   const list=cell(l,16,80,96)==='HP'&&cell(l,16,136,152)==='BP';
   const fight=cell(l,176,48,64)==='HP'&&cell(l,176,160,176)==='HP';
   const actions=cell(l,176,32,40)==='Battle',prize=cell(l,32,32,230).endsWith('gained');
   const field=!actions&&!prize&&at(p,22,162)===EDGE&&at(p,80,162)!==EDGE&&at(p,90,162)!==EDGE;
   const wide=shade&&top&&[32,80,210].every(x=>at(p,x,166)===bg);
   const r={p,pixels,w,h,l,top,list,fight,actions,prize,shade,wide};
   if(top||list||fight||actions||prize||field)records.set(c,r);
   c.save();c.scale(w/256,h/240);
   try{
     if(top)status(c,p,l,[],null,g.DreamLargeBattle?.inspect?.());
     else if(list)listStats(c,p,l);
     else if(prize)reward(c,p,l);
     else if(cell(l,32,80,168).toLowerCase().includes('super skill'))skill(c,p,l,pixels);
     else if(at(p,22,98)===EDGE&&at(p,220,98)===EDGE){
       if(l.some(t=>t.y>=112&&t.y<208))dialogue(c,p,l,17,98,222,110);
       else shell(c,17,98,222,110);
     }
     if(![22,80,230].every(x=>at(p,x,162)===EDGE))lastMessage.delete(c);
     if(prize)return;
     if(fight)duel(c,p,l);
     else if(actions){action(c,p,l);r.card=cardPointer(c,p)}
     else if(cell(l,192,32,230)==='Press B at the top row')dialogue(c,p,l.filter(t=>t.y>=192),17,162,222,78);
     else if(cell(l,176,96,152)==='Move'&&cell(l,192,96,152)==='Card')fieldMenu(c,p,l,pixels);
     else if(wide||[22,80,230].every(x=>at(p,x,162)===EDGE))battleMessage(c,p,l);
     else if([70,90,230].every(x=>at(p,x,162)===EDGE)){
       if(l.some(t=>t.text&&t.x>=80&&t.y>=176))dialogue(c,p,l,65,162,174,62);
       else shell(c,65,162,174,62);
     }else if([90,230].every(x=>at(p,x,162)===EDGE))dialogue(c,p,l,81,162,158,62);
     else if(field&&fieldMenu(c,p,[],pixels))r.card=cardPointer(c,p);
     else if(at(p,22,162)===EDGE)dialogue(c,p,l,17,162,62,62);
     if(shade&&top)tint(c,shade,wide);
   }finally{c.restore()}
 }
 // The exact BP and cursor add-ons run in microtasks after the core upload.
 // Keep their decoded values, then repaint only the corresponding skin.
 const proto=g.DBZSourceEnglish?.EnglishPlayer?.prototype,original=proto?.present;
 let strip;
 if(original)proto.present=function(...args){
   original.apply(this,args);
   const c=this.out,r=records.get(c);
   if(!r||this.lastPixels!==r.pixels||this.stopped||this.suspended)return;
   const {p,pixels,w,h,l,top,list,fight,actions,prize}=r;
   if(r.card!==undefined&&!actions){
     c.save();c.scale(w/256,h/240);
     rect(c,r.card+.3,176.3,31.4,47.4,1.7,null,gold,.85);
     c.restore();
   }
   if(!actions&&!top&&!list&&!fight&&!prize)return;
   if(actions){
     strip??=document.createElement('canvas');
     const sw=w/256*162,sh=h/240*61;
     if(strip.width!==sw||strip.height!==sh){strip.width=sw;strip.height=sh}
     strip.getContext('2d').drawImage(c.canvas,w/256*79,h/240*164,sw,sh,0,0,sw,sh);
   }
   queueMicrotask(()=>{
     if(r!==records.get(c)||this.lastPixels!==pixels||this.stopped||this.suspended||this.overlay.style.display==='none')return;
     c.save();c.scale(w/256,h/240);
     try{
       const api=g.DreamWide64EnemyInfo,choice=g.DreamCardSelection?.inspect?.();
       const b=g.DreamLargeBattle?.inspect?.();
       const data=api&&(top||list||fight||prize)?g.EJS_emulator?.gameManager?.getState?.():null;
       if(top||list){
         const rows=data?api.decodeMenu(data,api.menuHints(pixels,this)):[];
         if(top)status(c,p,l,rows,choice||((r.card!==undefined||b?.selected>=0)?{}:null),b);else listStats(c,p,l,rows);
       }
       if(top)roster(c,b);
       if(fight)duel(c,p,l,data?{pixels,data}:null);
       if(prize&&data)reward(c,p,l,api.decodeReward(data));
       if(actions){
         action(c,p,l,choice||((r.card!==undefined||b?.selected>=0)?{}:null));
         if(choice?.kind==='card'){
           c.drawImage(strip,79,164,162,61);
           c.fillStyle='#070f21';c.fillRect(80,164,160,12);
           rect(c,choice.x+.3,choice.y+.3,31.4,47.4,1.7,null,gold,.85);
           pointerMark(c,choice.x+16,choice.y-6,true);
         }else if(r.card!==undefined){
           rect(c,r.card+.3,176.3,31.4,47.4,1.7,null,gold,.85);
         }
       }
       if(r.shade&&top)tint(c,r.shade,r.wide);
     }catch(e){metrics.errors++;metrics.lastError=String(e)}finally{c.restore()}
   });
 };
 g.DreamHDHud={draw,inspect:()=>({...metrics})};
})();
