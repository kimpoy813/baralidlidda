import {randomBytes} from 'node:crypto';
import {query,transaction} from './db.mjs';
import {passwordHash,verifyPassword,createSession,allowAttempt} from './auth.mjs';
import {complaintScope,canTransition,statuses} from './policy.mjs';
export class InputError extends Error{}
const fail=m=>{throw new InputError(m)};
const value=(f,k,max=500,required=true)=>{const v=String(f.get(k)||'').trim();if((required&&!v)||v.length>max)fail('Check '+k.replaceAll('_',' ')+'.');return v};
const id=(f,k)=>{const s=value(f,k,18);if(!/^[1-9]\d*$/.test(s))fail('Invalid selection.');return s};
const role=(u,r)=>{if(!u||u.role!==r)fail('This action is not permitted.')};
const email=(f)=>{const s=value(f,'email',254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))fail('Enter a valid email.');return s};
const hash=f=>{const p=String(f.get('password')||'');if(p.length<12||p.length>128)fail('Password must contain 12–128 characters.');return passwordHash(p)};
const audit=(q,u,action,entity=null,b=u?.barangay_id??null)=>q('INSERT INTO audit_logs(actor_id,barangay_id,action,entity_id) VALUES($1,$2,$3,$4)',[u?.id??null,b,action,entity]);
const notify=(q,recipient,complaint,message)=>q('INSERT INTO notifications(recipient_id,complaint_id,message) VALUES($1,$2,$3)',[recipient,complaint,message]);
async function event(q,u,c,kind,from,to,publicNote='',privateNote='',personnel=null){
 await q('INSERT INTO complaint_events(complaint_id,barangay_id,actor_id,kind,previous_status,new_status,public_note,private_note,personnel_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[c.id,c.barangay_id,u.id,kind,from,to,publicNote,privateNote,personnel]);
 await audit(q,u,kind,c.id,c.barangay_id);
 if(c.resident_id && publicNote)await notify(q,c.resident_id,c.id,c.tracking+' — '+publicNote.slice(0,180));
}
async function locked(q,u,cid){
 const s=complaintScope(u,2);
 const [c]=await q('SELECT c.* FROM complaints c WHERE c.id=$1 AND '+s.sql+' FOR UPDATE',[cid,...s.params]);
 if(!c)fail('Complaint not found or access denied.');return c;
}
async function activeBarangay(q,b){if(!(await q('SELECT id FROM barangays WHERE id=$1 AND active FOR SHARE',[b])).length)fail('Select an active participating barangay.')}
async function activeCategory(q,c){if(!(await q('SELECT id FROM categories WHERE id=$1 AND active FOR SHARE',[c])).length)fail('Select an active category.')}
async function evidence(q,u,c,f){
 const file=f.get('evidence');if(!file||typeof file==='string'||file.size===0)return;
 if(file.size>3*1024*1024)fail('Evidence must be at most 3 MB.');
 const bytes=Buffer.from(await file.arrayBuffer());
 let mime;
 if(bytes.subarray(0,3).equals(Buffer.from([255,216,255])))mime='image/jpeg';
 else if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))mime='image/png';
 else if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')mime='image/webp';
 else if(bytes.subarray(0,5).toString()==='%PDF-')mime='application/pdf';
 else fail('Only JPG, PNG, WebP and PDF evidence is accepted.');
 const name=String(file.name||'evidence').replace(/[^a-zA-Z0-9_.-]/g,'_').slice(0,100);
 await q('INSERT INTO attachments(complaint_id,barangay_id,uploaded_by,name,mime,data) VALUES($1,$2,$3,$4,$5,$6)',[c.id,c.barangay_id,u.id,name,mime,bytes]);
 await audit(q,u,'EVIDENCE_UPLOADED',c.id,c.barangay_id);
}
export async function login(f){
 const e=email(f);
 if(!await allowAttempt('login:'+e,8))fail('Too many attempts. Try again in 15 minutes.');
 const [u]=await query('SELECT u.*,b.active AS barangay_active FROM users u LEFT JOIN barangays b ON b.id=u.barangay_id WHERE u.email=$1',[e]);
 // Equalize expensive password work for missing accounts.
 const dummy='00000000000000000000000000000000:'+ '00'.repeat(64);
 const correct=verifyPassword(String(f.get('password')||''),u?.password_hash||dummy);
 if(!u||!u.active||u.barangay_active===false||!correct)fail('Invalid email or password.');
 await audit(query,u,'LOGIN');return createSession(u.id);
}
export async function register(f,rateKey){
 if(!await allowAttempt('register:'+rateKey,15))fail('Too many registration attempts.');
 if(f.get('privacy')!=='yes')fail('Acknowledge the privacy notice.');
 if(f.get('password')!==f.get('confirm_password'))fail('Passwords do not match.');
 const b=id(f,'barangay_id'),e=email(f),p=hash(f),name=value(f,'name',120),contact=value(f,'contact',80,false),address=value(f,'address',250,false);
 return transaction(async q=>{
 await activeBarangay(q,b);
 const [u]=await q("INSERT INTO users(email,name,password_hash,role,barangay_id,contact,address) VALUES($1,$2,$3,'RESIDENT',$4,$5,$6) ON CONFLICT(email) DO NOTHING RETURNING id,barangay_id",[e,name,p,b,contact,address]);
 if(!u)fail('Unable to register with those details.');await audit(q,u,'REGISTER',u.id);return u.id;
 });
}
export async function perform(u,f){
 const action=value(f,'action',50);
 if(!u)fail('Sign in to continue.');
 if(action==='file'){
 if(!['RESIDENT','BARANGAY_ADMIN'].includes(u.role))fail('Not permitted.');
 if(f.get('privacy')!=='yes')fail('Acknowledge the privacy notice.');
 const walk=u.role==='BARANGAY_ADMIN',b=u.barangay_id,cat=id(f,'category_id'),title=value(f,'title',160),description=value(f,'description',5000),location=value(f,'location',250,false),date=value(f,'incident_date',10,false);
 if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))fail('Invalid incident date.');
 const requestKey=value(f,'request_key',64);if(!/^[a-f0-9]{32}$/.test(requestKey))fail('Please reopen the complaint form before submitting.');
 const tracking='BA-LID-'+new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Asia/Manila'}).format(new Date())+'-'+randomBytes(8).toString('hex').toUpperCase();
 return transaction(async q=>{
 await activeBarangay(q,b);await activeCategory(q,cat);
 const [c]=await q('INSERT INTO complaints(tracking,barangay_id,resident_id,recorded_by,category_id,channel,title,description,complainant,contact,location,incident_date,request_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT(recorded_by,request_key) DO NOTHING RETURNING *',[tracking,b,walk?null:u.id,u.id,cat,walk?'WALK_IN':'ONLINE',title,description,walk?value(f,'complainant',120):u.name,walk?value(f,'contact',80,false):u.contact,location,date||null,requestKey]);
 if(!c){const [existing]=await q('SELECT id FROM complaints WHERE recorded_by=$1 AND request_key=$2 AND barangay_id=$3',[u.id,requestKey,b]);if(!existing)fail('Unable to confirm submission.');return '/complaints/'+existing.id}
 await event(q,u,c,'COMPLAINT_FILED',null,'SUBMITTED','Complaint recorded.');
 await evidence(q,u,c,f);
 if(!walk){const admins=await q("SELECT id FROM users WHERE barangay_id=$1 AND role='BARANGAY_ADMIN' AND active",[b]);for(const a of admins)await notify(q,a.id,c.id,'New online complaint: '+tracking)}
 return '/complaints/'+c.id;
 });
 }
 if(action==='mark_read'){await query('UPDATE notifications SET read_at=now() WHERE recipient_id=$1 AND read_at IS NULL',[u.id]);return '/notifications'}
 if(action==='change_password'){
 const old=String(f.get('current_password')||''),fresh=String(f.get('password')||'');
 if(fresh!==f.get('confirm_password'))fail('Passwords do not match.');
 if(fresh===old)fail('Choose a different password.');
 const newHash=hash(f);
 await transaction(async q=>{
 const [account]=await q('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE',[u.id]);
 if(!account||!verifyPassword(old,account.password_hash))fail('Current password is incorrect.');
 await q('UPDATE users SET password_hash=$1 WHERE id=$2',[newHash,u.id]);await q('DELETE FROM sessions WHERE user_id=$1',[u.id]);await audit(q,u,'PASSWORD_CHANGED',u.id);
 });return '/login';
 }
 if(action==='profile'){
 const name=value(f,'name',120),contact=value(f,'contact',80,false),address=value(f,'address',250,false);
 await transaction(async q=>{await q('UPDATE users SET name=$1,contact=$2,address=$3 WHERE id=$4',[name,contact,address,u.id]);await audit(q,u,'PROFILE_UPDATED',u.id)});
 return '/profile';
 }
 if(action==='add_barangay'||action==='toggle_barangay'||action==='permission'||action==='add_admin'||action==='toggle_admin'||action==='add_category'||action==='toggle_category'){
 role(u,'SUPER_ADMIN');
 return transaction(async q=>{
 if(action==='add_barangay'){const [b]=await q('INSERT INTO barangays(name) VALUES($1) RETURNING id',[value(f,'name',120)]);await audit(q,u,'BARANGAY_CREATED',b.id,b.id);return '/barangays'}
 if(action==='toggle_barangay'){const b=id(f,'id');await q('UPDATE barangays SET active=NOT active WHERE id=$1',[b]);await audit(q,u,'BARANGAY_TOGGLED',b,b);return '/barangays'}
 if(action==='permission'){const b=id(f,'id');await q('INSERT INTO oversight_permissions(barangay_id,allow_status_details) VALUES($1,$2) ON CONFLICT(barangay_id) DO UPDATE SET allow_status_details=EXCLUDED.allow_status_details',[b,f.get('enabled')==='yes']);await audit(q,u,'OVERSIGHT_PERMISSION_CHANGED',b,b);return '/barangays'}
 if(action==='add_admin'){const b=id(f,'barangay_id');await activeBarangay(q,b);const [a]=await q("INSERT INTO users(email,name,password_hash,role,barangay_id) VALUES($1,$2,$3,'BARANGAY_ADMIN',$4) RETURNING id",[email(f),value(f,'name',120),hash(f),b]);await audit(q,u,'ADMIN_CREATED',a.id,b);return '/accounts'}
 if(action==='toggle_admin'){const a=id(f,'id');const [r]=await q("UPDATE users SET active=NOT active WHERE id=$1 AND role='BARANGAY_ADMIN' RETURNING barangay_id",[a]);if(!r)fail('Administrator not found.');await q('DELETE FROM sessions WHERE user_id=$1',[a]);await audit(q,u,'ADMIN_TOGGLED',a,r.barangay_id);return '/accounts'}
 if(action==='add_category'){const [r]=await q('INSERT INTO categories(name) VALUES($1) RETURNING id',[value(f,'name',120)]);await audit(q,u,'CATEGORY_CREATED',r.id);return '/categories'}
 const c=id(f,'id');await q('UPDATE categories SET active=NOT active WHERE id=$1',[c]);await audit(q,u,'CATEGORY_TOGGLED',c);return '/categories';
 });
 }
 if(action==='add_personnel'||action==='toggle_personnel'){
 role(u,'BARANGAY_ADMIN');
 await transaction(async q=>{
 if(action==='add_personnel'){const [p]=await q('INSERT INTO personnel(barangay_id,name,designation) VALUES($1,$2,$3) RETURNING id',[u.barangay_id,value(f,'name',120),value(f,'designation',120)]);await audit(q,u,'PERSONNEL_CREATED',p.id)}
 else {const p=id(f,'id');const [r]=await q('UPDATE personnel SET active=NOT active WHERE id=$1 AND barangay_id=$2 RETURNING id',[p,u.barangay_id]);if(!r)fail('Personnel not found.');await audit(q,u,'PERSONNEL_TOGGLED',p)}
 });return '/personnel';
 }
 if(['classify','assign','status','action_note','evidence','resident_reply'].includes(action)){
 if(action==='resident_reply')role(u,'RESIDENT');else if(action==='evidence'){if(!['RESIDENT','BARANGAY_ADMIN'].includes(u.role))fail('Not permitted.')}else role(u,'BARANGAY_ADMIN');
 const cid=id(f,'complaint_id');
 return transaction(async q=>{
 const c=await locked(q,u,cid);
 if(action==='classify'){
 const cat=id(f,'category_id');await activeCategory(q,cat);
 await q('UPDATE complaints SET category_id=$1,updated_at=now() WHERE id=$2',[cat,c.id]);await event(q,u,c,'CATEGORY_CHANGED',null,null,'Complaint classification updated.');
 }else if(action==='assign'){
 if(!['UNDER_REVIEW','ASSIGNED','IN_PROGRESS','REOPENED'].includes(c.status))fail('Review the complaint before assigning it.');
 const p=id(f,'personnel_id');if(!(await q('SELECT id FROM personnel WHERE id=$1 AND barangay_id=$2 AND active FOR SHARE',[p,c.barangay_id])).length)fail('Select personnel from this barangay.');
 const next=['UNDER_REVIEW','REOPENED'].includes(c.status)?'ASSIGNED':c.status;
 await q('UPDATE complaints SET assigned_id=$1,status=$2,updated_at=now() WHERE id=$3',[p,next,c.id]);await event(q,u,c,'PERSONNEL_ASSIGNED',c.status,next,'Complaint assigned to responsible personnel.',value(f,'note',2000,false),p);
 }else if(action==='status'){
 const next=value(f,'status',30);if(!canTransition(c.status,next))fail('That status change is not allowed.');
 if(next==='ASSIGNED'&&!c.assigned_id)fail('Use the assignment form first.');
 const note=value(f,'note',4000);
 await q("UPDATE complaints SET status=$1,updated_at=now(),resolved_at=CASE WHEN $1='RESOLVED' THEN now() WHEN $1='REOPENED' THEN NULL ELSE resolved_at END,closed_at=CASE WHEN $1='CLOSED' THEN now() WHEN $1='REOPENED' THEN NULL ELSE closed_at END WHERE id=$2",[next,c.id]);
 await event(q,u,c,'STATUS_CHANGED',c.status,next,note,value(f,'private_note',3000,false));
 }else if(action==='action_note'){
 await q('UPDATE complaints SET updated_at=now() WHERE id=$1',[c.id]);
 const note=value(f,'note',4000,false),priv=value(f,'private_note',3000,false);if(!note&&!priv)fail('Enter an action record.');
 await event(q,u,c,'ACTION_RECORDED',null,null,note,priv,c.assigned_id);
 }else if(action==='resident_reply'){
 if(c.status!=='AWAITING_INFO')fail('Additional information has not been requested.');
 await q('UPDATE complaints SET updated_at=now() WHERE id=$1',[c.id]);
 await event(q,u,c,'RESIDENT_REPLY',null,null,value(f,'note',4000));
 const admins=await q("SELECT id FROM users WHERE barangay_id=$1 AND role='BARANGAY_ADMIN' AND active",[c.barangay_id]);for(const a of admins)await notify(q,a.id,c.id,'Additional information: '+c.tracking);
 }else await evidence(q,u,c,f);
 return '/complaints/'+cid;
 });
 }
 fail('Unknown action.');
}
