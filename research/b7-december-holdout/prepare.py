from pathlib import Path
import shutil
def replace(src,dest,changes):
    a=Path(src).read_text()
    for old,new in changes:
        assert a.count(old)==1,(src,old,a.count(old))
        a=a.replace(old,new)
    Path(dest).write_text(a)
replace('upper/research/large-core-zone-ab-okx/native.py','native-upper.py',[("ms('2026-10-05'),ms('2026-11-02')","ms('2026-11-30'),ms('2026-12-05')")])
replace('prior/research/b7-integrated-validation/native.py','native-lower.py',[("ms('2026-10-05'),ms('2026-11-02'),ms('2026-11-30')","ms('2026-11-30'),ms('2026-12-05'),ms('2026-12-05')")])
p=Path('frozen/tools/holdout');p.mkdir(parents=True,exist_ok=True)
replace('upper/research/large-core-unified-r1/replay.mjs',p/'replay.mjs',[("[['2026-10-05','2026-11-02']]","[['2026-11-30','2026-12-05']]")])
shutil.copy('upper/research/large-core-unified-r1/unified.mjs',p)
for sub,file in [('b7-core-split','large-core.mjs'),('large-core-interpretation','interpret.mjs'),('large-core-lifecycle','observe.mjs'),('large-core-multiscale-r1','scales.mjs'),('large-core-hierarchy-r1','hierarchy.mjs'),('large-core-dynamics-r1','dynamics.mjs'),('large-core-zone-memory-r2','memory.mjs')]:
    shutil.copy(Path('uppercomponents/research')/sub/file,p)
replace('prior/research/b7-integrated-validation/replay.mjs','december-replay.mjs',[("['2026-10-05','2026-10-12','2026-10-19','2026-10-26']","['2026-11-30']")])

# Adapt only harness duration and expected observation counts; no core logic changes.
replace(p/'replay.mjs',p/'replay.mjs',[("source==='OKX'?672:3360","source==='OKX'?120:3360")])
replace('december-replay.mjs','december-replay.mjs',[
    ('end=start+7*24*H','end=start+5*24*H'),
    ('parentFile.summary.hours,672','parentFile.summary.hours,120'),
    ('trace.length,2016','trace.length,1440'),
    ('minuteTrace.length,10080','minuteTrace.length,7200')
])
