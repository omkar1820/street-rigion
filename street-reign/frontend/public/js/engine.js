// ═══════════════════════════════════════════════════════════
//  STREET REIGN — Complete Game Engine  (engine.js)
//  Modules: Input · World · Player · NPC · Vehicle
//           Weapons · Camera · HUD · Network · Game
// ═══════════════════════════════════════════════════════════
'use strict';

// ──────────────────────────────────────────────────────────
//  UTILS
// ──────────────────────────────────────────────────────────
const lerp  = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist  = (x1, y1, x2, y2) => Math.hypot(x2-x1, y2-y1);
const Store = {
  save: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} },
  load: (k)    => { try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } },
};

// ──────────────────────────────────────────────────────────
//  INPUT
// ──────────────────────────────────────────────────────────
const Input = (() => {
  const held = {}, fresh = {};
  let mouseL = false, scrollDelta = 0;
  let mouseX = 0, mouseY = 0;

  window.addEventListener('keydown', e => { if (!held[e.code]) fresh[e.code] = true; held[e.code] = true; e.preventDefault(); });
  window.addEventListener('keyup',   e => { held[e.code] = false; });
  window.addEventListener('mousedown', e => { if (e.button===0) mouseL = true; });
  window.addEventListener('mouseup',   e => { if (e.button===0) mouseL = false; });
  window.addEventListener('mousemove', e => { mouseX = e.clientX; mouseY = e.clientY; });
  window.addEventListener('wheel',     e => { scrollDelta += e.deltaY; e.preventDefault(); }, { passive: false });
  window.addEventListener('contextmenu', e => e.preventDefault());

  function flush() { for (const k in fresh) delete fresh[k]; scrollDelta = 0; }
  return {
    flush,
    down:   (c) => !!held[c],
    just:   (c) => !!fresh[c],
    scroll: ()  => scrollDelta,
    get mouseL() { return mouseL; },
    get mouseX() { return mouseX; },
    get mouseY() { return mouseY; },
  };
})();

