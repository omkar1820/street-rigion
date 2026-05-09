'use strict';
const express = require('express');
const db      = require('../db');
const cache   = require('../cache');
const router  = express.Router();

router.get('/', async (req,res,next)=>{
  try{
    const type=['kills','cash','playtime_seconds'].includes(req.query.type)?req.query.type:'kills';
    const limit=Math.min(parseInt(req.query.limit)||20,100);
    const key=`lb:${type}:${limit}`;
    const hit=await cache.get(key);
    if(hit) return res.json(JSON.parse(hit));
    const {rows}=await db.query(
      `SELECT u.username,p.kills,p.cash,p.deaths,p.playtime_seconds,
              RANK() OVER(ORDER BY p.${type} DESC) AS rank
       FROM player_stats p JOIN users u ON u.id=p.user_id
       ORDER BY p.${type} DESC LIMIT $1`,[limit]);
    await cache.set(key,JSON.stringify(rows),60);
    res.json(rows);
  }catch(e){next(e);}
});

module.exports=router;
