import pathlib,sys,json,hashlib
import pandas as pd
from huggingface_hub import HfApi,hf_hub_download
root=pathlib.Path(sys.argv[1]);root.mkdir(exist_ok=True,parents=True)
repo='rogerdehe/klines-bybit';rev='dcd8961f2c7672803ea7622329bc8dcb49fd9096'
symbol=sys.argv[2];base=symbol.replace('USDT','')
name=f'futures/1m/{base}_USDT_USDT.parquet'
info=HfApi().get_paths_info(repo_id=repo,paths=[name],repo_type='dataset',revision=rev)
assert len(info)==1 and info[0].path==name and info[0].lfs is not None, 'native 1m file not verified at pinned revision'
expected=info[0].lfs.sha256
p=pathlib.Path(hf_hub_download(repo,name,repo_type='dataset',revision=rev))
with p.open('rb') as f: actual=hashlib.file_digest(f,'sha256').hexdigest()
assert actual==expected,'archive hash mismatch'
frame=pd.read_parquet(p,columns=['date','open','high','low','close'])
date=pd.to_datetime(frame.pop('date'),utc=True)
frame.insert(0,'ts',date.astype('datetime64[ns, UTC]').astype('int64')//1000000)
frame=frame.sort_values('ts')
assert not frame.ts.duplicated().any() and (frame.ts%60000==0).all()
frame=frame[frame.ts>=1741564800000-300000]
assert len(frame)>0
out=root/(symbol+'_1.csv');frame.to_csv(out,index=False)
manifest={'repo':repo,'revision':rev,'name':name,'sha256':actual,'rows':len(frame),'first':int(frame.ts.min()),'last':int(frame.ts.max())}
(root/(symbol+'-1m-manifest.json')).write_text(json.dumps(manifest))
print('NATIVE_1M '+json.dumps(manifest))
