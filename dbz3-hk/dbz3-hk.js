/* HK Traditional Chinese UI for the user's exact DBZ III English Z-card ROM. */
(function(g){'use strict';
const ROM='ca4f0f1a08563dbce9f6dc765344e0509eb26a01822fece86a19327675c2be49';
const translations={
'Move':'移動','Menu':'選單','Map':'地圖','Item':'道具','Set Auto':'自動設定','Lineup':'隊伍編排','Ability':'角色能力','Save':'儲存','Help':'說明',
'Senzu':'仙豆','Radar':'龍珠雷達','Gohan':'悟飯','Piccolo':'笛子魔童','Krillin':'無限','Yamcha':'樂平','Ten':'天津飯','Chaozu':'餃子','Goku':'悟空','Vegeta':'比達','Trunks':'杜拉格斯','Frieza':'菲利','HP':'體力','KI':'氣力','BP':'戰鬥力','Charge KI':'集氣','Energy Wave':'氣功波','Total:':'總計：','To go:':'尚欠：','Data 1:':'紀錄一：','Data 2:':'紀錄二：',
'Eat one to recharge your':'食用一粒可恢復體力及氣力，','batteries or revive a':'亦可令倒下的角色復活。',"character who's been":'',"KO'd!":'','Use it whenever you':'有需要時即可使用。','need it!':'',
'Who will be swapped in':'請選擇要調換的隊員。','the lineup?':'','End with the B button.':'按 B 結束。','---Auto Setting Change---':'自動指令設定','Set the auto commands':'設定個別角色的自動指令。','for one person.':'','Whose settings':'請選擇要更改設定的角色。','will you change?':'',
'A cure event occurs.':'觸發回復事件。','Use it when your HP':'體力或氣力不足時使用。','and KI are low!':'',
'New Game':'開始新遊戲','Continue':'繼續遊戲','Attack':'攻擊','Fight':'戰鬥','Escape':'撤退','Auto':'自動','Manual':'手動','Yes':'是','No':'否','Level':'等級','Exp':'經驗','Cards':'卡牌','Card':'卡牌','Training':'修練','Change':'更改','Status':'狀態','Select':'選擇','Start':'開始','End':'結束'};
const entries=Object.entries(translations).sort((a,b)=>b[0].length-a[0].length);
class HKText {
 constructor(data){this.blocks=data.blocks||[];this.glyphs=new Map(data.glyphs.map(v=>[v.rows.join(','),v.text]));this.last=[];}
 scan(p){const cells=[];
  for(let y=0;y<240;y+=8)for(let x=0;x<256;x+=8){let rows=[],black=0,colors=new Set();
   for(let dy=0;dy<8;dy++){let row=0;for(let dx=0;dx<8;dx++){const i=((y+dy)*256+x+dx)*4;const dark=Math.max(p[i],p[i+1],p[i+2])<65;if(dark){row|=128>>dx;black++;}colors.add((p[i]<<16)|(p[i+1]<<8)|p[i+2]);}rows.push(row);}
   if(black<2||black>52)continue;const ch=this.glyphs.get(rows.join(','));if(!ch)continue;
   const counts=new Map();for(let dy=0;dy<8;dy++)for(let dx=0;dx<8;dx++){let i=((y+dy)*256+x+dx)*4;if(Math.max(p[i],p[i+1],p[i+2])<65)continue;const c=[p[i],p[i+1],p[i+2]].join(',');counts.set(c,(counts.get(c)||0)+1);}const bg=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];if(bg)cells.push({x,y,ch,bg});
  }
  this.cells=cells;const found=[];for(let y=0;y<240;y+=8){const row=cells.filter(c=>c.y===y),byX=new Map(row.map(c=>[c.x,c]));const used=new Set();for(const c of row){if(used.has(c.x))continue;for(const [en,zh]of entries){if([...en].every((ch,i)=>ch===' '? !byX.has(c.x+i*8):byX.get(c.x+i*8)?.ch===ch)){const before=byX.get(c.x-8),after=byX.get(c.x+en.length*8);if(before&&/[a-zA-Z]/.test(before.ch)||after&&/[a-zA-Z]/.test(after.ch))continue;found.push({...c,en,zh,width:en.length*8});for(let i=0;i<en.length;i++)used.add(c.x+i*8);break;}}}}
  for(const b of this.blocks){let ok=true;for(let dy=0;dy<9&&ok;dy++)for(let dx=0;dx<b.width;dx++){const i=((b.y-1+dy)*256+b.x+dx)*4;if(Number(Math.max(p[i],p[i+1],p[i+2])<65)!==b.mask[dy*b.width+dx]){ok=false;break;}}if(ok){for(let i=found.length-1;i>=0;i--)if(found[i].y===b.y&&found[i].x>=b.x&&found[i].x<b.x+b.width)found.splice(i,1);const pos=((b.y+7)*256+b.x+b.width-1)*4;found.push({...b,zh:translations[b.en],bg:b.bg});}}this.last=found;return found;
 }
 draw(ctx,p,w,h){if(this.active===false)return [];const found=this.scan(p);ctx.save();ctx.scale(w/256,h/240);ctx.textBaseline='top';for(const r of found){ctx.fillStyle=`rgb(${r.bg})`;ctx.fillRect(r.x,r.y-1,r.width,9);if(r.zh){ctx.fillStyle='#161218';ctx.font='600 8px "Microsoft JhengHei", "PingFang TC", sans-serif';ctx.fillText(r.zh,r.x,r.y-.5,r.width);}}ctx.restore();return found;}
}
class HKPlayer extends g.CT2English.EnglishPlayer {
 constructor(options){super(options);this.rules=[{id:'dbz3-hk-ui-v1'}];}
 setEnabled(v){this.enabled=!!v;if(this.text)this.text.active=!!v;}
 async prepare(){const r=await fetch('/dbz3-hk/dbz3-hk-font.json?v=1');if(!r.ok)throw Error('無法載入繁體中文字庫。');this.text=new HKText(await r.json());this.onStatus?.('香港繁體中文介面已就緒');}
}
g.DBZ3HK={ROM,HKText,HKPlayer,translations};
})(typeof window==='undefined'?globalThis:window);
