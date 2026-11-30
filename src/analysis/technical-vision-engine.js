(function attachTechnicalVisionEngine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TechnicalVisionEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createTechnicalVisionEngine() {
  'use strict';

  const ENGINE_VERSION = '1.0.3-technical-vision';
  const POLICY_VERSION = 'technical-vision-policy-v3';
  const TIMEFRAMES = new Set(['1h', '4h', '1d']);

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }
  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }
  function blocked(code, meta = {}, details = null) {
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      snapshot_id: meta.snapshot_id || null,
      symbol: meta.symbol || null,
      timeframe: meta.timeframe || null,
      analysis_as_of_ms: meta.analysis_as_of_ms ?? null,
      vision_decision: 'WAIT',
      decision_authority: 'RESEARCH_ONLY',
      production_basic_decision_unchanged: true,
      summary: { headline: 'Техническое зрение недоступно', detail: code },
      details
    });
  }
  function sameScope(result, meta) {
    return isObject(result) && result.status === 'VALID' &&
      result.snapshot_id === meta.snapshot_id &&
      result.symbol === meta.symbol &&
      result.timeframe === meta.timeframe &&
      result.analysis_as_of_ms === meta.analysis_as_of_ms;
  }
  function pushUnique(list, item) {
    if (!item || list.includes(item)) return;
    list.push(item);
  }

  // Admission is based on when evidence became knowable, not when the market event occurred.
  // Validate every nested availability timestamp before any scoring or rendering.
  function findFutureAvailability(value, cutoff, path = 'packet', seen = new WeakSet()) {
    if (!value || typeof value !== 'object') return null;
    if (seen.has(value)) return null;
    seen.add(value);
    for (const [key, child] of Object.entries(value)) {
      if ((key === 'available_at_ms' || key.endsWith('_available_at_ms') || key === 'visible_at_ms') && child != null) {
        if (!Number.isSafeInteger(child)) return { code: 'AVAILABILITY_TIMESTAMP_INVALID', path: path + '.' + key };
        if (child > cutoff) return { code: 'FUTURE_EVIDENCE_AFTER_CUTOFF', path: path + '.' + key };
      }
      const nested = findFutureAvailability(child, cutoff, path + '.' + key, seen);
      if (nested) return nested;
    }
    return null;
  }

  function structureView(structure) {
    if (!isObject(structure) || structure.status !== 'VALID') {
      return { available: false, state: 'UNKNOWN', events: [], note: 'STRUCTURE_UNAVAILABLE' };
    }
    const events = Array.isArray(structure.events) ? structure.events.slice(-8).map(e => ({
      type: e.event_type || e.type || 'UNKNOWN',
      direction: e.direction || null,
      available_at_ms: e.available_at_ms ?? null
    })) : [];
    return {
      available: true,
      state: structure.structure_state || structure.market_structure || 'UNKNOWN',
      bias: structure.directional_bias || structure.structure_bias || null,
      events,
      note: 'B2-C structure packet'
    };
  }

  function zonesView(zoneContext) {
    if (!isObject(zoneContext) || zoneContext.status !== 'VALID') {
      return { available: false, nearest_support: null, nearest_resistance: null };
    }
    const sel = zoneContext.active_zone_selection || {};
    const mapZone = (z) => {
      if (!isObject(z)) return null;
      return {
        zone_id: z.zone_id || null,
        lower_bound: z.lower_bound ?? null,
        upper_bound: z.upper_bound ?? null,
        distance_atr: z.distance_atr ?? null,
        role: z.role || null
      };
    };
    return {
      available: true,
      nearest_support: mapZone(sel.nearest_support),
      nearest_resistance: mapZone(sel.nearest_resistance)
    };
  }

  function trendlinesView(trendlines) {
    if (!isObject(trendlines) || trendlines.status !== 'VALID') {
      return { available: false, rays: [], note: 'B2-H_UNAVAILABLE_OR_BLOCKED' };
    }
    const rays = Array.isArray(trendlines.lines) ? trendlines.lines :
      (Array.isArray(trendlines.rays) ? trendlines.rays :
        (Array.isArray(trendlines.trendlines) ? trendlines.trendlines : []));
    return {
      available: true,
      ray_count: rays.length,
      confirmed_touch_count: rays.filter(r => r && (
        r.state === 'THIRD_TOUCH_CONFIRMED' || r.status === 'CONFIRMED' ||
        r.independent_touch_count >= 3 || r.touch_count >= 3
      )).length,
      broken_count: rays.filter(r => r && (
        r.state === 'BROKEN' || r.state === 'BROKEN_AGAIN' || r.broken === true || r.status === 'BROKEN'
      )).length,
      note: 'B2-H selected causal trendline rays'
    };
  }

  function geometricPatternsView(patterns) {
    if (!isObject(patterns) || patterns.status !== 'VALID') {
      return { available: false, channels: [], formations: [], note: 'B2-I_UNAVAILABLE_OR_BLOCKED' };
    }
    const mapPattern = p => ({
      pattern_id: p.pattern_id || null,
      pattern_type: p.pattern_type || null,
      current_state: p.current_state || null,
      width_atr: Number.isFinite(p.width_atr) ? p.width_atr : null,
      bars_to_projected_apex: Number.isFinite(p.bars_to_projected_apex) ? p.bars_to_projected_apex : null,
      visible_at_ms: p.visible_at_ms ?? null
    });
    const channels = Array.isArray(patterns.channels) ? patterns.channels.map(mapPattern) : [];
    const formations = Array.isArray(patterns.formations) ? patterns.formations.map(mapPattern) : [];
    return {
      available: true, channel_count: channels.length, formation_count: formations.length,
      channels, formations, note: 'B2-I descriptive geometry; not directional authority'
    };
  }

  function mtfView(mtf) {
    if (!isObject(mtf) || mtf.status !== 'VALID') {
      return { available: false, alignment: 'UNKNOWN', note: 'MTF_NOT_PROVIDED' };
    }
    return {
      available: true,
      alignment: mtf.alignment || mtf.confluence_state || 'UNKNOWN',
      bias: mtf.directional_bias || null,
      note: 'B2-F packet when admitted'
    };
  }

  function scoreDirection(input, direction) {
    const args = [];
    const against = [];
    const expectedBias = direction === 'LONG' ? 'BULLISH' : 'BEARISH';
    let score = 0;

    const regime = input.regime;
    if (isObject(regime) && regime.status === 'VALID') {
      const bias = regime.directional_bias;
      if (bias === expectedBias) { score += 2; args.push('REGIME_' + bias); }
      else if (bias && bias !== 'NEUTRAL' && bias !== expectedBias) { score -= 2; against.push('REGIME_OPPOSES'); }
      else { against.push('REGIME_NEUTRAL'); }
    } else against.push('REGIME_UNAVAILABLE');

    const impulse = input.impulse;
    if (isObject(impulse) && impulse.status === 'VALID' && isObject(impulse.event)) {
      const d = impulse.event.direction;
      const cls = impulse.event.classification || '';
      if (!['NO_IMPULSE', 'DIRECTIONAL_MOVE_UNCONFIRMED'].includes(cls)) {
        if (d === expectedBias) { score += 1; args.push('IMPULSE_' + d); }
        else if (d && d !== 'NEUTRAL') { score -= 1; against.push('IMPULSE_OPPOSES'); }
      } else against.push('IMPULSE_UNCONFIRMED');
    } else against.push('IMPULSE_UNAVAILABLE');

    const structure = input.structure;
    if (isObject(structure) && structure.status === 'VALID') {
      const st = String(structure.structure_state || '').toUpperCase();
      if (direction === 'LONG' && (st.includes('UP') || st.includes('BULL'))) {
        score += 1; args.push('STRUCTURE_BULLISH_STATE');
      } else if (direction === 'SHORT' && (st.includes('DOWN') || st.includes('BEAR'))) {
        score += 1; args.push('STRUCTURE_BEARISH_STATE');
      }
    }

    const setups = input.setups;
    let confirmedAligned = 0;
    let confirmedConflict = 0;
    let selectedSetupId = null;
    const shadow = input.shadow_decision;
    const shadowById = new Map(
      isObject(shadow) && shadow.status === 'VALID' && Array.isArray(shadow.decisions)
        ? shadow.decisions.map(d => [d.setup_id, d]) : []
    );
    if (isObject(setups) && setups.status === 'VALID' && Array.isArray(setups.setup_candidates)) {
      const directional = setups.setup_candidates.filter(c => {
        if (!isObject(c) || c.direction !== direction || c.status !== 'CONFIRMED' ||
            !Number.isSafeInteger(c.available_at_ms) ||
            !Number.isFinite(c.invalidation_level) || c.invalidation_level <= 0) return false;
        const overlay = shadowById.get(c.setup_id);
        return isObject(overlay) && overlay.direction === c.direction &&
          overlay.setup_status === c.status && overlay.available_at_ms === c.available_at_ms &&
          overlay.shadow_state === 'ALIGNED';
      });
      directional.sort((a, b) => b.available_at_ms - a.available_at_ms ||
        String(a.setup_id).localeCompare(String(b.setup_id)));
      const selected = directional[0] || null;
      if (selected) {
        // Directional evidence requires one exact, time-matched B7 + ALIGNED Shadow pair.
        score += 2; args.push('B7_CONFIRMED_' + (selected.setup_type || 'SETUP'));
        score += 1; args.push('SHADOW_ALIGNED');
        confirmedAligned = 1;
        selectedSetupId = selected.setup_id;
      } else {
        const pending = setups.setup_candidates.find(c => isObject(c) &&
          c.direction === direction && c.status === 'PENDING');
        if (pending) args.push('B7_PENDING_' + (pending.setup_type || 'SETUP'));
        const conflicting = setups.setup_candidates.find(c => {
          if (!isObject(c) || c.direction !== direction || c.status !== 'CONFIRMED') return false;
          const overlay = shadowById.get(c.setup_id);
          return isObject(overlay) && overlay.direction === c.direction &&
            overlay.setup_status === c.status && overlay.available_at_ms === c.available_at_ms &&
            overlay.shadow_state === 'CONFLICT';
        });
        if (conflicting) {
          score -= 2; against.push('SHADOW_CONFLICT'); confirmedConflict = 1;
        } else if (isObject(shadow) && shadow.status === 'VALID') {
          against.push('NO_ALIGNED_SETUP_SHADOW_PAIR');
        } else {
          against.push('SHADOW_UNAVAILABLE');
        }
      }
    } else {
      against.push('B7_SETUPS_UNAVAILABLE');
    }

    const bq = input.breakout_quality;
    if (isObject(bq) && bq.status === 'VALID' && Array.isArray(bq.breakouts)) {
      const dir = direction === 'LONG' ? 'BULLISH' : 'BEARISH';
      const latest = bq.breakouts.filter(x => isObject(x) && x.direction === dir)
        .sort((a, b) => (b.breakout_candle_close_time_ms || 0) - (a.breakout_candle_close_time_ms || 0))[0];
      if (latest) {
        if (latest.retest_status === 'RETEST_SUCCESSFUL') { score += 1; args.push('RETEST_SUCCESS'); }
        if (latest.retest_status === 'RETEST_FAILED') { score -= 1; against.push('RETEST_FAILED'); }
        if (latest.quality_status === 'STRONG_EVIDENCE') { score += 1; args.push('BREAKOUT_STRONG'); }
      }
    }

    return { score, args, against, confirmedAligned, confirmedConflict };
  }

  function pickInvalidation(input, direction) {
    const levels = [];
    // Prefer B7 setup invalidation (authoritative for the scenario); shadow level is fallback only.
    if (isObject(input.setups) && Array.isArray(input.setups.setup_candidates)) {
      for (const c of input.setups.setup_candidates) {
        if (isObject(c) && c.direction === direction && Number.isFinite(c.invalidation_level)) {
          levels.push({ source: 'B7_SETUP', level: c.invalidation_level, setup_id: c.setup_id || null, priority: 0 });
        }
      }
    }
    if (isObject(input.shadow_decision) && Array.isArray(input.shadow_decision.decisions)) {
      for (const d of input.shadow_decision.decisions) {
        if (isObject(d) && d.direction === direction && Number.isFinite(d.invalidation_level)) {
          levels.push({ source: 'SHADOW', level: d.invalidation_level, setup_id: d.setup_id || null, priority: 1 });
        }
      }
    }
    if (!levels.length) return null;
    levels.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return direction === 'LONG' ? a.level - b.level : b.level - a.level;
    });
    return { source: levels[0].source, level: levels[0].level, setup_id: levels[0].setup_id };
  }

  function analyze(input) {
    if (!isObject(input)) return blocked('TV_INPUT_MISSING');
    const meta = {
      snapshot_id: input.snapshot_id,
      symbol: input.symbol,
      timeframe: input.timeframe,
      analysis_as_of_ms: input.analysis_as_of_ms
    };
    if (typeof meta.snapshot_id !== 'string' || !meta.snapshot_id ||
        typeof meta.symbol !== 'string' || !meta.symbol ||
        !TIMEFRAMES.has(meta.timeframe) ||
        !Number.isSafeInteger(meta.analysis_as_of_ms) || meta.analysis_as_of_ms <= 0) {
      return blocked('TV_SCOPE_INVALID', meta);
    }

    const required = ['structure'];
    for (const key of required) {
      const packet = input[key];
      if (packet == null) return blocked('TV_STRUCTURE_REQUIRED', meta);
      if (!isObject(packet)) return blocked('TV_STRUCTURE_NOT_OBJECT', meta);
      if (packet.status !== 'VALID') return blocked('TV_STRUCTURE_NOT_VALID', meta);
      if (!sameScope(packet, meta)) return blocked('TV_STRUCTURE_SCOPE_MISMATCH', meta);
    }

    for (const key of ['regime', 'impulse', 'setups', 'shadow_decision', 'zone_context', 'breakout_quality', 'trendlines', 'patterns', 'mtf']) {
      const packet = input[key];
      if (packet == null) continue;
      if (!isObject(packet)) return blocked('TV_PACKET_NOT_OBJECT_' + key.toUpperCase(), meta);
      if (packet.status === 'VALID' && !sameScope(packet, meta)) {
        return blocked('TV_PACKET_SCOPE_MISMATCH_' + key.toUpperCase(), meta);
      }
    }

    // A VALID packet cannot smuggle post-cutoff evidence into an otherwise valid snapshot.
    for (const key of ['structure', 'regime', 'impulse', 'setups', 'shadow_decision', 'zone_context', 'breakout_quality', 'trendlines', 'patterns', 'mtf']) {
      const packet = input[key];
      if (!isObject(packet) || packet.status !== 'VALID') continue;
      const causalError = findFutureAvailability(packet, meta.analysis_as_of_ms, key);
      if (causalError) return blocked(causalError.code, meta, { path: causalError.path });
    }

    // Shadow is a per-setup overlay. Reject orphaned, duplicated or mismatched confirmations.
    if (isObject(input.setups) && input.setups.status === 'VALID') {
      if (!Array.isArray(input.setups.setup_candidates)) {
        return blocked('TV_B7_SETUP_COLLECTION_INVALID', meta);
      }
      const setupIds = new Set();
      for (const candidate of input.setups.setup_candidates) {
        if (!isObject(candidate) || typeof candidate.setup_id !== 'string' || !candidate.setup_id ||
            !['LONG', 'SHORT'].includes(candidate.direction) ||
            !['CONFIRMED', 'PENDING'].includes(candidate.status) ||
            !Number.isSafeInteger(candidate.available_at_ms) ||
            (candidate.invalidation_level != null && !Number.isFinite(candidate.invalidation_level)) ||
            setupIds.has(candidate.setup_id)) {
          return blocked('TV_B7_SETUP_CANDIDATE_INVALID', meta);
        }
        setupIds.add(candidate.setup_id);
      }
    }

    if (isObject(input.shadow_decision) && input.shadow_decision.status === 'VALID') {
      if (!Array.isArray(input.shadow_decision.decisions)) {
        return blocked('TV_SHADOW_DECISION_COLLECTION_INVALID', meta);
      }
      const candidates = isObject(input.setups) && input.setups.status === 'VALID'
        ? input.setups.setup_candidates : [];
      const byId = new Map(candidates.map(candidate => [candidate.setup_id, candidate]));
      const seenShadowIds = new Set();
      for (const decision of input.shadow_decision.decisions) {
        const candidate = isObject(decision) ? byId.get(decision.setup_id) : null;
        if (!isObject(decision) || !candidate || seenShadowIds.has(decision.setup_id) ||
            decision.direction !== candidate.direction || decision.setup_status !== candidate.status ||
            decision.available_at_ms !== candidate.available_at_ms ||
            !Number.isSafeInteger(decision.available_at_ms) || decision.available_at_ms > meta.analysis_as_of_ms ||
            !['ALIGNED', 'WATCH', 'CONFLICT', 'PENDING', 'UNCONFIRMED'].includes(decision.shadow_state)) {
          return blocked('TV_SHADOW_SETUP_BINDING_INVALID', meta, { setup_id: decision && decision.setup_id || null });
        }
        seenShadowIds.add(decision.setup_id);
      }
      if (seenShadowIds.size !== candidates.length) {
        return blocked('TV_SHADOW_SETUP_COVERAGE_INVALID', meta, {
          shadow_decisions: seenShadowIds.size,
          b7_candidates: candidates.length
        });
      }
    }

    const longSide = scoreDirection(input, 'LONG');
    const shortSide = scoreDirection(input, 'SHORT');
    const uncertainty = [];
    if (longSide.against.includes('REGIME_UNAVAILABLE')) pushUnique(uncertainty, 'REGIME_UNAVAILABLE');
    if (shortSide.against.includes('IMPULSE_UNAVAILABLE')) pushUnique(uncertainty, 'IMPULSE_PARTIAL');
    if (!input.mtf || input.mtf.status !== 'VALID') pushUnique(uncertainty, 'MTF_NOT_CALIBRATED');
    if (!input.trendlines || input.trendlines.status !== 'VALID') pushUnique(uncertainty, 'TRENDLINES_PARTIAL');
    if (!input.patterns || input.patterns.status !== 'VALID') pushUnique(uncertainty, 'GEOMETRIC_PATTERNS_PARTIAL');

    let visionDecision = 'WAIT';
    let decisionReason = 'INSUFFICIENT_CONFLUENCE';
    const minScore = 4;
    const conflictPenalty = longSide.confirmedConflict + shortSide.confirmedConflict;

    if (conflictPenalty > 0 || longSide.against.includes('SHADOW_CONFLICT') || shortSide.against.includes('SHADOW_CONFLICT')) {
      visionDecision = 'WAIT';
      decisionReason = 'CONFLICTING_EVIDENCE';
    } else if (longSide.score >= minScore && longSide.score >= shortSide.score + 2 && longSide.confirmedAligned >= 1) {
      visionDecision = 'LONG';
      decisionReason = 'CONFLUENT_LONG_EVIDENCE';
    } else if (shortSide.score >= minScore && shortSide.score >= longSide.score + 2 && shortSide.confirmedAligned >= 1) {
      visionDecision = 'SHORT';
      decisionReason = 'CONFLUENT_SHORT_EVIDENCE';
    } else {
      visionDecision = 'WAIT';
      decisionReason = 'NO_CLEAR_CONFLUENCE';
    }

    // Select the scenario first; never borrow an invalidation from another setup.
    const selectedSetup = visionDecision === 'WAIT' ? null : (() => {
      const candidates = input.setups && Array.isArray(input.setups.setup_candidates)
        ? input.setups.setup_candidates.filter(c => isObject(c) && c.direction === visionDecision &&
            c.status === 'CONFIRMED' && Number.isSafeInteger(c.available_at_ms) &&
            c.available_at_ms <= meta.analysis_as_of_ms && Number.isFinite(c.invalidation_level) &&
            c.invalidation_level > 0)
        : [];
      const matched = input.shadow_decision && Array.isArray(input.shadow_decision.decisions)
        ? candidates.filter(c => input.shadow_decision.decisions.some(d => d &&
            d.setup_id === c.setup_id && d.direction === c.direction &&
            d.setup_status === c.status && d.available_at_ms === c.available_at_ms &&
            d.shadow_state === 'ALIGNED'))
        : [];
      if (!matched.length) return null;
      matched.sort((a, b) => b.available_at_ms - a.available_at_ms ||
        String(a.setup_id).localeCompare(String(b.setup_id)));
      return matched[0];
    })();
    if (!selectedSetup && visionDecision !== 'WAIT') {
      visionDecision = 'WAIT';
      decisionReason = 'CONFIRMED_SETUP_NOT_SELECTED';
    }
    const invalidation = visionDecision === 'WAIT' ? null :
      (Number.isFinite(selectedSetup.invalidation_level)
        ? { source: 'B7_SETUP', level: selectedSetup.invalidation_level, setup_id: selectedSetup.setup_id }
        : null);

    const entryConditions = [];
    if (visionDecision === 'WAIT') {
      entryConditions.push('Ожидание согласованности структуры, режима и подтверждённого B7-сценария');
    } else {
      entryConditions.push('Только закрытые свечи и VALID B1');
      if (selectedSetup) entryConditions.push('Подтверждённый сценарий B7: ' + selectedSetup.setup_id);
      else entryConditions.push('Нет однозначного подтверждённого сценария B7');
      entryConditions.push('Решение RESEARCH_ONLY — не автоисполнение');
    }

    const targets = [];
    const zones = zonesView(input.zone_context);
    if (visionDecision === 'LONG' && zones.nearest_resistance) {
      targets.push(Object.assign({ kind: 'NEAREST_RESISTANCE' }, zones.nearest_resistance));
    }
    if (visionDecision === 'SHORT' && zones.nearest_support) {
      targets.push(Object.assign({ kind: 'NEAREST_SUPPORT' }, zones.nearest_support));
    }

    let rr = null;
    if (invalidation && targets.length && Number.isFinite(targets[0].lower_bound)) {
      rr = { note: 'DIAGNOSTIC_ONLY', invalidation: invalidation.level, target_zone: targets[0] };
    }

    const headline = visionDecision === 'WAIT'
      ? 'WAIT · недостаточно согласованных подтверждений'
      : (visionDecision + ' · исследовательская confluence, не сигнал исполнения');

    return freezeDeep({
      engine_version: ENGINE_VERSION,
      policy_version: POLICY_VERSION,
      status: 'VALID',
      admission: {
        status: 'ADMITTED',
        snapshot_id: meta.snapshot_id,
        policy: POLICY_VERSION
      },
      snapshot_id: meta.snapshot_id,
      symbol: meta.symbol,
      timeframe: meta.timeframe,
      analysis_as_of_ms: meta.analysis_as_of_ms,
      decision_authority: 'RESEARCH_ONLY',
      production_basic_decision_unchanged: true,
      vision_decision: selectedSetup || visionDecision === 'WAIT' ? visionDecision : 'WAIT',
      decision_reason: selectedSetup || visionDecision === 'WAIT' ? decisionReason : 'CONFIRMED_SETUP_NOT_SELECTED',
      selected_setup_id: selectedSetup ? selectedSetup.setup_id : null,
      market_regime: isObject(input.regime) && input.regime.status === 'VALID' ? {
        regime: input.regime.regime || null,
        directional_bias: input.regime.directional_bias || null
      } : null,
      structure: structureView(input.structure),
      zones,
      trendlines: trendlinesView(input.trendlines),
      geometric_patterns: geometricPatternsView(input.patterns),
      mtf: mtfView(input.mtf),
      impulse: isObject(input.impulse) && input.impulse.status === 'VALID' && input.impulse.event ? {
        classification: input.impulse.event.classification || null,
        direction: input.impulse.event.direction || null
      } : null,
      active_breakouts_retests: isObject(input.breakout_quality) && input.breakout_quality.status === 'VALID'
        ? { count: Array.isArray(input.breakout_quality.breakouts) ? input.breakout_quality.breakouts.length : 0 }
        : { count: 0 },
      arguments_long: longSide.args,
      arguments_short: shortSide.args,
      factors_against_long: longSide.against,
      factors_against_short: shortSide.against,
      uncertainty_factors: uncertainty,
      scores: { long: longSide.score, short: shortSide.score, min_score_for_direction: minScore },
      entry_conditions: entryConditions,
      invalidation,
      potential_targets: targets,
      risk_reward_diagnostic: rr,
      summary: {
        headline,
        detail: 'Единое техническое зрение объединяет B2/B7/regime/impulse/shadow/B2-H/B2-I без подмены BasicAnalyticsEngine.'
      },
      limitations: [
        'RESEARCH_ONLY: не доказательство прибыльности',
        'MTF confluence optional until provider-time calibration',
        'Historical edge must be validated separately with costs',
        'Does not modify production LONG/SHORT/WAIT from BasicAnalyticsEngine',
        'Directional LONG/SHORT requires one exact, time-matched B7 + ALIGNED Shadow pair with a positive B7 invalidation level',
        'Shadow is scored as dependent overlay on the matching B7 setup, not an independent second confirmation',
        'B2-H selected line evidence is contextual only and does not independently create a direction',
        'B2-I channels and geometric formations are descriptive only and do not influence LONG/SHORT scoring',
        'All nested evidence availability timestamps must be at or before analysis_as_of_ms'
      ]
    });
  }

  return Object.freeze({ ENGINE_VERSION, POLICY_VERSION, analyze });
});
