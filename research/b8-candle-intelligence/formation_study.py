"""R8: study ordered candle formation, no entries or changes to B7."""
import csv,json,hashlib,pathlib,sys,html
from collections import Counter
import numpy as np
from patterns import Bar,catalog,validate,CATALOG
M=60000
root=pathlib.Path(sys.argv[1]);period,symbol=sys.argv[2:4]
p=root/'lower'/f'{symbol}_1.csv'
manifest=json.loads((p.parent/f'{symbol}-manifest.json').read_text())
assert hashlib.sha256(p.read_bytes()).hexdigest()==next(f['sha256'] for f in manifest['files'] if f['bar']=='1m')
with p.open() as f:bars=[Bar(int(r[0]),*map(float,r[1:7])) for r in list(csv.reader(f))[1:]]
validate(bars,M)
base=bars[0].ts;idx=lambda t:(t-base)//M
a=np.array([[b.o,b.h,b.l,b.c,b.v] for b in bars])
patterns=catalog(bars,M)
cases=[]
for f in sorted((root/'results').glob('*/reaction-report-'+symbol+'.json')):
    for c in json.loads(f.read_text())['outcomes']:cases.append({**c,'week':f.parent.name})
assert cases
# At most one observation per instrument, direction and minute. Only active original
# hypotheses with sufficient elapsed observation and no prior target touch.
cover={s:np.zeros(len(bars)+1,dtype=np.int32) for s in ('LONG','SHORT')}
for c in cases:
    j=idx(c['fill']);end=j+4320;s=c['side'];assert end<=len(a) and j>=60 and a[j,0]==c['entry']
    b=a[j:end]
    touch=np.flatnonzero(((b[:,1]>=c['target']) if s=='LONG' else (b[:,2]<=c['target']))&(b[:,4]>0))
    k=j+int(touch[0]) if len(touch) else end
    # Active until target, and only sample with full 60m measurement before 72h boundary.
    end=min(k,end-61)
    if end>j:
        cover[s][j]+=1;cover[s][end]-=1
cover={s:np.cumsum(x[:-1]) for s,x in cover.items()}
def features(i,s,scale,vol):
    b=a[i-19:i+1]
    rng=b[:,1]-b[:,2]
    body=np.divide(s*(b[:,3]-b[:,0]),rng,out=np.zeros(20),where=rng>0)
    aw=np.divide(np.minimum(b[:,0],b[:,3])-b[:,2] if s==1 else b[:,1]-np.maximum(b[:,0],b[:,3]),rng,out=np.zeros(20),where=rng>0)
    fw=np.divide(b[:,1]-np.maximum(b[:,0],b[:,3]) if s==1 else np.minimum(b[:,0],b[:,3])-b[:,2],rng,out=np.zeros(20),where=rng>0)
    move=s*np.diff(a[i-20:i+1,3])/scale
    colors=''.join('F' if x>0 else 'A' if x<0 else 'N' for x in body)
    def stage(k,z):
        d=move[k:z];b0=body[k:z];v=b[k:z,4]/vol
        return [float(d.sum()),float(d.sum()/max(np.abs(d).sum(),1e-12)),float(b0.mean()),float(aw[k:z].mean()),float(fw[k:z].mean()),float(np.mean(v)),float(np.mean(rng[k:z]/scale))]
    return colors,[stage(k,k+5) for k in (0,5,10,15)]
def future(i,s,scale,h):
    q=a[i+2:i+2+h];assert len(q)==h
    e=q[0,0];d=s*(q[-1,3]-e)/scale
    up=(q[:,1]-e if s==1 else e-q[:,2])/scale
    dn=(e-q[:,2] if s==1 else q[:,1]-e)/scale
    hit=np.flatnonzero((up>=2)|(dn>=2));first='NONE'
    if len(hit):
        k=hit[0];first='DUAL' if up[k]>=2 and dn[k]>=2 else 'F' if up[k]>=2 else 'A'
    label='F' if d>=2 and first=='F' else 'A' if d<=-2 and first=='A' else 'M'
    return dict(label=label,close=float(d),first=first,mfe=float(up.max()),mae=float(dn.max()))
rows=[];examples={};candidates=0
for side,active in cover.items():
    s=1 if side=='LONG' else -1
    for i in np.flatnonzero(active):
        i=int(i)
        if i<60 or i+62>len(a) or (base+i*M)//M%5:continue
        if not np.all(a[i-20:i+1,4]>0) or not np.all(a[i-19:i+1,1]>a[i-19:i+1,2]):continue
        # Reference strictly before formation, not estimated from the future or shift itself.
        ref=a[i-39:i-19];scale=max(float(np.median(ref[:,1]-ref[:,2])),float(a[i,3])*0.00005)
        vol=float(np.median(ref[:,4]))
        if vol<=0:continue
        prior=s*(a[i-5,3]-a[i-15,3])/scale
        if prior>-2:continue
        candidates+=1
        color,stages=features(i,s,scale,vol)
        # Pattern event times and raw signed codes, no automatic direction for neutral geometry.
        pat=[(k-i,name,int(patterns[name][k])) for k in range(i-9,i+1) for name in CATALOG if patterns[name][k]]
        r=dict(i=i,t=base+i*M,side=side,active=int(active[i]),color5=color[-5:],color10=color[-10:],color20=color,stages=stages,prior=float(prior),scale=scale,
               pats=pat,future={str(h):future(i,s,scale,h) for h in (15,30,60)})
        rows.append(r)
        # At most first real example per side and path class. 20 past + 60 future.
        key=(side,r['future']['30']['label'])
        if key not in examples:examples[key]=r
