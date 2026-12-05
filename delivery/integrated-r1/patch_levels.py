"""Delivery-only read-only current levels; legacy engine outputs and frozen integrated bundle preserved."""
import pathlib,sys,hashlib
def patch(s):
    start=s.index('function renderB2Panel(result)')
    ui_script=s.rfind('<script',0,start)
    assert ui_script>=0
    before,tail=s[:ui_script],s[ui_script:]
    marker='      return freezeDeep({\n        engine_version: ENGINE_VERSION,\n        policy_version: policy.version,\n        status: "VALID",\n        admission: {\n          status: "ADMITTED",\n          snapshot_id: snapshot.snapshot_id,\n          b2b_engine_version: source.engine_version,'
    assert tail.count(marker)==1,tail.count(marker)
    insert='''      // Display-only projection at the analysis cutoff; preserve old break-test state.
      let confirmedLevelsAsOf = null;
      if (["1d", "4h", "1h"].includes(timeframe)) {
        const savedProtected = protectedLevel, savedContinuation = continuationLevel;
        const savedHigh = latestHigh, savedLow = latestLow, savedCursor = pivotCursor;
        while (pivotCursor < eventPivots.length && eventPivots[pivotCursor].available_at_ms <= asOf) {
          addPivot(eventPivots[pivotCursor++]);
        }
        const levelView = p => p ? { pivot_id: p.pivot_id, price: p.price, available_at_ms: p.available_at_ms, source_time_ms: p.source_time_ms } : null;
        confirmedLevelsAsOf = { analysis_as_of_ms: asOf, protected: levelView(protectedLevel), continuation: levelView(continuationLevel), decision_authority: "NONE" };
        protectedLevel = savedProtected; continuationLevel = savedContinuation;
        latestHigh = savedHigh; latestLow = savedLow; pivotCursor = savedCursor;
      }
'''
    tail=tail.replace(marker,insert+marker,1)
    k='        sequence_history: eventPivots,\n        protected_level: protectedLevel ? {'
    assert tail.count(k)==1
    tail=tail.replace(k,'        sequence_history: eventPivots,\n        ...(confirmedLevelsAsOf ? { confirmed_levels_as_of: confirmedLevelsAsOf } : {}),\n        protected_level: protectedLevel ? {',1)
    u='        { k: "Структура", v: result.b2c.structure_state || "UNESTABLISHED" },'
    assert tail.count(u)==1
    tail=tail.replace(u,u+'''
        ...(result.b2c.confirmed_levels_as_of ? [
          { k: "Защищённый уровень · актуальный", v: result.b2c.confirmed_levels_as_of.protected ? fmtPrice2(result.b2c.confirmed_levels_as_of.protected.price) : "Не установлен" },
          { k: "Уровень продолжения · актуальный", v: result.b2c.confirmed_levels_as_of.continuation ? fmtPrice2(result.b2c.confirmed_levels_as_of.continuation.price) : "Не установлен" },
          { k: "Уровни B2C", v: "Подтверждённые к моменту анализа · только отображение" }
        ] : []),''',1)
    return before+tail
if __name__=='__main__':
    src,dst=map(pathlib.Path,sys.argv[1:]);s=src.read_text();p=patch(s);dst.write_text(p);print('B2C read-only delivery',hashlib.sha256(p.encode()).hexdigest())
