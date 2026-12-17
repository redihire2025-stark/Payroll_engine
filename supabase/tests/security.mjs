// Database security and workflow checks on an in-memory Postgres: npm run test:db
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create schema auth; create schema storage;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create table storage.buckets(id text primary key,name text,public boolean);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n,'/') $$;
create role anon; create role authenticated; create role service_role;`);
const dir=new URL('../migrations', import.meta.url).pathname;
for(const f of fs.readdirSync(dir).sort()){try{await db.exec(fs.readFileSync(dir+'/'+f,'utf8'))}catch(e){console.log('MIGRATION FAIL',f,e.message);process.exit(1)}}
await db.exec(`grant usage on schema public,auth to authenticated; grant all on all tables in schema public to authenticated;`);
const id=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const [O,H,M,T,E]=[1,2,3,4,5].map(id), C=id(100), LT=id(200), R=id(300);
const emp=[O,H,M,T,E].map((_,i)=>id(11+i));
for(const [i,u] of [O,H,M,T,E].entries()) await db.exec(`insert into auth.users values('${u}','u${i}@x.test'); insert into platform_users(id,email,full_name) values('${u}','u${i}@x.test','U${i}')`);
await db.exec(`insert into companies(id,name,legal_name,slug) values('${C}','T','T','t'); insert into company_settings(company_id) values('${C}');`);
const mgr=[null,emp[0],emp[0],emp[2],emp[3]], roles=['company_owner','hr_admin','manager','team_lead','employee'];
for(let i=0;i<5;i++) await db.exec(`insert into employees(id,company_id,employee_code,auth_user_id,date_of_joining,manager_id) values('${emp[i]}','${C}','E${i+1}','${[O,H,M,T,E][i]}','2025-01-01',${mgr[i]?`'${mgr[i]}'`:'null'});
 insert into user_company_roles(user_id,company_id,role,employee_id) values('${[O,H,M,T,E][i]}','${C}','${roles[i]}','${emp[i]}')`);
await db.exec(`insert into leave_types(id,company_id,name,code) values('${LT}','${C}','Casual','CL')`);
let fails=0;
for(const sig of ['punch','decide_correction','decide_leave','import_punches','save_payroll_run','my_team']){
 const r=await db.query(`select bool_or(has_function_privilege('anon',oid,'execute')) x from pg_proc where proname='${sig}'`);
 if(r.rows[0].x!==false){fails++;console.log('FAIL anon can call',sig)}else console.log('PASS','signed-out cannot call',sig)}
async function as(uid,label,sql,expect){await db.exec(`set test.uid='${uid}'; set role authenticated`);
 let ok,msg='';try{const r=await db.query(sql);ok=(r.rows.length+(r.affectedRows??0))>0}catch(e){ok=false;msg=e.message}
 await db.exec('reset role'); const pass=ok===expect; if(!pass)fails++; console.log(pass?'PASS':'FAIL',label,msg)}
await as(E,'employee cannot insert attendance',`insert into attendance_records(company_id,employee_id,work_date) values('${C}','${emp[4]}','2026-12-01')`,false);
await as(E,'employee punches in',`select punch('in')`,true);
await as(E,'employee punches out',`select punch('out')`,true);
await as(E,'employee cannot edit attendance',`update attendance_records set overtime_minutes=900`,false);
await as(E,'employee cannot self-approve leave on insert',`insert into leave_requests(company_id,employee_id,leave_type_id,start_date,end_date,days,status) values('${C}','${emp[4]}','${LT}','2026-12-21','2026-12-21',1,'approved')`,false);
await as(E,'employee applies leave Fri-Mon',`insert into leave_requests(id,company_id,employee_id,leave_type_id,start_date,end_date,days) values('${R}','${C}','${emp[4]}','${LT}','2026-12-18','2026-12-21',99) returning id`,true);
const d=(await db.query(`select days from leave_requests where id='${R}'`)).rows[0].days; console.log(Number(d)===2?'PASS':'FAIL','weekend excluded from leave days',d);
await as(E,'employee cannot approve own leave',`select decide_leave('${R}','approved')`,false);
await as(T,'team lead approves leave',`select decide_leave('${R}','approved')`,true);
await as(M,'manager sees whole team (2)',`select 1 from my_team('${C}') having count(*)=2`,true);
await as(E,'employee creates declaration',`insert into tax_declarations(id,company_id,employee_id,financial_year) values('${R}','${C}','${emp[4]}','2026-27')`,true);
await as(E,'employee cannot self-verify proof',`insert into tax_declaration_items(declaration_id,section,declared_amount,status) values('${R}','80C',5,'verified')`,false);
await as(E,'employee declares proof',`insert into tax_declaration_items(declaration_id,section,declared_amount) values('${R}','80C',5)`,true);
await as(H,'HR verifies proof',`update tax_declaration_items set status='verified'`,true);
await as(O,'owner creates run',`insert into payroll_runs(id,company_id,period_start,period_end) values('${R}','${C}','2026-11-01','2026-11-30')`,true);
const items=JSON.stringify([{employee_id:emp[4],snapshot:{},gross:100,total_deductions:10,net:90,lop_days:0,earnings:[{code:'BASIC',amount:100}],deductions:[{code:'tds',amount:10}],contributions:[],trace:[],loan_repayment_ids:[],reimbursement_ids:[],input_ids:[]}]);
await as(O,'unlocked month blocks payroll',`select save_payroll_run('${R}','${items}')`,false);
await as(O,'owner locks month',`insert into attendance_locks(company_id,month) values('${C}','2026-11-01')`,true);
await as(H,'locked month blocks attendance',`insert into attendance_records(company_id,employee_id,work_date) values('${C}','${emp[4]}','2026-11-05')`,false);
await as(E,'employee cannot save payroll',`select save_payroll_run('${R}','${items}')`,false);
await as(O,'owner saves payroll',`select save_payroll_run('${R}','${items}')`,true);
await as(E,'employee sees own payslip line',`select 1 from payroll_items`,true);
await as(O,'send for review',`update payroll_runs set status='under_review'`,true);
await as(O,'send back',`update payroll_runs set status='draft'`,true);
await as(O,'recalculate after send back',`select save_payroll_run('${R}','${items}')`,true);
await as(H,'HR imports punches',`select 1 where (import_punches('${C}','[{"code":"E5","date":"2026-12-02","in":"09:30","out":"18:30"}]')->>'imported')='1'`,true);
await as(H,'imported time is IST',`select 1 from attendance_records where work_date='2026-12-02' and check_in_at='2026-12-02 04:00+00'`,true);
await db.exec(`update company_settings set enforce_geofence=true; insert into branches(company_id,name,latitude,longitude) values('${C}','HQ',12.97,77.59)`);
await as(T,'geofence blocks far punch',`select punch('in',13.5,77.59)`,false);
await as(T,'geofence allows near punch',`select punch('in',12.9701,77.5901)`,true);
await as(E,'employee cannot write tax opening balance',`insert into payroll_opening_balances(company_id,employee_id,financial_year,taxable_paid,tds_paid) values('${C}','${emp[4]}','2026-27',0,100000)`,false);
await as(O,'owner writes tax opening balance',`insert into payroll_opening_balances(company_id,employee_id,financial_year,taxable_paid,tds_paid) values('${C}','${emp[4]}','2026-27',100,0)`,true);
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
