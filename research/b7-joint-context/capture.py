"""Add read-only fields to generated replay after zone capture; no engine changes."""
from pathlib import Path
p=Path('frozen/tools/holdout/replay.mjs');s=p.read_text()
a="const output=[],events=[],blocked=[],zoneEvents=[],zoneRows=[],unified=[],zoneSnapshots=[];"
assert s.count(a)==1;s=s.replace(a,a+"\nconst avwapSnapshots=[];")
a="  unified.push({window:w.name,price:b.close,context:ctx,"
assert s.count(a)==1;s=s.replace(a,"  avwapSnapshots.push({at,scope,global:ctx.global,phase:ctx.phase,frames:Object.fromEntries(Object.entries(keys).map(([k,tf])=>[k,{closedAt:modules[k].closedAt,result:latest.get(tf).anchoredVwap}]))});\n"+a)
a="console.log('UNIFIED_AUDIT '+JSON.stringify(summary));"
assert s.count(a)==1;s=s.replace(a,"fs.writeFileSync('avwap-upper-'+symbol+'.json',JSON.stringify(avwapSnapshots));\n"+a);p.write_text(s)
