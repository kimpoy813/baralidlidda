export const roles=['SUPER_ADMIN','BARANGAY_ADMIN','RESIDENT'];
export const statuses={SUBMITTED:'Submitted',UNDER_REVIEW:'Under review',ASSIGNED:'Assigned',IN_PROGRESS:'In progress',AWAITING_INFO:'Awaiting information',REFERRED:'Referred',REJECTED:'Rejected',WITHDRAWN:'Withdrawn',RESOLVED:'Resolved',CLOSED:'Closed',REOPENED:'Reopened'};
export const transitions={
 SUBMITTED:['UNDER_REVIEW','WITHDRAWN'],UNDER_REVIEW:['ASSIGNED','AWAITING_INFO','REFERRED','REJECTED','WITHDRAWN'],
 ASSIGNED:['IN_PROGRESS','AWAITING_INFO','REFERRED'],IN_PROGRESS:['RESOLVED','AWAITING_INFO','REFERRED'],
 AWAITING_INFO:['UNDER_REVIEW','IN_PROGRESS','WITHDRAWN'],REFERRED:['UNDER_REVIEW','CLOSED'],
 REJECTED:['REOPENED'],WITHDRAWN:['REOPENED'],RESOLVED:['CLOSED','REOPENED'],CLOSED:['REOPENED'],REOPENED:['UNDER_REVIEW','ASSIGNED']
};
export function canTransition(from,to){return (transitions[from]||[]).includes(to)}
export function complaintScope(user,offset=1){
 if(user.role==='BARANGAY_ADMIN')return {sql:'c.barangay_id = $'+offset,params:[user.barangay_id]};
 if(user.role==='RESIDENT')return {sql:'c.barangay_id = $'+offset+' AND c.resident_id = $'+(offset+1),params:[user.barangay_id,user.id]};
 return {sql:'FALSE',params:[]};
}
export function percent(n,d){return d?100*n/d:null}
export function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
