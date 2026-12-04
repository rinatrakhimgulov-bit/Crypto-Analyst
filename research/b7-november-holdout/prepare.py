from pathlib import Path
import shutil
def replace(src,dest,changes):
    a=Path(src).read_text()
    for old,new in changes:
        assert a.count(old)==1,(src,old,a.count(old))
        a=a.replace(old,new)
    Path(dest).write_text(a)
replace('upper/research/large-core-zone-ab-okx/native.py','native-upper.py',[("ms('2026-10-05'),ms('2026-11-02')","ms('2026-11-02'),ms('2026-11-30')")])
replace('prior/research/b7-integrated-validation/native.py','native-lower.py',[("ms('2026-10-05'),ms('2026-11-02'),ms('2026-11-30')","ms('2026-11-02'),ms('2026-11-30'),ms('2026-12-03')")])
p=Path('frozen/tools/holdout');p.mkdir(parents=True,exist_ok=True)
replace('upper/research/large-core-unified-r1/replay.mjs',p/'replay.mjs',[("[['2026-10-05','2026-11-02']]","[['2026-11-02','2026-11-30']]")])
shutil.copy('upper/research/large-core-unified-r1/unified.mjs',p)
for sub,file in [('b7-core-split','large-core.mjs'),('large-core-interpretation','interpret.mjs'),('large-core-lifecycle','observe.mjs'),('large-core-multiscale-r1','scales.mjs'),('large-core-hierarchy-r1','hierarchy.mjs'),('large-core-dynamics-r1','dynamics.mjs'),('large-core-zone-memory-r2','memory.mjs')]:
    shutil.copy(Path('uppercomponents/research')/sub/file,p)
replace('prior/research/b7-integrated-validation/replay.mjs','november-replay.mjs',[("['2026-10-05','2026-10-12','2026-10-19','2026-10-26']","['2026-11-02','2026-11-09','2026-11-16','2026-11-23']")])
