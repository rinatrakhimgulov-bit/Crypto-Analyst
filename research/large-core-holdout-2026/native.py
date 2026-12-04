import hashlib,json,pathlib,sys
import numpy as np
import pandas as pd
from huggingface_hub import HfApi,hf_hub_download
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
symbol=sys.argv[2];assert symbol in ['BTCUSDT','ETHUSDT']
repo='rogerdehe/klines-bybit';rev='dcd8961f2c7672803ea7622329bc8dcb49fd9096'
base=symbol[:-4];manifest=[];frames={}
for tf,code,step in [('1h','60',3600000),('4h','240',14400000),('1d','D',86400000)]:
 name=f'futures/{tf}/{base}_USDT_USDT.parquet'
 info=HfApi().get_paths_info(repo_id=repo,paths=[name],repo_type='dataset',revision=rev)
 assert len(info)==1 and info[0].path==name and info[0].lfs is not None, name
 p=pathlib.Path(hf_hub_download(repo,name,repo_type='dataset',revision=rev))
 with p.open('rb') as f:actual=hashlib.file_digest(f,'sha256').hexdigest()
 assert actual==info[0].lfs.sha256,name
 a=pd.read_parquet(p)
 cols=list(a.columns)
 date=pd.to_datetime(a['date'],utc=True)
 a.insert(0,'timestamp',date.astype('datetime64[ns, UTC]').astype('int64')//1000000)
 a=a.sort_values('timestamp')
 a=a.loc[a.timestamp>=int(pd.Timestamp('2024-01-01',tz='UTC').timestamp()*1000)].copy()
 assert not a.timestamp.duplicated().any() and (a.timestamp%step==0).all(),name
 assert len(a)>260 and a.timestamp.max()>=int(pd.Timestamp('2026-11-30',tz='UTC').timestamp()*1000)-step,name
 assert np.isfinite(a[['open','high','low','close','volume']]).all().all(),name
 assert (a.volume>=0).all() and (a.low>0).all(),name
 # OHLCV archive lacks quote turnover. Explicit approximation, not measured turnover.
 if 'turnover' in a.columns:
  turnover_mode='ARCHIVE_TURNOVER'
 elif 'quote_volume' in a.columns:
  a['turnover']=a.quote_volume;turnover_mode='ARCHIVE_QUOTE_VOLUME'
 else:
  a['turnover']=a.volume*a.close;turnover_mode='PROXY_VOLUME_TIMES_CLOSE'
 assert np.isfinite(a.turnover).all() and (a.turnover>=0).all()
 a[['timestamp','open','high','low','close','volume','turnover']].to_csv(root/f'{symbol}_{code}.csv',index=False)
 frames[tf]=a.set_index('timestamp')
 manifest.append({'file':name,'sha256':actual,'columns':cols,'turnover_mode':turnover_mode,'rows':len(a),'first':int(a.timestamp.min()),'last':int(a.timestamp.max())})
# Validate native aggregate OHLC and base volume against hourly source over all test windows.
h=frames['1h'];checks={}
for tf,step in [('4h',14400000),('1d',86400000)]:
 grouped=h.groupby((h.index//step)*step).agg(open=('open','first'),high=('high','max'),low=('low','min'),close=('close','last'),volume=('volume','sum'),count=('close','size'))
 joined=grouped[grouped['count']==step//3600000].join(frames[tf][['open','high','low','close','volume']],lsuffix='_agg',rsuffix='_native',how='inner')
 d={k:int((~np.isclose(joined[k+'_agg'],joined[k+'_native'],rtol=1e-8,atol=1e-7)).sum()) for k in ['open','high','low','close','volume']}
 checks[tf]={'complete_groups':len(joined),'mismatch':d}
 # Keep mismatch visible; reject OHLC disagreement over the archived overlap before replay.
 assert len(joined)>260 and all(d[k]==0 for k in ['open','high','low','close']),checks
out={'repo':repo,'revision':rev,'symbol':symbol,'files':manifest,'aggregate_checks':checks}
(root/f'{symbol}-manifest.json').write_text(json.dumps(out,indent=2))
print('HOLDOUT_DATA '+json.dumps(out))
