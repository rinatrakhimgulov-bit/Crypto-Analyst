"""Research-only: prospective recognition, retrospective fixed-horizon evaluation."""
import csv,json,hashlib,pathlib,sys,math,html
from collections import defaultdict,Counter
from statistics import median,mean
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
# Same causal eligibility across groups: a prior five-minute adverse leg, then positive five-minute move.
# H04 is a subset of this simple reversal benchmark. Fixed comparison thresholds are not fitted.
HORIZONS=(15,30,60)
def future(i,s,scale,h):
    j=i+2 # next full minute strictly after i close + 500ms
    q=bars[j:j+h];assert len(q)==h
    entry=q[0].o
    fav=max(s*((b.h if s==1 else b.l)-entry) for b in q)/scale
    adv=max(-s*((b.l if s==1 else b.h)-entry) for b in q)/scale
    close=s*(q[-1].c-entry)/scale
    first='NONE'
    for b in q:
        bad=-s*((b.l if s==1 else b.h)-entry)>=2*scale
        good=s*((b.h if s==1 else b.l)-entry)>=2*scale
        if bad or good:
            first='AMBIGUOUS' if bad and good else 'ADVERSE' if bad else 'FAVORABLE';break
    return dict(close=close,mfe=fav,mae=adv,first=first,positive=int(close>0),sustained=int(close>=2 and first=='FAVORABLE'))
def avg(rows,h):
    a=[r['future'][str(h)] for r in rows]
    return dict(n=len(a),positive=mean(x['positive'] for x in a),sustained=mean(x['sustained'] for x in a),
        favorableFirst=mean(x['first']=='FAVORABLE' for x in a),adverseFirst=mean(x['first']=='ADVERSE' for x in a),
        ambiguous=mean(x['first']=='AMBIGUOUS' for x in a),meanClose=mean(x['close'] for x in a))
rows=[];case_counts=[];examples={}
for cid,c in enumerate(cases):
    start=idx(c['fill']);end=start+4320;side=c['side'];s=1 if side=='LONG' else -1
    assert start>=21 and end<=len(bars) and bars[start].ts==c['fill'] and bars[start].o==c['entry']
    # Stop observing at original target. Original stop is diagnostic, not terminal for this atlas.
    tp=next((i for i in range(start,end) if bars[i].v>0 and (bars[i].h>=c['target'] if s==1 else bars[i].l<=c['target'])),end)
    stop=min(tp,end-61)
    recent_weak=-100000;last_eligible=-100000;prev=False;ct=Counter()
    for i in range(start,stop):
        r=read(i,side);f=r['features'];ids={m['id'] for m in r['matches']}
        if ids&{'H02','H03'}:recent_weak=i
        eligible=(f.get('prevNet5',0)<=-1 and f.get('net5',0)>0)
        # One observation on transition into candidate context; at least 15m between observations.
        onset=eligible and not prev;prev=eligible
        if not onset or i-last_eligible<15:continue
        last_eligible=i
        if i+62>end:continue
        scale=median(b.h-b.l for b in bars[i-20:i])
        if scale<=0:continue
        # The simple turn is a comparator; H04 may occur at onset or only later.
        h04='H04' in ids;weak=i-recent_weak<=30
        group=('H04_WEAK' if weak else 'H04_OTHER') if h04 else 'TURN_ONLY'
        rec=dict(cid=cid,side=side,week=c['week'],i=i,t=bars[i].ts,available=bars[i].ts+M+500,group=group,profiles=sorted(ids),age=i-start,scale=scale,
            features={k:f.get(k) for k in ('prevNet5','net5','eff5','upFrac5','adverseProgressRatio','volumeRatio','adverseWick5')},
            future={str(h):future(i,s,scale,h) for h in HORIZONS})
        rows.append(rec);ct[group]+=1
        key=(side,group,rec['future']['30']['sustained'])
        if key not in examples:examples[key]=(rec,c)
    case_counts.append(dict(cid=cid,side=side,counts=dict(ct)))
def summarize(rows):
    if not rows:return None
    d=defaultdict(list)
    for r in rows:d[r['cid']].append(r)
    out={}
    for h in HORIZONS:
        a=[avg(x,h) for x in d.values()]
        out[str(h)]={k:mean(x[k] for x in a) for k in a[0] if k!='n'}
    return dict(events=len(rows),hypotheses=len(d),equalHypothesis=out)
