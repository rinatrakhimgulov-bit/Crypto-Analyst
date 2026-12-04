# Produce only isolated research copies; never edit stable sources.
from pathlib import Path
import hashlib,json
root=Path('tools/split-runtime');root.mkdir(parents=True,exist_ok=True)
manifest={}
def adapt(src,name,edits):
    p=Path(src);s=p.read_text();before=hashlib.sha256(p.read_bytes()).hexdigest()
    for a,b in edits:
        assert s.count(a)==1,(src,a,s.count(a))
        s=s.replace(a,b)
    out=root/name;out.write_text(s)
    manifest[src]={'source_sha256':before,'research_sha256':hashlib.sha256(out.read_bytes()).hexdigest()}
for filename in ['b2-causal-swing-engine.mjs','b2c-swing-structure-engine.mjs','b2d-support-resistance-engine.mjs','market-regime-engine.mjs']:
    adapt('src/analysis/'+filename,filename,[("Object.freeze({ '15m': 900000,","Object.freeze({ '5m': 300000, '15m': 900000,")])
adapt('src/data/b1-data-contract.mjs','b1-archive-contract.mjs',[
    ("'./bybit-rest-adapter.mjs'","'../../src/data/bybit-rest-adapter.mjs'"),
    ("if (timeframe === '5m' && provider.provider_id !== 'okx-v5-rest') throw Error('5M_OKX_ONLY');","if (timeframe === '5m' && provider.provider_id !== 'okx-v5-rest' && !(dataset.archiveResearch === true && dataset.source === 'Bybit' && dataset.hostUsed === 'archive-replay')) throw Error('5M_OKX_ONLY');")
])
(root/'adaptation-manifest.json').write_text(json.dumps(manifest,indent=2))
