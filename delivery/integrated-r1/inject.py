import pathlib,sys,hashlib
s=pathlib.Path(sys.argv[1]).read_text()
assert hashlib.sha256(s.encode()).hexdigest()=='95758c79efc099565ff20b3a109e5c2cd41b2862aa7fe35eaef38063fce5fd6c'
bundle=pathlib.Path(sys.argv[2]).read_text().replace('</script','<\\/script')
needle='    return Object.freeze({ applicationBootstrap, chart, state, journalState });\n  }\n  startBrowserApp(window,'
assert s.count(needle)==1
s=s.replace(needle,'    const integratedR1 = window2.__CAIntegratedR1.mount({document,state,enabled:OKX_PREVIEW,fetchSnapshot:(symbol,interval,opts)=>OkxRestAdapter2.fetchSnapshot(symbol,interval,opts)});\n    if(new URLSearchParams2(location.search).get("test")==="1") window2.__CAIntegratedR1Test=integratedR1;\n'+needle)
assert s.count('<head>')==1
s=s.replace('<head>','<head>\n<script>'+bundle+'</script>',1)
pathlib.Path(sys.argv[3]).write_text(s)
print('Integrated HTML SHA256',hashlib.sha256(s.encode()).hexdigest())