# Paired per-hypothesis comparison, with at least one observation in both groups.
pairs=defaultdict(lambda:defaultdict(list))
for r in rows:pairs[r['cid']]['H04' if r['group'].startswith('H04') else 'TURN_ONLY'].append(r)
matched={k:v for k,v in pairs.items() if v['H04'] and v['TURN_ONLY']}
paired={}
for h in HORIZONS:
    a=[avg(v['H04'],h) for v in matched.values()];b=[avg(v['TURN_ONLY'],h) for v in matched.values()]
    paired[str(h)]={k:mean(x[k]-y[k] for x,y in zip(a,b)) for k in a[0] if k!='n'} if a else {}
summary=dict(period=period,symbol=symbol,cases=len(cases),events=len(rows),matchedHypotheses=len(matched),pairedDelta=paired,
    groups={g:summarize([r for r in rows if r['group']==g]) for g in ('TURN_ONLY','H04_OTHER','H04_WEAK')},
    bySide={side:{g:summarize([r for r in rows if r['side']==side and r['group']==g]) for g in ('TURN_ONLY','H04_OTHER','H04_WEAK')} for side in ('LONG','SHORT')},
    decisionAuthority='NONE')
name=f'shift-{period}-{symbol}'
pathlib.Path(name+'.json').write_text(json.dumps(dict(summary=summary,events=rows,caseCounts=case_counts),ensure_ascii=False))
# Fixed first example per group/side/outcome: no handpicked attractive charts.
from datetime import datetime,timezone
def ts(t):return datetime.fromtimestamp(t/1000,timezone.utc).strftime('%d.%m %H:%M:%S UTC')
def chart(r):
    i=r['i'];q=bars[i-20:i+62];lo=min(b.l for b in q);hi=max(b.h for b in q);span=max(hi-lo,1e-8)
    y=lambda p:14+180*(hi-p)/span
    w=900/len(q);v=max(max(b.v for b in q),1)
    out=['<svg viewBox="0 0 960 280" role="img">']
    for k in range(5):
        yy=14+45*k;out.append(f'<path d="M25 {yy}H925" stroke="#394655"/><text x="928" y="{yy+3}" fill="#b9c3cf" font-size="8">{hi-span*k/4:.2f}</text>')
    xx=25+w*21
    out.append(f'<rect x="{xx}" y="0" width="{925-xx}" height="266" fill="#75849a" opacity=".10"/>')
    for n,b in enumerate(q):
        x=25+w*(n+.5);color='#43b6a2' if b.c>=b.o else '#e26b70'
        out.append(f'<line x1="{x}" x2="{x}" y1="{y(b.h)}" y2="{y(b.l)}" stroke="{color}"/><rect x="{x-w*.31}" y="{min(y(b.o),y(b.c))}" width="{w*.62}" height="{max(1,abs(y(b.o)-y(b.c)))}" fill="{color}"/><rect x="{x-w*.31}" y="{264-46*b.v/v}" width="{w*.62}" height="{46*b.v/v}" fill="{color}" opacity=".6"/>')
    for label,n in [('Наблюдение',20),('15m',37),('30m',52),('60m',81)]:
        x=25+w*(n+.5);out.append(f'<path d="M{x} 0V266" stroke="#e1b46c" stroke-dasharray="3 3"/><text x="{x+3}" y="12" font-size="9" fill="#e1b46c">{label}</text>')
    out.append('</svg>');return ''.join(out)
parts=['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B8 shift audit R7</title><style>body{background:#10151d;color:#e5e9f0;font:15px system-ui;margin:20px auto;max-width:1100px;padding:12px}article{border:1px solid #394655;padding:15px;margin:18px 0;border-radius:10px}svg{width:100%;height:auto}p,small{color:#bac6d3}pre{white-space:pre-wrap}</style>',f'<h1>B8 · {symbol} · {period.upper()} · R7</h1><p>Реальные свечи OKX. Первые примеры по группе и исходу. Будущая часть затенена: её B8 не видел при распознавании. Метрика устойчивости условная: закрытие через 30 минут минимум на два прежних медианных диапазона по B7 и благоприятный барьер достигнут первым. Не торговый сигнал.</p>']
for key,(r,c) in examples.items():
    parts.append(f'<article><h2>{r["side"]} · {r["group"]} · {"Устойчивое" if key[2] else "Не подтверждено"}</h2><p>{ts(r["available"])} · гипотеза B7 {ts(c["fill"])} · {html.escape(", ".join(r["profiles"]))}</p>{chart(r)}<p>Признаки: {html.escape(json.dumps(r["features"],ensure_ascii=False))}</p><p>15/30/60 мин: {html.escape(json.dumps({h:{k:round(v,3) if isinstance(v,float) else v for k,v in a.items()} for h,a in r["future"].items()},ensure_ascii=False))}</p></article>')
pathlib.Path(name+'.html').write_text(''.join(parts))
print('SHIFT_R7 '+json.dumps(summary))
