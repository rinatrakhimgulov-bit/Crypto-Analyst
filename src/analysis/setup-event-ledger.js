(function attachSetupEventLedger(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SetupEventLedger = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createSetupEventLedger() {
  'use strict';

  const ENGINE_VERSION = '1.0.0-setup-event-ledger';
  const LEDGER_VERSION = 'setup-event-ledger-v1';
  const OUTCOME_STATUS = 'NOT_EVALUATED';
  const CANDIDATE_STATES = new Set(['CONFIRMED', 'PENDING']);
  const SHADOW_STATES = new Set(['ALIGNED', 'WATCH', 'CONFLICT', 'UNCONFIRMED', 'PENDING']);
  const ENTRY_STATES = new Set(['MANUAL_REVIEW', 'WAIT', 'INVALIDATED']);
  const MODULE_STATES = new Set(['VALID', 'BLOCKED', 'UNAVAILABLE']);

  function isObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
  }

  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
    return value;
  }

  function blocked(code, details = null) {
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      ledger_version: LEDGER_VERSION,
      status: 'BLOCKED',
      admission: { status: 'BLOCKED', reasons: [{ code, severity: 'CRITICAL' }] },
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      outcome_status: OUTCOME_STATUS,
      events: [],
      diagnostics: {
        input_packet_count: 0,
        accepted_packet_count: 0,
        stream_count: 0,
        event_count: 0,
        appearance_count: 0,
        collapsed_repeated_appearances: 0,
        transition_count: 0,
        directional_score_computed: false,
        probability_computed: false,
        production_decision_changed: false,
        independence_claim: 'NONE'
      },
      details
    });
  }

  function packetError(packet) {
    if (!isObject(packet)) return 'EVIDENCE_PACKET_INVALID';
    if (packet.status !== 'VALID' ||
        !isObject(packet.admission) || packet.admission.status !== 'ADMITTED' ||
        packet.decision_authority !== 'READ_ONLY_NO_SIGNAL') return 'EVIDENCE_PACKET_NOT_ADMITTED_READ_ONLY';
    if (typeof packet.snapshot_id !== 'string' || !packet.snapshot_id ||
        typeof packet.symbol !== 'string' || !packet.symbol ||
        typeof packet.timeframe !== 'string' || !packet.timeframe ||
        !Number.isSafeInteger(packet.analysis_as_of_ms) || packet.analysis_as_of_ms <= 0 ||
        packet.admission.snapshot_id !== packet.snapshot_id) return 'EVIDENCE_PACKET_SCOPE_INVALID';
    if (!isObject(packet.provenance) || typeof packet.provenance.provider_id !== 'string' ||
        !packet.provenance.provider_id || typeof packet.provenance.venue !== 'string' ||
        !packet.provenance.venue) return 'EVIDENCE_PACKET_PROVENANCE_INVALID';
    if (!isObject(packet.module_statuses) ||
        !isObject(packet.directional_evidence) ||
        !Array.isArray(packet.directional_evidence.setup_candidates) ||
        !Array.isArray(packet.shadow_decisions)) return 'EVIDENCE_PACKET_CONTRACT_INVALID';
    if (packet.completeness !== 'COMPLETE' && packet.completeness !== 'PARTIAL') return 'EVIDENCE_PACKET_COMPLETENESS_INVALID';
    return null;
  }

  function streamKey(packet) {
    const provenance = packet.provenance || packet;
    return JSON.stringify([provenance.provider_id, provenance.venue, packet.symbol, packet.timeframe]);
  }

  function eventKey(packet, candidate) {
    return JSON.stringify([packet.provenance.provider_id, packet.provenance.venue, packet.symbol, packet.timeframe, candidate.setup_id]);
  }

  function appendTransition(event, field, value, at, snapshotId) {
    if (event[field] === value) return 0;
    const previousValue = event[field];
    event[field] = value;
    event.transitions.push({
      field,
      previous_value: previousValue,
      value,
      observed_at_ms: at,
      snapshot_id: snapshotId
    });
    return 1;
  }

  function analyze(input) {
    if (!isObject(input) || !Array.isArray(input.evidence_packets) || input.evidence_packets.length === 0) {
      return blocked('EVENT_LEDGER_INPUT_OR_PACKETS_MISSING');
    }

    const packets = input.evidence_packets.slice();
    const snapshotIds = new Set();
    for (const packet of packets) {
      const error = packetError(packet);
      if (error) return blocked(error);
      if (snapshotIds.has(packet.snapshot_id)) return blocked('DUPLICATE_SNAPSHOT_ID');
      snapshotIds.add(packet.snapshot_id);
    }

    packets.sort((a, b) =>
      a.analysis_as_of_ms - b.analysis_as_of_ms ||
      a.symbol.localeCompare(b.symbol) ||
      a.timeframe.localeCompare(b.timeframe) ||
      a.snapshot_id.localeCompare(b.snapshot_id));

    const latestCutoffByStream = new Map();
    for (const packet of packets) {
      const key = streamKey(packet);
      const previous = latestCutoffByStream.get(key);
      if (previous != null && packet.analysis_as_of_ms <= previous) {
        return blocked('NON_MONOTONIC_STREAM_CUTOFF', {
          symbol: packet.symbol, timeframe: packet.timeframe,
          previous_cutoff_ms: previous, cutoff_ms: packet.analysis_as_of_ms
        });
      }
      latestCutoffByStream.set(key, packet.analysis_as_of_ms);
    }

    const events = new Map();
    let appearanceCount = 0;
    let transitionCount = 0;

    for (const packet of packets) {
      const candidates = packet.directional_evidence.setup_candidates;
      const candidateIds = new Set();
      const setupState = packet.module_statuses.setups && packet.module_statuses.setups.state;
      if (candidates.length && setupState !== 'VALID') {
        return blocked('SETUP_CANDIDATES_WITHOUT_VALID_B7', { snapshot_id: packet.snapshot_id });
      }

      const shadowModuleState = packet.module_statuses.shadow_decision &&
        packet.module_statuses.shadow_decision.state || 'UNAVAILABLE';
      if (!MODULE_STATES.has(shadowModuleState)) {
        return blocked('SHADOW_MODULE_STATE_INVALID', { snapshot_id: packet.snapshot_id });
      }
      const shadowMap = new Map();
      for (const item of packet.shadow_decisions) {
        if (!isObject(item) || typeof item.setup_id !== 'string' || !item.setup_id ||
            shadowMap.has(item.setup_id) || !SHADOW_STATES.has(item.shadow_state)) {
          return blocked('SHADOW_DECISION_IDENTITY_INVALID', { snapshot_id: packet.snapshot_id });
        }
        shadowMap.set(item.setup_id, item);
      }
      if (shadowModuleState !== 'VALID' && shadowMap.size) {
        return blocked('SHADOW_RESULTS_WITHOUT_VALID_MODULE', { snapshot_id: packet.snapshot_id });
      }

      const entry = packet.entry_readiness;
      const entryState = packet.module_statuses.entry_readiness &&
        packet.module_statuses.entry_readiness.state || 'UNAVAILABLE';
      if (!MODULE_STATES.has(entryState)) {
        return blocked('ENTRY_MODULE_STATE_INVALID', { snapshot_id: packet.snapshot_id });
      }
      const entryMap = new Map();
      if (entryState === 'VALID') {
        if (!isObject(entry) || !Array.isArray(entry.assessments)) {
          return blocked('ENTRY_READINESS_PACKET_INVALID', { snapshot_id: packet.snapshot_id });
        }
        for (const item of entry.assessments) {
          if (!isObject(item) || typeof item.setup_id !== 'string' || !item.setup_id ||
              entryMap.has(item.setup_id) || !ENTRY_STATES.has(item.status)) {
            return blocked('ENTRY_ASSESSMENT_IDENTITY_INVALID', { snapshot_id: packet.snapshot_id });
          }
          entryMap.set(item.setup_id, item);
        }
      } else if (entry != null) {
        return blocked('ENTRY_READINESS_MODULE_STATE_MISMATCH', { snapshot_id: packet.snapshot_id });
      }

      for (const candidate of candidates) {
        if (!isObject(candidate) || typeof candidate.setup_id !== 'string' || !candidate.setup_id ||
            candidateIds.has(candidate.setup_id) || !CANDIDATE_STATES.has(candidate.status) ||
            !['LONG', 'SHORT'].includes(candidate.direction) ||
            !Number.isSafeInteger(candidate.available_at_ms) ||
            candidate.available_at_ms > packet.analysis_as_of_ms) {
          return blocked('SETUP_CANDIDATE_INVALID_OR_NON_CAUSAL', { snapshot_id: packet.snapshot_id });
        }
        candidateIds.add(candidate.setup_id);
        appearanceCount++;

        const shadow = shadowMap.get(candidate.setup_id) || null;
        const entryAssessment = entryMap.get(candidate.setup_id) || null;
        if (shadow && shadow.direction !== candidate.direction) {
          return blocked('SHADOW_DIRECTION_BINDING_INVALID', { snapshot_id: packet.snapshot_id, setup_id: candidate.setup_id });
        }
        if (entryAssessment && entryAssessment.direction !== candidate.direction) {
          return blocked('ENTRY_DIRECTION_BINDING_INVALID', { snapshot_id: packet.snapshot_id, setup_id: candidate.setup_id });
        }

        const key = eventKey(packet, candidate);
        const identity = {
          setup_type: candidate.setup_type || 'UNKNOWN',
          direction: candidate.direction,
          breakout_event_id: candidate.breakout_event_id || null,
          lifecycle_id: candidate.lifecycle_id || null,
          zone_id: candidate.zone_id || null
        };
        let event = events.get(key);
        if (!event) {
          event = {
            event_key: key,
            setup_id: candidate.setup_id,
            provider_id: packet.provenance.provider_id,
            venue: packet.provenance.venue,
            data_provenance: {
              source_mode: packet.provenance.source_mode || 'LIVE_ORIGIN_UNDECLARED',
              contract_version: packet.provenance.contract_version || null,
              provider_symbol: packet.provenance.provider_symbol || null,
              quality_validator_version: packet.provenance.quality_validator_version || null,
              quality_policy_version: packet.provenance.quality_policy_version || null
            },
            symbol: packet.symbol,
            timeframe: packet.timeframe,
            identity,
            first_seen_at_ms: packet.analysis_as_of_ms,
            last_seen_at_ms: packet.analysis_as_of_ms,
            first_available_at_ms: candidate.available_at_ms,
            last_available_at_ms: candidate.available_at_ms,
            first_snapshot_id: packet.snapshot_id,
            last_snapshot_id: packet.snapshot_id,
            appearance_count: 0,
            candidate_status: null,
            shadow_state: null,
            entry_readiness_status: null,
            invalidation_observed_once: false,
            first_invalidated_at_ms: null,
            invalidation_reversion_count: 0,
            post_invalidation_nonterminal_observation_count: 0,
            invalidation_level: Number.isFinite(candidate.invalidation_level) ? candidate.invalidation_level : null,
            transitions: [],
            observations: []
          };
          events.set(key, event);
        } else {
          for (const field of ['setup_type', 'direction', 'breakout_event_id', 'lifecycle_id', 'zone_id']) {
            if (event.identity[field] !== identity[field]) {
              return blocked('STABLE_SETUP_IDENTITY_MUTATED', {
                setup_id: candidate.setup_id, field,
                first_value: event.identity[field], current_value: identity[field]
              });
            }
          }
          event.last_seen_at_ms = packet.analysis_as_of_ms;
          event.last_available_at_ms = candidate.available_at_ms;
          event.last_snapshot_id = packet.snapshot_id;
          if (Number.isFinite(candidate.invalidation_level)) event.invalidation_level = candidate.invalidation_level;
        }

        const shadowState = shadow ? shadow.shadow_state :
          (shadowModuleState === 'VALID' ? 'NO_DECISION' : shadowModuleState);
        const entryStatus = entryAssessment ? entryAssessment.status :
          (entryState === 'VALID' ? 'NOT_ASSESSED' : entryState);
        const previousEntryStatus = event.entry_readiness_status;
        if (entryStatus === 'INVALIDATED' && !event.invalidation_observed_once) {
          event.invalidation_observed_once = true;
          event.first_invalidated_at_ms = packet.analysis_as_of_ms;
        }
        if (previousEntryStatus === 'INVALIDATED' && entryStatus !== 'INVALIDATED') {
          event.invalidation_reversion_count++;
        }
        if (event.invalidation_observed_once &&
            packet.analysis_as_of_ms > event.first_invalidated_at_ms &&
            ['WAIT', 'MANUAL_REVIEW'].includes(entryStatus)) {
          event.post_invalidation_nonterminal_observation_count++;
        }

        event.appearance_count++;
        transitionCount += appendTransition(event, 'candidate_status', candidate.status, packet.analysis_as_of_ms, packet.snapshot_id);
        transitionCount += appendTransition(event, 'shadow_state', shadowState, packet.analysis_as_of_ms, packet.snapshot_id);
        transitionCount += appendTransition(event, 'entry_readiness_status', entryStatus, packet.analysis_as_of_ms, packet.snapshot_id);

        event.observations.push({
          snapshot_id: packet.snapshot_id,
          analysis_as_of_ms: packet.analysis_as_of_ms,
          available_at_ms: candidate.available_at_ms,
          candidate_status: candidate.status,
          shadow_state: shadowState,
          entry_readiness_status: entryStatus,
          invalidation_level: Number.isFinite(candidate.invalidation_level) ? candidate.invalidation_level : null,
          reason_codes: {
            candidate: Array.isArray(candidate.reason_codes) ? candidate.reason_codes.slice() : [],
            shadow: shadow && Array.isArray(shadow.reason_codes) ? shadow.reason_codes.slice() : [],
            entry_readiness: entryAssessment && Array.isArray(entryAssessment.reason_codes)
              ? entryAssessment.reason_codes.slice() : []
          },
          data_provenance: {
            source_mode: packet.provenance.source_mode || 'LIVE_ORIGIN_UNDECLARED',
            contract_version: packet.provenance.contract_version || null,
            provider_symbol: packet.provenance.provider_symbol || null,
            quality_validator_version: packet.provenance.quality_validator_version || null,
            quality_policy_version: packet.provenance.quality_policy_version || null
          },
          module_versions: {
            setups: packet.module_statuses.setups ? {
              engine_version: packet.module_statuses.setups.engine_version || null,
              policy_version: packet.module_statuses.setups.policy_version || null
            } : null,
            shadow_decision: packet.module_statuses.shadow_decision ? {
              engine_version: packet.module_statuses.shadow_decision.engine_version || null,
              policy_version: packet.module_statuses.shadow_decision.policy_version || null
            } : null,
            entry_readiness: packet.module_statuses.entry_readiness ? {
              engine_version: packet.module_statuses.entry_readiness.engine_version || null,
              policy_version: packet.module_statuses.entry_readiness.policy_version || null
            } : null
          }
        });
      }

      for (const id of shadowMap.keys()) {
        if (!candidateIds.has(id)) return blocked('ORPHAN_SHADOW_DECISION', { snapshot_id: packet.snapshot_id, setup_id: id });
      }
      for (const id of entryMap.keys()) {
        if (!candidateIds.has(id)) return blocked('ORPHAN_ENTRY_ASSESSMENT', { snapshot_id: packet.snapshot_id, setup_id: id });
      }
    }

    const resultEvents = [...events.values()].map(event => {
      const latestStreamCutoff = latestCutoffByStream.get(streamKey(event));
      return {
        ...event,
        latest_stream_cutoff_ms: latestStreamCutoff,
        presence_in_latest_snapshot: event.last_seen_at_ms === latestStreamCutoff
          ? 'OBSERVED_IN_LATEST_SNAPSHOT'
          : 'NOT_OBSERVED_IN_LATEST_SNAPSHOT',
        outcome_status: OUTCOME_STATUS,
        outcome_inferred_from_absence: false
      };
    }).sort((a, b) =>
      a.first_seen_at_ms - b.first_seen_at_ms ||
      a.symbol.localeCompare(b.symbol) ||
      a.timeframe.localeCompare(b.timeframe) ||
      a.setup_id.localeCompare(b.setup_id));

    const eventCount = resultEvents.length;
    return freezeDeep({
      engine_version: ENGINE_VERSION,
      ledger_version: LEDGER_VERSION,
      status: 'VALID',
      admission: { status: 'ADMITTED', packet_count: packets.length },
      decision_authority: 'READ_ONLY_NO_SIGNAL',
      outcome_status: OUTCOME_STATUS,
      identity_scope: 'CROSS_SNAPSHOT_BY_SYMBOL_TIMEFRAME_SETUP_ID',
      events: resultEvents,
      diagnostics: {
        input_packet_count: input.evidence_packets.length,
        accepted_packet_count: packets.length,
        stream_count: latestCutoffByStream.size,
        event_count: eventCount,
        appearance_count: appearanceCount,
        collapsed_repeated_appearances: appearanceCount - eventCount,
        transition_count: transitionCount,
        directional_score_computed: false,
        probability_computed: false,
        production_decision_changed: false,
        independence_claim: 'NONE'
      }
    });
  }

  return Object.freeze({ ENGINE_VERSION, LEDGER_VERSION, OUTCOME_STATUS, analyze });
});
