// ── routes/auth.js ────────────────────────────────────────
'use strict';
const express = require('express');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const Joi     = require('joi');
const db      = require('../db');
const router  = express.Router();
const SECRET  = process.env.JWT_SECRET || 'dev_secret';

const regSchema = Joi.object({ username:Joi.string().alphanum().min(3).max(20).required(), email:Joi.string().email().required(), password:Joi.string().min(8).max(72).required() });
const logSchema = Joi.object({ username:Joi.string().required(), password:Joi.string().required() });

router.post('/register', async (req,res,next) => {
  try {
    const {error,value} = regSchema.validate(req.body);
    if (error) return res.status(400).json({error:error.details[0].message});
    const hash = await bcrypt.hash(value.password,12);
    const {rows} = await db.query(
      `INSERT INTO users(username,email,password_hash,created_at) VALUES($1,$2,$3,NOW()) RETURNING id,username,email`,
      [value.username,value.email,hash]);
    const token = jwt.sign({userId:rows[0].id,username:rows[0].username},SECRET,{expiresIn:'7d'});
    res.status(201).json({token,user:rows[0]});
  } catch(e) { if(e.code==='23505') return res.status(409).json({error:'Username/email taken'}); next(e); }
});

router.post('/login', async (req,res,next) => {
  try {
    const {error,value} = logSchema.validate(req.body);
    if (error) return res.status(400).json({error:error.details[0].message});
    const {rows} = await db.query('SELECT * FROM users WHERE username=$1',[value.username]);
    if (!rows.length||!await bcrypt.compare(value.password,rows[0].password_hash))
      return res.status(401).json({error:'Invalid credentials'});
    await db.query('UPDATE users SET last_login=NOW() WHERE id=$1',[rows[0].id]);
    const token = jwt.sign({userId:rows[0].id,username:rows[0].username},SECRET,{expiresIn:'7d'});
    res.json({token,user:{id:rows[0].id,username:rows[0].username,email:rows[0].email}});
  } catch(e){next(e);}
});

function auth(req,res,next){
  const h=req.headers.authorization;
  if(!h?.startsWith('Bearer ')) return res.status(401).json({error:'No token'});
  try{req.user=jwt.verify(h.slice(7),SECRET);next();}
  catch{res.status(401).json({error:'Invalid token'});}
}

module.exports=router; module.exports.auth=auth;
