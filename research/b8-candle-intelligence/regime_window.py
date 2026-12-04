"""Calendar-only adaptation of pinned replay. No algorithm substitutions."""
from pathlib import Path
from datetime import date,timedelta
import sys,shutil
start=date.fromisoformat(sys.argv[1]);end=start+timedelta(days=28);follow=end+timedelta(days=3)
weeks=[str(start+timedelta(days=7*i)) for i in range(4)]
def replace(src,dest,changes):
    a=Path(src).read_text()
    for old,new in changes:
        assert a.count(old)==1,(src,old,a.count(old))
        a=a.replace(old,new)
    Path(dest).write_text(a)
replace('upper/research/large-core-zone-ab-okx/native.py','native-upper.py',[("ms('2026-10-05'),ms('2026-11-02')",f"ms('{start}'),ms('{end}')")])
replace('prior/research/b7-integrated-validation/native.py','native-lower.py',[("ms('2026-10-05'),ms('2026-11-02'),ms('2026-11-30')",f"ms('{start}'),ms('{end}'),ms('{follow}')")])
p=Path('frozen/tools/holdout');p.mkdir(parents=True,exist_ok=True)
replace('upper/research/large-core-unified-r1/replay.mjs',p/'replay.mjs',[("[['2026-10-05','2026-11-02']]",f"[['{start}','{end}']]")])
shutil.copy('upper/research/large-core-unified-r1/unified.mjs',p)
for sub,file in [('b7-core-split','large-core.mjs'),('large-core-interpretation','interpret.mjs'),('large-core-lifecycle','observe.mjs'),('large-core-multiscale-r1','scales.mjs'),('large-core-hierarchy-r1','hierarchy.mjs'),('large-core-dynamics-r1','dynamics.mjs'),('large-core-zone-memory-r2','memory.mjs')]:
    shutil.copy(Path('uppercomponents/research')/sub/file,p)
replace('prior/research/b7-integrated-validation/replay.mjs','window-replay.mjs',[("['2026-10-05','2026-10-12','2026-10-19','2026-10-26']",repr(weeks))])
Path('weeks.txt').write_text(' '.join(weeks))
