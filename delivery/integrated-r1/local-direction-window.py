# Adapt only the dates in the pinned native OKX history readers.
from pathlib import Path
from datetime import date,timedelta
import sys
start=date.fromisoformat(sys.argv[1]); end=start+timedelta(days=28); follow=end+timedelta(days=3)
for src,dest,old,new in [
 ('upper-source/research/large-core-zone-ab-okx/native.py','native-upper.py',"ms('2026-10-05'),ms('2026-11-02')",f"ms('{start}'),ms('{end}')"),
 ('lower-source/research/b7-integrated-validation/native.py','native-lower.py',"ms('2026-10-05'),ms('2026-11-02'),ms('2026-11-30')",f"ms('{start}'),ms('{end}'),ms('{follow}')")
]:
 s=Path(src).read_text();assert s.count(old)==1;Path(dest).write_text(s.replace(old,new))