// ──────────────────────────────────────────────────────────
//  WORLD  — Procedural 128×128 tile map
// ──────────────────────────────────────────────────────────
const World = (() => {
  const TILE = 32;
  const T = { GRASS:0, ROAD_H:1, ROAD_V:2, ROAD_I:3, SIDEWALK:4, BUILDING:5, WATER:6, PARK:7 };
  const COLORS = ['#2d5a27','#3a3a3a','#3a3a3a','#3a3a3a','#606060','#505865','#1a4a7a','#3d7a35'];
  let W=0, H=0, tiles, objects=[], spawns=[];

  function generate(w, h) {
    W=w; H=h; tiles = new Uint8Array(w*h); objects=[]; spawns=[];
    tiles.fill(T.GRASS);
    const RS = 12;
    for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
      const rh = y%RS===0, rv = x%RS===0;
      if (rh&&rv) set(x,y,T.ROAD_I);
      else if (rh) set(x,y,T.ROAD_H);
      else if (rv) set(x,y,T.ROAD_V);
    }
    // sidewalks
    for (let y=0;y<H;y++) for (let x=0;x<W;x++) {
      if (get(x,y)!==T.GRASS) continue;
      const ns=[get(x-1,y),get(x+1,y),get(x,y-1),get(x,y+1)];
      if (ns.some(t=>t===T.ROAD_H||t===T.ROAD_V||t===T.ROAD_I)) set(x,y,T.SIDEWALK);
    }
    // buildings
    for (let by=0;by<H/RS-1;by++) for (let bx=0;bx<W/RS-1;bx++) {
      let cx=bx*RS+2, endX=cx+RS-4, endY=by*RS+RS-4;
      while (cx<endX) {
        let cy=by*RS+2;
        while (cy<endY) {
          const bw=1+Math.floor(Math.random()*3), bh=1+Math.floor(Math.random()*3);
          if (Math.random()<0.65) {
            for (let dy=0;dy<bh&&cy+dy<endY;dy++) for (let dx=0;dx<bw&&cx+dx<endX;dx++) set(cx+dx,cy+dy,T.BUILDING);
            const cols=['#505868','#485060','#606878','#508070','#8a6050','#707888'];
            objects.push({type:'building',x:cx*TILE,y:cy*TILE,w:bw*TILE,h:bh*TILE,color:cols[Math.floor(Math.random()*cols.length)]});
          }
          cy+=bh+1;
        }
        cx+=2+Math.floor(Math.random()*2);
      }
    }
    // parks
    for (let i=0;i<5;i++) {
      const px=3+Math.floor(Math.random()*(W-16)), py=3+Math.floor(Math.random()*(H-16)), ps=3+Math.floor(Math.random()*5);
      for (let dy=0;dy<ps;dy++) for (let dx=0;dx<ps;dx++) { const t=get(px+dx,py+dy); if (t===T.GRASS||t===T.SIDEWALK) set(px+dx,py+dy,T.PARK); }
    }
    // water
    for (let i=0;i<3;i++) {
      const wx=5+Math.floor(Math.random()*(W-14)), wy=5+Math.floor(Math.random()*(H-14));
      for (let dy=0;dy<4;dy++) for (let dx=0;dx<7;dx++) { if (!isRoad(get(wx+dx,wy+dy))) set(wx+dx,wy+dy,T.WATER); }
    }
    // spawns
    for (let y=RS;y<H;y+=RS) for (let x=2;x<W;x+=RS) spawns.push({x:x*TILE+TILE/2,y:y*TILE+TILE/2});
  }

  function set(x,y,t){if(x>=0&&y>=0&&x<W&&y<H)tiles[y*W+x]=t;}
  function get(x,y){if(x<0||y<0||x>=W||y>=H)return T.GRASS;return tiles[y*W+x];}
  function isRoad(t){return t===T.ROAD_H||t===T.ROAD_V||t===T.ROAD_I;}
  function blocking(wx,wy){const t=get(Math.floor(wx/TILE),Math.floor(wy/TILE));return t===T.BUILDING||t===T.WATER;}
  function randomSpawn(){return spawns[Math.floor(Math.random()*spawns.length)]||{x:200,y:200};}

  function render(ctx, bounds) {
    const {x:cx,y:cy,w:cw,h:ch}=bounds;
    const x0=Math.max(0,Math.floor(cx/TILE)), y0=Math.max(0,Math.floor(cy/TILE));
    const x1=Math.min(W,Math.ceil((cx+cw)/TILE)+1), y1=Math.min(H,Math.ceil((cy+ch)/TILE)+1);
    for (let ty=y0;ty<y1;ty++) for (let tx=x0;tx<x1;tx++) {
      const t=get(tx,ty), px=tx*TILE, py=ty*TILE;
      ctx.fillStyle=COLORS[t]||'#333'; ctx.fillRect(px,py,TILE,TILE);
      if (t===T.ROAD_H||t===T.ROAD_I) { ctx.fillStyle='#555'; ctx.fillRect(px,py,TILE,3); ctx.fillRect(px,py+TILE-3,TILE,3); ctx.fillStyle='rgba(240,190,50,.5)'; ctx.fillRect(px+6,py+TILE/2-1,TILE-12,2); }
      if (t===T.ROAD_V||t===T.ROAD_I) { ctx.fillStyle='#555'; ctx.fillRect(px,py,3,TILE); ctx.fillRect(px+TILE-3,py,3,TILE); ctx.fillStyle='rgba(240,190,50,.5)'; ctx.fillRect(px+TILE/2-1,py+6,2,TILE-12); }
      if (t===T.WATER) { ctx.fillStyle='rgba(80,160,255,.12)'; ctx.fillRect(px,py,TILE,TILE/2); }
    }
    // buildings
    for (const o of objects) {
      if (o.x+o.w<cx||o.x>cx+cw||o.y+o.h<cy||o.y>cy+ch) continue;
      ctx.fillStyle='rgba(0,0,0,.3)'; ctx.fillRect(o.x+4,o.y+4,o.w,o.h);
      ctx.fillStyle=o.color; ctx.fillRect(o.x,o.y,o.w,o.h);
      ctx.fillStyle='rgba(255,220,100,.65)';
      for (let wy2=o.y+5;wy2<o.y+o.h-5;wy2+=9) for (let wx2=o.x+5;wx2<o.x+o.w-5;wx2+=8) if(Math.random()>.3) ctx.fillRect(wx2,wy2,4,4);
      ctx.strokeStyle='rgba(255,255,255,.07)'; ctx.lineWidth=1; ctx.strokeRect(o.x,o.y,o.w,o.h);
    }
  }

  return { generate, render, blocking, randomSpawn, get, TILE, T,
    get width(){return W;}, get height(){return H;}, get objects(){return objects;} };
})();

