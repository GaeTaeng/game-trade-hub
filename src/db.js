import pg from 'pg';
import { readFile } from 'node:fs/promises';
export function database(url){return url?new pg.Pool({connectionString:url,max:8,connectionTimeoutMillis:10000,idleTimeoutMillis:30000}):null;}
export async function migrate(pool){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(725019)');await c.query(await readFile(new URL('../db/001_init.sql',import.meta.url),'utf8'));await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
export async function transaction(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
