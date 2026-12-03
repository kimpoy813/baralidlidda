import pg from 'pg';
const {Pool}=pg;
let pool;
export function database(){
 if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is not configured');
 if(!pool)pool=new Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:10000});
 return pool;
}
export async function query(sql,params=[]){return (await database().query(sql,params)).rows}
export async function transaction(fn){
 const c=await database().connect();
 try{await c.query('BEGIN');const result=await fn(async(s,p=[]) => (await c.query(s,p)).rows);await c.query('COMMIT');return result}
 catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