// ──────────────────────────────────────────────────────────
//  WEAPONS — Projectiles
// ──────────────────────────────────────────────────────────
const Weapons = (() => {
  let bullets = [];
  function fire(x, y, angle, weapon, owner) {
    const sp = weapon.spread ? (Math.random()-.5)*weapon.spread*Math.PI/180 : 0;
    bullets.push({ x, y, vx:Math.cos(angle+sp)*620, vy:Math.sin(angle+sp)*620, dmg:weapon.damage, range:weapon.range, traveled:0, owner, alive:true });
  }
  function update(dt) {
    for (let i=bullets.length-1;i>=0;i--) {
      const b=bullets[i];
      if (!b.alive){bullets.splice(i,1);continue;}
      b.x+=b.vx*dt; b.y+=b.vy*dt;
      b.traveled+=Math.hypot(b.vx,b.vy)*dt;
      if (b.traveled>b.range||World.blocking(b.x,b.y)){b.alive=false;continue;}
      if (b.owner!=='player'&&dist(b.x,b.y,Player.x,Player.y)<13){Player.hit(b.dmg);b.alive=false;continue;}
      if (b.owner==='player'&&NPC.bulletCheck(b.x,b.y,b.dmg)){b.alive=false;}
    }
  }
  function render(ctx) {
    for (const b of bullets) {
      if (!b.alive) continue;
      ctx.fillStyle = b.owner==='player'?'#ffe84a':'#ff6060';
      ctx.beginPath(); ctx.arc(b.x,b.y,3,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle = b.owner==='player'?'rgba(255,220,60,.3)':'rgba(255,80,80,.3)';
      ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(b.x,b.y); ctx.lineTo(b.x-b.vx*.025,b.y-b.vy*.025); ctx.stroke();
    }
  }
  return { fire, update, render };
})();

// ──────────────────────────────────────────────────────────
//  NPC — Civilians, Police, Gang
// ──────────────────────────────────────────────────────────
const NPC = (() => {
  let list=[], nid=0;
  const DEFS = {
    civilian:{color:'#88aacc',spd:60, hp:50, hostile:false,sz:11},
    police:  {color:'#3366dd',spd:105,hp:80, hostile:true, sz:12},
    gang:    {color:'#cc4444',spd:85, hp:60, hostile:true, sz:12},
  };
  function spawnBatch(n) {
    for (let i=0;i<n;i++) {
      const types=['civilian','civilian','civilian','gang'];
      spawn(types[Math.floor(Math.random()*types.length)]);
    }
  }
  function spawn(type, ox, oy) {
    const d=DEFS[type]||DEFS.civilian;
    const pt=ox!==undefined?{x:ox,y:oy}:World.randomSpawn();
    list.push({id:nid++,type,x:pt.x,y:pt.y,angle:0,hp:d.hp,maxHp:d.hp,
      color:d.color,spd:d.spd,sz:d.sz,hostile:d.hostile,
      state:'wander',wt:Math.random()*3,wd:{x:0,y:0},cd:0,alive:true});
  }
  function updateAll(dt) {
    for (let i=list.length-1;i>=0;i--) {
      const n=list[i];
      if (!n.alive){list.splice(i,1);continue;}
      n.cd=Math.max(0,n.cd-dt);
      const dx=Player.x-n.x, dy=Player.y-n.y, d=Math.hypot(dx,dy)||1;
      switch(n.state){
        case 'idle': n.wt-=dt; if(n.wt<=0){n.state='wander';n.wt=1+Math.random()*3;} break;
        case 'wander':
          n.wt-=dt;
          if(n.wt<=0){n.wd={x:(Math.random()-.5)*2,y:(Math.random()-.5)*2};n.wt=1+Math.random()*4;if(Math.random()<.3){n.state='idle';n.wt=1;}}
          move(n,n.wd.x,n.wd.y,n.spd*.4,dt);
          if(n.hostile&&d<220){n.state='chase';}
          if(!n.hostile&&Player.wanted>=1&&d<140){n.state='flee';}
          break;
        case 'chase':
          if(d>450){n.state='wander';break;}
          move(n,dx/d,dy/d,n.spd,dt); n.angle=Math.atan2(dy,dx);
          if(d<32&&n.cd<=0){n.cd=.9;Player.hit(10);}
          break;
        case 'flee':
          if(d>320||Player.wanted===0){n.state='wander';break;}
          move(n,-dx/d,-dy/d,n.spd*1.2,dt); n.angle=Math.atan2(-dy,-dx);
          break;
      }
    }
    // spawn police
    if(Player.wanted>=2){
      const pc=list.filter(n=>n.type==='police').length;
      if(pc<Player.wanted*2){
        const a=Math.random()*Math.PI*2, r=350+Math.random()*200;
        const p=spawn('police',Player.x+Math.cos(a)*r,Player.y+Math.sin(a)*r);
        const last=list[list.length-1]; if(last) last.state='chase';
      }
    }
  }
  function move(n,dx,dy,spd,dt) {
    if(!dx&&!dy)return;
    const nx=n.x+dx*spd*dt, ny=n.y+dy*spd*dt;
    if(!World.blocking(nx,n.y)) n.x=nx;
    if(!World.blocking(n.x,ny)) n.y=ny;
    n.angle=Math.atan2(dy,dx);
  }
  function renderAll(ctx) {
    for (const n of list) {
      if(!n.alive)continue;
      ctx.save(); ctx.translate(n.x,n.y); ctx.rotate(n.angle+Math.PI/2);
      ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(2,2,n.sz*.6,n.sz*.45,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=n.color; ctx.beginPath(); ctx.ellipse(0,0,n.sz*.55,n.sz*.75,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#f0c080'; ctx.beginPath(); ctx.arc(0,-n.sz*.5,n.sz*.38,0,Math.PI*2); ctx.fill();
      if(n.type==='police'){ctx.fillStyle='#ffcc00';ctx.fillRect(-3,-3,6,6);}
      ctx.restore();
      if(n.hp<n.maxHp){ctx.fillStyle='#111';ctx.fillRect(n.x-12,n.y-n.sz-8,24,3);ctx.fillStyle='#4ae87a';ctx.fillRect(n.x-12,n.y-n.sz-8,24*(n.hp/n.maxHp),3);}
    }
  }
  function bulletCheck(bx,by,dmg) {
    for (const n of list) {
      if(!n.alive)continue;
      if(dist(bx,by,n.x,n.y)<n.sz+2){hurtNPC(n,dmg);return true;}
    }
    return false;
  }
  function meleeCheck(wx,wy,dmg) { for (const n of list) { if(!n.alive)continue; if(dist(wx,wy,n.x,n.y)<n.sz+14) hurtNPC(n,dmg); } }
  function hurtNPC(n,dmg) {
    n.hp-=dmg;
    if(n.hp<=0){
      n.alive=false;
      if(n.type==='gang')   Player.addCash(50+Math.floor(Math.random()*100));
      if(n.type==='civilian') Player.addWanted(1);
    } else if(!n.hostile){n.state='flee';if(n.type!=='police')Player.addWanted(1);}
  }
  function policeCount(){return list.filter(n=>n.type==='police'&&n.alive).length;}
  return {spawnBatch,spawn,updateAll,renderAll,bulletCheck,meleeCheck,policeCount};
})();

// ──────────────────────────────────────────────────────────
//  VEHICLE
// ──────────────────────────────────────────────────────────
const Vehicle = (() => {
  let list=[];
  const DEFS=[
    {name:'Sedan', color:'#e84a4a',w:36,h:20,topSpd:220,turn:2.5},
    {name:'SUV',   color:'#4a7ae8',w:40,h:22,topSpd:190,turn:2.0},
    {name:'Truck', color:'#888888',w:48,h:24,topSpd:160,turn:1.7},
    {name:'Sports',color:'#e8c84a',w:34,h:18,topSpd:280,turn:3.0},
  ];
  function spawnBatch(n){
    for(let i=0;i<n;i++){
      const d=DEFS[Math.floor(Math.random()*DEFS.length)];
      const pt=World.randomSpawn();
      list.push({...d,x:pt.x,y:pt.y,vx:0,vy:0,angle:0,spd:0,occupied:false,driver:null,alive:true});
    }
  }
  function updateAll(dt){
    for(const v of list){
      if(!v.alive||v.driver!=='player')continue;
      const fwd=Input.down('KeyW')||Input.down('ArrowUp');
      const rev=Input.down('KeyS')||Input.down('ArrowDown');
      const lft=Input.down('KeyA')||Input.down('ArrowLeft');
      const rgt=Input.down('KeyD')||Input.down('ArrowRight');
      v.spd+=(fwd?.85:0)*(v.topSpd)*dt - (rev?.4:0)*v.topSpd*dt;
      v.spd*=.93; v.spd=clamp(v.spd,-v.topSpd*.3,v.topSpd);
      if(Math.abs(v.spd)>5){if(lft)v.angle-=v.turn*dt;if(rgt)v.angle+=v.turn*dt;}
      const nx=v.x+Math.cos(v.angle)*v.spd*dt, ny=v.y+Math.sin(v.angle)*v.spd*dt;
      if(!World.blocking(nx,v.y))v.x=nx; if(!World.blocking(v.x,ny))v.y=ny;
    }
  }
  function renderAll(ctx){
    for(const v of list){
      if(!v.alive)continue;
      ctx.save(); ctx.translate(v.x,v.y); ctx.rotate(v.angle+Math.PI/2);
      ctx.fillStyle='rgba(0,0,0,.35)'; ctx.fillRect(-v.w/2+4,-v.h/2+4,v.w,v.h);
      ctx.fillStyle=v.color; ctx.beginPath(); if(ctx.roundRect)ctx.roundRect(-v.w/2,-v.h/2,v.w,v.h,4);else ctx.rect(-v.w/2,-v.h/2,v.w,v.h); ctx.fill();
      ctx.fillStyle='rgba(180,220,255,.55)'; ctx.fillRect(-v.w/2+4,-v.h/2+2,v.w-8,v.h*.28);
      ctx.fillStyle='#1a1a1a';
      [[v.w/2-2,-v.h/2],[-(v.w/2-2),-v.h/2],[v.w/2-2,v.h/2],[-(v.w/2-2),v.h/2]].forEach(([ox,oy])=>ctx.fillRect(ox-3,oy-2,4,4));
      ctx.fillStyle='#ffffaa'; ctx.fillRect(-v.w/2+2,-v.h/2-2,4,3); ctx.fillRect(v.w/2-6,-v.h/2-2,4,3);
      ctx.restore();
    }
  }
  function nearest(x,y,r){let best=null,bd=r;for(const v of list){if(!v.alive||v.occupied)continue;const d=dist(x,y,v.x,v.y);if(d<bd){bd=d;best=v;}}return best;}
  return {spawnBatch,updateAll,renderAll,nearest};
})();

// ──────────────────────────────────────────────────────────
//  PLAYER
// ──────────────────────────────────────────────────────────
const Player = (() => {
  let x,y,angle=0,hp,armor,cash,wanted,alive,inVeh,curWeap,wpnCd,af,at;
  const SIZE=14, SPEED=120, SPRINT=220;
  const WEAPONS=[
    {name:'Fists', dmg:15,range:28, rate:.65,ammo:Infinity,type:'melee'},
    {name:'Pistol',dmg:25,range:300,rate:.5, ammo:60,      type:'gun'},
    {name:'Shotgun',dmg:60,range:120,rate:1.2,ammo:20,type:'gun',spread:6},
  ];

  function init(save){
    const sp=World.randomSpawn();
    x=save?.x||sp.x; y=save?.y||sp.y;
    hp=100; armor=save?.armor||0; cash=save?.cash||500;
    wanted=0; alive=true; inVeh=null; curWeap=0; wpnCd=0; af=0; at=0;
    if(save?.ammo) WEAPONS[1].ammo=save.ammo;
  }

  function update(dt){
    if(!alive)return;
    wpnCd=Math.max(0,wpnCd-dt);
    if(inVeh){
      x=inVeh.x; y=inVeh.y;
      if(Input.just('KeyF')||Input.just('KeyE'))exitVeh();
      return;
    }
    // move
    let dx=0,dy=0;
    if(Input.down('KeyW')||Input.down('ArrowUp'))   dy-=1;
    if(Input.down('KeyS')||Input.down('ArrowDown')) dy+=1;
    if(Input.down('KeyA')||Input.down('ArrowLeft')) dx-=1;
    if(Input.down('KeyD')||Input.down('ArrowRight'))dx+=1;
    if(dx&&dy){dx*=.707;dy*=.707;}
    const spd=Input.down('ShiftLeft')?SPRINT:SPEED;
    if(dx||dy){angle=Math.atan2(dy,dx);}
    const nx=x+dx*spd*dt, ny=y+dy*spd*dt;
    if(!World.blocking(nx+SIZE/2,y)&&!World.blocking(nx-SIZE/2,y))x=nx;
    if(!World.blocking(x,ny+SIZE/2)&&!World.blocking(x,ny-SIZE/2))y=ny;
    x=clamp(x,SIZE,World.width*World.TILE-SIZE);
    y=clamp(y,SIZE,World.height*World.TILE-SIZE);
    // attack
    const w=WEAPONS[curWeap];
    if((Input.down('Space')||Input.mouseL)&&wpnCd<=0){
      wpnCd=w.rate;
      if(w.type==='melee'){NPC.meleeCheck(x+Math.cos(angle)*w.range,y+Math.sin(angle)*w.range,w.dmg);HUD.notif('Punch!','normal',600);}
      else if(w.ammo>0){Weapons.fire(x,y,angle,w,'player');if(w.ammo!==Infinity){w.ammo--;if(w.ammo<=0)curWeap=0;}}
    }
    // interact
    if(Input.just('KeyF')||Input.just('KeyE')){
      const v=Vehicle.nearest(x,y,55);
      if(v){v.occupied=true;v.driver='player';inVeh=v;HUD.notif('Entered '+v.name,'normal',1400);}
    }
    // weapon switch
    for(let i=1;i<=WEAPONS.length;i++) if(Input.just(`Digit${i}`)){curWeap=i-1;HUD.updateWeapon(WEAPONS[curWeap]);}
    const sc=Input.scroll();
    if(sc!==0){curWeap=(curWeap+(sc>0?1:-1)+WEAPONS.length)%WEAPONS.length;HUD.updateWeapon(WEAPONS[curWeap]);}
    // animate
    at+=dt; if(at>.15){at=0;af=(af+1)%4;}
  }

  function exitVeh(){if(!inVeh)return;x=inVeh.x+35;y=inVeh.y;inVeh.occupied=false;inVeh.driver=null;inVeh=null;}

  function hit(dmg){
    if(!alive)return;
    const ab=Math.min(armor,dmg*.5);
    armor=Math.max(0,armor-ab); hp=Math.max(0,hp-(dmg-ab));
    HUD.flashDmg();
    if(hp<=0)die();
  }
  function die(){
    alive=false; HUD.notif('YOU DIED — Respawning…','danger',3000);
    setTimeout(()=>{const sp=World.randomSpawn();x=sp.x;y=sp.y;hp=100;armor=0;wanted=0;alive=true;cash=Math.max(0,cash-500);HUD.notif('Respawned. Lost $500.','normal',2000);},3000);
  }
  function addCash(v){cash+=v;HUD.notif('+$'+v,'normal',1200);}
  function addWanted(v){wanted=clamp(wanted+v,0,5);HUD.updateWanted(wanted);if(v>0)HUD.notif('★'.repeat(wanted)+' WANTED','danger',2000);}
  function addArmor(v){armor=clamp(armor+v,0,100);}
  function heal(v){hp=clamp(hp+v,0,100);}

  function render(ctx){
    if(!alive)return;
    if(inVeh)return;
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle+Math.PI/2);
    ctx.fillStyle='rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(2,2,SIZE*.7,SIZE*.5,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#e8c84a'; ctx.beginPath(); ctx.ellipse(0,0,SIZE*.6,SIZE*.8,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#f5d090'; ctx.beginPath(); ctx.arc(0,-SIZE*.5,SIZE*.4,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#333'; ctx.beginPath(); ctx.arc(0,-SIZE*.85,3,0,Math.PI*2); ctx.fill();
    ctx.restore();
    if(hp<100){ctx.fillStyle='#111';ctx.fillRect(x-15,y-SIZE-10,30,4);ctx.fillStyle=hp>50?'#4ae87a':hp>25?'#e8c84a':'#e84a4a';ctx.fillRect(x-15,y-SIZE-10,30*(hp/100),4);}
  }

  function getSave(){return{x,y,armor,cash,wanted,ammo:WEAPONS[1].ammo};}

  return {
    init,update,render,hit,addCash,addWanted,addArmor,heal,getSave,
    get x(){return x;}, get y(){return y;}, get hp(){return hp;},
    get maxHp(){return 100;}, get armor(){return armor;},
    get cash(){return cash;}, get wanted(){return wanted;},
    get alive(){return alive;}, get weapons(){return WEAPONS;}, get curWeap(){return curWeap;},
    get inVeh(){return inVeh;},
  };
})();

// ──────────────────────────────────────────────────────────
//  CAMERA
// ──────────────────────────────────────────────────────────
const Camera = (() => {
  let cx=0,cy=0,zoom=1,canvas;
  function init(c){canvas=c;}
  function update(dt){
    const tx=Player.x-canvas.width/(2*zoom), ty=Player.y-canvas.height/(2*zoom);
    cx=lerp(cx,tx,6*dt); cy=lerp(cy,ty,6*dt);
    cx=clamp(cx,0,World.width*World.TILE-canvas.width/zoom);
    cy=clamp(cy,0,World.height*World.TILE-canvas.height/zoom);
  }
  function apply(ctx,fn){ctx.save();ctx.scale(zoom,zoom);ctx.translate(-cx,-cy);fn();ctx.restore();}
  function bounds(){return{x:cx,y:cy,w:canvas.width/zoom,h:canvas.height/zoom};}
  return {init,update,apply,bounds};
})();

// ──────────────────────────────────────────────────────────
//  HUD
// ──────────────────────────────────────────────────────────
const HUD = (() => {
  function init(){}
  function update(){
    document.getElementById('health-val').textContent=Math.ceil(Player.hp);
    document.getElementById('armor-val').textContent=Math.ceil(Player.armor);
    document.getElementById('health-bar').style.width=(Player.hp)+'%';
    document.getElementById('armor-bar').style.width=(Player.armor)+'%';
    document.getElementById('cash-val').textContent=Player.cash.toLocaleString();
    updateWanted(Player.wanted);
    const w=Player.weapons[Player.curWeap];
    if(w){document.getElementById('weapon-name').textContent=w.name;document.getElementById('ammo-count').textContent=w.ammo===Infinity?'∞':w.ammo;}
  }
  function updateWanted(lv){for(let i=1;i<=5;i++)document.getElementById('s'+i).classList.toggle('active',i<=lv);}
  function updateWeapon(w){document.getElementById('weapon-name').textContent=w.name;document.getElementById('ammo-count').textContent=w.ammo===Infinity?'∞':w.ammo;}
  function notif(msg,type='normal',ms=2000){
    const a=document.getElementById('notification-area');
    const el=document.createElement('div');
    el.className='notif'+(type==='danger'?' danger':'');
    el.textContent=msg; a.appendChild(el);
    setTimeout(()=>{el.style.opacity='0';setTimeout(()=>el.remove(),450);},ms);
  }
  function flashDmg(){
    const c=document.getElementById('game-canvas');
    c.style.outline='3px solid rgba(232,74,74,.6)';
    setTimeout(()=>c.style.outline='',200);
  }
  function renderMinimap(){
    const mm=document.getElementById('minimap');
    const mc=mm.getContext('2d');
    const sc=mm.width/(World.width*World.TILE);
    mc.fillStyle='#111';mc.fillRect(0,0,mm.width,mm.height);
    for(let ty=0;ty<World.height;ty+=2) for(let tx=0;tx<World.width;tx+=2){
      const t=World.get(tx,ty);
      if(t===1||t===2||t===3)mc.fillStyle='#555';
      else if(t===5)mc.fillStyle='#404040';
      else if(t===6)mc.fillStyle='#1a4a7a';
      else if(t===7)mc.fillStyle='#2a5a28';
      else continue;
      mc.fillRect(tx*sc*World.TILE,ty*sc*World.TILE,2,2);
    }
    mc.fillStyle='#e8c84a';mc.beginPath();mc.arc(Player.x*sc,Player.y*sc,3,0,Math.PI*2);mc.fill();
  }
  return {init,update,updateWanted,updateWeapon,notif,flashDmg,renderMinimap};
})();

// ──────────────────────────────────────────────────────────
//  NETWORK — WebSocket multiplayer sync
// ──────────────────────────────────────────────────────────
const Network = (() => {
  let ws=null,connected=false,others={};
  function connect(){
    try{
      const proto=location.protocol==='https:'?'wss':'ws';
      ws=new WebSocket(`${proto}://${location.host}/ws`);
      ws.onopen=()=>{connected=true;ws.send(JSON.stringify({type:'join',name:'Player_'+Math.floor(Math.random()*9999)}));};
      ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.type==='world_state')m.players.forEach(p=>{others[p.id]=p;});}catch(err){}};
      ws.onclose=()=>{connected=false;setTimeout(connect,3000);};
      ws.onerror=()=>{connected=false;};
    }catch(e){console.warn('[Net] offline mode');}
  }
  function sync(){
    if(!connected||!ws||ws.readyState!==1)return;
    try{ws.send(JSON.stringify({type:'player_state',x:Player.x,y:Player.y,angle:0,health:Player.hp}));}catch(e){}
  }
  function renderOthers(ctx){
    for(const id in others){
      const p=others[id];
      ctx.fillStyle='#88ccff';
      ctx.beginPath();ctx.arc(p.x,p.y,10,0,Math.PI*2);ctx.fill();
    }
  }
  return {connect,sync,renderOthers};
})();

