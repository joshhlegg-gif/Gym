import subprocess,time,sys
base=['docker','exec','-i',sys.argv[1] if len(sys.argv)>1 else 'gym-nutrition-test','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-q']
identity="set role authenticated; select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);"
def run(sql):
 return subprocess.run(base,input=sql,text=True,capture_output=True,check=True)
# Connection A keeps an uncommitted diary mutation while connection B starts a conflicting mutation.
a=subprocess.Popen(base,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
a.stdin.write("begin;"+identity+"insert into nutrition_entries(date,meal,name,amount,unit,calories_kcal,source,request_id) values('2026-06-01','dinner','Concurrent A',1,'serving',100,'manual estimate','40000000-0000-0000-0000-000000000001'); select 'holding-lock'; select pg_sleep(2); commit;")
a.stdin.close()
while True:
 line=a.stdout.readline()
 if 'holding-lock' in line: break
 if not line and a.poll() is not None: raise RuntimeError('First transaction did not acquire the test lock')
started=time.monotonic()
b=run(identity+"insert into nutrition_entries(date,meal,name,amount,unit,calories_kcal,source,request_id) values('2026-06-01','dinner','Concurrent B',1,'serving',200,'manual estimate','40000000-0000-0000-0000-000000000002');")
assert time.monotonic()-started>=1, 'Second connection did not overlap the held transaction lock'
a.wait()
if a.returncode: raise RuntimeError(a.stderr.read())
run(identity+"do $$ begin if not exists(select 1 from daily_logs where date='2026-06-01' and calories_kcal=300) then raise exception 'Concurrent totals diverged'; end if; end $$;")
print('Concurrent direct inserts preserve 300 kcal aggregate')
