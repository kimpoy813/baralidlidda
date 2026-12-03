import {database,transaction} from '../lib/db.mjs';
import {passwordHash} from '../lib/auth.mjs';
import {randomBytes} from 'node:crypto';
try{
 if(process.env.NODE_ENV==='production'||process.env.DEMO_SEED!=='YES')throw Error('Set DEMO_SEED=YES only in a separate, empty demonstration database.');
 const pass=process.env.DEMO_PASSWORD||'';const hash=passwordHash(pass);
 await transaction(async q=>{
 if((await q('SELECT id FROM barangays LIMIT 1')).length)throw Error('Demo seed requires no existing barangay records.');
 const [superAdmin]=await q("SELECT id FROM users WHERE role='SUPER_ADMIN' AND active LIMIT 1");
 if(!superAdmin)throw Error('Initialize the DILG account first.');
 const categories=await q('SELECT id,name FROM categories WHERE active ORDER BY id');
 if(!categories.length)throw Error('Initialize the categories first.');
 for(let b=1;b<=5;b++){
 const [barangay]=await q('INSERT INTO barangays(name) VALUES($1) RETURNING id',['DEMO Barangay '+String.fromCharCode(64+b)]);
 const [admin]=await q("INSERT INTO users(email,name,password_hash,role,barangay_id) VALUES($1,$2,$3,'BARANGAY_ADMIN',$4) RETURNING id",['demo.admin'+b+'@example.invalid','Demo Administrator '+b,hash,barangay.id]);
 const residents=[];
 for(let r=1;r<=3;r++){const [row]=await q("INSERT INTO users(email,name,password_hash,role,barangay_id) VALUES($1,$2,$3,'RESIDENT',$4) RETURNING id,name",['demo.resident'+b+'.'+r+'@example.invalid','Demo Resident '+b+'-'+r,hash,barangay.id]);residents.push(row)}
 const [person]=await q("INSERT INTO personnel(barangay_id,name,designation) VALUES($1,$2,'Demo personnel') RETURNING id",[barangay.id,'Demo Handler '+b]);
 for(let i=0;i<60;i++){
 const r=residents[i%3],cat=categories[(i+b)%categories.length],walk=i%3===0,mode=i%10;
 const statuses=mode<2?['SUBMITTED']:mode<3?['SUBMITTED','UNDER_REVIEW']:mode<5?['SUBMITTED','UNDER_REVIEW','ASSIGNED','IN_PROGRESS']:mode<8?['SUBMITTED','UNDER_REVIEW','ASSIGNED','IN_PROGRESS','RESOLVED']:['SUBMITTED','UNDER_REVIEW','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'];
 const filed=new Date(Date.now()-(10+i*5+b*2)*86400000);
 const last=new Date(filed.getTime()+(statuses.length-1)*86400000);
 const resolution=statuses.includes('RESOLVED')?new Date(filed.getTime()+4*86400000):null;
 const tracking='BA-DEMO-'+randomBytes(8).toString('hex').toUpperCase();
 const [c]=await q('INSERT INTO complaints(tracking,barangay_id,resident_id,recorded_by,category_id,channel,title,description,complainant,status,assigned_id,filed_at,updated_at,resolved_at,closed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id',[tracking,barangay.id,walk?null:r.id,walk?admin.id:r.id,cat.id,walk?'WALK_IN':'ONLINE','DEMO: '+cat.name+' record '+(i+1),'Fictional complaint for software demonstration only. No real person or incident is represented.',walk?'Demo walk-in complainant':r.name,statuses.at(-1),statuses.includes('ASSIGNED')?person.id:null,filed,last,resolution,statuses.includes('CLOSED')?last:null]);
 for(let j=0;j<statuses.length;j++){
 await q('INSERT INTO complaint_events(complaint_id,barangay_id,actor_id,kind,previous_status,new_status,public_note,personnel_id,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[c.id,barangay.id,j===0&&!walk?r.id:admin.id,j===0?'COMPLAINT_FILED':'STATUS_CHANGED',statuses[j-1]||null,statuses[j],'Demonstration record: '+statuses[j],statuses[j]==='ASSIGNED'?person.id:null,new Date(filed.getTime()+j*86400000)]);
 }
 if(!walk)await q('INSERT INTO notifications(recipient_id,complaint_id,message) VALUES($1,$2,$3)',[r.id,c.id,'DEMO complaint status: '+statuses.at(-1)]);
 await q('INSERT INTO audit_logs(actor_id,barangay_id,action,entity_id,created_at) VALUES($1,$2,$3,$4,$5)',[admin.id,barangay.id,'DEMO_COMPLAINT_CREATED',c.id,filed]);
 }
 }
 });
 console.log('Created five fictional barangays and 300 fictional complaint records. Login emails: demo.admin1@example.invalid through demo.admin5@example.invalid; demo.resident1.1@example.invalid through demo.resident5.3@example.invalid. Use the supplied DEMO_PASSWORD.');
}catch(e){console.error(e.message);process.exitCode=1}finally{await database().end()}
