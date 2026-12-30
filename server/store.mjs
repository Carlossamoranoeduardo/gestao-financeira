import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
export const newid=prefix=>prefix+'-'+randomUUID();
export const now=()=>new Date().toISOString();
export const digest=x=>createHash('sha256').update(x).digest('hex');
export const randomToken=()=>randomBytes(32).toString('hex');
export function hashPassword(password){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex')}
export function verifyPassword(password,stored){try{const [salt,d]=stored.split(':');return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(d,'hex'))}catch{return false}}
export const equalSecret=(x,y)=>typeof x==='string'&&typeof y==='string'&&y.length>=16&&timingSafeEqual(Buffer.from(digest(x),'hex'),Buffer.from(digest(y),'hex'));
export function openStore(path){
 if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});
 const db=new DatabaseSync(path);if(path!==':memory:'&&process.platform!=='win32')chmodSync(path,0o600);db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 db.exec(`
 CREATE TABLE IF NOT EXISTS app_meta(name TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY,type TEXT NOT NULL CHECK(type IN ('seller','buyer')),name TEXT NOT NULL,document TEXT NOT NULL,email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',bank TEXT NOT NULL DEFAULT '',pix TEXT NOT NULL DEFAULT '',pixType TEXT NOT NULL DEFAULT '',wallet TEXT NOT NULL DEFAULT '',providerCustomer TEXT NOT NULL DEFAULT '',providerNotifications INTEGER NOT NULL DEFAULT 0,customerState TEXT NOT NULL DEFAULT 'new',created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','seller','buyer')),personId TEXT REFERENCES people(id),created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS contracts(id TEXT PRIMARY KEY,seller TEXT NOT NULL REFERENCES people(id),buyer TEXT NOT NULL REFERENCES people(id),object TEXT NOT NULL,total INTEGER NOT NULL CHECK(total>0),count INTEGER NOT NULL CHECK(count BETWEEN 1 AND 60),first TEXT NOT NULL,created TEXT NOT NULL,terms TEXT NOT NULL,sellerName TEXT NOT NULL,sellerDocument TEXT NOT NULL,buyerName TEXT NOT NULL,buyerDocument TEXT NOT NULL,delivery TEXT,acceptedAt TEXT,sellerAcceptedAt TEXT,buyerAcceptedAt TEXT);
 CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY,contractId TEXT NOT NULL REFERENCES contracts(id),number INTEGER NOT NULL,cents INTEGER NOT NULL CHECK(cents>0),due TEXT NOT NULL,paidAt TEXT,method TEXT,delivery TEXT,providerId TEXT UNIQUE,providerStatus TEXT NOT NULL DEFAULT 'NOT_ISSUED',issueState TEXT NOT NULL DEFAULT 'new',invoiceUrl TEXT,bankSlipUrl TEXT,netCents INTEGER,sellerCents INTEGER,managementCents INTEGER,splitStatus TEXT NOT NULL DEFAULT 'NOT_SETTLED',payoutStatus TEXT NOT NULL DEFAULT 'NOT_REQUESTED',payoutId TEXT,transferReference TEXT UNIQUE,payoutCents INTEGER,payoutFeeCents INTEGER,payoutDestination TEXT,UNIQUE(contractId,number));
 CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,message TEXT NOT NULL,date TEXT NOT NULL,read INTEGER NOT NULL DEFAULT 0,type TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,type TEXT NOT NULL,received TEXT NOT NULL,payload TEXT NOT NULL,processed TEXT,attempts INTEGER NOT NULL DEFAULT 0,nextAttempt INTEGER NOT NULL DEFAULT 0,lastError TEXT);
 CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,entity TEXT NOT NULL,at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS privacy_requests(id TEXT PRIMARY KEY,userId TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,details TEXT NOT NULL,created TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN',response TEXT,resolvedAt TEXT);
 CREATE INDEX IF NOT EXISTS idx_privacy_user ON privacy_requests(userId,created);
 CREATE INDEX IF NOT EXISTS idx_p_contract ON payments(contractId);
 CREATE INDEX IF NOT EXISTS idx_c_seller ON contracts(seller);
 CREATE INDEX IF NOT EXISTS idx_c_buyer ON contracts(buyer);
 CREATE INDEX IF NOT EXISTS idx_n_user ON notices(userId,date);
 `);
 return {
 db,
 run:(sql,...params)=>db.prepare(sql).run(...params),
 get:(sql,...params)=>db.prepare(sql).get(...params),
 all:(sql,...params)=>db.prepare(sql).all(...params),
 transaction(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}},
 close:()=>db.close()
 }
}
