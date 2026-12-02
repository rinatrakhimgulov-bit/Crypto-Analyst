export function createMtfReadOnlyController({document,state,B1MtfEngine,selectedMarketAdapter,MtfReadOnlyContext,renderKvRows,fmtPrice,fmtUtc,setTimeout,clearTimeout}){

    // Read-only, on-demand MTF observation. Not a calibrated live decision gate.
    const mtfReadOnlyCoordinator=B1MtfEngine.createCoordinator();
    const MTF_DIAGNOSTIC_SPREAD_MS=2000;
    let mtfReadOnlyExpiry=null,mtfReadOnlyGeneration=0;
    function setMtfReadOnlyText(text){
      const el=document.getElementById('mtfReadOnlyStatus');if(el)el.textContent=text;
    }
    function renderMtfProfiles(profiles,message='Ожидание проверки MTF'){
      const list=document.getElementById('mtfProfileList');if(!list)return;
      if(!Array.isArray(profiles)){renderKvRows(list,[{k:'Volume Profile',v:message}]);return;}
      const rows=[];
      for(const p of profiles){
        const label=p.parent_timeframe.toUpperCase()+' / '+p.lower_timeframe.toUpperCase();
        if(p.status!=='VALID'){rows.push({k:label,v:'Нет допуска · '+p.reason,cls:'status-warn'});continue;}
        const r=p.refined;
        rows.push({k:label+' · профиль',v:'POC '+fmtPrice(r.poc)+' · VAH '+fmtPrice(r.vah)+' · VAL '+fmtPrice(r.val)});
        rows.push({k:'Якорь / граница',v:fmtUtc(p.anchor_source_at-500)+' / '+fmtUtc(p.available_at-500)});
        rows.push({k:'Свечи / метод',v:p.parent_count+' / '+p.lower_count+' · сверено OHLCV · оценка'});
        rows.push({k:'HVN / LVN',v:r.nodes.slice(0,8).map(n=>n.type+' '+fmtPrice(n.price)).join(' · ')||'Нет выраженных узлов'});
      }
      renderKvRows(list,rows);
    }
    function resetMtfReadOnly(){
      mtfReadOnlyGeneration++;mtfReadOnlyCoordinator.cancel();
      if(mtfReadOnlyExpiry!==null){clearTimeout(mtfReadOnlyExpiry);mtfReadOnlyExpiry=null;}
      const btn=document.getElementById('mtfReadOnlyBtn');if(btn)btn.disabled=false;
      setMtfReadOnlyText('По запросу · только анализ');renderMtfProfiles(null);
    }
    async function runMtfReadOnlyObservation(){
      const symbol=state.symbol,current=++mtfReadOnlyGeneration,btn=document.getElementById('mtfReadOnlyBtn');
      if(mtfReadOnlyExpiry!==null){clearTimeout(mtfReadOnlyExpiry);mtfReadOnlyExpiry=null;}
      if(btn)btn.disabled=true;setMtfReadOnlyText('Проверка закрытых свечей…');renderMtfProfiles(null,'Проверка данных…');
      try{
        const run=await mtfReadOnlyCoordinator.fetch(selectedMarketAdapter,symbol,{maxProviderTimeSpreadMs:MTF_DIAGNOSTIC_SPREAD_MS,closedCandleCount:260});
        if(current!==mtfReadOnlyGeneration||run.superseded||state.symbol!==symbol)return;
        const c=MtfReadOnlyContext.analyze({mtf_result:run.result,maxProviderTimeSpreadMs:MTF_DIAGNOSTIC_SPREAD_MS});
        if(c.status!=='VALID'){setMtfReadOnlyText('Нет допуска · '+c.reason+(Array.isArray(c.details)?': '+c.details.join(', '):''));renderMtfProfiles(null,'Нет допуска MTF');return c;}
        const stateLabel={UP:'Вверх',DOWN:'Вниз',UNESTABLISHED:'Не определена'};
        const alignmentLabel={FULL_BULLISH:'Структуры согласованы вверх',FULL_BEARISH:'Структуры согласованы вниз',MIXED:'Противоречие структур',PARTIAL_BULLISH:'Частичное совпадение вверх',PARTIAL_BEARISH:'Частичное совпадение вниз',UNESTABLISHED:'Структура не определена'};
        const hierarchyLabel={'1H_PULLBACK_AGAINST_BULLISH_1D_4H':'Возможная коррекция 1H против восходящих 1D/4H','1H_BOUNCE_AGAINST_BEARISH_1D_4H':'Возможный отскок 1H против нисходящих 1D/4H','4H_1H_COUNTERTREND_BEARISH_VS_1D':'4H/1H направлены вниз против 1D','4H_1H_COUNTERTREND_BULLISH_VS_1D':'4H/1H направлены вверх против 1D'};
        const label=c.evidence.map(e=>e.timeframe.toUpperCase()+': '+stateLabel[e.state]).join(' · ');
        setMtfReadOnlyText(label+' · '+(alignmentLabel[c.alignment_status]||c.alignment_status)+(hierarchyLabel[c.hierarchical_interpretation]?' · '+hierarchyLabel[c.hierarchical_interpretation]:'')+' · '+fmtUtc(c.analysis_as_of_ms)+' · разброс '+c.provider_time_spread_ms+' мс · исследовательский срез, не сигнал');
        renderMtfProfiles(c.profiles);
        mtfReadOnlyExpiry=setTimeout(()=>{if(current===mtfReadOnlyGeneration){setMtfReadOnlyText('Срез устарел · обновите MTF');renderMtfProfiles(null,'Срез устарел');}},30000);
        return c;
      }catch(error){if(current===mtfReadOnlyGeneration&&state.symbol===symbol){setMtfReadOnlyText('Не удалось получить MTF · '+String(error?.message||error).slice(0,200));renderMtfProfiles(null,'Нет данных MTF');}}
      finally{if(current===mtfReadOnlyGeneration&&btn)btn.disabled=false;}
    }



    let attachedButton=null;
    function attach(){
      if(attachedButton)return false;
      const button=document.getElementById('mtfReadOnlyBtn');
      if(!button)return false;
      button.addEventListener('click',runMtfReadOnlyObservation);
      attachedButton=button;
      return true;
    }
    function detach(){
      if(!attachedButton)return false;
      attachedButton.removeEventListener('click',runMtfReadOnlyObservation);
      attachedButton=null;
      resetMtfReadOnly();
      return true;
    }

    return Object.freeze({resetMtfReadOnly,runMtfReadOnlyObservation,attach,detach});
}
