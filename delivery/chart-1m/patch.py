import sys,hashlib,pathlib
src=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);raw=src.read_bytes();assert hashlib.sha256(raw).hexdigest()=='a254a5614e063e685b161fb52a5218727ffcb06f8be1129f695f0aa9915e8302','wrong frozen build'
s=raw.decode('utf-8')
def replace(a,b,count=1):
 global s
 n=s.count(a);assert n==count,(a,n,count);s=s.replace(a,b)
replace('<button type="button" data-tf="5">5M</button>','<button type="button" data-tf="1">1M</button>\n          <button type="button" data-tf="5">5M</button>')
replace('["5", "15", "60", "240", "D"]','["1", "5", "15", "60", "240", "D"]',3)
replace('["5", "15"]','["1", "5", "15"]',2)
replace('{ "5": "5m", "15": "15m", "60": "1h", "240": "4h", D: "1d" }','{ "1": "1m", "5": "5m", "15": "15m", "60": "1h", "240": "4h", D: "1d" }',3)
replace('STEP2 = { "5": 3e5, "15": 9e5','STEP2 = { "1": 6e4, "5": 3e5, "15": 9e5')
replace('BAR = { "5": "5m",','BAR = { "1": "1m", "5": "5m",')
replace('if (timeframe === "5m" && provider.provider_id !== "okx-v5-rest") throw Error("5M_OKX_ONLY");','if (timeframe === "1m" && provider.provider_id !== "okx-v5-rest") throw Error("1M_OKX_ONLY");\n      if (timeframe === "5m" && provider.provider_id !== "okx-v5-rest") throw Error("5M_OKX_ONLY");')
replace('const TF_MS = { "5m": 3e5,','const TF_MS = { "1m": 6e4, "5m": 3e5,')
replace('max_market_series_lag_ms_by_timeframe: Object.freeze({ "5m": 0,','max_market_series_lag_ms_by_timeframe: Object.freeze({ "1m": 0, "5m": 0,')
replace('minimum_required_count_by_timeframe: Object.freeze({ "5m": 100,','minimum_required_count_by_timeframe: Object.freeze({ "1m": 100, "5m": 100,')
replace('if (timeframe === "5m") {\n              decision = "WAIT";','if (timeframe === "1m") {\n              decision = "WAIT";\n              reasons.unshift("1M: режим графика, самостоятельный сигнал не разрешён.");\n            }\n            if (timeframe === "5m") {\n              decision = "WAIT";')
replace('if (state.interval === "5") return false;','if (state.interval === "1" || state.interval === "5") return false;')
replace('if (interval === "5") return "5M";','if (interval === "1") return "1M";\n      if (interval === "5") return "5M";')
replace('intervalToMs: (interval) => OKX_PREVIEW && interval === "5" ? 3e5 : BybitAdapter3.intervalToMs(interval),','intervalToMs: (interval) => OKX_PREVIEW && interval === "1" ? 6e4 : OKX_PREVIEW && interval === "5" ? 3e5 : BybitAdapter3.intervalToMs(interval),')
replace('function runB2Analysis(dataset) {\n          const snapshot','function runB2Analysis(dataset) {\n          if (dataset?.interval === "1") return { status: "BLOCKED", stage: "CHART_ONLY", reasons: ["1M_CHART_ONLY"] };\n          const snapshot')
out.write_bytes(s.encode('utf-8'));print('1M preview SHA256:',hashlib.sha256(out.read_bytes()).hexdigest())
assert hashlib.sha256(out.read_bytes()).hexdigest()=='95758c79efc099565ff20b3a109e5c2cd41b2862aa7fe35eaef38063fce5fd6c'
