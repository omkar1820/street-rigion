// ── routes/player.js ──────────────────────────────────────
'use strict';
const express = require('express');
const db      = require('../db');
const {auth}  = require('./auth');
const router  = express.Router();

router.get('/profile', auth, async (req,res,next)=>{
  try{
    const {rows}=await db.query(`SELECT p.*,u.username FROM player_stats p JOIN users u ON u.id=p.user_id WHERE p.user_id=$1`,[req.user.userId]);
    if(!rows.length){
      const {rows:r}=await db.query(`INSERT INTO player_stats(user_id,cash,kills,deaths,playtime_seconds) VALUES($1,500,0,0,0) RETURNING *`,[req.user.userId]);
      return res.json(r[0]);
    }
    res.json(rows[0]);
  }catch(e){next(e);}
});

router.patch('/save', auth, async (req,res,next)=>{
  try{
    const {cash,kills,deaths,playtime_seconds}=req.body;
    await db.query(`UPDATE player_stats SET cash=$1,kills=$2,deaths=$3,playtime_seconds=$4,updated_at=NOW() WHERE user_id=$5`,
      [cash,kills,deaths,playtime_seconds,req.user.userId]);
    res.json({ok:true});
  }catch(e){next(e);}
});

module.exports=router;
