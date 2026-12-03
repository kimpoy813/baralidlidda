import {query} from './db.mjs';
import {complaintScope,statuses} from './policy.mjs';
const dateOk=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v));
export function filters(u,p,aggregate=false){
 let scope=aggregate&&u.role==='SUPER_ADMIN'?{sql:'TRUE',params:[]}:complaintScope(u);
 const parts=[scope.sql],args=[...scope.params];
 const add=(sql,v)=>{args.push(v);parts.push(sql.replace('?', '$'+args.length))};
 if(u.role==='SUPER_ADMIN'&&/^[1-9]\d*$/.test(p.get('barangay')||''))add('c.barangay_id=?',p.get('barangay'));
 if(dateOk(p.get('from')))add("(c.filed_at AT TIME ZONE 'Asia/Manila')::date >= ?::date",p.get('from'));
 if(dateOk(p.get('to')))add("(c.filed_at AT TIME ZONE 'Asia/Manila')::date <= ?::date",p.get('to'));
 if(Object.hasOwn(statuses,p.get('status')||''))add('c.status=?',p.get('status'));
 if(['ONLINE','WALK_IN'].includes(p.get('channel')))add('c.channel=?',p.get('channel'));
 if(/^[1-9]\d*$/.test(p.get('category')||''))add('c.category_id=?',p.get('category'));
 if(!aggregate&&p.get('q')){args.push('%'+p.get('q').slice(0,120)+'%');parts.push('(c.title ILIKE $'+args.length+' OR c.tracking ILIKE $'+args.length+')')}
 return {where:parts.join(' AND '),args};
}
export async function complaints(u,p,limit=50){
 const {where,args}=filters(u,p);const page=Math.max(1,Math.min(10000,Number(p.get('page'))||1));const n=Number.isSafeInteger(page)?page:1;
 return query('SELECT c.id,c.tracking,c.title,c.status,c.channel,c.filed_at,c.updated_at,cat.name AS category,pe.name AS assigned FROM complaints c JOIN categories cat ON cat.id=c.category_id LEFT JOIN personnel pe ON pe.id=c.assigned_id WHERE '+where+' ORDER BY c.filed_at DESC LIMIT '+limit+' OFFSET '+(n-1)*limit,args);
}
export async function detail(u,cid){
 const s=complaintScope(u,2);
 const [c]=await query('SELECT c.*,cat.name AS category,pe.name AS assigned,b.name AS barangay FROM complaints c JOIN categories cat ON cat.id=c.category_id JOIN barangays b ON b.id=c.barangay_id LEFT JOIN personnel pe ON pe.id=c.assigned_id WHERE c.id=$1 AND '+s.sql,[cid,...s.params]);
 if(!c)return null;
 const admin=u.role==='BARANGAY_ADMIN';
 const events=await query('SELECT kind,previous_status,new_status,public_note,created_at'+(admin?',private_note':'')+' FROM complaint_events WHERE complaint_id=$1 '+(admin?'':"AND public_note<>'' ")+'ORDER BY created_at DESC,id DESC',[cid]);
 const files=await query('SELECT id,name,mime,created_at FROM attachments WHERE complaint_id=$1 '+(admin?'':'AND uploaded_by=$2')+' ORDER BY id DESC',admin?[cid]:[cid,u.id]);
 return {c,events,files};
}
export async function analytics(u,p){
 const {where,args}=filters(u,p,true);
 const from=' FROM complaints c JOIN categories cat ON cat.id=c.category_id JOIN barangays b ON b.id=c.barangay_id WHERE '+where;
 const [total]=await query("SELECT count(*)::int AS total,count(*) FILTER(WHERE c.channel='ONLINE')::int AS online,count(*) FILTER(WHERE c.channel='WALK_IN')::int AS walkin,count(*) FILTER(WHERE c.status IN ('RESOLVED','CLOSED') AND c.resolved_at IS NOT NULL)::int AS resolved,avg(extract(epoch from (c.resolved_at-c.filed_at))/86400) FILTER(WHERE c.resolved_at IS NOT NULL AND c.status IN ('RESOLVED','CLOSED'))::float AS days"+from,args);
 const [status,category,months,barangay]=await Promise.all([
 query('SELECT c.status AS label,count(*)::int AS value'+from+' GROUP BY c.status ORDER BY value DESC',args),
 query('SELECT cat.name AS label,count(*)::int AS value'+from+' GROUP BY cat.name ORDER BY value DESC, label',args),
 query("SELECT to_char(date_trunc('month',c.filed_at AT TIME ZONE 'Asia/Manila'),'YYYY-MM') AS label,count(*)::int AS value,count(*) FILTER(WHERE c.status IN ('RESOLVED','CLOSED') AND c.resolved_at IS NOT NULL)::int AS resolved"+from+" GROUP BY 1 ORDER BY 1 DESC LIMIT 24",args),
 query("SELECT b.name AS label,count(*)::int AS value,count(*) FILTER(WHERE c.status IN ('RESOLVED','CLOSED') AND c.resolved_at IS NOT NULL)::int AS resolved,count(*) FILTER(WHERE c.status IN ('SUBMITTED','UNDER_REVIEW','AWAITING_INFO','REOPENED'))::int AS pending,count(*) FILTER(WHERE c.status IN ('ASSIGNED','IN_PROGRESS'))::int AS progress"+from+' GROUP BY b.name ORDER BY b.name',args)
 ]);
 const [coverage]=u.role==='SUPER_ADMIN'?await query('SELECT count(*)::int AS value FROM barangays WHERE active'): [{value:1}];
 const eventArgs=[...args];
 const eventConditions=[where,"ev.new_status IS NOT NULL", "ev.previous_status IS DISTINCT FROM ev.new_status"];
 // The filing filters above establish the complaint cohort; event dates are also restricted to the selected period.
 if(dateOk(p.get('from'))){eventArgs.push(p.get('from'));eventConditions.push("(ev.created_at AT TIME ZONE 'Asia/Manila')::date >= $"+eventArgs.length+"::date")}
 if(dateOk(p.get('to'))){eventArgs.push(p.get('to'));eventConditions.push("(ev.created_at AT TIME ZONE 'Asia/Manila')::date <= $"+eventArgs.length+"::date")}
 const activity=await query("SELECT to_char(date_trunc('month',ev.created_at AT TIME ZONE 'Asia/Manila'),'YYYY-MM') AS label,count(*) FILTER(WHERE ev.new_status='ASSIGNED')::int AS assigned,count(*) FILTER(WHERE ev.new_status='RESOLVED')::int AS resolved,count(*) FILTER(WHERE ev.new_status='CLOSED')::int AS closed FROM complaint_events ev JOIN complaints c ON c.id=ev.complaint_id WHERE "+eventConditions.join(' AND ')+" GROUP BY 1 ORDER BY 1 DESC LIMIT 24",eventArgs);
 return {total,status,category,months:months.reverse(),barangay,coverage:coverage.value,activity:activity.reverse()};
}
export async function lookups(u){
 const [barangays,categories,personnel]=await Promise.all([query('SELECT id,name FROM barangays WHERE active ORDER BY name'),query('SELECT id,name FROM categories WHERE active ORDER BY name'),u?.role==='BARANGAY_ADMIN'?query('SELECT id,name,designation FROM personnel WHERE barangay_id=$1 AND active ORDER BY name',[u.barangay_id]):[]]);
 return {barangays,categories,personnel};
}
