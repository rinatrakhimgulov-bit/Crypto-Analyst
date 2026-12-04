import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const [dir,symbol]=process.argv.slice(2);
const prev=JSON.parse(fs.readFileSync(path.join(dir,'continuous-'+symbol+'.json')));
const now=JSON.parse(fs.readFileSync('holdout-'+symbol+'.json'));
const index=new Map(now.output.map(r=>[r.at,r]));
const stats={old:prev.output.length,matched:0,priceMismatch:0,structureMismatch:{day:0,h4:0,h1:0},regimeMismatch:{day:0,h4:0,h1:0},phaseMismatch:0,lifecycleMismatch:0};
for(const x of prev.output){const y=index.get(x.at);if(!y)continue;stats.matched++;if(x.price!==y.price)stats.priceMismatch++;for(const k of ['day','h4','h1']){if(x.frames[k].structure!==y.frames[k].structure)stats.structureMismatch[k]++;if(x.frames[k].regime!==y.frames[k].regime)stats.regimeMismatch[k]++;}if(x.phase!==y.phase)stats.phaseMismatch++;if(x.observation.state!==y.observation.state)stats.lifecycleMismatch++;}
assert.equal(stats.old,1344);
fs.writeFileSync('source-parity-'+symbol+'.json',JSON.stringify(stats,null,2));console.log('SOURCE_PARITY '+JSON.stringify({symbol,stats}));