name=f'formation-{period}-{symbol}'
summary=dict(period=period,symbol=symbol,cases=len(cases),events=len(rows),labels=dict(Counter(r['future']['30']['label'] for r in rows)),decisionAuthority='NONE')
pathlib.Path(name+'.json').write_text(json.dumps(dict(summary=summary,rows=rows),ensure_ascii=False))
from datetime import datetime,timezone
def ts(t):return datetime.fromtimestamp(t/1000,timezone.utc).strftime('%d.%m %H:%M:%S UTC')
def chart(r):
    i=r['i'];q=bars[i-19:i+62];lo=min(b.l for b in q);hi=max(b.h for b in q);span=max(hi-lo,1e-8)
    y=lambda p:18+182*(hi-p)/span
    w=900/len(q);v=max(max(b.v for b in q),1)
    out=['<svg viewBox="0 0 960 275" role="img">']
    for k in range(5):
        yy=18+45.5*k;out.append(f'<path d="M25 {yy}H925" stroke="#394655"/><text x="928" y="{yy+3}" fill="#b9c3cf" font-size="8">{hi-span*k/4:.2f}</text>')
    xx=25+w*20
    out.append(f'<rect x="{xx}" y="0" width="{925-xx}" height="266" fill="#75849a" opacity=".12"/>')
    for n,b in enumerate(q):
        x=25+w*(n+.5);color='#43b6a2' if b.c>=b.o else '#e26b70'
        out.append(f'<line x1="{x}" x2="{x}" y1="{y(b.h)}" y2="{y(b.l)}" stroke="{color}"/><rect x="{x-w*.31}" y="{min(y(b.o),y(b.c))}" width="{w*.62}" height="{max(1,abs(y(b.o)-y(b.c)))}" fill="{color}"/><rect x="{x-w*.31}" y="{264-46*b.v/v}" width="{w*.62}" height="{46*b.v/v}" fill="{color}" opacity=".6"/>')
    for n in (5,10,15,20):
        x=25+w*n;out.append(f'<path d="M{x} 0V266" stroke="#e1b46c" stroke-dasharray="3 3"/>')
    for label,n in [('Решение',19),('15 мин',36),('30 мин',51),('60 мин',80)]:
        x=25+w*(n+.5);out.append(f'<path d="M{x} 0V266" stroke="#e1b46c" stroke-dasharray="3 3"/><text x="{x+3}" y="11" font-size="9" fill="#e1b46c">{label}</text>')
    out.append('</svg>');return ''.join(out)
parts=['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B8 sequence study R8</title><style>body{background:#10151d;color:#e5e9f0;font:15px system-ui;margin:20px auto;max-width:1100px;padding:12px}article{border:1px solid #394655;padding:15px;margin:18px 0;border-radius:10px}svg{width:100%;height:auto}p,small{color:#bac6d3}table{width:100%;font-size:12px;border-collapse:collapse}td,th{padding:5px;border-bottom:1px solid #344355;text-align:left}code{overflow-wrap:anywhere}</style>',f'<h1>B8 · {symbol} · {period.upper()} · R8</h1><p>Первые примеры по стороне и исходу, не ручная выборка. F — тело по B7, A — против B7, N — нейтральное. Затенённое будущее не видно алгоритму. Четыре блока по пять реальных минутных свечей. Не торговый сигнал.</p>']
for key,r in examples.items():
    parts.append(f'<article><h2>{key[0]} · {dict(F="Устойчивое продолжение",A="Встречное движение",M="Неопределённость")[key[1]]}</h2><p>{ts(r["t"]+M+500)} · {r["color20"]}</p>{chart(r)}<table><tr><th>Блок</th><th>Смещение / диапазон</th><th>Эффективность</th><th>Тело</th><th>Встречная тень</th><th>Попутная тень</th><th>Объём / фон</th><th>Диапазон / фон</th></tr>')
    for n,stage in enumerate(r['stages']):
        parts.append('<tr><td>'+str(n+1)+'</td>'+''.join(f'<td>{x:.2f}</td>' for x in stage)+'</tr>')
    parts.append('</table><p>Паттерны за последние 10 свечей: <code>'+html.escape(', '.join(f'{k}:{n}:{v}' for k,n,v in r['pats']))+'</code></p><p>Исходы через 15/30/60 мин: '+html.escape(json.dumps({h:{k:round(v,3) if isinstance(v,float) else v for k,v in x.items()} for h,x in r['future'].items()},ensure_ascii=False))+'</p></article>')
pathlib.Path(name+'.html').write_text(''.join(parts))
print('FORMATION_R8 '+json.dumps(summary))
