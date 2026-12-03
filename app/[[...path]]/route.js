import {NextResponse} from 'next/server';
import {query} from '../../lib/db.mjs';
import {currentUser,createSession,endSession,validOrigin} from '../../lib/auth.mjs';
import {login,register,perform,InputError} from '../../lib/operations.mjs';
import {complaints,detail,analytics,lookups,filters} from '../../lib/read.mjs';
import {complaintScope,csvCell,statuses} from '../../lib/policy.mjs';
import * as ui from '../../lib/ui.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const page=(title,body,u,path,unread=0,status=200)=>new Response(ui.layout(title,body,u,path,unread),{status,headers});
const errorPage=(message,u,status=400)=>page('Unable to continue',ui.heading('Unable to continue')+'<div class="notice error" role="alert">'+ui.e(message)+'</div><p>'+ui.link(u?'/dashboard':'/','Return to '+(u?'dashboard':'homepage'),'button secondary')+'</p>',u,'/error',0,status);
const redirect=(r,path)=>NextResponse.redirect(new URL(path,r.nextUrl.origin),303);
const isId=s=>/^[1-9]\d{0,17}$/.test(s||'');
const has=(u,...roles)=>u&&roles.includes(u.role);
const adminRoles=['SUPER_ADMIN','BARANGAY_ADMIN'];
const toggle=(action,id,active)=>ui.form(action,ui.hidden('id',id),active?'Deactivate':'Activate',{inline:true,secondary:true});
const state=active=>active?'Active':'Inactive';
const note='BaraAction is a complaint recording and monitoring system. It does not replace Katarungang Pambarangay or formal legal proceedings.';
async function auditReport(u){await query('INSERT INTO audit_logs(actor_id,barangay_id,action) VALUES($1,$2,$3)',[u.id,u.barangay_id,'REPORT_GENERATED'])}
export async function GET(r){
 let u=null;
 try{
 const path=r.nextUrl.pathname.replace(/\/+$/,'')||'/', p=r.nextUrl.searchParams;
 u=await currentUser(r);
 const unread=u?Number((await query('SELECT count(*) AS n FROM notifications WHERE recipient_id=$1 AND read_at IS NULL',[u.id]))[0].n):0;
 const render=(title,body)=>page(title,body,u,path,unread);
 if(path==='/')return render('Home',ui.home());
 if(path==='/privacy')return render('Privacy notice',ui.simplePage('Privacy notice','Draft for stakeholder review before production deployment.','<p>Information provided through BaraAction is used to record, handle, and monitor community complaints. Complaint details and evidence are restricted to authorized users.</p><p>Municipal oversight is limited to aggregate statistics by default. Access to additional status information requires an approved data-sharing arrangement.</p><p>Do not submit unnecessary sensitive personal information. For questions or requests concerning your records, contact your barangay office. Official contact, retention, and privacy policies must be confirmed before deployment.</p>'));
 if(path==='/help')return render('Help and assistance',ui.heading('How to file a complaint')+ui.panel('Online filing','<p>Create a resident account, choose your participating barangay, and complete the complaint form. Sign in to follow updates and view your own complaints.</p>'+ui.link('/register','Create an account','button primary'))+ui.panel('Walk-in filing','<p>Visit your barangay office. The Barangay Administrator can record your complaint without an online account and provide an acknowledgment with a tracking reference.</p>')+ui.panel('Scope and limitations','<p>'+ui.e(note)+' For immediate emergencies, contact the appropriate authorities.</p>'));
 if(path==='/login'){if(u)return redirect(r,'/dashboard');return render('Sign in',ui.loginPage()+(p.get('registered')==='1'?'<p class="notice">Registration complete. You may sign in.</p>':''))}
 if(path==='/register'){if(u)return redirect(r,'/dashboard');return render('Registration',ui.registerPage(await lookups(null)))}
 if(!u)return redirect(r,'/login');
 if(path==='/dashboard'||path==='/analytics'||path==='/reports'){
 if(path!=='/dashboard'&&!has(u,...adminRoles))return errorPage('Access denied.',u,403);
 const [a,l,rows]=await Promise.all([analytics(u,p),lookups(u),u.role!=='SUPER_ADMIN'&&path==='/dashboard'?complaints(u,p,8):[]]);
 return render(path==='/dashboard'?'Overview':path==='/reports'?'Reports':'Analytics',ui.analyticsPage(u,p,l,a,path,rows));
 }
 if(path==='/file'){
 if(!has(u,'RESIDENT','BARANGAY_ADMIN'))return errorPage('Access denied.',u,403);
 return render('File a complaint',ui.filePage(u,await lookups(u)));
 }
 if(path==='/complaints'){
 if(u.role==='SUPER_ADMIN')return redirect(r,'/monitoring');
 const [l,rows]=await Promise.all([lookups(u),complaints(u,p)]);
 return render('Complaint records',ui.complaintList(u,p,l,rows));
 }
 const segments=path.split('/').filter(Boolean);
 if(segments.length===2&&['complaints','acknowledgment','attachment'].includes(segments[0])&&isId(segments[1])){
 const cid=segments[1];
 if(!has(u,'RESIDENT','BARANGAY_ADMIN'))return errorPage('Access denied.',u,403);
 if(segments[0]==='attachment'){
 const s=complaintScope(u,2);const args=[cid,...s.params];
 const own=u.role==='RESIDENT'?' AND a.uploaded_by=$'+(args.push(u.id)):'';
 const [a]=await query('SELECT a.name,a.mime,a.data FROM attachments a JOIN complaints c ON c.id=a.complaint_id WHERE a.id=$1 AND '+s.sql+own,args);
 if(!a)return errorPage('Attachment not found.',u,404);
 return new Response(new Uint8Array(a.data),{headers:{'Content-Type':a.mime,'Content-Disposition':'attachment; filename="'+a.name.replace(/[^a-zA-Z0-9_.-]/g,'_')+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}});
 }
 const d=await detail(u,cid);if(!d)return errorPage('Complaint not found.',u,404);
 if(segments[0]==='acknowledgment'){
 const c=d.c;
 return render('Complaint acknowledgment','<div class="print-head"><img src="/images/lidlidda-seal.webp" alt="Municipality seal" width="64" height="64"><h1>Complaint acknowledgment</h1><p>Municipality of Lidlidda · '+ui.e(c.barangay)+'</p></div>'+ui.panel(c.tracking,'<p>Filed: '+ui.e(ui.dt(c.filed_at))+'</p><p>Complaint: '+ui.e(c.title)+'</p><p>Status: '+ui.badge(c.status)+'</p><p>This acknowledgment confirms that a complaint was recorded. It is not a legal determination.</p>')+'<p class="no-print notice">Use your browser Print command to print or save as PDF.</p>');
 }
 return render('Complaint details',ui.complaintDetail(u,d,await lookups(u)));
 }
 if(path==='/notifications'){
 const n=await query('SELECT * FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100',[u.id]);
 return render('Notifications',ui.heading('Notifications','Your most recent account and complaint updates.',ui.form('mark_read','','Mark all as read',{inline:true,secondary:true}))+ui.panel('Updates',n.length?n.map(x=>'<div class="notification '+(x.read_at?'':'unread')+'"><p>'+ui.e(x.message)+'</p><small>'+ui.e(ui.dt(x.created_at))+'</small> '+(x.complaint_id&&u.role!=='SUPER_ADMIN'?ui.link('/complaints/'+x.complaint_id,'View complaint'):'')+'</div>').join(''):ui.empty('You have no notifications.')));
 }
 if(path==='/profile')return render('Account settings',ui.heading('Account settings',u.email)+ui.panel('Profile',ui.form('profile',ui.field('name','Full name','text',u.name)+ui.field('contact','Contact number','tel',u.contact,false)+ui.field('address','Residence information','text',u.address,false),'Save profile'))+ui.panel('Change password',ui.form('change_password',ui.field('current_password','Current password','password','','true','autocomplete="current-password"')+ui.field('password','New password (12+ characters)','password','','true','minlength="12" autocomplete="new-password"')+ui.field('confirm_password','Confirm new password','password','','true','minlength="12" autocomplete="new-password"'),'Change password')));
 if(path==='/barangays'&&u.role==='SUPER_ADMIN'){
 const rows=await query('SELECT b.*,COALESCE(o.allow_status_details,false) AS permission FROM barangays b LEFT JOIN oversight_permissions o ON o.barangay_id=b.id ORDER BY b.name');
 return render('Participating barangays',ui.management('Participating barangays','Configure confirmed participating barangays and approved DILG monitoring permissions.',ui.form('add_barangay',ui.field('name','Barangay name'),'Add barangay'),['Barangay','Account status','Limited status access','Actions'],rows.map(b=>[ui.e(b.name),ui.e(state(b.active)),ui.form('permission',ui.hidden('id',b.id)+ui.select('enabled','Status detail permission',[{id:'no',name:'Aggregate only'},{id:'yes',name:'Allow redacted status records'}],b.permission?'yes':'no'),'Save',{inline:true,secondary:true}),toggle('toggle_barangay',b.id,b.active)])));
 }
 if(path==='/accounts'&&u.role==='SUPER_ADMIN'){
 const [l,rows]=await Promise.all([lookups(u),query("SELECT u.id,u.name,u.email,u.active,b.name AS barangay FROM users u JOIN barangays b ON b.id=u.barangay_id WHERE u.role='BARANGAY_ADMIN' ORDER BY b.name,u.name")]);
 return render('Administrator accounts',ui.management('Administrator accounts','Manage barangay administrators. Public registration cannot create administrators.',l.barangays.length?ui.form('add_admin',ui.field('name','Full name')+ui.field('email','Email address','email')+ui.select('barangay_id','Barangay',l.barangays)+ui.field('password','Initial password (12+ characters)','password','','true','minlength="12" autocomplete="new-password"'),'Create administrator'):ui.empty('Add a participating barangay first.'),['Name / email','Barangay','Status','Actions'],rows.map(a=>[ui.e(a.name)+'<span class="cell-sub">'+ui.e(a.email)+'</span>',ui.e(a.barangay),ui.e(state(a.active)),toggle('toggle_admin',a.id,a.active)])));
 }
 if(path==='/categories'&&u.role==='SUPER_ADMIN'){
 const rows=await query('SELECT * FROM categories ORDER BY name');
 return render('Complaint categories',ui.management('Complaint categories','Standardize classifications while preserving historical records.',ui.form('add_category',ui.field('name','Category name'),'Add category'),['Category','Status','Actions'],rows.map(c=>[ui.e(c.name),ui.e(state(c.active)),toggle('toggle_category',c.id,c.active)])));
 }
 if(path==='/personnel'&&u.role==='BARANGAY_ADMIN'){
 const rows=await query('SELECT * FROM personnel WHERE barangay_id=$1 ORDER BY name',[u.barangay_id]);
 return render('Responsible personnel',ui.management('Responsible personnel','Directory for '+u.barangay+'. Personnel do not have separate login roles.',ui.form('add_personnel',ui.field('name','Full name')+ui.field('designation','Position / designation'),'Add personnel'),['Name','Designation','Status','Actions'],rows.map(x=>[ui.e(x.name),ui.e(x.designation),ui.e(state(x.active)),toggle('toggle_personnel',x.id,x.active)])));
 }
 if(path==='/residents'&&u.role==='BARANGAY_ADMIN'){
 const rows=await query("SELECT name,email,contact,active,created_at FROM users WHERE role='RESIDENT' AND barangay_id=$1 ORDER BY name LIMIT 500",[u.barangay_id]);
 return render('Resident records',ui.heading('Resident records','Registered residents within '+u.barangay+'.')+ui.table(['Name','Email','Contact','Status','Registered'],rows.map(x=>[ui.e(x.name),ui.e(x.email),ui.e(x.contact||'—'),ui.e(state(x.active)),ui.e(ui.dt(x.created_at))])));
 }
 if(path==='/monitoring'&&u.role==='SUPER_ADMIN'){
 const l=await lookups(u),{where,args}=filters(u,p,true);
 const rows=await query("SELECT b.name AS barangay,c.tracking,c.status,c.channel,c.filed_at,c.updated_at,cat.name AS category FROM complaints c JOIN barangays b ON b.id=c.barangay_id JOIN categories cat ON cat.id=c.category_id JOIN oversight_permissions o ON o.barangay_id=c.barangay_id AND o.allow_status_details WHERE "+where+' ORDER BY c.updated_at DESC LIMIT 200',args);
 return render('Complaint monitoring',ui.heading('Complaint monitoring','Redacted status records for barangays with approved detail access.')+'<div class="notice">Aggregate analytics are available for participating barangays. Individual names, descriptions, addresses, and evidence are not shown here. Confirm data-sharing permissions before enabling status detail access.</div>'+ui.filterForm(path,p,l,u)+ui.table(['Barangay','Tracking','Category','Channel','Status','Filed','Last update'],rows.map(c=>[ui.e(c.barangay),ui.e(c.tracking),ui.e(c.category),ui.e(c.channel==='ONLINE'?'Online':'Walk-in'),ui.badge(c.status),ui.e(ui.dt(c.filed_at)),ui.e(ui.dt(c.updated_at))])));
 }
 if(path==='/audit'&&has(u,...adminRoles)){
 const rows=await query('SELECT a.action,a.entity_id,a.created_at,usr.name,b.name AS barangay FROM audit_logs a LEFT JOIN users usr ON usr.id=a.actor_id LEFT JOIN barangays b ON b.id=a.barangay_id WHERE '+(u.role==='SUPER_ADMIN'?'a.actor_id=$1':'a.barangay_id=$1')+' ORDER BY a.created_at DESC,a.id DESC LIMIT 300',[u.role==='SUPER_ADMIN'?u.id:u.barangay_id]);
 return render('Audit trail',ui.heading('Audit trail','Recent authorized administrative and complaint activities. Records cannot be edited in this interface.')+ui.table(['Action','Record ID','Actor','Barangay','Timestamp'],rows.map(a=>[ui.e(a.action.replaceAll('_',' ')),ui.e(a.entity_id||'—'),ui.e(a.name||'System'),ui.e(a.barangay||'—'),ui.e(ui.dt(a.created_at))])));
 }
 if((path==='/report.csv'||path==='/print')&&has(u,...adminRoles)){
 const a=await analytics(u,p);await auditReport(u);
 if(path==='/print')return render('Printable report',ui.printReport(a,p,u));
 const records=[['BaraAction complaint report','Metric','Value'],['Summary','Total complaints',a.total.total],['Summary','Online',a.total.online],['Summary','Walk-in',a.total.walkin],['Summary','Resolved / closed',a.total.resolved],['Summary','Average resolution days',a.total.days??'N/A'],...a.category.map(x=>['Category',x.label,x.value]),...a.status.map(x=>['Status',statuses[x.label]||x.label,x.value]),...a.months.map(x=>['Filed month',x.label,x.value]),...a.months.map(x=>['Resolved in filing cohort',x.label,x.resolved]),...a.barangay.map(x=>['Barangay',x.label,x.value]),...a.activity.flatMap(x=>[['Assigned events',x.label,x.assigned],['Resolution events',x.label,x.resolved],['Closure events',x.label,x.closed]]),...Array.from(p.entries()).map(([k,v])=>['Filter',k,v])];
 const csv='\uFEFF'+records.map(r=>r.map(csvCell).join(',')).join('\r\n');
 return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="baraaction-report.csv"','Cache-Control':'private, no-store'}});
 }
 return errorPage('Page not found or access denied.',u,404);
 }catch(err){console.error('GET failure:',err.code||err.name);return errorPage('The service is unavailable. Verify the database configuration and try again.',u,503)}
}
export async function POST(r){
 let u=null;
 try{
 if(r.nextUrl.pathname!=='/actions')return errorPage('Page not found.',null,404);
 if(!validOrigin(r))return errorPage('Request origin could not be verified.',null,403);
 const size=Number(r.headers.get('content-length')||0);if(size>4*1024*1024)return errorPage('Request is too large.',null,413);
 const f=await r.formData(),action=f.get('action');
 if(action==='login'){
 const token=await login(f),response=redirect(r,'/dashboard');
 response.cookies.set('ba_session',token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:8*60*60});return response;
 }
 if(action==='register'){
 await register(f,r.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local');
 return redirect(r,'/login?registered=1');
 }
 if(action==='logout'){
 await endSession(r);const response=redirect(r,'/');response.cookies.set('ba_session','',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:0});return response;
 }
 u=await currentUser(r);if(!u)return redirect(r,'/login');
 const dest=await perform(u,f);return redirect(r,dest);
 }catch(err){
 if(err instanceof InputError)return errorPage(err.message,u,400);
 if(err.code==='23505')return errorPage('A record with those details already exists.',u,409);
 if(err.code==='22007'||err.code==='22008')return errorPage('Enter a valid date.',u,400);
 console.error('POST failure:',err.code||err.name);return errorPage('The request could not be saved. Try again or contact your administrator.',u,503);
 }
}
