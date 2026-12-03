import {readFile} from 'node:fs/promises';
import {database,query} from '../lib/db.mjs';
import {passwordHash} from '../lib/auth.mjs';
try{
 await database().query(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
 if(process.env.BOOTSTRAP_EMAIL||process.env.BOOTSTRAP_PASSWORD){
 const email=(process.env.BOOTSTRAP_EMAIL||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Valid BOOTSTRAP_EMAIL required');
 const hash=passwordHash(process.env.BOOTSTRAP_PASSWORD||'');
 await query("INSERT INTO users(email,name,password_hash,role) VALUES($1,'DILG Administrator',$2,'SUPER_ADMIN') ON CONFLICT(email) DO NOTHING",[email,hash]);
 console.log('Bootstrap account initialized if absent.');
 }
 console.log('Database initialized.'); 
}catch(e){console.error(e.message);process.exitCode=1}finally{await database().end()}
