'use strict';
const { WebSocketServer } = require('ws');
const { v4: uuid }        = require('uuid');
const jwt                 = require('jsonwebtoken');
const cache               = require('../cache');

const TICK   = 50;   // 20 Hz
const MAX_PL = 100;
const WW     = 128 * 32;
const WH     = 128 * 32;

class GameSocket {
  constructor(server) {
    this.wss     = new WebSocketServer({ server, path: '/ws' });
    this.players = new Map();  // ws → player
    this.wss.on('connection', (ws, req) => this.onConnect(ws, req));
    this.ticker  = setInterval(() => this.tick(), TICK);
    console.log('[WS] Game socket ready at /ws');
  }

  onConnect(ws, req) {
    if (this.players.size >= MAX_PL) { ws.close(1008,'Server full'); return; }
    const sp = World.randomSpawn?.() || { x: 512, y: 512 };
    const player = {
      id: uuid(), ws, name: 'Anon',
      x: 512 + Math.random()*256, y: 512 + Math.random()*256,
      angle: 0, health: 100, lastUpdate: Date.now(),
    };
    this.players.set(ws, player);
    ws.on('message', d => this.onMsg(ws, d));
    ws.on('close',   ()  => this.onDC(ws));
    ws.on('error',   e   => console.error('[WS]', e.message));
    this.send(ws, { type:'welcome', id:player.id, tickMs:TICK, world:{w:WW,h:WH} });
  }

  onMsg(ws, data) {
    let m; try { m = JSON.parse(data); } catch { return; }
    const p = this.players.get(ws); if (!p) return;
    switch (m.type) {
      case 'join':
        p.name = (m.name||'Player').substring(0,20).replace(/[<>]/g,'');
        this.broadcast({ type:'player_joined', id:p.id, name:p.name }, ws);
        break;
      case 'player_state': {
        const dt = (Date.now()-p.lastUpdate)/1000;
        const maxD = 360 * dt * 1.3;
        if (Math.abs((m.x||p.x)-p.x)>maxD || Math.abs((m.y||p.y)-p.y)>maxD) {
          this.send(ws, { type:'correction', x:p.x, y:p.y }); break;
        }
        p.x = clamp(m.x||p.x, 0, WW); p.y = clamp(m.y||p.y, 0, WH);
        p.angle = m.angle||0; p.health = m.health||100;
        p.lastUpdate = Date.now();
        cache.set('pl:'+p.id, JSON.stringify({x:p.x,y:p.y,name:p.name}), 300);
        break;
      }
      case 'chat': {
        const txt=(m.text||'').substring(0,120).trim(); if(!txt)break;
        this.broadcast({ type:'chat', id:p.id, name:p.name, text:txt, ts:Date.now() });
        break;
      }
      case 'ping': this.send(ws, { type:'pong', t:m.t }); break;
    }
  }

  onDC(ws) {
    const p = this.players.get(ws); if(!p) return;
    this.players.delete(ws);
    this.broadcast({ type:'player_left', id:p.id });
    console.log(`[WS] ${p.name} disconnected`);
  }

  tick() {
    const snapshot = [];
    for (const [,p] of this.players)
      snapshot.push({ id:p.id, x:p.x, y:p.y, angle:p.angle, health:p.health, name:p.name });
    const pkt = JSON.stringify({ type:'world_state', players:snapshot, ts:Date.now() });
    for (const [ws] of this.players) if (ws.readyState===1) ws.send(pkt);
  }

  send(ws, obj) { if(ws.readyState===1) ws.send(JSON.stringify(obj)); }
  broadcast(obj, exclude=null) {
    const j = JSON.stringify(obj);
    for (const [ws] of this.players) if(ws!==exclude&&ws.readyState===1) ws.send(j);
  }
}

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
module.exports = GameSocket;
