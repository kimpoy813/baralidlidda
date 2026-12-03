import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {query,database} from '../lib/db.mjs';
const base=process.env.APP_ORIGIN||'http://localhost:3000';
const password='integration-only-long-password';
const suffix=randomBytes(5).toString('hex');
const post=async(data,cookie='')=>fetch(base+'/actions',{method:'POST',headers:{origin:base,cookie},body:new URLSearchParams(data),redirect:'manual'});
const get=async(path,cookie='')=>fetch(base+path,{headers:{cookie},redirect:'manual'});
const login=async(email,password)=>{const r=await post({action:'login',email,password});assert.equal(r.status,303);return r.headers.get('set-cookie').split(';')[0]};
try{
 assert.equal((await get('/')).status,200);
 const superCookie=await login(process.env.BOOTSTRAP_EMAIL,process.env.BOOTSTRAP_PASSWORD);
 for(const k of ['A','B'])assert.equal((await post({action:'add_barangay',name:'CI '+suffix+' '+k},superCookie)).status,303);
 const barangays=await query('SELECT id,name FROM barangays WHERE name LIKE $1 ORDER BY name',['CI '+suffix+' %']);
 assert.equal(barangays.length,2);const [a,b]=barangays;
 for(const [k,barangay] of [['a',a],['b',b]]){
 assert.equal((await post({action:'add_admin',name:'CI Admin '+k,email:k+suffix+'@example.invalid',password,barangay_id:barangay.id},superCookie)).status,303);
 assert.equal((await post({action:'register',name:'CI Resident '+k,email:'r'+k+suffix+'@example.invalid',password,confirm_password:password,barangay_id:barangay.id,privacy:'yes'})).status,303);
 }
 const resident=await login('ra'+suffix+'@example.invalid',password);
 const outsider=await login('rb'+suffix+'@example.invalid',password);
 const adminA=await login('a'+suffix+'@example.invalid',password);
 const adminB=await login('b'+suffix+'@example.invalid',password);
 const [cat]=await query('SELECT id FROM categories WHERE active ORDER BY id LIMIT 1');
 const data={action:'file',title:'CI complaint',description:'Fictional integration test complaint',category_id:cat.id,privacy:'yes',request_key:randomBytes(16).toString('hex')};
 const first=await post(data,resident);assert.equal(first.status,303);
 const path=new URL(first.headers.get('location')).pathname;
 const duplicate=await post(data,resident);assert.equal(duplicate.headers.get('location'),first.headers.get('location'));
 assert.equal((await get(path,resident)).status,200);
 assert.equal((await get(path,adminA)).status,200);
 assert.equal((await get(path,outsider)).status,404);
 assert.equal((await get(path,adminB)).status,404);
 assert.equal((await get(path,superCookie)).status,403);
 const complaintId=path.split('/').at(-1);
 assert.equal((await post({action:'status',complaint_id:complaintId,status:'UNDER_REVIEW',note:'CI test'},adminB)).status,400);
 assert.equal((await post({action:'status',complaint_id:complaintId,status:'UNDER_REVIEW',note:'CI test'},adminA)).status,303);
 assert.equal((await post({action:'add_personnel',name:'CI Handler',designation:'Test'},adminA)).status,303);
 const [person]=await query('SELECT id FROM personnel WHERE barangay_id=$1',[a.id]);
 assert.equal((await post({action:'assign',complaint_id:complaintId,personnel_id:person.id},adminA)).status,303);
 assert.equal((await post({action:'status',complaint_id:complaintId,status:'IN_PROGRESS',note:'CI handling'},adminA)).status,303);
 assert.equal((await post({action:'status',complaint_id:complaintId,status:'RESOLVED',note:'CI resolution'},adminA)).status,303);
 const walk=await post({...data,request_key:randomBytes(16).toString('hex'),complainant:'CI Walk-in'},adminA);assert.equal(walk.status,303);
 assert.equal((await get('/report.csv',adminA)).status,200);
 assert.equal((await get('/report.csv',superCookie)).status,200);
 assert.equal((await get('/analytics',superCookie)).status,200);
 assert.equal((await get('/analytics',resident)).status,403);
 console.log('Integration checks passed: authentication, role isolation, duplicate submission, complaint workflow, reporting.');
}finally{await database().end()}
