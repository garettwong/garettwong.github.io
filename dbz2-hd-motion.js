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
  const budget=19*1024*1024, openingParty=['gohan','krillin','yamcha','blue-enemy'];
  let residentBytes=0, resolveIdle, warmed=false,battleWarm=false, lastRoster='', rosterNext=0;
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
    if(stage==='battle'){
      if(!battleWarm){
        battleWarm=true;
        for(const id of ['red-aura','purple-beam','purple-explosion','green-beam','green-explosion','green-impact','blue-explosion'])request(fxPath(id));
        for(const key of bodyArt)request(key);
        for(const name of ['blue-enemy-punch-corrected','blue-enemy-kick-corrected','krillin-back-kick','gohan-armored-punch'])request('/packs/motion/'+name+'.webp');
      }
      if(enemies)prepareRoster(enemies);
    }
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
  const color = (p,i) => (p[i]<<16) | (p[i+1]<<8) | p[i+2];
  const bodyArt=["/packs/motion/gohan-armored-back.webp","/packs/motion/gohan-raise.webp","/packs/motion/piccolo-ready.webp","/packs/motion/yamcha-ready.webp","/packs/motion/gohan-ready.webp","/packs/motion/yamcha-raise.webp","/packs/motion/piccolo-flight.webp","/packs/motion/yamcha-fire.webp","/packs/motion/piccolo-back.webp","/packs/motion/gohan-fire.webp","/packs/motion/yamcha-back.webp","/packs/motion/gohan-recoil.webp","/packs/motion/yamcha-recoil.webp","/packs/motion/piccolo-recoil.webp","/packs/motion/gohan-armored-punch.webp","/packs/motion/yamcha-knee.webp","/packs/coverage-v28/yamcha-double-punch.webp","/packs/motion/krillin-ready.webp","/packs/motion/goku-guard.webp","/packs/motion/krillin-fire.webp","/packs/motion/goku-guard-small.webp","/packs/motion/krillin-raise.webp","/packs/coverage-v28/goku-double-punch.webp","/packs/motion/krillin-recoil.webp","/packs/remaster-v93/goku-recoil.webp","/packs/motion/goku-back.webp","/packs/remaster-v93/goku-fire.webp","/packs/coverage-v28/krillin-hit-turn.webp","/packs/remaster-v96/krillin-solar.webp","/packs/motion/krillin-rising.webp","/packs/motion/tien-ready.webp","/packs/motion/tien-rear-ready.webp","/packs/remaster-v97/chiaotzu-charge.webp","/packs/remaster-v96/chiaotzu-ready.webp","/packs/motion/tien-fire.webp","/packs/remaster-v93/chiaotzu-recoil.webp","/packs/motion/tien-recoil.webp","/packs/motion/chiaotzu-rear-ready.webp","/packs/motion/tien-windup.webp","/packs/coverage-v28/tien-double-punch.webp","/packs/motion/tien-turn.webp","/packs/remaster-v96/chiaotzu-fire.webp","/packs/remaster-v96/tien-solar.webp","/packs/motion/tien-kick.webp","/packs/motion/enemy-ready.webp","/packs/motion/gold-enemy-look-up.webp","/packs/remaster-v96/enemy-recoil.webp","/packs/motion/enemy-guard.webp","/packs/motion/gold-enemy-kick.webp","/packs/motion/blue-enemy-step-corrected.webp","/packs/motion/blue-enemy-recoil-corrected.webp","/packs/motion/blue-enemy-guard-corrected.webp","/packs/motion/blue-enemy-look-up-corrected.webp","/packs/motion/blue-enemy-ready-corrected.webp","/packs/motion/blue-enemy-distant-corrected.webp","/packs/motion/blue-enemy-punch-corrected.webp","/packs/motion/frieza-ready.webp","/packs/motion/frieza-turn.webp","/packs/motion/frieza-final-ready.webp","/packs/motion/frieza-final-advance.webp","/packs/motion/frieza-final-strike.webp","/packs/motion/frieza-recoil.webp","/packs/motion/frieza-diagonal.webp","/packs/motion/frieza-strike.webp","/packs/motion/frieza-final-guard.webp","/packs/motion/frieza-guard.webp","/packs/motion/frieza-final-recoil.webp"];
  const motionLookup=new Map(Object.entries({"0/170/21/21":[0,0,-3,-12,27,35],"0/71/14/19":[1,0,0,-8,15,29],"0/288/29/30":[2,0,-4,-7,38,40],"0/86/31/36":[3,0,-1,-2,34,40],"0/185/20/28":[4,0,-2,-2,27,33],"0/70/28/31":[5,0,-1,0,29,32],"0/302/29/30":[6,0,-4,-5,39,38],"0/86/35/36":[7,0,0,0,39,37],"0/83/14/20":[1,0,0,-1,15,23],"0/228/24/23":[8,0,-2,-5,27,31],"0/188/24/25":[9,0,-3,0,29,27],"0/167/20/19":[4,0,-1,-12,25,33],"0/181/21/25":[0,0,-3,0,27,27],"0/57/35/40":[10,0,0,-2,35,45],"0/114/18/16":[11,0,-1,0,21,19],"0/89/36/26":[12,0,-1,-2,38,29],"0/396/32/32":[8,0,-3,-6,39,43],"0/249/21/25":[13,0,-14,-2,41,36],"0/183/21/25":[9,0,-4,-3,26,31],"0/267/29/28":[6,0,-4,-8,38,39],"0/82/31/36":[7,0,-1,-3,34,41],"0/174/22/25":[9,0,-1,-3,26,31],"0/26/8/9":[0,0,-1,-3,10,13],"0/86/14/16":[0,0,-1,-6,16,23],"0/83/31/36":[3,0,0,0,32,37],"0/320/29/32":[2,0,-4,-5,38,40],"0/249/27/29":[6,0,-7,-4,37,33],"0/11/8/8":[5,0,0,0,8,8],"0/252/29/27":[6,0,-4,-2,45,32],"0/180/24/25":[9,0,0,-10,36,37],"0/83/10/14":[6,0,0,-12,22,30],"0/218/28/33":[14,0,-4,0,35,36],"0/30/9/11":[1,0,-1,-2,10,14],"0/306/29/29":[2,0,-8,-7,45,40],"0/77/26/33":[15,0,0,0,27,33],"0/105/41/39":[16,0,-3,0,48,40],"0/175/20/28":[4,0,-12,-12,44,52],"0/287/26/30":[6,0,0,-5,38,35],"0/168/18/26":[6,0,0,-5,30,35],"0/113/15/26":[1,0,-2,0,29,37],"0/46/19/34":[7,0,0,0,20,35],"0/83/32/36":[7,0,0,0,35,37],"0/14/12/14":[10,0,0,0,12,15],"0/60/12/11":[8,0,-1,-2,14,16],"0/12/8/8":[5,0,0,0,8,8],"0/32/15/16":[3,0,0,0,15,16],"0/146/20/14":[0,0,-1,-12,25,28],"0/97/14/20":[1,0,-3,-12,17,35],"0/167/20/28":[4,0,0,-2,24,32],"0/170/24/23":[9,0,0,-7,28,32],"0/102/13/24":[9,0,-1,-3,15,31],"0/53/23/39":[10,0,0,-2,35,45],"0/40/15/34":[7,0,-1,-3,18,39],"0/36/9/12":[1,0,-1,0,10,13],"0/164/22/23":[9,0,0,-10,34,35],"0/117/20/17":[9,0,-1,-12,33,31],"0/147/20/18":[9,0,-1,-12,25,32],"0/164/20/19":[0,0,-9,-12,41,33],"0/52/22/39":[10,0,0,-2,35,45],"0/40/17/39":[10,0,0,-2,35,45],"0/66/24/31":[5,0,-1,0,29,32],"1/35/24/24":[17,0,-3,-9,28,34],"1/197/40/38":[18,0,0,0,40,39],"1/30/14/26":[17,0,-2,-1,16,27],"1/33/27/21":[19,0,-3,-10,32,32],"1/113/28/31":[20,0,-1,0,29,32],"1/35/15/35":[21,0,-4,-1,21,37],"1/200/44/38":[22,0,0,0,48,39],"1/47/30/28":[23,0,-2,-2,34,31],"1/125/34/33":[24,0,-1,-7,35,44],"1/200/40/39":[25,0,0,0,40,42],"1/31/24/17":[19,0,-2,-12,38,29],"1/191/40/38":[26,0,0,0,40,39],"1/200/42/37":[26,0,0,0,46,38],"1/192/40/37":[26,0,0,0,40,38],"1/185/40/38":[18,0,0,0,40,39],"1/168/37/42":[18,0,-1,-4,39,47],"1/34/25/21":[19,0,-2,-10,31,31],"1/103/26/34":[20,0,0,0,26,35],"1/159/37/39":[22,0,-3,0,43,39],"1/46/18/33":[27,0,-2,-2,21,35],"1/34/25/23":[19,0,-2,-8,30,31],"1/43/30/28":[17,0,-5,-10,38,39],"1/36/24/28":[28,0,-3,-5,28,34],"1/170/40/35":[18,0,0,-8,40,44],"1/187/40/38":[18,0,0,0,40,39],"1/32/26/21":[19,0,0,-12,38,33],"1/19/18/21":[19,0,-1,-11,21,33],"1/174/40/33":[25,0,0,-11,40,47],"1/85/26/29":[20,0,-2,-12,28,42],"1/147/40/38":[18,0,0,0,40,39],"1/10/12/24":[29,0,-2,-1,16,27],"1/75/25/26":[20,0,0,-5,25,33],"1/151/35/33":[25,0,0,-11,35,47],"1/162/40/35":[18,0,0,-8,40,44],"1/177/35/39":[25,0,0,0,40,42],"1/160/30/39":[25,0,0,0,40,42],"1/131/25/38":[25,0,0,-1,40,42],"1/119/23/38":[25,0,0,-1,40,42],"1/89/19/38":[25,0,0,-1,40,42],"1/103/25/31":[20,0,-1,0,29,32],"2/228/30/23":[30,0,-2,-16,33,41],"2/145/31/19":[31,0,-1,-11,32,31],"2/120/17/19":[32,0,-1,-1,19,22],"2/148/18/22":[33,0,-3,-3,22,28],"2/179/27/29":[34,0,0,-7,29,37],"2/110/20/16":[35,0,-2,-4,24,24],"2/272/40/33":[36,0,-1,-3,42,37],"2/200/20/22":[37,0,-2,-1,24,26],"2/251/40/33":[38,0,0,-6,40,39],"2/174/25/19":[34,0,-1,-20,27,41],"2/227/32/32":[39,0,-1,-5,39,38],"2/227/29/27":[40,0,-1,-8,30,35],"2/171/19/24":[33,0,-1,0,20,27],"2/148/21/21":[41,0,-2,-1,28,24],"2/199/39/30":[39,0,-1,-7,43,38],"2/212/30/36":[42,0,-2,-5,33,43],"2/28/7/8":[37,0,0,-1,8,10],"2/32/13/9":[31,0,-1,-3,14,12],"2/176/26/29":[34,0,0,-7,29,37],"2/100/18/29":[34,0,0,-7,21,37],"2/178/27/29":[34,0,0,-7,33,37],"2/208/42/34":[43,0,-1,-4,48,39],"2/49/9/11":[41,0,-4,0,15,12],"2/247/37/32":[38,0,0,-6,40,39],"2/231/31/30":[38,0,0,-6,40,39],"2/205/26/30":[38,0,0,-6,40,39],"2/150/21/30":[38,0,0,-6,40,39],"2/84/23/17":[31,0,-1,-13,32,31],"2/123/28/19":[31,0,-1,-11,32,31],"3/161/32/35":[44,0,-4,0,37,39],"3/192/32/40":[45,0,-6,0,40,45],"3/67/21/26":[44,0,-1,0,24,28],"3/88/25/30":[46,0,-3,-2,30,37],"3/126/30/33":[44,0,-4,0,35,37],"3/20/12/13":[46,0,-2,-4,20,20],"3/117/24/35":[44,0,-1,-3,34,36],"3/60/16/33":[44,0,-1,-3,34,36],"3/101/20/35":[44,0,-1,-3,34,36],"3/148/28/35":[44,0,-4,0,32,39],"3/166/32/35":[44,0,-9,0,42,39],"3/143/28/38":[47,0,-1,0,31,39],"3/17/12/13":[44,0,0,-9,22,23],"3/159/36/38":[44,0,-8,0,46,39],"3/149/38/37":[48,0,-3,0,44,39],"3/148/25/28":[46,0,-1,0,28,30],"3/160/31/35":[44,0,-5,0,37,39],"3/72/20/26":[45,0,-2,0,24,30],"3/18/13/14":[46,0,-1,0,14,15],"3/60/18/26":[44,0,0,0,20,28],"3/155/22/37":[45,0,0,0,24,44],"3/187/28/37":[45,0,-2,0,32,44],"3/75/20/33":[44,0,-4,0,24,37],"3/171/26/40":[45,0,-6,0,32,45],"3/138/26/31":[44,0,-12,0,39,43],"3/158/27/32":[44,0,-12,-3,40,46],"3/75/32/35":[44,0,-4,0,37,39],"3/148/32/35":[44,0,-4,0,37,39],"3/152/32/35":[44,0,-4,0,37,39],"3/135/32/35":[44,0,-4,0,37,39],"3/191/32/39":[45,0,-12,-12,46,56],"3/103/27/30":[48,0,-1,0,28,34],"3/100/32/35":[44,0,-12,0,45,39],"3/66/21/26":[44,0,-1,0,24,28],"3/46/24/15":[46,0,-11,0,35,24],"3/16/12/13":[44,0,0,0,15,14],"3/134/32/32":[44,0,0,0,32,32],"3/76/19/30":[46,0,-3,-2,30,37],"3/39/11/13":[46,0,-3,-7,30,37],"4/179/29/37":[49,0,0,0,29,37],"4/90/37/27":[50,0,0,0,40,27],"4/37/21/20":[50,0,0,-1,21,21],"4/154/28/35":[51,0,0,0,29,35],"4/160/27/38":[52,0,-1,0,29,46],"4/161/31/29":[53,0,0,0,31,32],"4/19/11/14":[54,0,0,0,11,15],"4/113/28/29":[53,0,-2,0,31,32],"4/82/18/27":[52,0,-1,0,20,30],"4/89/37/27":[50,0,0,-5,40,32],"4/153/24/37":[49,0,0,0,29,37],"4/93/23/36":[55,0,-4,0,27,36],"5/211/37/33":[56,0,0,0,37,35],"5/117/32/28":[57,0,0,-1,32,30],"5/156/40/35":[58,0,-1,-4,41,39],"5/101/31/27":[59,0,0,-5,31,32],"5/125/35/31":[60,0,-2,-1,37,32],"5/63/20/19":[61,0,-4,-3,24,23],"5/146/29/32":[62,0,-1,0,31,32],"5/133/32/29":[63,0,0,0,32,30],"5/17/8/8":[56,0,0,0,8,8],"5/121/39/29":[64,0,0,-3,39,32],"5/156/36/29":[65,0,0,0,36,30],"5/160/31/32":[59,0,0,0,31,32],"5/34/13/12":[56,0,0,-1,15,13],"5/32/16/13":[58,0,0,-3,16,16],"5/64/23/23":[66,0,-1,-1,32,29],"5/99/30/24":[58,0,-2,-7,32,31],"5/32/12/14":[56,0,-2,-6,21,20],"5/145/33/36":[62,0,-1,0,35,36],"5/20/32/9":[64,0,-1,-3,33,12],"5/138/30/34":[60,0,-2,-4,32,38],"5/46/12/27":[64,0,0,0,12,29],"5/54/14/27":[64,0,0,0,16,29],"5/57/34/10":[64,0,0,0,34,10],"5/134/30/25":[56,0,0,0,31,27],"5/114/32/28":[57,0,0,-1,32,30],"5/115/32/28":[57,0,0,-1,32,30],"6/125/26/35":[56,0,-7,0,37,35],"6/78/20/27":[57,0,-8,-2,32,30],"6/24/18/8":[58,0,-12,0,41,39],"6/67/27/29":[59,0,-2,0,31,32],"6/76/27/29":[64,0,-4,0,39,32],"6/101/27/27":[65,0,-8,0,36,30],"6/115/29/27":[62,0,-6,0,35,36],"6/73/24/33":[60,0,-3,0,32,38],"6/66/27/29":[59,0,-2,0,31,32]}));
  // A pose is keyed by its identifying ink's area and two extents. These
  // measurements come from the supplied V21 battle captures, including the
  // alternate hair palette and partially covered poses. They survive impacts
  // drawn over the black or accent colours of the original sprite.
  const inks=[0x3b00a4,0x7527fe,0x388700,0x6b6d00,0x9290ff,0xf26aff,0xa01acc];
  const inkIndex=new Map(inks.map((v,i)=>[v,i]));
  function addBodies(p,hits,top){
    let hair=0,headX=256,headY=128,flash=0,fx=256,fy=128;
    let white=0,x0=256,y0=128,x1=0,y1=0;
    const boxes=inks.map(()=>({n:0,x:256,y:128,r:0,b:0}));
    for(let k=top*256;k<32768;k++){
      const c=color(p,k*4);
      if(!c)continue;
      if(c===0xffffff){
        white++;x0=Math.min(x0,k&255);x1=Math.max(x1,k&255);y0=Math.min(y0,k>>>8);y1=k>>>8;
      }
      if(c===0x155fd9){flash++;fx=Math.min(fx,k&255);fy=Math.min(fy,k>>>8);}
      if(c===0xe4e594){hair++;headX=Math.min(headX,k&255);headY=Math.min(headY,k>>>8);}
      const q=boxes[inkIndex.get(c)];
      if(!q)continue;
      const x=k&255,y=k>>>8;
      q.n++;q.x=Math.min(q.x,x);q.r=Math.max(q.r,x);q.y=Math.min(q.y,y);q.b=y;
    }
    for(let i=0;i<boxes.length;i++){
      const {x,y,n,r,b}=boxes[i];
      if(n<10||r-x>54||b-y>49)continue;
      const key=[i,n,r-x+1,b-y+1].join('/'),m=motionLookup.get(key);
      if(!m)continue;
      const [ix,flipX,dx,dy,w,h]=m,region=[x+dx,y+dy,w,h];
      if(hits.some(a=>{
        if(!a.motion)return false;
        const [u,v,c,d]=a.region;
        return (x+r)*.5>=u-1&&(x+r)*.5<=u+c&&(y+b)*.5>=v-1&&(y+b)*.5<=v+d;
      }))continue;
      hits.push({motion:true,image:bodyArt[ix],id:'pose-'+bodyArt[ix].split('/').pop().slice(0,-5),region,flipX});
    }
    if(white===464&&x1-x0===46&&y1-y0===47&&!hits.some(r=>r.id==='movement-afterimage')){
      hits.push({motion:true,id:'movement-afterimage',image:'/packs/motion/movement-afterimage.webp',region:[x0,y0,47,48]});
    }
    // A horizontal ray can replace the entire costume but leaves the
    // animated hair marker intact. Anchor the same pose to that marker.
    if(flash===208&&boxes[3].n===199&&fy===46&&fx<145&&!hits.some(r=>r.motion)){
      hits.push({motion:true,id:'goku-hit-flash',region:[fx-1,fy,28,36],image:'/packs/motion/goku-guard.webp'});
    }
    // The V21 transformation replaces the hair and changes the actor mask.
    // Recover the body before classifying a limb as an energy effect.
    const kid=boxes[0],blue=boxes[4],orange=boxes[1];
    const add=(name,region,id=name)=>hits.push({motion:true,image:'/packs/motion/'+name+'.webp',region,id});
    const has=name=>hits.some(r=>r.motion&&r.image.includes('/'+name+'-'));
    if(hair&&kid.n&&headX<243&&kid.r-kid.x<48&&kid.b-kid.y<42&&headX>=kid.x-18&&headX<=kid.r+15){
      const width=kid.r-kid.x+1,height=kid.b-kid.y+1;
      const existing=hits.findIndex(r=>r.motion&&r.image.includes('/gohan-'));
      if(existing===-1){
        if(hair===50&&width<=15)add('gohan-raise',[headX-3,headY-2,21,33]);
        else if(width>=24&&height<=20&&kid.r-headX>=18&&kid.y-headY>=7)
          add('gohan-armored-back',[headX-7,headY-2,36,32],'gohan-side-kick');
        else if(kid.n<16)add('gohan-raise',[kid.x-1,headY-1,Math.max(6,width+3),Math.max(7,kid.b-headY+3)]);
        else if(kid.y-headY<6&&kid.b-headY<24&&width>=21)add('gohan-recoil',[kid.x-4,headY-1,width+6,25]);
        else if(hair===35)add('gohan-armored-back',[headX-8,headY-2,28,34]);
        else if(width>22)add('gohan-armored-punch',[headX-7,headY-2,34,33]);
        else add('gohan-ready',[headX-6,headY-1,26,33]);
      }
      for(let k=0;k<hits.length;k++)if(hits[k].motion&&hits[k].image.includes('/gohan-')){
        hits[k]={...hits[k],golden:true};
      }
    }
    if(!has('blue-enemy')&&blue.n>0&&blue.r-blue.x<52&&blue.b-blue.y<53){
      const {x,y,n,r,b}=blue,w=r-x+1,h=b-y+1;
      const enemy=(name,region)=>add('blue-enemy-'+name+'-corrected',region);
      if(y===0&&w>=14)enemy(h<25&&w>=29?'dive':'step',[x-2,b-36,35,39]);
      else if(n<=22&&w<=11&&h<=14)enemy('distant',[x-1,y-2,Math.max(w+2,6),Math.max(h+4,6)]);
      else if(w>=36&&h>=30)enemy(h<34?'kick':'punch',[x-4,y-2,43,39]);
      else if(w>=27&&h>=27)enemy(w>=32?'punch':'step',[x-4,y-2,w+7,h+5]);
    }
    if(!hair&&orange.n>=14&&orange.n<=50&&!has('krillin')&&!has('goku')){
      const {x,y,n,r,b}=orange,w=r-x+1,h=b-y+1;
      if(w===18&&h===33)add('krillin-hit-turn',[x-5,y-3,30,38]);
      if(w===28&&h===28)add('krillin-back-kick',[x-3,y-5,34,37]);
      if(n===16&&w===9&&h===13)add('krillin-rising',[x-2,y-4,14,18]);
    }
  }
  const amber=new Set([0x994e00,0xea9e22,0xf7d8a5]);
  const speedColors=[cold,warmPalette,amber];
  function checkField(p) {
    let empty=0,night=0,lilac=0,cut=0;
    const stripes=[0,0,0],upper=[0,0,0];
    for(let y=0;y<160;y+=4)for(let x=4;x<256;x+=8){
      const c=color(p,(256*y+x)*4);
      if(y<32||y>=128){
        if(y<32&&!c)night++;
        if(c)for(let i=0;i<3;i++)if(speedColors[i].has(c)){stripes[i]++;if(y<32)upper[i]++;}
      }else {
        if(!c)empty++;
        if(c===0x7527fe)lilac++;
      }
    }
    const streak=speedColors[stripes.findIndex(n=>n>400)],topStrip=speedColors[upper.findIndex(n=>n>209)];
    if(!streak&&(empty<230||lilac>52))return;
    let hud=0;
    for(let x=0;x<256;x+=4){
      const c=color(p,(161*256+x)*4);
      if(c===0x7527fe||color(p,(162*256+x)*4)===0x7527fe)hud++;
      if(!c&&!color(p,(173*256+x)*4)&&(color(p,(188*256+x)*4)||color(p,(194*256+x)*4)))cut++;
    }
    const cutin=cut>31;
    if(!streak&&!cutin&&hud<4&&(empty<410||night<150))return;
    // One recorded V21 transfer frame has a cleared HUD and disconnected
    // fragments of the previous scan line. Limit this to the exact transfer.
    const transfer=!streak&&!cutin&&!hud&&empty>=740&&night===256&&
      g.DreamPatternTools.pixelHash(p,[0,0,256,240])===324900377;
    return {streak,cutin,hud:hud>3,topStrip,transfer};
  }
  function sameScene(p) {
    const words=new Uint32Array(p.buffer,p.byteOffset,256*209);
    if(previous){
      let i=0;while(i<words.length&&previous[i]===words[i])i++;
      if(i===words.length)return true;
    }else previous=new Uint32Array(words.length);
    previous.set(words);return false;
  }
  function analyse(p,field){
    measurements.analysed++;
    const hits=g.DreamPatternTools.findMatches(p,rules);
    const {streak,hud,cutin,topStrip}=field;
    if(streak||hud||cutin)addBodies(p,hits,streak?32:0);
    measurements.last=hits.map(m=>m.id);
    return {hits,streak,hud,cutin,topStrip};
  }
  // Only recolour verified full-width speed strips. Keep their changing offsets
  // tied to the sampled cartridge frame, including pause and replay.
  function speedStrips(ctx,p,w,h,palette) {
    const ember = palette!==cold;
    for (const base of [0,128]) {
      let colored=0;
      for (let i=base*1024;i<(base+32)*1024;i+=4) {
        const rgb=color(p,i);
        if (rgb && !palette.has(rgb)) continue;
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
  // Draw the remaining indexed contours as curved paths. This is also the
  // fallback during a cold decode. No RGB crop is copied over a new pose.
  const shading=new Map([
    [0xff8170,'#ff7332'],[0xffccc5,'#ffddac'],[0x3b00a4,'#6338c4'],[0x7527fe,'#474dbd'],
    [0x388700,'#52ad4a'],[0x6b6d00,'#99813b'],[0xadadad,'#c9d5ed'],
    [0xf26aff,'#e375ef'],[0xa01acc,'#9826d6'],[0x9290ff,'#7798fc']
  ]);
  function contour(ctx,fg,ids){
    const paths=new Map();
    for(const i of ids){
      const c=fg[i];
      if(!c)continue;
      let map=paths.get(c);
      if(!map)paths.set(c,map=new Map());
      const x=i&255,y=i>>>8,k=i+y;
      if(fg[i-256]!==c)map.set(k,k+1);
      if(x===255||fg[i+1]!==c)map.set(k+1,k+258);
      if(fg[i+256]!==c)map.set(k+258,k+257);
      if(x===0||fg[i-1]!==c)map.set(k+257,k);
    }
    if(!paths.size)return;
    measurements.ink++;
    ctx.save();
    ctx.lineJoin='round';
    const shapes=[];
    for(const [rgb,map] of paths){
      const path=new Path2D();
      for(const [first,second] of map){
        let x=first%257,y=(first/257)|0,k=second;
        map.delete(first);
        path.moveTo((x+k%257)/2,(y+((k/257)|0))/2);
        while(map.has(k)){
          x=k%257;y=(k/257)|0;
          const next=map.get(k);map.delete(k);k=next;
          path.quadraticCurveTo(x,y,(x+k%257)/2,(y+((k/257)|0))/2);
        }
        path.closePath();
      }
      shapes.push([path,shading.get(rgb)||'#'+rgb.toString(16).padStart(6,'0')]);
    }
    ctx.strokeStyle='#101130';ctx.lineWidth=2.15;
    for(const [path] of shapes)ctx.stroke(path);
    ctx.lineWidth=.32;
    for(const [path,fill] of shapes){ctx.fillStyle=ctx.strokeStyle=fill;ctx.fill(path);ctx.stroke(path);}
    ctx.restore();
  }
  const hues=new Map([
    [0x6c0700,'orange'],[0xea9e22,'orange'],[0xb53120,'orange'],[0xf7d8a5,'orange'],
    [0x00404d,'green'],[0x88d800,'green'],[0xcfef96,'green'],
    [0x155fd9,'blue'],[0x64b0ff,'blue'],[0xc0dfff,'blue'],
    [0x6e0040,'purple'],[0xff6ecc,'purple'],[0xffc4ea,'purple']
  ]);
  const glow={orange:'#ff8435',purple:'#fa59e6',blue:'#4abcff',green:'#5affaa'};
  function flare(ctx,x,y,r,tint){
    const c=glow[tint],a=ctx.createRadialGradient(x,y,0,x,y,r);
    a.addColorStop(0,'white');a.addColorStop(.22,'#ffffed');a.addColorStop(.46,c+'c0');a.addColorStop(1,c+'00');
    ctx.fillStyle=a;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function light(ctx,e){
    const {x,y,w,h,tint}=e,cx=x+w*.5,cy=y+h*.5,c=glow[tint];
    ctx.save();ctx.globalCompositeOperation='screen';
    if(e.aura){
      const img=art(fxPath('red-aura'));
      if(img)ctx.drawImage(img,x-3,y-3,w+6,h+6);
      else{
        ctx.beginPath();ctx.ellipse(cx,cy,w*.42,h*.44,0,0,2*Math.PI);
        for(const [size,col] of [[13,'#ff591833'],[8,'#ff5018aa'],[2,'#ffe0be']]){
          ctx.strokeStyle=col;ctx.lineWidth=size;ctx.stroke();
        }
      }
    }else if(w<.45*h&&h>=35&&e.n<w*h*.57){
      const dir=e.left>e.right?-1:1;
      ctx.beginPath();ctx.moveTo(cx-dir*w*.4,y);ctx.quadraticCurveTo(cx+dir*w*1.1,cy,cx-dir*w*.4,y+h);
      for(const [size,col] of [[7,c+'30'],[4,c+'88'],[1.2,'#fffdf0']]){
        ctx.strokeStyle=col;ctx.lineWidth=size;ctx.stroke();
      }
    }else if(w>h*2.25&&w>26){
      const fromRight=e.left>e.right,head=fromRight?x+Math.min(w*.33,h*.45):x+w-Math.min(w*.33,h*.45);
      const start=fromRight?x+w:x;
      const size=Math.max(3,Math.min(h*.55,Math.max(2,e.n/w)));
      const fill=ctx.createLinearGradient(0,cy-size,0,cy+size);
      for(const [at,col] of [[0,c+'00'],[.24,c+'77'],[.38,c],[.46,'white'],[.54,'white'],[.62,c],[.76,c+'77'],[1,c+'00']])fill.addColorStop(at,col);
      ctx.fillStyle=fill;ctx.fillRect(start,cy-size,head-start,size*2);
      flare(ctx,head,cy,h*.83,tint);
      const image=art(fxPath(tint+'-beam'));
      if(image){
        if(fromRight){ctx.translate(x+w,y);ctx.scale(-1,1);}else ctx.translate(x,y);
        const sw=image.width,sh=image.height;
        ctx.globalAlpha=.75;
        ctx.drawImage(image,sw*.35,0,sw*.65,sh,0,-h*.4,w,h*1.8);
      }
    }else{
      const kind=tint==='purple'||w>=36?'-explosion':'-impact';
      const image=art(fxPath(tint+kind));
      flare(ctx,cx,cy,.78*Math.max(w,h),tint);
      if(image)ctx.drawImage(image,x-w*.13,y-h*.13,w*1.26,h*1.26);
    }
    ctx.restore();measurements.effects++;
  }
  function paints(ctx,p,top,bodies){
    const fg=new Uint32Array(32768),ids=[],effects=[];
    for(let k=top*256;k<32768;k++){
      const c=color(p,k*4);
      if(c){fg[k]=c;ids.push(k);}
    }
    // Remove native ink before drawing any graphics. Preserve beams touching
    // the figure, including the white core between hands and projectile.
    for(const [r] of bodies){
      const [x,y,w,h]=r.region;
      for(let v=Math.max(0,y-1);v<Math.min(128,y+h+1);v++){
        const a=v*256+Math.max(0,x-1),b=v*256+Math.min(256,x+w+1);
        fg.fill(0,a,b);
      }
    }
    // Hardware tile repeats in warp attacks look like a row of partial
    // bodies when magnified. Detect the actual repeating eight-pixel phase.
    let repeats=0,left=256,right=-1,topY=128,bottom=0,ice=0,gold=0,white=0;
    for(const k of ids)if(fg[k]&&(k&255)<248&&fg[k]===fg[k+8]){
      const c=fg[k],x=k&255,y=k>>>8;
      if(cold.has(c))ice++;
      else if(c===0x6b6d00||c===0xadadad)gold++;
      else if(c===0xffffff)white++;
      else continue;
      repeats++;left=Math.min(left,x);right=Math.max(right,x+8);topY=Math.min(topY,y);bottom=Math.max(bottom,y);
    }
    if(repeats>260&&right-left>50&&(ice>220||gold>120||(white>360&&gold>0))){
      const frost=ice>220,mid=(topY+bottom)*.5;
      let last=0;
      for(const k of ids){
        const c=fg[k];
        if(frost?cold.has(c):c===0x6b6d00||c===0xadadad){
          last=Math.max(k&255,last);fg[k]=0;
        }else if(!frost&&c===0xffffff)fg[k]=0;
      }
      ctx.save();ctx.globalCompositeOperation='screen';
      const end=frost?Math.min(245,right):last-14;
      for(let i=0;i<20;i++){
        const y=mid+((i*17)%31-15)*.65,x=left+(right-left)*((i*33)%100)/170;
        const gradient=ctx.createLinearGradient(x,y,end,y);
        gradient.addColorStop(0,'#ffffff00');gradient.addColorStop(.7,frost?'#70cfffaa':'#ffdf66aa');gradient.addColorStop(1,'#ffffff');
        ctx.fillStyle=gradient;ctx.fillRect(x,y,end-x,.45+(i%3)*.31);
      }
      ctx.restore();
      if(frost){
        light(ctx,{x:left,y:topY,w:right-left,h:bottom-topY+1,tint:'blue',n:repeats,left:0,right:1});
      }else{
        const image=art(fxPath('enemy-recoil'));
        if(image)drawBody(ctx,{region:[end-16,mid-17,32,35]},image);
        light(ctx,{x:end-15,y:mid-14,w:29,h:29,n:300,tint:'orange'});
      }
    }
    const shield=ids.filter(k=>fg[k]===0xb53120||fg[k]===0xff8170);
    if(shield.length>1850){
      let x=256,r=0,n=0;
      for(const k of shield){x=Math.min(x,k&255);r=Math.max(r,k&255);if(fg[k]===0xff8170)n++;}
      const y=shield[0]>>>8,h=(shield[shield.length-1]>>>8)-y+1;
      if(n>700&&r-x>=56&&r-x<120&&h>=55){
        effects.push({x,y,w:r-x+1,h,tint:'orange',aura:true});
        for(const k of shield)fg[k]=0;
      }
    }
    const check=new Uint8Array(32768),queue=[];
    for(const first of ids){
      if(check[first]||!fg[first]||(!hues.has(fg[first])&&fg[first]!==0xffffff))continue;
      queue.length=0;queue.push(first);check[first]=1;
      let x=256,y=128,r=0,b=0,white=0,orange=0,blue=0,green=0,purple=0;
      for(let j=0;j<queue.length;j++){
        const k=queue[j],u=k&255,v=k>>>8;
        x=Math.min(x,u);r=Math.max(r,u);y=Math.min(y,v);b=Math.max(b,v);
        switch(hues.get(fg[k])){
          case 'orange':orange++;break;case 'blue':blue++;break;
          case 'green':green++;break;case 'purple':purple++;break;default:white++;
        }
        for(let dv=-256;dv<=256;dv+=256)for(let du=-1;du<=1;du++){
          const t=k+dv+du;
          if(!check[t]&&fg[t]&&u+du>=0&&u+du<=255&&(fg[t]===0xffffff||hues.has(fg[t]))){
            check[t]=1;queue.push(t);
          }
        }
      }
      const n=queue.length,w=r-x+1,h=b-y+1,max=Math.max(orange,blue,green,purple);
      if(n<50||max<24||Math.max(w,h)<12||n<125&&w<23&&h<25)continue;
      if(w<=32&&h<=32&&n<250&&white<6&&max===n)continue;
      let left=0,right=0;
      for(const i of queue){fg[i]=0;if((i&255)<x+.5*w)left++;else right++;}
      const tint=purple===max?'purple':blue===max?'blue':green===max?'green':'orange';
      effects.push({x,y,w,h,tint,n,left,right});
    }
    for(const e of effects)light(ctx,e);
    // Keep the highlights of a burst with its body rather than outlining
    // small isolated flame tips in black.
    for(const k of ids)if(fg[k]&&(hues.has(fg[k])||fg[k]===0xffffff)){
      const x=k&255,y=k>>>8;
      for(const e of effects)if(!e.aura&&x>=e.x-6&&x<=e.x+e.w+6&&y>=e.y-7&&y<=e.y+e.h+7){
        fg[k]=0;break;
      }
    }
    // Avoid outlining a handful of isolated palette pixels at a hit
    // boundary. Preserve distinct moving particles as luminous sparks.
    if(bodies.length||effects.length){
      check.fill(0);
      for(const first of ids)if(!check[first]&&fg[first]){
        queue.length=0;queue.push(first);check[first]=1;
        for(let j=0;j<queue.length;j++){
          const k=queue[j],x=k&255;
          for(let dv=-256;dv<=256;dv+=256)for(let du=-1;du<=1;du++){
            const t=k+du+dv;
            if(!check[t]&&fg[t]&&x+du>=0&&x+du<=255){
              check[t]=1;queue.push(t);
            }
          }
        }
        if(queue.length>44)continue;
        const x=first&255,y=first>>>8;
        const edge=bodies.some(([{region:[a,b,w,h]}])=>x>a-10&&x<a+w+10&&y>b-10&&y<b+h+10);
        if(!edge&&queue.length>=4)flare(ctx,x,y,Math.min(4,Math.sqrt(queue.length)),hues.get(fg[first])||'blue');
        for(const k of queue)fg[k]=0;
      }
    }
    contour(ctx,fg,ids);
  }
  // The pack supplies the normal-form poses. Cache a separate golden
  // palette for the six illustrated heads, leaving the source assets intact.
  const transformed=new WeakMap();
  const hairBounds={
    'gohan-armored-back':[.20,0,.62,.28],
    'gohan-armored-punch':[.38,0,.77,.27],
    'gohan-ready':[.18,0,.74,.31],
    'gohan-raise':[.17,.07,.84,.37],
    'gohan-fire':[.28,0,.70,.25],
    'gohan-recoil':[.45,0,1,.29]
  };
  function variant(r,image){
    const name=r.image.split('/').pop().slice(0,-5),head=hairBounds[name];
    if(!head)return image;
    const kick=r.id==='gohan-side-kick',leg=kick&&art('/packs/motion/tien-kick.webp');
    const saved=transformed.get(image)||{};
    const key=leg?'kick':'ssj';
    if(saved[key])return saved[key];
    const canvas=document.createElement('canvas');
    const w=canvas.width=leg?200:image.width,h=canvas.height=leg?150:image.height;
    const c=canvas.getContext('2d');
    if(leg){
      // Build the missing side kick from the illustrated straight kick and
      // matching back-facing armoured torso. The gi meets at the sash.
      c.drawImage(leg,0,leg.height*.46,leg.width,leg.height*.54,3,65,192,84);
      const patch=c.getImageData(0,65,w,85),p=patch.data;
      for(let k=0;k<p.length;k+=4){
        const l=p[k+1];
        if(l>p[k]*1.08&&l>p[k+2]*1.03){p[k]=l*.74;p[k+1]=l*.29;p[k+2]=Math.min(255,l*1.45);}
        else if(p[k]>l*1.6){p[k+2]=p[k];p[k+1]=p[k]*.93;}
      }
      c.putImageData(patch,0,65);
      c.drawImage(image,0,0,image.width,image.height*.52,0,12,120,62);
    }else c.drawImage(image,0,0);
    const [a,b,d,e]=head;
    const x=Math.floor(a*(leg?120:w)),y=Math.floor(b*h)+(leg?12:0);
    const sw=Math.ceil((d-a)*(leg?120:w)),sh=Math.ceil((e-b)*(leg?120:h));
    const tile=c.getImageData(x,y,sw,sh),p=tile.data;
    for(let k=0;k<p.length;k+=4){
      const red=p[k],green=p[k+1],blue=p[k+2];
      if(p[k+3]<70||red>130||red>blue+8||green>blue+7||blue-red>54)continue;
      const lum=(red+green+blue)/3;
      const shade=Math.min(1,lum/48);
      p[k]=Math.min(255,125+shade*206);p[k+1]=52+shade*197;p[k+2]=10+shade*125;
    }
    c.putImageData(tile,x,y);
    saved[key]=canvas;transformed.set(image,saved);return canvas;
  }
  function drawBody(ctx,r,img){
    if(r.golden)img=variant(r,img);
    const [x,y,w,h]=r.region,[dx,dy,rw,rh]=r.renderRegion||[0,0,w,h];
    const boost=Math.min(rw,rh)<21?1.26:1.12;
    const s=Math.min(rw/img.width,rh/img.height)*boost;
    const sw=s*img.width,sh=s*img.height;
    ctx.save();ctx.translate(x+dx+rw*.5,y+dy+rh*.5);
    if(r.flipX)ctx.scale(-1,1);
    if(r.id==='movement-afterimage')ctx.globalCompositeOperation='screen';
    ctx.drawImage(img,-sw/2,-sh/2,sw,sh);ctx.restore();
    measurements.bodies++;
  }
  function cutIn(ctx,p,hits){
    const exact=hits.find(r=>r.cutin||r.heroCutin);
    
    let n=0,l=256,r=0,gold=0;
    for(let y=175;y<208;y++)for(let x=0;x<256;x++){
      const c=color(p,(256*y+x)*4);
      if(c===0xea9e22)gold++;
      if((c===0||c===0xa01acc||c===0xc676ff)&&y>=178&&y<206){n++;l=Math.min(l,x);r=Math.max(r,x);}
    }
    const hero=!!exact?.heroCutin||(!exact&&gold>700);
    const pic=exact?.image||(hero?fxPath('gohan-cutin'):'/packs/enemy-hud.webp');
    const image=art(pic),area=exact?.heroCutin||exact?.cutin;
    if(!exact&&gold<100&&n<150)return;
    ctx.save();
    ctx.beginPath();ctx.rect(0,160,256,48);ctx.clip();
    const tone=ctx.createLinearGradient(0,160,0,208);
    tone.addColorStop(0,'#0c1531');tone.addColorStop(.1,hero?'#7b2118':'#6c601c');
    tone.addColorStop(.45,hero?'#fb962f':'#e5dd95');tone.addColorStop(.84,hero?'#db5720':'#756a20');
    tone.addColorStop(1,'#191325');
    ctx.fillStyle=tone;ctx.fillRect(0,160,256,48);
    for(let j=0;j<31;j++){
      ctx.fillStyle=j%3?'#fff8ce93':'#3f140c70';ctx.fillRect((37*j+gold)%204-68,161+1.5*j,94+((j*19)%110),.25+(j%4)*.17);
    }
    if(image&&(area||n>300)){
      const width=area?(hero?area[1]*1.6:area[1]*1.75):(hero?155:86);
      const x=area?area[0]+(area[1]-width)*.5:(l+r-width)*.5;
      // These catalogue portraits are opaque RGB, crop to the eyes and
      // shape the edge into the moving speed stripe.
      const a=x+.13*width,b=x+.87*width;
      ctx.beginPath();ctx.moveTo(a+12,160);ctx.lineTo(b,160);ctx.lineTo(b-12,208);ctx.lineTo(a,208);ctx.closePath();
      ctx.save();ctx.clip();
      if(hero)ctx.drawImage(image,x,160,width,48);
      else ctx.drawImage(image,image.width*.1,image.height*.32,image.width*.8,image.height*.53,x,160,width,48);
      ctx.restore();ctx.strokeStyle='#ffe580';ctx.lineWidth=.8;ctx.stroke();
    }
    ctx.restore();measurements.cutins++;
  }
  function draw(ctx,p,w,h) {
    if(!rules||p?.length!==245760||!g.DreamPatternTools)return false;
    measurements.frames++;
    const now=performance.now();
    if(g.DreamLargeBattle?.inspect&&now>=rosterNext){
      rosterNext=now+350;
      const roster=g.DreamLargeBattle.inspect();
      if(roster?.enemies?.length)warm('battle',roster.enemies);else lastRoster='';
    }
    const field=checkField(p);
    if(!field){measurements.last=[];return false;}
    if(!sameScene(p)||!result)result=analyse(p,field);
    const {hits,streak,hud,cutin,topStrip}=result;
    const stage=field.transfer||!!ctx.dreamBackdrop||streak||hits.length||cutin||hud;
    if(!stage)return false;
    warm('battle');
    const bodies=[];
    for(const r of hits)if(r.motion){const image=art(r.image);if(image)bodies.push([r,image]);}
    ctx.save();ctx.imageSmoothingEnabled=true;
    try{
      ctx.scale(w/256,h/240);
      ctx.save();
      ctx.beginPath();ctx.rect(0,0,256,160);ctx.clip();
      if(ctx.dreamBackdrop&&g.DreamSceneryTools)g.DreamSceneryTools.restore(ctx,256,240);
      else if(!api.battleBackground?.(ctx,256,240,p)){
        const g=ctx.createLinearGradient(0,0,0,160);
        g.addColorStop(0,'#050c20');g.addColorStop(1,'#1a3355');ctx.fillStyle=g;ctx.fillRect(0,0,256,160);
      }
      if(streak)speedStrips(ctx,p,256,240,streak);
      if(field.transfer){
        ctx.fillStyle='#102242a6';ctx.fillRect(0,0,256,160);
        flare(ctx,167,49,16,'purple');
      }else paints(ctx,p,streak||topStrip?32:0,bodies);
      for(const [r,img] of bodies)drawBody(ctx,r,img);
      ctx.restore();
      if(cutin||hits.some(r=>r.cutin||r.heroCutin))cutIn(ctx,p,hits);
      return true;
    }finally{ctx.restore();}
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
    const file=source?.src?.split('/').pop()?.split(/[?#]/)[0];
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
    if(effect&&!image){
      ctx.save();ctx.globalCompositeOperation='screen';
      flare(ctx,x+w*.5,y+h*.5,Math.max(w,h)*.72,effect.startsWith('blue')?'blue':'orange');
      ctx.restore();measurements.groupEffects++;return true;
    }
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
