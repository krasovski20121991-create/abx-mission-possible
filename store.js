'use strict';
const fs=require('node:fs'),path=require('node:path');
const file=process.env.STATE_FILE||path.join(__dirname,'data','state.json');
const url=process.env.DATABASE_URL;
let pool,version;
async function load(){
 if(!url) return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
 pool=new (require('pg').Pool)({connectionString:url,max:2,connectionTimeoutMillis:10000});
 pool.on('error',e=>console.error('PostgreSQL',e.code));
 await pool.query('CREATE TABLE IF NOT EXISTS abx_session (id int primary key, rev bigint NOT NULL, payload jsonb)');
 await pool.query('INSERT INTO abx_session VALUES (1,0,NULL) ON CONFLICT DO NOTHING');
 const {rows:[row]}=await pool.query('SELECT * FROM abx_session WHERE id=1');
 version=row.rev;
 return row.payload;
}
async function save(data){
 if(!pool){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});
  fs.renameSync(file+'.tmp',file);
  return;
 }
 const r=await pool.query('UPDATE abx_session SET rev=rev+1,payload=$1 WHERE id=1 AND rev=$2 RETURNING rev',[data,version]);
 if(!r.rowCount)throw Error('Concurrent writer');
 version=r.rows[0].rev;
}
module.exports={load,save,mode:url?'PostgreSQL':'Локальний файл'};
