from pathlib import Path
p=Path('frozen/tools/holdout/replay.mjs');s=p.read_text()
a="const output=[],events=[],blocked=[],zoneEvents=[],zoneRows=[],unified=[];"
assert s.count(a)==1;s=s.replace(a,a+"\nconst trendSnapshots=[];")
a="  unified.push({window:w.name,price:b.close,context:ctx,"
assert s.count(a)==1;s=s.replace(a,"  trendSnapshots.push({at,scope,global:ctx.global,phase:ctx.phase,frames:Object.fromEntries(Object.entries(keys).map(([k,tf])=>[k,{closedAt:modules[k].closedAt,atr:modules[k].atr,result:latest.get(tf).trendlines}]))});\n"+a)
a="console.log('UNIFIED_AUDIT '+JSON.stringify(summary));"
assert s.count(a)==1;s=s.replace(a,"fs.writeFileSync('trend-upper-'+symbol+'.json',JSON.stringify(trendSnapshots));\n"+a)
p.write_text(s)
