import {randomBytes,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {query} from './db.mjs';
export const digest=v=>createHash('sha256').update(v).digest('hex');
export function passwordHash(password){
 if(typeof password!=='string'||password.length<12||password.length>128)throw new Error('Password must be 12–128 characters.');
 const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');
}
export function verifyPassword(password,stored){
 if(typeof password!=='string'||password.length>128)return false;
 try{const [salt,hash]=stored.split(':');const target=Buffer.from(hash,'hex');const actual=scryptSync(password,salt,64);return target.length===actual.length&&timingSafeEqual(target,actual)}catch{return false}
}
export async function currentUser(request){
 const token=request.cookies.get('ba_session')?.value;
 if(!token||! /^[a-f0-9]{64}$/.test(token))return null;
 const [u]=await query("SELECT u.id,u.name,u.email,u.role,u.barangay_id,u.contact,u.address,b.name AS barangay FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN barangays b ON b.id=u.barangay_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active AND (u.barangay_id IS NULL OR b.active)",[digest(token)]);
 return u||null;
}
export async function createSession(id){
 const token=randomBytes(32).toString('hex');
 await query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(token),id]);return token;
}
export async function endSession(request){const token=request.cookies.get('ba_session')?.value;if(token)await query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)])}
export async function allowAttempt(key,limit=8){
 const [r]=await query("INSERT INTO auth_attempts(key,attempts,window_start) VALUES($1,1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE auth_attempts.attempts+1 END,window_start=CASE WHEN auth_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE auth_attempts.window_start END RETURNING attempts",[digest(key)]);
 return r.attempts<=limit;
}
export function validOrigin(request){
 const expected=process.env.APP_ORIGIN||request.nextUrl.origin;
 try{return new URL(request.headers.get('origin')||'').origin===new URL(expected).origin}catch{return false}
}
