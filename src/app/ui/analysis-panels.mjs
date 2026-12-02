export function createAnalysisPanels({document,fmtPrice,fmtUtc,renderKvRows,Date}){
    function resetB7Panel(message = 'Ожидание данных') {
      const status = document.getElementById('b7Status');
      const list = document.getElementById('b7SetupList');
      if (!status || !list) return;
      status.textContent = message;
      status.className = 'meta status-warn';
      renderKvRows(list, [{ k: 'Сценарии', v: '—' }, { k: 'Допуск', v: 'Ожидание B1/B2' }]);
    }

    function resetTechnicalVisionPanel(message = 'Ожидание данных') {
      const status = document.getElementById('technicalVisionStatus');
      const list = document.getElementById('technicalVisionList');
      if (!status || !list) return;
      status.textContent = message;
      status.className = 'meta status-warn';
      renderKvRows(list, [
        { k: 'Решение', v: 'WAIT · нет актуального результата' },
        { k: 'Сценарий', v: '—' },
        { k: 'Причина', v: 'Ожидание B1/B2' },
        { k: 'Полномочия', v: 'RESEARCH_ONLY · торговое решение не изменяется' }
      ]);
    }

    function renderStageBAvwap(result){
      const status=document.getElementById('stageBAvwapStatus'),list=document.getElementById('stageBAvwapRows');
      if(!status||!list)return;
      if(result?.status!=='VALID'){status.textContent='Недоступно · '+(result?.reason||'ожидание данных');list.replaceChildren();return;}
      status.textContent=result.symbol+' · '+result.timeframe.toUpperCase()+' · '+result.anchors.length+' якорей · только контекст';
      const names={MAJOR_SWING_HIGH:'Крупный хай',MAJOR_SWING_LOW:'Крупный лоу',VOLUME_SPIKE:'Всплеск объёма'};
      const rows=result.anchors.map(a=>({k:names[a.kind]||a.kind,v:fmtPrice(a.value)+' · закрытие '+(a.position==='ABOVE'?'выше':a.position==='BELOW'?'ниже':'на уровне')+' · '+a.close_distance_pct.toFixed(2)+'% · якорь '+new Date(a.anchor_open_time_ms).toLocaleString('ru-RU')+' · доступен '+new Date(a.anchor_known_at_ms).toLocaleString('ru-RU')}));
      for(const x of result.excluded)rows.push({k:names[x.kind]||x.kind,v:'Исключён · '+x.reason});
      renderKvRows(list,rows.length?rows:[{k:'Якоря',v:'Нет подходящих событий'}]);
    }
    function renderStageBHeatmap(result){
      const status=document.getElementById('stageBHeatmapStatus'),rows=document.getElementById('stageBHeatmapRows');
      if(!status||!rows)return;
      rows.replaceChildren();
      if(result?.status!=='VALID'){status.textContent='Недоступно · '+(result?.reason||'ожидание данных');return;}
      status.textContent=result.symbol+' · '+result.timeframe.toUpperCase()+' · закрытие '+fmtPrice(result.close)+' · '+result.bins.length+' полос';
      const max=Math.max(1,...result.bins.map(b=>b.episodes));
      const addText=(s)=>{const div=document.createElement('div');div.textContent=s;div.style.fontSize='12px';return div;};
      for(const side of ['ABOVE','BELOW']){
        if(side==='BELOW'){
          const marker=addText('Последнее закрытие: '+fmtPrice(result.close));marker.style.fontWeight='bold';rows.append(marker);
        }
        const bins=result.bins.filter(b=>b.side===side);
        if(!bins.length){rows.append(addText(side==='ABOVE'?'Выше: нет экстремумов в диапазоне':'Ниже: нет экстремумов в диапазоне'));continue;}
        for(const b of bins){
          const line=document.createElement('div');line.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) 64px;gap:6px;align-items:center;font-size:12px';
          const label=addText(fmtPrice(b.lower_bound)+'–'+fmtPrice(b.upper_bound)+' · H'+b.highs+'/L'+b.lows+' · эп. '+b.episodes);
          const track=document.createElement('div');track.style.cssText='height:9px;border-radius:3px;background:rgba(127,127,127,.15);overflow:hidden';
          const fill=document.createElement('div');fill.style.cssText='height:100%;background:#c59b4e;width:'+Math.round(b.episodes/max*100)+'%';
          track.append(fill);line.append(label,track);rows.append(line);
        }
      }
    }

    function resetB2Panel(message = 'Ожидание данных') {
      const status = document.getElementById('b2Status');
      const list = document.getElementById('b2StructureList');
      if (!status || !list) return;
      status.textContent = message;
      status.className = 'meta status-warn';
      renderKvRows(list, [
        { k: 'Структура', v: '—' },
        { k: 'Пивоты', v: '—' },
        { k: 'BOS / CHoCH', v: '—' },
        { k: 'Зоны S/R', v: '—' },
        { k: 'Ретесты', v: '—' },
        { k: 'MTF', v: 'Исследовательская проверка по запросу' }
      ]);
      renderStageBHeatmap(null);
      renderStageBAvwap(null);
      resetAdvancedAnalyticsPanel(message);
      resetTechnicalVisionPanel(message);
      renderAvwapPanel(null);
    }

    function renderAvwapPanel(result) {
      const status=document.getElementById('avwapStatus'),list=document.getElementById('avwapList');
      if(!status||!list)return;
      const a=result && result.status==='VALID' && result.avwap;
      if(!a||!['VALID','PARTIAL'].includes(a.status)){
        status.textContent=a?'BLOCKED · '+(a.reason||'VWAP'):'Ожидание данных';status.className='meta status-warn';
        renderKvRows(list,[{k:'Якоря',v:'Нет допущенных данных'}]);return;
      }
      status.textContent=a.status+' · '+a.display.length+' линий';status.className='meta status-ok';
      const rows=[{k:'Режим',v:(a.session_mode==='RESEARCH_RESTORED_LOCAL'?'Восстановлен локально':'Сессионный')+' · '+a.bootstrap_reason},{k:'Контрольная точка',v:({SAVED_LOCAL:'Сохранена',SIZE_LIMIT:'Лимит размера',WRITE_FAILED:'Хранилище недоступно или переполнено',UNAVAILABLE:'Хранилище недоступно',NEWER_CHECKPOINT_PRESENT:'Есть более новая запись',NO_CHECKPOINT:'Нет записи'}[a.checkpoint_storage]||'—')+(a.checkpoint_restore?' · '+a.checkpoint_restore:'')},{k:'Активных / история',v:a.active.length+' / '+a.history.length},{k:'Начало сессии UTC',v:fmtUtc(a.bootstrap_at)}];
      if(a.bootstrap_reason==='GAP_REBOOTSTRAP'||a.bootstrap_reason==='BOUNDED_HISTORY_REBOOTSTRAP'||(a.checkpoint_restore&&a.checkpoint_restore!=='RESTORED'&&a.checkpoint_restore!=='OTHER_SCOPE'))rows.push({k:'Неполная история',v:'Непрерывность якорей не подтверждена; прежние зоны не восстановлены',cls:'status-warn'});
      for(const id of a.display){const l=a.active.find(x=>x.anchorId===id);if(!l)continue;
        rows.push({k:l.type+' · '+l.sourceModule,v:fmtPrice(l.vwap)+' · '+l.direction+' · '+l.status});
        rows.push({k:'Источник / доступность UTC',v:fmtUtc(l.sourceAt-500)+' / '+fmtUtc(l.availableAt)});
        rows.push({k:'Дистанция / объём',v:(Number.isFinite(l.distanceAtr)?l.distanceAtr.toFixed(2)+' ATR':'—')+' · '+(Number.isFinite(l.distancePct)?l.distancePct.toFixed(2)+'%':'—')+' · '+l.volumeBase.toFixed(2)+' base'});
        rows.push({k:'Событие / статус',v:l.sourceId+' · '+l.statusReason+' · '+(l.volumeStable?'VOLUME_STABLE':'VOLUME_UNVERIFIED')});
      }
      const c=a.context,number=x=>Number.isFinite(x)?x.toFixed(2):'—';
      if(c){
        const s=c.squeeze,v=c.volume,p=c.profile,b=c.latest_break_volume,r=c.retest_volume;
        rows.push({k:'Волатильность Squeeze',v:s?.status==='VALID'?s.state+' · '+s.duration_bars+' баров'+(s.duration_left_censored?' (неполная история)':'')+' · '+(s.event||'нет перехода')+' · направление не определено':s?.reason||'Нет данных'});
        rows.push({k:'Текущая активность объёма',v:v?.status==='VALID'?v.activity+' · '+number(v.base_volume_ratio)+'x base / '+number(v.quote_volume_ratio)+'x quote · '+v.price_response:v?.reason||'Нет данных'});
        rows.push({k:'Объём последнего структурного пробоя',v:b?.metrics?b.event_type+' · '+fmtUtc(b.metrics.at)+' · '+number(b.metrics.base_ratio)+'x base / '+number(b.metrics.quote_ratio)+'x quote (к медиане предыдущих 20)': 'Нет доступного события'});
        rows.push({k:'Ретест / объём пробоя',v:r?'Касание '+number(r.touch_base_ratio)+'x / '+number(r.touch_quote_ratio)+'x; подтверждение '+number(r.confirm_base_ratio)+'x / '+number(r.confirm_quote_ratio)+'x · '+fmtUtc(r.confirmedAt):'Нет подтверждённого ретеста исходной зоны в доступной истории'});
        rows.push({k:'Volume Profile (приближение)',v:p?.status==='VALID'?'POC '+fmtPrice(p.poc)+' · OHLC-оценка, не точный объём по ценам':p?.reason||'Нет данных'});
      }
      renderKvRows(list,rows);
    }

    function renderB2Panel(result) {
      const status = document.getElementById('b2Status');
      const list = document.getElementById('b2StructureList');
      if (!status || !list) return;
      if (!result || result.status !== 'VALID') {
        status.textContent = result ? 'BLOCKED · ' + (result.stage || 'B2') : 'Нет результата';
        status.className = 'meta status-err';
        const reasons = result && Array.isArray(result.reasons) ? result.reasons.join(', ') : 'B2_RESULT_MISSING';
        renderKvRows(list, [
          { k: 'Допуск', v: 'Заблокирован', cls: 'status-err' },
          { k: 'Причина', v: reasons, cls: 'status-warn' },
          { k: 'MTF', v: 'Исследовательская проверка по запросу' }
        ]);
        renderStageBHeatmap(null);
        renderStageBAvwap(null);
        renderTechnicalVisionPanel(result);
        return;
      }
      renderStageBHeatmap(result.levelHeatmap);
      renderStageBAvwap(result.anchoredVwap);
      const p = result.projection;
      const lastEvent = (p.structure_events || []).slice().sort((a, b) => b.visible_at_ms - a.visible_at_ms)[0];
      const retestCounts = {};
      for (const life of p.retest_lifecycles || []) retestCounts[life.status] = (retestCounts[life.status] || 0) + 1;
      const retestSummary = Object.entries(retestCounts).map(([k, v]) => k.replace('RETEST_', '') + ': ' + v).join(' · ') || 'Нет подтверждённых событий';
      const h = result.trendlines;
      const hLines = h && h.status === 'VALID' && Array.isArray(h.lines) ? h.lines : [];
      const hStates = {};
      for (const line of hLines) hStates[line.state] = (hStates[line.state] || 0) + 1;
      const supportRayCount = hLines.filter(x => x.type.endsWith('_SUPPORT')).length;
      const resistanceRayCount = hLines.filter(x => x.type.endsWith('_RESISTANCE')).length;
      const multi=result.multiScaleSwings;
      const majorText=type=>{
        const item=multi?.status==='VALID'?multi.pivots.filter(p=>p.classification==='MAJOR'&&p.type===type).at(-1):null;
        return item?fmtPrice(item.price)+' · подтверждён '+new Date(item.classification_available_at_ms).toLocaleString('ru-RU'):'Нет подтверждённого';
      };
      const hSummary = h && h.status === 'VALID'
        ? hLines.length + ' линий · ' + supportRayCount + ' поддержек · ' +
          resistanceRayCount + ' сопротивлений · ' +
          (Object.entries(hStates).map(([k,v]) => k + ': ' + v).join(' · ') || 'нет линий')
        : 'BLOCKED · ' + ((h && h.admission && h.admission.reasons || []).map(x => x.code).join(', ') || 'нет результата');
      status.textContent = 'VALID · ' + result.timeframe.toUpperCase();
      status.className = 'meta status-ok';
      renderKvRows(list, [
        { k: 'Структура', v: result.b2c.structure_state || 'UNESTABLISHED' },
        { k: 'Активные экстремумы', v: String(p.swing_markers.length) },
        { k: 'Масштаб экстремумов (эксперимент)', v: multi?.status==='VALID'?'Локальные: '+multi.diagnostics.local_only+' · средние: '+multi.diagnostics.intermediate_only+' · крупные: '+multi.diagnostics.major:'Недоступно' },
        { k: 'Последний крупный хай', v: majorText('SWING_HIGH') },
        { k: 'Последний крупный лоу', v: majorText('SWING_LOW') },
        { k: 'Неоднозначные экстремумы', v: String(p.ambiguous_pivots.length) },
        { k: 'Последнее событие', v: lastEvent ? lastEvent.event_type + ' · ' + (lastEvent.direction || '') : 'Нет подтверждённого BOS/CHoCH' },
        { k: 'Зоны S/R', v: String(p.zones.length) + ' подтверждённых · ' + String(p.candidate_levels.length) + ' кандидатов' },
        { k: 'Линии тренда B2-H', v: hSummary, cls: h && h.status === 'VALID' ? 'status-ok' : 'status-warn' },
        { k: 'Кандидаты B2-H', v: h && h.status === 'VALID' ? String(h.diagnostics.candidate_count) + ' · ' + String(h.diagnostics.selected_line_count) + ' отобрано' : 'Не оценены' },
        { k: 'Ретесты', v: retestSummary },
        { k: 'Время меток', v: 'P — подтверждение pivot · E — доступность события' },
        { k: 'MTF', v: 'Только анализ по запросу · без торгового допуска', cls: 'status-warn' }
      ]);
      renderTechnicalVisionPanel(result);
    }

    function renderB7Panel(result) {
      const status = document.getElementById('b7Status');
      const list = document.getElementById('b7SetupList');
      if (!status || !list) return;
      if (!result || result.status !== 'VALID') {
        const reasons = result && result.admission && Array.isArray(result.admission.reasons)
          ? result.admission.reasons.map(item => item.code || 'B7_BLOCKED').join(', ')
          : 'B7_RESULT_UNAVAILABLE';
        status.textContent = 'BLOCKED';
        status.className = 'meta status-err';
        renderKvRows(list, [
          { k: 'Допуск', v: 'Заблокирован', cls: 'status-err' },
          { k: 'Причина', v: reasons, cls: 'status-warn' },
          { k: 'Влияние на LONG/SHORT/WAIT', v: 'Нет · решение не изменяется' }
        ]);
        return;
      }
      const candidates = Array.isArray(result.setup_candidates) ? result.setup_candidates : [];
      status.textContent = 'VALID · ' + candidates.length;
      status.className = 'meta ' + (candidates.length ? 'status-ok' : 'status-warn');
      const rows = [
        { k: 'Результат', v: candidates.length ? 'Найдены сценарии-кандидаты' : 'Подтверждённых сценариев нет' },
        { k: 'Подтверждённые', v: String(result.diagnostics && result.diagnostics.confirmed_count || 0) },
        { k: 'Ожидающие', v: String(result.diagnostics && result.diagnostics.pending_count || 0) },
        { k: 'Влияние на LONG/SHORT/WAIT', v: 'Нет · решение не изменяется' }
      ];
      for (const candidate of candidates.slice(-5).reverse()) {
        const typeLabel = candidate.setup_type === 'BREAKOUT_RETEST' ? 'Пробой + ретест' :
          candidate.setup_type === 'FALSE_BREAKOUT_RECLAIM' ? 'Ложный пробой + возврат' :
          candidate.setup_type === 'TREND_CONTINUATION_AFTER_CORRECTION' ? 'Продолжение тренда после коррекции' : candidate.setup_type;
        const statusLabel = candidate.status === 'CONFIRMED' ? 'Подтверждён' : 'Ожидает подтверждения';
        rows.push({
          k: typeLabel + ' · ' + candidate.direction + ' · ' + statusLabel,
          v: candidate.explanation + (Number.isFinite(candidate.invalidation_level)
            ? ' Граница отмены: ' + fmtPrice(candidate.invalidation_level) + '.'
            : '') + ' Время доступности: ' + new Date(candidate.available_at_ms).toLocaleString('ru-RU')
        });
      }
      renderKvRows(list, rows);
    }


    // Context is a description of admitted B2-C and regime packets, not an entry rule.
    function describeTechnicalVisionContext(vision) {
      if (!vision || vision.status !== 'VALID' || !vision.structure || !vision.structure.available) {
        return 'Недоступен';
      }
      const state = vision.structure.state;
      const structureBias = state === 'UP' ? 'BULLISH' : state === 'DOWN' ? 'BEARISH' : null;
      const regimeBias = vision.market_regime && vision.market_regime.directional_bias;
      const regimeDirectional = regimeBias === 'BULLISH' || regimeBias === 'BEARISH';
      if (!structureBias) return regimeDirectional
        ? 'Структура не установлена · режим направленный'
        : 'Структурное направление не установлено';
      const direction = structureBias === 'BULLISH' ? 'Восходящая структура' : 'Нисходящая структура';
      if (regimeDirectional) return direction + (regimeBias === structureBias
        ? ' · режим согласован' : ' · режим противоречит');
      return direction + (regimeBias === 'NEUTRAL' ? ' · режим нейтрален' : ' · режим недоступен');
    }

    // Present independent questions, not a new directional or execution policy.
    function describeTechnicalVisionScenario(result) {
      const v = result && result.technicalVision;
      const unknown = { maturity: 'Недоступна', readiness: 'Недоступна', uncertainty: 'Недостаточно данных' };
      if (!v || v.status !== 'VALID') return unknown;
      const sameScope = p => p && p.status === 'VALID' &&
        p.snapshot_id === v.snapshot_id && p.symbol === v.symbol &&
        p.timeframe === v.timeframe && p.analysis_as_of_ms === v.analysis_as_of_ms &&
        typeof v.snapshot_id === 'string' && Number.isSafeInteger(v.analysis_as_of_ms);
      const s = result.shadowDecision;
      const e = result.entryReadiness;
      const directional = ['LONG','SHORT'].includes(v.vision_decision);
      const selected = directional && typeof v.selected_setup_id === 'string' && v.selected_setup_id.length > 0;
      const candidates = sameScope(s) && Array.isArray(s.decisions) ? s.decisions : null;
      const selectedRows = selected && candidates ? candidates.filter(x => x && x.setup_id === v.selected_setup_id) : [];
      const match = selectedRows.length === 1 && selectedRows[0].direction === v.vision_decision &&
        selectedRows[0].setup_status === 'CONFIRMED' && selectedRows[0].shadow_state === 'ALIGNED' &&
        Number.isSafeInteger(selectedRows[0].available_at_ms) && selectedRows[0].available_at_ms <= v.analysis_as_of_ms
        ? selectedRows[0] : null;
      let maturity = 'Нет выбранного подтверждённого сценария';
      if (selected) maturity = match ? 'Подтверждён B7 · контекст согласован' : 'Связь сценария с подтверждением недоступна';
      else if (candidates) {
        const counts = { PENDING: 0, WATCH: 0, ALIGNED: 0, CONFLICT: 0, UNCONFIRMED: 0 };
        for (const c of candidates) if (c && Object.hasOwn(counts,c.shadow_state)) counts[c.shadow_state]++;
        maturity += ' · ожидание: '+counts.PENDING+' · наблюдение: '+counts.WATCH+
          ' · согласованы: '+counts.ALIGNED+' · конфликт: '+counts.CONFLICT+' · не подтверждены: '+counts.UNCONFIRMED;
      }
      let readiness = 'WAIT · нет выбранного сценария';
      if (selected) {
        const rows = sameScope(e) && Array.isArray(e.assessments) ? e.assessments.filter(x => x && x.setup_id === v.selected_setup_id) : [];
        const a = rows.length === 1 ? rows[0] : null;
        const valid = match && a && a.direction === v.vision_decision && a.setup_status === match.setup_status &&
          a.shadow_state === match.shadow_state && a.available_at_ms === match.available_at_ms &&
          v.invalidation && v.invalidation.setup_id === v.selected_setup_id && Number.isFinite(v.invalidation.level) &&
          v.invalidation.level > 0;
        if (!valid) readiness = 'Недоступна · нет согласованной оценки выбранного сценария';
        else if (a.status === 'MANUAL_REVIEW' && a.structural_invalidation_level === v.invalidation.level)
          readiness = 'MANUAL_REVIEW · только ручная проверка, не сигнал входа';
        else if (a.status === 'INVALIDATED') readiness = 'INVALIDATED · сценарий отменён';
        else if (a.status === 'WAIT') readiness = 'WAIT · '+(Array.isArray(a.reason_codes) ? a.reason_codes.join(', ') : 'условия не подтверждены');
        else readiness = 'Недоступна · оценка не подтверждена';
      }
      const flags = Array.isArray(v.uncertainty_factors) ? v.uncertainty_factors.join(', ') : '';
      return { maturity, readiness, uncertainty: (flags || 'Дополнительные факторы не указаны')+' · вероятность не откалибрована' };
    }

    function renderTechnicalVisionPanel(result) {
      const status = document.getElementById('technicalVisionStatus');
      const list = document.getElementById('technicalVisionList');
      if (!status || !list) return;
      const vision = result && result.technicalVision;
      if (!vision || vision.status !== 'VALID') {
        const reasons = vision && vision.admission && Array.isArray(vision.admission.reasons)
          ? vision.admission.reasons.map(x => x.code).join(', ')
          : 'TECHNICAL_VISION_RESULT_UNAVAILABLE';
        status.textContent = 'BLOCKED';
        status.className = 'meta status-err';
        renderKvRows(list, [
          { k: 'Решение', v: 'WAIT', cls: 'status-warn' },
          { k: 'Допуск', v: 'Заблокирован', cls: 'status-err' },
          { k: 'Причина', v: reasons },
          { k: 'Полномочия', v: 'RESEARCH_ONLY · основное решение не изменяется' }
        ]);
        return;
      }
      const scenarioView = describeTechnicalVisionScenario(result);
      const selected = vision.selected_setup_id || 'Нет однозначного подтверждённого сценария';
      const shadow = result.shadowDecision && result.shadowDecision.status === 'VALID'
        ? result.shadowDecision.decisions.find(x => x.setup_id === vision.selected_setup_id)
        : null;
      const inv = vision.invalidation && Number.isFinite(vision.invalidation.level)
        ? fmtPrice(vision.invalidation.level) + ' · ' + vision.invalidation.source
        : 'Не определён';
      const score = vision.scores
        ? 'LONG ' + vision.scores.long + ' / SHORT ' + vision.scores.short
        : 'Недоступно';
      const rows = [
        { k: 'Контекст рынка (не вход)', v: describeTechnicalVisionContext(vision) },
        { k: 'Исследовательское решение', v: vision.vision_decision + ' · ' + vision.decision_reason,
          cls: vision.vision_decision === 'WAIT' ? 'status-warn' : 'status-ok' },
        { k: 'Состояние сценария (B7 / Shadow)', v: scenarioView.maturity },
        { k: 'Готовность к ручной проверке', v: scenarioView.readiness },
        { k: 'Выбранный B7 setup_id', v: selected },
        { k: 'Shadow', v: shadow ? shadow.shadow_state + ' · ' + shadow.setup_id : 'Нет привязанного подтверждения' },
        { k: 'Оценка факторов', v: score },
        { k: 'Режим рынка', v: vision.market_regime
          ? (vision.market_regime.regime || 'UNKNOWN') + ' · ' + (vision.market_regime.directional_bias || 'NEUTRAL')
          : 'Недоступен' },
        { k: 'Структура B2-C', v: vision.structure && vision.structure.available
          ? vision.structure.state + ' · ' + (vision.structure.bias || 'без смещения')
          : 'Недоступна' },
        { k: 'Импульс', v: vision.impulse
          ? (vision.impulse.classification || 'UNKNOWN') + ' · ' + (vision.impulse.direction || 'NEUTRAL')
          : 'Нет подтверждённого импульса' },
        { k: 'Линии B2-H', v: vision.trendlines && vision.trendlines.available
          ? 'Всего: ' + vision.trendlines.ray_count + ' · подтверждено касаний: ' +
            vision.trendlines.confirmed_touch_count + ' · сломано: ' + vision.trendlines.broken_count
          : 'Недоступны' },
        { k: 'Оценено пробоев', v: String(vision.active_breakouts_retests ? vision.active_breakouts_retests.count : 0) },
        { k: 'Инвалидация сценария', v: inv },
        { k: 'Неопределённость', v: scenarioView.uncertainty },
        { k: 'Полномочия', v: 'RESEARCH_ONLY · LONG/SHORT/WAIT основного ядра не изменяется' }
      ];
      status.textContent = 'VALID · сценарий: ' + vision.vision_decision;
      status.className = 'meta status-warn';
      renderKvRows(list, rows);
    }

    function resetAdvancedAnalyticsPanel(message = 'Ожидание данных') {
      const status = document.getElementById('advancedAnalyticsStatus');
      const list = document.getElementById('advancedAnalyticsList');
      if (!status || !list) return;
      status.textContent = message;
      status.className = 'meta status-warn';
      renderKvRows(list, [
        { k: 'Режим рынка', v: '—' },
        { k: 'Ближайшая поддержка', v: '—' },
        { k: 'Ближайшее сопротивление', v: '—' },
        { k: 'Пробой', v: '—' },
        { k: 'Импульс / пролив', v: '—' },
        { k: 'Влияние на решение', v: 'Нет · LONG/SHORT/WAIT не изменяется' }
      ]);
    }

    function renderAdvancedAnalyticsPanel(result) {
      const status = document.getElementById('advancedAnalyticsStatus');
      const list = document.getElementById('advancedAnalyticsList');
      if (!status || !list) return;
      const pipeline = result && result.causalEvidence;
      if (!result || result.status !== 'VALID') {
        const pipelineReasons = pipeline && pipeline.admission && Array.isArray(pipeline.admission.reasons)
          ? pipeline.admission.reasons.map(item => item.code).join(', ')
          : '';
        status.textContent = 'BLOCKED · ' + (result && result.stage ? result.stage : 'B2');
        status.className = 'meta status-err';
        renderKvRows(list, [
          { k: 'Допуск', v: 'Аналитические признаки недоступны', cls: 'status-warn' },
          { k: 'Причина', v: result && result.reasons && result.reasons.length ? result.reasons.join(', ') : (pipelineReasons || 'B2_RESULT_MISSING') },
          { k: 'Влияние на решение', v: 'Нет · LONG/SHORT/WAIT не изменяется' }
        ]);
        return;
      }
      const regime = result.regime;
      const zone = result.zoneContext;
      const quality = result.breakoutQuality;
      const impulse = result.impulse;
      const regimeText = regime && regime.status === 'VALID'
        ? regime.regime + ' · ' + regime.directional_bias + ' · ' + regime.evidence_alignment
        : (regime ? regime.status + ' · ' + ((regime.reasons || []).join(', ') || 'Нет достаточных данных') : 'Нет результата');
      const zoneText = (item) => item
        ? fmtPrice(item.lower_bound) + '–' + fmtPrice(item.upper_bound) +
          ' · ' + item.distance_atr.toFixed(2) + ' ATR · ' + item.freshness_status
        : 'Нет активной зоны рядом с ценой';
      const breakoutItems = quality && quality.status === 'VALID' ? quality.breakouts || [] : [];
      const latestBreakout = breakoutItems.slice().sort((a, b) =>
        b.breakout_candle_close_time_ms - a.breakout_candle_close_time_ms)[0];
      const breakoutText = latestBreakout
        ? latestBreakout.direction + ' · ' + latestBreakout.quality_status +
          ' · ретест (реконструкция): ' + latestBreakout.retest_status
        : (quality && quality.status === 'VALID' ? 'Нет подтверждённых пробоев с зоной' : 'Недоступно · ' + (quality && quality.status || 'нет результата'));
      const retestAudit = result.avwap && ['VALID','PARTIAL'].includes(result.avwap.status) ? result.avwap.context?.retest_consistency : null;
      const retestAuditText = retestAudit
        ? 'Зафиксировано: '+retestAudit.observed+' · совпало: '+retestAudit.matched+' · изменилось: '+retestAudit.changed+' · вне пересчёта: '+retestAudit.absent+' · только реконструкция: '+retestAudit.reconstructedOnly
        : 'Нет доступного журнала зафиксированных зон';
      const shadow = result.shadowDecision;
      const shadowCounts = shadow && shadow.status === 'VALID' ? shadow.diagnostics : null;
      const shadowText = shadowCounts
        ? 'Кандидаты: ' + shadowCounts.confirmed_count + ' · согласованы: ' + shadowCounts.aligned_count +
          ' · конфликт: ' + shadowCounts.conflicted_count + ' · наблюдение: ' + shadowCounts.watch_count +
          ' · зоны: ' + (shadowCounts.zone_context_available ? 'есть' : 'нет') +
          ' · пробои: ' + (shadowCounts.breakout_quality_available ? 'есть' : 'нет')
        : 'Недоступно · ' + (shadow && shadow.admission && shadow.admission.reasons
          ? shadow.admission.reasons.map(x => x.code).join(', ') : 'нет результата');
      const shadowExamples = shadow && shadow.status === 'VALID'
        ? shadow.decisions.filter(x => x.setup_status === 'CONFIRMED').slice(0, 2).map(x =>
          x.direction + ': ' + x.shadow_state + ' · ' + x.reason_codes.slice(0, 3).join(', ')
        ).join(' | ')
        : '';
      const entryReadiness = result.entryReadiness;
      const entryReadinessText = entryReadiness && entryReadiness.status === 'VALID'
        ? 'Кандидаты: ' + entryReadiness.diagnostics.candidate_count +
          ' · ручная проверка: ' + entryReadiness.diagnostics.manual_review_count +
          ' · ожидание: ' + entryReadiness.diagnostics.wait_count +
          ' · инвалидировано: ' + entryReadiness.diagnostics.invalidated_count +
          ' · не торговая команда'
        : 'Недоступно · ' + (entryReadiness && entryReadiness.admission && entryReadiness.admission.reasons
          ? entryReadiness.admission.reasons.map(x => x.code).join(', ') : 'не выполнены prerequisites');
      const impulseEvent = impulse && impulse.status === 'VALID' ? impulse.event : null;
      const impulseText = impulseEvent
        ? impulseEvent.classification + ' · ' + impulseEvent.direction +
          ' · ' + impulseEvent.metrics.displacement_atr.toFixed(2) + ' ATR'
        : (impulse ? impulse.status + ' · ' + ((impulse.admission && impulse.admission.reasons || []).map(x => x.code).join(', ') || 'Нет результата') : 'Нет результата');
      const selection = zone && zone.status === 'VALID' ? zone.active_zone_selection : null;
      const nearestSupport = selection ? zoneText(selection.nearest_support) : 'Недоступно';
      const nearestResistance = selection ? zoneText(selection.nearest_resistance) : 'Недоступно';
      const relevance=result.zoneRelevance;
      const relevanceText=role=>relevance?.status==='VALID'
        ?relevance.selected.filter(z=>z.role===role).map(z=>fmtPrice(z.lower_bound)+'–'+fmtPrice(z.upper_bound)+' · '+z.independent_touches+' разнесённых касаний · '+z.distance_atr.toFixed(2)+' ATR').join(' | ')||'Нет зоны по экспериментальному фильтру'
        :'Недоступно · '+(relevance?.reason||'нет результата');
      const statusCount = quality && quality.status === 'VALID' ? breakoutItems.length : 0;
      const moduleStatuses = pipeline && pipeline.module_statuses ? pipeline.module_statuses : {};
      const unavailableModules = Object.entries(moduleStatuses)
        .filter(([, value]) => value.state !== 'VALID')
        .map(([key, value]) => key + ':' + value.state);
      const conflicts = pipeline && pipeline.directional_evidence && Array.isArray(pipeline.directional_evidence.conflicts)
        ? pipeline.directional_evidence.conflicts.map(item => item.code)
        : [];
      const moduleStatusText = pipeline && pipeline.status === 'BLOCKED'
        ? 'Не оценено: конвейер заблокирован'
        : (unavailableModules.length ? unavailableModules.join(', ') : 'Все подключённые модули VALID');
      const conflictsText = pipeline && pipeline.status === 'BLOCKED'
        ? 'Не оценено: конвейер заблокирован'
        : (conflicts.length ? conflicts.join(', ') : 'Явных противоречий нет');
      const pipelineText = pipeline
        ? pipeline.status + ' · ' + pipeline.completeness
        : 'Не собран';
      const pipelineReasons = pipeline && pipeline.status === 'BLOCKED' && pipeline.admission &&
        Array.isArray(pipeline.admission.reasons)
        ? pipeline.admission.reasons.map(item => item.code)
        : [];
      const provenance = pipeline && pipeline.provenance
        ? pipeline.provenance.provider_id + ' / ' + pipeline.provenance.venue + ' / ' + pipeline.snapshot_id
        : 'Нет подтверждённого B1 provenance';
      status.textContent = 'READ-ONLY · ' + result.timeframe.toUpperCase() + ' · ' + pipelineText;
      status.className = 'meta ' + (pipeline && pipeline.status === 'VALID' && pipeline.completeness === 'COMPLETE' && !conflicts.length
        ? 'status-ok' : 'status-warn');
      renderKvRows(list, [
        { k: 'Целостность причинного конвейера', v: pipelineText, cls: pipeline && pipeline.completeness === 'COMPLETE' ? '' : 'status-warn' },
        { k: 'Причины блокировки конвейера', v: pipelineReasons.length ? pipelineReasons.join(', ') : '—', cls: pipelineReasons.length ? 'status-warn' : '' },
        { k: 'B1 / происхождение данных', v: provenance },
        { k: 'Модули без допуска', v: moduleStatusText, cls: pipeline && pipeline.status === 'BLOCKED' ? 'status-warn' : '' },
        { k: 'Противоречия аналитики', v: conflictsText, cls: pipeline && pipeline.status === 'BLOCKED' || conflicts.length ? 'status-warn' : '' },
        { k: 'Режим рынка', v: regimeText, cls: regime && regime.regime === 'UNKNOWN' ? 'status-warn' : '' },
        { k: 'Ближайшая поддержка', v: nearestSupport },
        { k: 'Ближайшее сопротивление', v: nearestResistance },
        { k: 'Отбор B2-D · поддержки (эксперимент)', v: relevanceText('SUPPORT') },
        { k: 'Отбор B2-D · сопротивления (эксперимент)', v: relevanceText('RESISTANCE') },
        { k: 'Фильтр зон', v: relevance?.status==='VALID'?'Отобрано '+relevance.selected.length+' из '+relevance.evaluated.length+' · только контекст':'Нет допуска' },
        { k: 'Качество последнего пробоя', v: breakoutText },
        { k: 'Оценено пробоев', v: String(statusCount) },
        { k: 'Импульс / пролив', v: impulseText },
        { k: 'Shadow Decision Layer', v: shadowText, cls: shadowCounts && shadowCounts.conflicted_count ? 'status-warn' : '' },
        { k: 'Причины оценки сценариев', v: shadowExamples || 'Нет подтверждённых сценариев для детализации' },
        { k: 'Entry Readiness', v: entryReadinessText },
        { k: 'Интерпретация ретеста', v: 'Статус структуры, не самостоятельный сигнал LONG/SHORT. Историческая реконструкция не равна наблюдению в момент события' },
        { k: 'Проверка зафиксированных ретестов', v: retestAuditText, cls: !retestAudit || retestAudit.changed || retestAudit.absent ? 'status-warn' : '' },
        { k: 'Влияние на решение', v: 'Нет · LONG/SHORT/WAIT не изменяется' }
      ]);
    }


    return Object.freeze({resetB7Panel,resetTechnicalVisionPanel,renderStageBAvwap,renderStageBHeatmap,resetB2Panel,renderAvwapPanel,renderB2Panel,renderB7Panel,describeTechnicalVisionContext,describeTechnicalVisionScenario,renderTechnicalVisionPanel,resetAdvancedAnalyticsPanel,renderAdvancedAnalyticsPanel});
}
