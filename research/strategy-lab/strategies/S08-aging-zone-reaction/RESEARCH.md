# Журнал исследований S08

2026-12-02: Существующий эксперимент F: реакция от заранее выбранной зоны AGING (11–20 свечей после последнего касания); исходная выборка 153 сделки, +0,204R при 16 bps, обнаружено постфактум. Не новая подтверждённая стратегия.

Каждая запись: дата, commit, версия правила, источник/период, количество сделок, TP/SL/timeout, E при 0/16/32bps, зависимость по монетам/кварталам, ограничения и решение. Запрещено удалять отрицательные результаты или менять правило без новой версии.

## 2026-12-02 — AGING subgroup audit completed
Run [46894456381](https://github.com/rinatrakhimgulov-bit/Crypto-Analyst/actions/runs/46894456381), F commit 68b0c63137ba7029cff74b18b965e84b0d57b8da. n=153, 65 TP/87 SL/1 timeout; net16=0.204411, net32=0.119411; 16 of 25 symbols positive, after removing top3 net16=0.145677. H1 +0.472532R; H2 -0.081825R. All exploratory joint calendar block intervals include zero. Decision PRIORITY_CANDIDATE, freeze AGING 11..20 bars before new period test; no threshold mining. IMPORTANT original results are a retrospective subset of all-zone cooldown, not a standalone AGING-only strategy. Future tests must report unchanged subset and distinct standalone scheduling separately; never claim identical performance. 
