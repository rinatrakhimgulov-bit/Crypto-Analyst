"""Instrument generated research copies only. Never change any engine."""
from pathlib import Path
import shutil
def replace(path, changes):
    p=Path(path);s=p.read_text()
    for a,b in changes:
        assert s.count(a)==1,(path,a,s.count(a))
        s=s.replace(a,b)
    p.write_text(s)
for directory in ['frozen/tools/holdout','frozen/tools/split-runtime']:
    Path(directory).mkdir(parents=True,exist_ok=True)
    shutil.copy('research/b7-zone-audit/geometry.mjs',directory)
replace('frozen/tools/holdout/replay.mjs',[
    ("import fs from 'node:fs';","import fs from 'node:fs';import {projectedZones} from './geometry.mjs';"),
    ("const output=[],events=[],blocked=[],zoneEvents=[],zoneRows=[],unified=[];","const output=[],events=[],blocked=[],zoneEvents=[],zoneRows=[],unified=[],zoneSnapshots=[];"),
    ("  unified.push({window:w.name,price:b.close,context:ctx,","  zoneSnapshots.push({at,scope,frames:Object.fromEntries(Object.entries(keys).map(([k,tf])=>[k,{closedAt:modules[k].closedAt,zones:projectedZones(latest.get(tf).projection,at)}]))});\n  unified.push({window:w.name,price:b.close,context:ctx,"),
    ("console.log('UNIFIED_AUDIT '+JSON.stringify(summary));","fs.writeFileSync('zones-upper-'+symbol+'.json',JSON.stringify(zoneSnapshots));\nconsole.log('UNIFIED_AUDIT '+JSON.stringify(summary));")
])
replace('window-replay.mjs',[
    ("import fs from 'node:fs';","import fs from 'node:fs';import {rawZones} from './geometry.mjs';"),
    ("let latest=null;","let latest=null;const zoneSnapshots=[];"),
    ("  const r=reaction.observe({q,context:h,bar5:five.allCandles.at(-1),bar15:local.allCandles.at(-1)});","  const r=reaction.observe({q,context:h,bar5:five.allCandles.at(-1),bar15:local.allCandles.at(-1)});\n  zoneSnapshots.push({at,scope,parentSourceAt:h.sourceAt,price:five.allCandles.at(-1).close,frames:{m5:{closedAt:q.local5.closedAt,zones:rawZones(q.local5.d,at)},m15:{closedAt:q.local15.closedAt,zones:rawZones(q.local15.d,at)}}});"),
    ("console.log('INTEGRATED_AUDIT '+JSON.stringify(summary));","console.log('INTEGRATED_AUDIT '+JSON.stringify(summary));\nfs.writeFileSync('zones-lower-'+symbol+'.json',JSON.stringify(zoneSnapshots));")
])
