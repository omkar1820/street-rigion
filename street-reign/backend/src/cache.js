'use strict';
const redis = require('redis');
let client;
async function connect() {
  client = redis.createClient({ url: process.env.REDIS_URL||'redis://localhost:6379',
    socket: { reconnectStrategy: r => Math.min(r*100,3000) } });
  client.on('error', e => console.error('[Redis]', e.message));
  await client.connect();
}
module.exports = {
  connect,
  get:  (k)       => client?.get(k),
  set:  (k,v,ttl) => ttl ? client?.set(k,v,{EX:ttl}) : client?.set(k,v),
  del:  (k)       => client?.del(k),
  ping: ()        => client?.ping(),
  quit: ()        => client?.quit(),
};
