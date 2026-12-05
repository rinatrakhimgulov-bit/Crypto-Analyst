import pathlib,sys,hashlib
s=pathlib.Path(sys.argv[1]).read_text()
assert hashlib.sha256(s.encode()).hexdigest()=='95758c79efc099565ff20b3a109e5c2cd41b2862aa7fe35eaef38063fce5fd6c'
bundle=pathlib.Path(sys.argv[2]).read_text().replace('</script','<\\/script')
needle='    return Object.freeze({ applicationBootstrap, chart, state, journalState });\n  }\n  startBrowserApp(window,'
assert s.count(needle)==1
s=s.replace(needle,'    const integratedR1 = window2.__CAIntegratedR1.mount({document,state,enabled:OKX_PREVIEW,fetchSnapshot:(symbol,interval,opts)=>OkxRestAdapter2.fetchSnapshot(symbol,interval,opts)});\n    if(new URLSearchParams2(location.search).get("test")==="1") window2.__CAIntegratedR1Test=integratedR1;\n'+needle)
assert s.count('<head>')==1
s=s.replace('<head>','<head>\n<script>'+bundle+'</script>',1)

# Presentation cleanup only: retain legacy nodes for internal renderers.
legacy='<section class="card">\n          <div class="card-header">\n            <span class="card-title">Аналитическое решение (базовое)</span>'
assert s.count(legacy)==1
bridge='<section class="card" id="spotDecisionLink"><h3>B7 · LONG / SHORT</h3><p class="meta">Гипотезы LONG и SHORT и умный калькулятор находятся в разделе «Сценарии».</p><button class="btn" type="button" id="openSpotFromDecision" onclick="document.getElementById(\'scenariosTabBtn\').click()">Открыть B7 и калькулятор</button></section>'
s=s.replace(legacy,bridge+legacy.replace('<section class="card">','<section class="card" id="legacyBasicDecision" aria-hidden="true">',1),1)
s=s.replace('<head>','<head>\n<style id="legacyDecisionVisibility">#legacyBasicDecision,#manualRiskPlanner,#mtfRiskDraftActions{display:none!important}</style>',1)

pathlib.Path(sys.argv[3]).write_text(s)
print('Integrated HTML SHA256',hashlib.sha256(s.encode()).hexdigest())
