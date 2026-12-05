from pathlib import Path
coins=["SOLUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","LINKUSDT","AVAXUSDT"]
# Only replace the explicit CLI allowlists in the generated historical harness.
for filename in ('native-upper.py','native-lower.py','frozen/tools/holdout/replay.mjs'):
 p=Path(filename);s=p.read_text();old="['BTCUSDT','ETHUSDT']"
 assert s.count(old)==1,(filename,s.count(old))
 p.write_text(s.replace(old,repr(coins)))
