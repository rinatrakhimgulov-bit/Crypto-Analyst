# Download only the two third-party files at one resolved dataset revision.
# No exchange API, no credentials. Manifest records actual revision and bytes.
import hashlib,json,pathlib,sys
import pandas as pd
from huggingface_hub import HfApi,hf_hub_download
root=pathlib.Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
repo="rogerdehe/klines-bybit"
revision="dcd8961f2c7672803ea7622329bc8dcb49fd9096"  # exact V22 archive revision
assert revision and len(revision)==40
manifest={"repo":repo,"revision":revision,"files":[]}
for base in ("BTC","ETH"):
    name=f"futures/5m/{base}_USDT_USDT.parquet"
    p=pathlib.Path(hf_hub_download(repo,name,repo_type="dataset",revision=revision))
    expected={"BTC":"e6b65208a8db34d364c5a3dbe47e28a7735dc5c2c35b263c8fc0c72695e1ffdf","ETH":"2835bfa61c6be4e5736d765846cfdcb9e04c974aca87ce93909b5691ee93b538"}[base]
    assert hashlib.sha256(p.read_bytes()).hexdigest()==expected, "5m archive byte hash mismatch"
    frame=pd.read_parquet(p,columns=["date","open","high","low","close"])
    date=pd.to_datetime(frame.pop("date"),utc=True)
    frame.insert(0,"ts",date.astype("int64")//1000000)
    # pandas may use non-nanosecond datetime units; enforce milliseconds explicitly.
    frame["ts"]=date.astype("datetime64[ns, UTC]").astype("int64")//1000000
    frame=frame.sort_values("ts")
    assert not frame.ts.duplicated().any()
    assert (frame.ts%300000==0).all()
    assert len(frame)>0
    dest=root/f"{base}USDT_5.csv"
    frame.to_csv(dest,index=False)
    manifest["files"].append({"name":name,"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"csvSha256":hashlib.sha256(dest.read_bytes()).hexdigest(),"rows":len(frame),"first":int(frame.ts.min()),"last":int(frame.ts.max())})
(root/"five-minute-manifest.json").write_text(json.dumps(manifest,indent=2))
print(json.dumps(manifest))