// ──────────────────────────────────────────────────────────
//  GAME — Main Loop
// ──────────────────────────────────────────────────────────
const Game = (() => {
  let canvas,ctx,raf,state='menu',last=0,acc=0;
  const FDT=1000/60;

  function init(){
    canvas=document.getElementById('game-canvas');
    ctx=canvas.getContext('2d');
    resize(); window.addEventListener('resize',resize);
    HUD.init();
    bindUI();
    const save=Store.load('streetreign_v1');
    if(save) document.getElementById('btn-continue').style.display='block';
  }
  function resize(){canvas.width=window.innerWidth;canvas.height=window.innerHeight;}

  function bindUI(){
    document.getElementById('btn-play').onclick    =()=>startGame(false);
    document.getElementById('btn-continue').onclick=()=>startGame(true);
    document.getElementById('btn-resume').onclick  =resume;
    document.getElementById('btn-quit-menu').onclick=quitMenu;
    document.getElementById('btn-settings').onclick=()=>HUD.notif('Settings coming soon!','normal',1500);
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'){
        if(state==='playing')pause();
        else if(state==='paused')resume();
      }
    });
  }

  async function startGame(useSave){
    state='loading';
    document.getElementById('menu-screen').style.display='none';
    document.getElementById('loading-screen').style.display='flex';
    const bar=document.getElementById('loading-bar'), txt=document.getElementById('loading-text');
    const msgs=['Generating world…','Spawning NPCs…','Loading vehicles…','Connecting server…','Ready!'];
    for(let i=0;i<=100;i+=10){
      await new Promise(r=>setTimeout(r,80));
      bar.style.width=i+'%';
      txt.textContent=msgs[Math.floor(i/100*(msgs.length-1))];
    }
    World.generate(128,128);
    const save=useSave?Store.load('streetreign_v1'):null;
    Player.init(save);
    NPC.spawnBatch(45);
    Vehicle.spawnBatch(22);
    Camera.init(canvas);
    try{Network.connect();}catch(e){}
    document.getElementById('loading-screen').style.display='none';
    document.getElementById('hud').classList.remove('hidden');
    HUD.update();
    state='playing'; last=performance.now();
    raf=requestAnimationFrame(loop);
  }

  function loop(ts){
    raf=requestAnimationFrame(loop);
    if(state!=='playing')return;
    const dt=Math.min(ts-last,100); last=ts; acc+=dt;
    while(acc>=FDT){tick(FDT/1000);acc-=FDT;}
    render();
  }

  function tick(dt){
    Input.flush();
    Player.update(dt);
    NPC.updateAll(dt);
    Vehicle.updateAll(dt);
    Weapons.update(dt);
    Camera.update(dt);
    Network.sync();
    HUD.update();
    HUD.renderMinimap();
  }

  function render(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    Camera.apply(ctx,()=>{
      World.render(ctx,Camera.bounds());
      Vehicle.renderAll(ctx);
      NPC.renderAll(ctx);
      Weapons.render(ctx);
      Network.renderOthers(ctx);
      Player.render(ctx);
    });
  }

  function pause(){state='paused';document.getElementById('pause-screen').classList.remove('hidden');}
  function resume(){state='playing';last=performance.now();document.getElementById('pause-screen').classList.add('hidden');}
  function quitMenu(){
    Store.save('streetreign_v1',Player.getSave());
    cancelAnimationFrame(raf); state='menu';
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('menu-screen').style.display='flex';
    document.getElementById('btn-continue').style.display='block';
  }

  return {init};
})();

window.addEventListener('DOMContentLoaded', Game.init);
