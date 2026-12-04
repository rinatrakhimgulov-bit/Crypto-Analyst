"""Minute-by-minute read-only atlas replay; outcome annotations never used for matching."""
import csv,json,hashlib,pathlib,sys,gzip,html
from collections import Counter
from functools import lru_cache
from patterns import Bar,validate
from atlas_matcher import Atlas,M
root=pathlib.Path(sys.argv[1]);period,symbol=sys.argv[2:4]
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((p.parent/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
with p.open() as f:bars=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
validate(bars,M)
base=bars[0].ts;idx=lambda t:(t-base)//M
atlas=Atlas()
@lru_cache(maxsize=180000)
def read(i,side):return atlas.match(bars[i-20:i+1],side)
cases=[]
for f in sorted((root/'results').glob('*/reaction-report-'+symbol+'.json')):
    for c in json.loads(f.read_text())['outcomes']:cases.append({**c,'week':f.parent.name})
assert cases
counts=Counter();activated=Counter();case_rows=[];examples={};name=f'atlas-{period}-{symbol}'
with gzip.open(name+'.jsonl.gz','wt') as log:
    for c in cases:
        start=idx(c['fill']);end=start+4320;side=c['side'];s=1 if side=='LONG' else -1
        assert start>=21 and end<=len(bars) and bars[start].ts==c['fill'] and bars[start].o==c['entry']
        sl=tp=None
        for i in range(start,end):
            b=bars[i]
            if b.v<=0:continue
            if sl is None and (b.l<=c['stop'] if s==1 else b.h>=c['stop']):sl=i
            if tp is None and (b.h>=c['target'] if s==1 else b.l<=c['target']):tp=i
        outcome='TP_FIRST' if tp is not None and (sl is None or tp<sl) else 'SL_THEN_TP' if tp is not None else 'NO_TARGET'
        seen=set();active=set();events=[];last=None
        for i in range(start,min(end,tp+1 if tp is not None else end)):
            r=read(i,side);now={m['id'] for m in r['matches']}
            for k in now:counts[k]+=1
            added=now-active;removed=active-now
            for k in added:activated[k]+=1
            if added or removed or i==start:
                event=dict(candleAt=bars[i].ts,availableAt=bars[i].ts+M+500,activated=sorted(added),deactivated=sorted(removed),matches=r['matches'])
                events.append(event)
                log.write(json.dumps(dict(symbol=symbol,at=c['at'],side=side,route=c['route'],**event),ensure_ascii=False)+'\n')
            active=now;seen|=now
        case_rows.append(dict(at=c['at'],side=side,route=c['route'],outcome=outcome,profiles=sorted(seen),events=len(events)))
        key=(side,outcome)
        if key not in examples:
            shift=next((e for e in events if 'H04' in e['activated']),None)
            center=idx(shift['candleAt']) if shift else start
            a=max(start-15,center-40);z=min(end,center+61)
            examples[key]=dict(c=c,outcome=outcome,start=start,a=a,z=z,sl=sl,tp=tp,events=[e for e in events if bars[a].ts<=e['candleAt']<bars[z-1].ts+M])
summary=dict(period=period,symbol=symbol,cases=len(cases),outcomes=dict(Counter(x['outcome'] for x in case_rows)),observed=dict(counts),activated=dict(activated),caseRows=case_rows,decisionAuthority='NONE')
pathlib.Path(name+'.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
# Offline chart of real native OHLCV, local context around first H04 if present.
def graph(x):
    a,z=x['a'],x['z'];bs=bars[a:z];lo=min(b.l for b in bs);hi=max(b.h for b in bs)
    span=max(hi-lo,1e-8);y=lambda p:15+200*(hi-p)/span
    w=900/len(bs);v=max(max(b.v for b in bs),1);out=['<svg viewBox="0 0 960 300" role="img">']
    for k in range(5):
        yy=15+50*k;out.append(f'<path d="M25 {yy}H925" stroke="#394655"/><text x="928" y="{yy+3}" fill="#b9c3cf" font-size="8">{hi-span*k/4:.2f}</text>')
    for i,b in enumerate(bs):
        xx=25+w*(i+.5);color='#43b6a2' if b.c>=b.o else '#e26b70'
        out.append(f'<line x1="{xx}" x2="{xx}" y1="{y(b.h)}" y2="{y(b.l)}" stroke="{color}"/><rect x="{xx-w*.31}" y="{min(y(b.o),y(b.c))}" width="{w*.62}" height="{max(1,abs(y(b.o)-y(b.c)))}" fill="{color}"/><rect x="{xx-w*.31}" y="{281-50*b.v/v}" width="{w*.62}" height="{50*b.v/v}" fill="{color}" opacity=".6"/>')
    for e in x['events']:
        names=[k for k in e['activated'] if k.startswith('H')]
        if names:
            i=idx(e['candleAt'])-a;xx=25+w*(i+.5)
            out.append(f'<circle cx="{xx}" cy="224" r="2.4" fill="#e1b46c"><title>{html.escape(", ".join(names))}</title></circle>')
    for label,i in [('B7',x['start']),('SL',x['sl']),('TP',x['tp'])]:
        if i is not None and a<=i<z:
            xx=25+w*(i-a+.5);out.append(f'<path d="M{xx} 10V215" stroke="#e1b46c" stroke-dasharray="3 3"/><text x="{xx+3}" y="12" font-size="9" fill="#e1b46c">{label}</text>')
    for label,price,color in [('SL',x['c']['stop'],'#e26b70'),('TP',x['c']['target'],'#43b6a2')]:
        if lo<=price<=hi:
            yy=y(price);out.append(f'<path d="M25 {yy}H925" stroke="{color}" stroke-dasharray="5 4"/><text x="26" y="{yy-3}" fill="{color}" font-size="9">{label}</text>')
    out.append('</svg>');return ''.join(out)
from datetime import datetime,timezone
def ts(t):return datetime.fromtimestamp(t/1000,timezone.utc).strftime('%d.%m %H:%M:%S UTC')
parts=['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B8 actual candle observation</title><style>body{background:#10151d;color:#e5e9f0;font:15px system-ui;margin:20px auto;max-width:1100px;padding:12px}article{border:1px solid #394655;padding:15px;margin:18px 0;border-radius:10px}svg{width:100%;height:auto}p,small{color:#bac6d3}table{width:100%;font-size:12px;border-collapse:collapse}td,th{padding:5px;border-bottom:1px solid #344355;text-align:left}</style>',f'<h1>B8 · {symbol} · {period.upper()}</h1><p>Реальные минутные свечи OKX. {len(cases)} гипотез. Первые по хронологии случаи каждой стороны и исхода, без отбора по качеству распознавания. Жёлтые точки — активации H-профилей. График показывает локальный участок, полный исход указан отдельно. Профили не являются торговыми сигналами.</p>']
for k,x in examples.items():
    c=x['c'];parts.append(f'<article><h2>{c["side"]} · {x["outcome"]}</h2><p>B7 {ts(c["fill"])} · Entry {c["entry"]} · SL {c["stop"]} · TP {c["target"]}</p>{graph(x)}<details open><summary>Изменения последовательности</summary><table><tr><th>Доступность</th><th>Активация</th><th>Отмена</th></tr>')
    for e in x['events']:
        a=[i for i in e['activated'] if i.startswith('H')];d=[i for i in e['deactivated'] if i.startswith('H')]
        if a or d:parts.append(f'<tr><td>{ts(e["availableAt"])}</td><td>{", ".join(a)}</td><td>{", ".join(d)}</td></tr>')
    parts.append('</table></details></article>')
pathlib.Path(name+'.html').write_text(''.join(parts))
print('ATLAS_HISTORY '+json.dumps({k:v for k,v in summary.items() if k!='caseRows'}))
