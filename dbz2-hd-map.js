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

  // Every alias below is a complete native tile fingerprint. During a scroll
  // both halves must agree before a moving piece is painted across the seam.
  const ships = new Set([
    1284769315,321667280,794379776,994200508,795615546,1639181381,
    734021665,2855102135,2012889907,3943900203,3487646992,2251979067,
    370080224,120501955,2915086909,1569787347,3759814716
  ]);
  const selections = new Set([
    3121798112,1958878949,3318698410,3923001498,2169686184,2695417656,
    138042597,899641698,3501042055,3526952206,232457120
  ]);
  const scroll = [
    2015205803,2401654130,582244608,1671323546,3950066725,818748335,
    2217283683,686007858,836610140,3417853836,3645712920,2380538478,
    870394283,2415099629,645578522,910759921,2220383747,3012749069,
    2086635730,3328843504,3621185747,981651133,3442568710,2422138416,
    3969945682,1724013174,2560658786,1446383326,2645303819,3353691870
  ];
  const slidingCursor = [
    667360739,1053550378,3994631082,2053401330,3213817746,1682571997,
    697839960,1004938325,2693480072,2762295885,49807865,241279013,
    3647188297,1909570757
  ];
  const focus = [
    3561645572,388252356,979785902,412844589,1270200889,2591824093,
    3292695414,916030589,2232118943,1362977687,487955573,323526945,
    2683488231,4197481799,4022115532,253513596,2457105650,3835924802,
    3993778449,1476300549,2832600629,1910479429,3916124520,1656665264,
    505939200,3860277665
  ];
  const footsteps = [
    4189385135,1216527636,2557944887,3076913952,2854158666,3559275761,
    2610821487,1247514399,2673515954,3536560732,4066525244,2381115746,
    2871482799,2321929270,2006143890,3722466620,4270342167,424122144,
    635405360,2356669023,2373297840,3932708022,3446927679,561935126,
    2717859460,2330094758,1168342601,897041948
  ];
  const gohan='/packs/gohan-story.webp',goku='/packs/goku-hud.webp',
    tien='/packs/tien-hud.webp',piccolo='/packs/piccolo-hud.webp';
  const walkers=new Map([
    ...[86972811,2310154463,424417359,1119287939,2273463540,680338500,
    999574575,1443759244,2368290464,432018104,4131587940,820318896].map(h=>[h,gohan]),
    [2365335891,gohan],[2333148828,tien],[43833239,goku],[1099333842,goku],[2011796912,piccolo]
  ]);
  const focusLand = new Map([
    [1780373629,10],[3152429309,10],[2005876509,10],[3307224681,11],[1598476162,9],[951503977,11],[503744418,9],[2139809034,9]
  ]);
  // Column entering from the right at the start of a camera pan.
  for(const h of [
    2414146974,506562318,1592945322,2373137940,1042892590,1637298281,
    642350234,2041942560,3267322496,443703292,690637988,2519497765,
    2413045310,3851418014,1494975230,2962034056,2622486757,3769397185,
    3645172377
  ])extra.set(h,304);
  extra.set(720872536,125);
  const land = new Map();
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
      img.onerror=()=>{pending.delete(path);active--;pump();};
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
      [token,ring,planet,spiral,gohan,tien,goku,piccolo,kaiWorld,kaiFace].forEach(want);
      for(const t of config.tiles)if(!t.spaceTile){
        land.set(t.id,t.image);
        if(t.id<29)want(t.image);
      }
      return true;
    }).catch(()=>{ready=null;return false});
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
  const hash=(p,x,y)=>window.DreamPatternTools.pixelHash(p,[x,y,16,16]);
  function board(c,t) {
    const {x,y}=t;
    const border=c.createLinearGradient(x,y,x+12,y+16);
    border.addColorStop(0,'#edfcff');border.addColorStop(.56,'#699bd7');border.addColorStop(1,'#accbf9');
    c.fillStyle='#061225';c.fillRect(x,y,16,16);
    c.fillStyle=border;c.fillRect(x+.18,y+.18,15.64,15.64);
    const base=c.createLinearGradient(0,y,0,y+16);
    base.addColorStop(0,'#30598c');base.addColorStop(.37,'#172c51');base.addColorStop(1,'#0a1730');
    c.fillStyle=base;c.fillRect(x+1,y+1,14,14);
    c.save();c.translate(x+8,y+8);c.rotate(Math.PI/4);
    c.fillStyle='#5d88c2';c.fillRect(-1.8,-1.8,3.6,3.6);
    c.fillStyle='#f9eece';c.fillRect(-1,-1,2,2);c.restore();
  }
  function cursor(c,p,x,y,w){
    // The selection indicator changes shape and colour independently of the ship.
    let left=x+w,right=x-1,top=y+16,bottom=y-1,bright=false;
    for(let j=y;j<y+16;j++)for(let i=x;i<x+w;i++){
      const a=rgb(p,i,j);
      if(a===0xff8170||a===0xffccc5){
        bright||=a===0xffccc5;
        left=Math.min(i,left);right=Math.max(i,right);
        top=Math.min(j,top);bottom=Math.max(j,bottom);
      }
    }
    if(right<=left||bottom<=top)return;
    c.save();c.beginPath();
    c.roundRect(left+.72,top+.72,right-left-.44,bottom-top-.44,2.35);
    c.lineWidth=1.44;c.strokeStyle=bright?'#ffebbb':'#ff935f';c.stroke();
    c.lineWidth=.35;c.strokeStyle='#fff6dc';c.stroke();c.restore();
  }
  function drawShip(c,t,p) {
    const img=files.get(token);if(!img){want(token);return;}
    const {x,y}=t;
    const glow=c.createRadialGradient(x+8,y+8,1,x+8,y+8,10);
    glow.addColorStop(0,'#a7faff');glow.addColorStop(.58,'#337ad6');glow.addColorStop(1,'#0a1730');
    c.fillStyle=glow;c.fillRect(x,y,16,16);
    c.drawImage(img,x+.2,y+.2,15.6,15.6);
  }
  // Decoded terrain signature. Only terrain materials count toward a match.
  // The mover, menu and cursor colors are deliberately absent.
  const landPalette=new Map([[0x48cdde,1],[0x388700,2],[0x88d800,2],
    [0xea9e22,3],[0x994e00,4],[0x007c8d,5]]);
  const samples=[[5,"1111111111111111111111111111111111111111111111111111111111111111"],
    [0,"2222222222222222222222222222222222222222222222222222222222222222"],
    [9,"1331311111111111111111111111111111111111111111111111111111111111"],
    [6,"1111221111112221122122212222121111211111112122211221221111111111"],
    [12,"2112122122212111121212212122211111212211221222111121122111111111"],
    [10,"1111311111333333133333331133333313334333133333431133113111111111"],
    [11,"3111111133331311334333113334431133333311333333311331131111111111"],
    [17,"3433334343433333334333433343344333433343434334333434333434334343"],
    [16,"4343334343343333043333430434344304443343004334330044333444434343"],
    [3,"0222222202222222022222220222222202222222002222220222222202222222"],
    [2,"4311111331111134311111131111111331111113311111343111111411111133"],
    [4,"4311111131111111311111111111111131111111311111113111111111111111"],
    [7,"1311331311111114111111131111111411111113111111341111111411111113"],
    [8,"3131111111111111111111113111111141111111311111111111111111111111"],
    [14,"1111111111111111111111111111111111114111111111111311113134333343"],
    [15,"1111111311111134111111131111111311111113111111341111111411111133"],
    [20,"1111111111331311133333111133431113333311133333311133131111111111"],
    [21,"3111111131111111311111113111111111414111311111114111113134333343"],
    [22,"5551111151111111511111111111111111111511111111111111111111111111"],
    [204,"1331311111111111111111111111111111114111111111111311113134333343"],
    [205,"1111111111111111111111111111111155551511555511115555111155551111"],
    [206,"1311331311111114111111131111111414111113111111131311111434334334"],
    [207,"1111111311111113111111131111111414111113111111131311111434334334"],
    [208,"5555111155551111555511115555111155551511555511115555111155551111"],
    [303,"3343344433433444334334443343344433433444334334443343344433433444"],
    [307,"4333444443334444433344444333444443334444433344444333444443334444"],
    [313,"1111111111113441134113411333444113131341143143313343344111111111"],
    [329,"4433414144111141343444413434333134334341433333313334113111111111"],
    [330,"1111111131111111114114114344131133411141433343313433341133333441"],
    [331,"3114341134344333144433431111434343344333334343333433133411111111"],
    [332,"3131111111111111111111113111111111414111311111114111113134333343"],
    [334,"3111111133331311334333113334431133443331333333114433331133333311"],
    [337,"1111111111111111111111111143143411341433141433331434443313441111"],
    [342,"3111111331111113311111133111111411411113311111134111111434334334"],
    [357,"3333344033333344444433343334433433334334433343344433433444434334"],
    [364,"0000000044444444444444444444444433333333333333333333333344444444"]];
  function fillTerrain(c,p,x,y,x0,y0,x1,y1) {
    // Ignore all-black space beyond the frame and reject any UI palette.
    let count=0;
    const bins=new Uint8Array(64);
    for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
      const a=rgb(p,i,j),v=landPalette.get(a);
      if(v){bins[((j-y)>>1)*8+((i-x)>>1)]=v;count++;}
      else if(a===0x7527fe||a===0xf7d8a5)return;
    }
    if(!count)return;
    let best=Infinity,id=5;
    for(const [n,reference] of samples){
      let cost=0;
      for(let i=0;i<64&&cost<best;i++)if(bins[i]){
        const other=reference.charCodeAt(i)-48;
        if(other!==bins[i])cost+=other&&other+bins[i]!==7?3:1;
      }
      if(cost<best){best=cost;id=n;}
      if(!cost)break;
    }
    const key=land.get(id),im=files.get(key)||files.get(land.get(5));
    if(!files.has(key))want(key);
    if(!im)return;
    const w=x1-x0,h=y1-y0;
    c.drawImage(im,(x0-x)*im.width/16,(y0-y)*im.height/16,
      w*im.width/16,h*im.height/16,x0,y0,w,h);
  }
  // The moving selector briefly masks a two-pixel slice of the leader's
  // face. These exact composite hashes resolve the otherwise hidden pose.
  const obscured=new Map([
    [1319542787,[goku,2]],
    [3688224667,[goku,4]],
    [3165464911,[goku,6]],
    [1704150684,[goku,8]],
    [639896699,[goku,10]],
    [3373688962,[goku,12]],
    [3996578886,[goku,14]],
    [507731318,[goku,2]],
    [198595090,[goku,4]],
    [3904813320,[goku,6]],
    [2400025274,[goku,8]],
    [1724746039,[goku,10]],
    [698984948,[goku,12]],
    [1139176026,[goku,14]],
    [1900121409,[piccolo,2]],
    [241170595,[piccolo,4]],
    [719594001,[piccolo,6]],
    [371508139,[piccolo,8]],
    [1373366235,[piccolo,10]],
    [706584541,[piccolo,12]],
    [1879799586,[piccolo,14]],
    [2527384342,[gohan,2]],
    [2422850734,[gohan,4]],
    [376153894,[gohan,6]],
    [731067359,[gohan,8]],
    [2864793851,[gohan,10]],
    [3821250318,[gohan,12]],
    [423655039,[gohan,14]],
    [365463324,[tien,2]],
    [2813642100,[tien,4]],
    [516909012,[tien,6]],
    [1695397649,[tien,8]],
    [1517097382,[tien,10]],
    [1302317590,[tien,12]],
    [1592244742,[tien,14]],
    [563613394,[gohan,2]],
    [1109245173,[gohan,4]],
    [1615726402,[gohan,6]],
    [3771532362,[gohan,8]],
    [1913355420,[gohan,10]],
    [3127377441,[gohan,12]],
    [1639468788,[gohan,14]]
  ]);
  function moving(c,p,tiles,rows,filled,badge,select){
    const first=tiles.find(t=>!t.edge),dx=first.x%16,dy=first.y%16;
    let end=0;
    for(const [y,n] of rows)if(n>=6)end=Math.max(y+16,end);
    if(!end)return;
    // The last 7 pixels after the vertical split are the opposite end of
    // the scroll buffer. A partial tile must not borrow a neighbour's texture.
    const limit=end>=209?240:end>=130?160:end;
    const actors=new Map(),marks=new Map(),restore=[];
    for(let x=dx;x<=224;x+=16){
      const h=hash(p,x,81),ent=obscured.get(h);
      if(!ent)continue;
      const [key,shift]=ent;
      actors.set(81*256+x,[key,x,81]);
      marks.set(81*256+x+shift,[x+shift,81]);
      restore.push(x);
    }
    const bitRow=(x,y,v)=>{
      let m=0;for(let k=0;k<16;k++)if(rgb(p,x+k,y)===v)m|=1<<k;
      return m;
    };
    const paint=(k,x,y)=>actors.set(y*256+x,[k,x,y]);
    const skin=0xffccc5;
    for(let y=dy?dy-16:0;y<limit;y+=16)for(let x=dx?dx-16:0;x<256;x+=16){
      if(filled.has(y*256+x)||x>=0&&y>=0&&x<=240&&y<=224&&walkers.has(hash(p,x,y)))continue;
      const x0=Math.max(0,x),x1=Math.min(256,x+16);
      const y0=Math.max(0,y),y1=Math.min(limit,y+16);
      if(y>=0&&y<end&&(rows.get(y)||0)<6)continue;
      if(y===225&&dx===0){
        for(const b of [225,233]){
          const n=b===225?8:7;
          if(!partial.has(window.DreamPatternTools.pixelHash(p,[x,b,16,n])))
            fillTerrain(c,p,x,b,x,b,x+16,b+n);
        }
        continue;
      }
      if(y>=160&&x0<64&&y<224){
        // During a menu transition party badges can briefly remain in place
        // over terrain. They belong to the HUD.
        let party=false;
        for(let j=y0;j<y1&&!party;j++)for(let i=x0;i<x1;i++)if(rgb(p,i,j)===skin){party=true;break;}
        if(party)continue;
      }
      let active=false,valid=true;
      const candidates=[];
      for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
        const a=rgb(p,i,j);
        if(!a||landPalette.has(a))continue;
        if(a===0x7527fe||a===0xf7d8a5){valid=false;break;}
        active=true;
        if(a===skin||a===0xff8170||a===0xc0dfff||a===0x155fd9)candidates.push([i,j,a]);
      }
      if(!valid)continue;
      if(!active){fillTerrain(c,p,x,y,x0,y0,x1,y1);continue;}
      let found=false;
      for(const [i,j,a] of candidates){
        if(a===skin||a===0xff8170){
          if(i<=240&&j+16<=limit&&(i===0||rgb(p,i-1,j)!==a)
             &&rgb(p,i+15,j)===a&&rgb(p,i,j+15)===a&&bitRow(i,j,a)===65535){
            marks.set(j*256+i,[i,j+1]);found=true;
          }
          if(a!==skin||i<4||i>244||j<6||j+9>=limit)continue;
          const l=i-4,t=j-6;
          if((bitRow(l,j,skin)&0x0ff0)!==0xdb0)continue;
          const mid=bitRow(l,j+1,skin)&0x0ff0;
          if(mid!==0x5a0&&mid!==0xff0)continue;
          const brow=bitRow(l,j-2,skin)&0xff0;
          const key=mid===0xff0?tien:brow===0x240?goku:gohan;
          paint(key,l,t);found=true;
        }else if(a===0xc0dfff&&j+14<limit&&j>0){
          for(const off of [1,2]){
            const l=i-off;if(l<0||l>240)continue;
            const row=bitRow(l,j,a);
            if(row===0x30fe&&off===1||row===0x7f0c&&off===2){paint(piccolo,l,j-1);found=true;}
          }
        }else if(a===0x155fd9&&j+15<limit&&i>=4&&i<=244){
          if(bitRow(i-4,j,a)===0xff0&&bitRow(i-4,j+1,a)===0x1ff8){paint(token,i-4,j);found=true;}
        }
      }
      if(found)fillTerrain(c,p,x,y,x0,y0,x1,y1);
    }
    for(const x of restore){
      for(const i of [x,x+16])fillTerrain(c,p,i,81,i,81,i+16,97);
    }
    for(const [key,x,y] of actors.values()){
      if(key===token)drawShip(c,{x,y},p);else badge(key,x,y);
    }
    for(const [x,y] of marks.values())select(x,y);
  }
  function leader(c,tiles,p){
    const seed=tiles.find(t=>!t.edge);
    if(!seed)return;
    const filled=new Set(tiles.filter(t=>t.id!==411).map(t=>t.y*256+t.x));
    const rows=new Map();
    for(const t of tiles)if(!t.edge)rows.set(t.y,(rows.get(t.y)||0)+1);
    function patch(id,x,y){
      const path=land.get(id),im=files.get(path);
      if(im)c.drawImage(im,x,y,16,16);else want(path);
    }
    function badge(key,x,y){
      const img=files.get(key);
      if(!img){want(key);return;}
      c.save();
      c.fillStyle='#0a1b38';disc(c,x+8,y+8,8);
      c.fillStyle='#ffc865';disc(c,x+8,y+8,7.65);
      c.fillStyle='#132343';disc(c,x+8,y+8,7);
      c.clip();c.drawImage(img,x+1,y+1,14,14);c.restore();
    }
    function select(x,y){
      const a=rgb(p,x,y);
      c.strokeStyle=a===0xff8170?'#ff8170':a===0xffccc5?'#ffccc5':'#071123';
      c.lineWidth=1.3;c.strokeRect(x+1,y,14,14);
      if(a===0){
        c.strokeStyle='#ffc764';c.lineWidth=.4;c.strokeRect(x+1,y,14,14);
      }
    }
    moving(c,p,tiles,rows,filled,badge,select);
    for(const [y,n] of rows)if(n>=4)for(let x=seed.x%16;x<=240;x+=16){
      if(filled.has(y*256+x))continue;
      const h=hash(p,x,y),key=walkers.get(h);
      const focusPart=focus.indexOf(h),motion=footsteps.indexOf(h);
      if(key){
        patch(key===piccolo?0:key===goku?5:h===2273463540?5:9,x,y);
        badge(key,x,y);
        if([1443759244,2368290464,432018104,4131587940,820318896,680338500].includes(h)&&y>0&&rgb(p,x,y-1)===rgb(p,x+15,y-1))select(x,y);
      }else if(h===2731176281){
        patch(6,x,y);drawShip(c,{x,y},p);
      }else if(focusLand.has(h)){
        const id=focusLand.get(h);patch(id,x,y);
        if(id===9)select(x,y);
      }else if(focusPart>=0){
        const pairs=[2,6,8,12,16,20,24],i=pairs.indexOf(focusPart);
        if(i>=0&&x<=224&&hash(p,x+16,y)===focus[focusPart+1]){
          patch(9,x,y);patch(9,x+16,y);badge(gohan,x,y);
          select(x+2*i+2,y);x+=16;
        }else if(i<0&&!pairs.includes(focusPart-1)){
          patch(focusPart%2?11:10,x,y);
        }
      }else if(motion>=0){
        if(motion===0||motion===27){patch(9,x,y);badge(gohan,x+(motion===0?1:-1),y);}
        else if(motion%2&&x<=224&&hash(p,x+16,y)===footsteps[motion+1]){
          patch(9,x,y);patch(9,x+16,y);
          badge(gohan,x+(motion+3)/2,y);x+=16;
        }
      }
    }
  }
  // During a sub-tile camera pan the left and right slivers are not complete
  // hashes. Admit only sparse star colours. Leave partial UI and planets alone.
  const panEdge=new Set([4086610244,3273886564,324652901,1888777438,3713680091,3035898948,
    3812388148,2744316098,3247416870,38823398,3955921640,1007059590,4161016497,3734496851,
    2930450672,2619408787,535620293,3692342935,1110047922,2861487099,424613513,4041410233]);
  function edgeStars(c,p,x,y,w){
    if(!w)return;
    if(((w===14&&x===242)||(w===2&&x===0))&&panEdge.has(window.DreamPatternTools.pixelHash(p,[x,y,w,16]))){
      c.rect(x,y,w,16);return;
    }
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
      let green=!!t.green,warm=false;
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
    const xy=new Set(),rows=new Map(),back=[],bodies=[],route=[],craft=[],highlights=[];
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
      if(t.spaceTile||rim.has(t.id))rows.set(t.y,(rows.get(t.y)||0)+1);
    }
    for(const t of tiles)if(t.spaceTile||rim.has(t.id))add(t);
    // Never infer an overlay outside a known space-map row, such as the card HUD.
    for(const [y,n] of rows)if(n>=4)for(let x=seed.x%16;x<=240;x+=16){
      if(xy.has(y*256+x))continue;
      const h=window.DreamPatternTools.pixelHash(p,[x,y,16,16]);
      const a=scroll.indexOf(h),b=slidingCursor.indexOf(h);
      if(a>=0||b>=0){
        const k=a>=0?a:b, list=a>=0?scroll:slidingCursor;
        if(k%2||x>224||hash(p,x+16,y)!==list[k+1])continue;
        // The original location is a green home planet. The next square
        // becomes visible independently of the smoothly moving vessel.
        if(a>=0)add({x,y,id:125,green:true});
        add({x:x+16,y,id:306});
        add({x:x+(a>=0?1+k/2:0),y,ship:true});
        highlights.push([x,y,32]);x+=16;
      }
      else if(selections.has(h)){add({x,y,id:306});highlights.push([x,y,16]);}
      else if(ships.has(h)){add({x,y,ship:true});highlights.push([x,y,16]);}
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
    for(const [x,y,w] of highlights)cursor(c,p,x,y,w);
    return back.length>0;
  }
  const kaiWorld='/packs/remaster-v96/kai-planet.webp',kaiFace='/packs/king-kai-portrait.webp';
  function training(c,p){
    if(rgb(p,0,0)!==0xffc4ea||hash(p,64,48)!==1858334881||
       window.DreamPatternTools.pixelHash(p,[80,64,96,96])!==1360644707)return false;
    const img=files.get(kaiWorld);
    if(!img){want(kaiWorld);return false;}
    // Rebuild only the verified planet area. Leave the outer dialogue or
    // status strip untouched when a menu is open.
    const sky=c.createLinearGradient(0,0,0,240);
    sky.addColorStop(0,'#b797d8');sky.addColorStop(.58,'#f5c5df');
    sky.addColorStop(.61,'#ffe4bf');sky.addColorStop(1,'#e3b68c');
    window.DreamMapTools.drawKai(c,p,256,240);
    c.fillStyle=sky;c.fillRect(80,64,96,96);
    if(hash(p,112,48)===595416655&&hash(p,128,48)===1757444709){
      c.fillRect(0,144,64,2);c.fillRect(192,144,64,2);
    }
    c.drawImage(img,88,71,80,80);
    for(const [x,key] of [[112,piccolo],[128,kaiFace]]){
      if(hash(p,x,48)!==(x===112?595416655:1757444709))continue;
      const im=files.get(key);if(!im){want(key);continue;}
      c.save();c.fillStyle='#102039';c.fillRect(x,48,16,16);
      c.fillStyle='#ffd389';disc(c,x+8,56,7.8);
      c.beginPath();c.arc(x+8,56,7,0,Math.PI*2);c.clip();c.drawImage(im,x+1,49,14,14);c.restore();
    }
    return true;
  }
  // The tips screen dims the playfield to one grey. Its own tile hashes
  // remain distinct from the full colour map. Never admit the text region.
  const muted=new Map([[3416911493,307],[3674490877,100],[774129451,101],[2591415765,102],
    [458220811,104],[2612361053,105],[2332617253,304],[3399444461,110],[400053941,111],
    [367679995,304],[204932549,304],[2904585101,114],[631300779,125],[1505571307,306],
    [1737188304,306],[3815017708,306],[1229329789,325],[686332533,120],[2734430549,308],[2469288597,124]]);
  function dimmed(c,p,sky){
    if(!sky?.naturalWidth||hash(p,0,0)!==3416911493||hash(p,80,80)!==631300779)return false;
    const tiles=[];
    for(let y=0;y<160;y+=16)for(let x=0;x<=240;x+=16){
      const h=hash(p,x,y),id=muted.get(h);
      if(id===undefined)return false;
      tiles.push({x,y,id,spaceTile:true,green:id===125});
    }
    c.save();c.globalAlpha=1;space(c,tiles,p,sky);
    c.fillStyle='rgba(4,6,20,.5)';c.fillRect(0,0,256,160);
      // The training prompt flashes a small marker on the current route.
      let marker=false;
      for(let y=80;y<96&&!marker;y++)for(let x=112;x<144;x++){
        const v=rgb(p,x,y);if(v===0xff6ecc||v===0xb71e7b){marker=true;break;}
      }
      if(marker){
        c.beginPath();c.moveTo(123.6,88.3);c.lineTo(132.4,88.3);
        c.lineTo(128,95.6);c.closePath();c.fillStyle='#ffae5e';c.fill();
        c.strokeStyle='#fff6db';c.lineWidth=.8;c.stroke();
      }
    c.restore();return true;
  }
  const partial=new Map([[545996537,[307,1]],
    [3551201845,[307,1]],
    [1602031345,[330,8]],
    [1392930796,[331,8]],
    [1980119703,[329,8]],
    [2368872959,[313,0]],
    [2657326460,[313,8]],
    [2519793519,[5,0]],
    [1879660917,[208,8]],
    [800175742,[330,0]],
    [788432216,[6,8]],
    [1968121835,[15,0]],
    [726151472,[3,8]],
    [38457008,[0,8]],
    [3756514624,[1,8]],
    [3146074956,[12,0]],
    [587065312,[4,8]],
    [804192661,[3,0]],
    [2443410976,[0,0]],
    [3319397865,[342,8]],
    [2610948790,[16,8]],
    [4087467993,[17,8]],
    [3938484807,[2,8]],
    [381354436,[8,8]],
    [3480437307,[14,8]],
    [3708422245,[309,8]],
    [3692849235,[21,0]],
    [2223354053,[9,0]],
    [490472127,[7,0]],
    [542811377,[4,0]],
    [312325828,[337,0]],
    [3310997957,[365,1]],
    [3301446660,[207,8]],
    [963539513,[6,0]],
    [2883887244,[10,0]],
    [2584781575,[5,8]],
    [3093482049,[11,0]],
    [261845260,[10,8]],
    [3294640861,[11,8]],
    [2183449396,[12,8]],
    [1623614693,[326,8]],
    [4039959755,[334,8]]]);
  function bottom(c,p){
    for(let x=0;x<=240;x+=16)for(const y of [225,233]){
      const h=y===225?8:7;
      const desc=partial.get(window.DreamPatternTools.pixelHash(p,[x,y,16,h]));
      if(!desc)continue;
      const [id,i]=desc,key=land.get(id),img=files.get(key);
      if(!img){want(key);continue;}
      c.drawImage(img,0,img.height*i/16,img.width,img.height*h/16,x,y,16,h);
    }
  }
  function draw(ctx,p,width,height){
    if(!config || !p || p.byteLength!==245760 || !width || !height)return false;
    const sky=window.DreamHD?.space;
    if(revision===lastRevision&&sky===lastSky&&(!layer||layer.width===width&&layer.height===height)&&equalFrame(p)){
      if(lastResult)ctx.drawImage(layer,0,0);
      return lastResult;
    }
    lastResult=false;
    if(rgb(p,0,0)===0xffc4ea||rgb(p,0,0)===0x666666){
      ctx.save();ctx.scale(width/256,height/240);
      let done;
      try{done=training(ctx,p)||dimmed(ctx,p,sky);}finally{ctx.restore();}
      if(done){prev=null;return true;}
    }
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
        if(!isSpace&&t.id===411)continue;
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
      if(!isSpace&&lastResult){
        if(tiles[0].y===1&&tiles.some(t=>t.y>=193))bottom(c,p);
        leader(c,tiles,p);
      }
    }finally{c.restore();}
    if(lastResult)ctx.drawImage(layer,0,0);
    return lastResult;
  }
  window.DreamHDMap={prepare,draw};
})();
