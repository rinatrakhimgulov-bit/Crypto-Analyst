import { B1DataContract } from './b1-data-contract.mjs';
    // 1.2. B1 QUALITY VALIDATOR (pure deterministic validator; consumed by the analytics quality gate)
    // =========================================================================
    const B1QualityValidator = (() => {
      const VERSION = '1.1.0';
      const TF_MS = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };

      function validate(snapshot, policy, validationNowMs) {
        const reasons = [];
        const add = (code, severity, timeframe, details) => reasons.push({
          code, severity, timeframe: timeframe || null,
          ...(details === undefined ? {} : { details })
        });
        const invalid = (code, details) => add(code, 'CRITICAL', null, details);
        const policyValid = policy && typeof policy === 'object' &&
          typeof policy.version === 'string' && policy.version.trim().length > 0 &&
          Number.isSafeInteger(policy.finality_safety_lag_ms) && policy.finality_safety_lag_ms >= 0 &&
          Number.isSafeInteger(policy.future_tolerance_ms) && policy.future_tolerance_ms >= 0 &&
          Number.isSafeInteger(policy.max_transport_age_ms) && policy.max_transport_age_ms >= 0 &&
          policy.max_market_series_lag_ms_by_timeframe && typeof policy.max_market_series_lag_ms_by_timeframe === 'object' &&
          policy.minimum_required_count_by_timeframe && typeof policy.minimum_required_count_by_timeframe === 'object' &&
          typeof policy.allow_identical_duplicates === 'boolean';
        const nowValid = Number.isSafeInteger(validationNowMs) && validationNowMs >= 0;
        if (!policyValid) invalid('POLICY_INVALID', 'A complete, versioned validation policy is required.');
        if (!nowValid) invalid('VALIDATION_TIME_INVALID', 'validationNowMs must be a non-negative safe integer.');
        const snapshotIdentityValid = Boolean(snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) &&
          typeof snapshot.contract_version === 'string' && snapshot.contract_version === B1DataContract.VERSION &&
          typeof snapshot.snapshot_id === 'string' && snapshot.snapshot_id.trim().length > 0 &&
          typeof snapshot.canonical_symbol === 'string' && snapshot.canonical_symbol.trim().length > 0 &&
          typeof snapshot.market_type === 'string' && snapshot.market_type.trim().length > 0);
        const providerMetadata = snapshot && snapshot.provider_metadata;
        const providerSpec = B1DataContract.providerSpec(providerMetadata);
        const providerMetadataValid = Boolean(providerSpec && providerMetadata && typeof providerMetadata === 'object' && !Array.isArray(providerMetadata) &&
          typeof providerMetadata.provider_id === 'string' && providerMetadata.provider_id.trim().length > 0 &&
          typeof providerMetadata.venue === 'string' && providerMetadata.venue.trim().length > 0 &&
          typeof providerMetadata.provider_symbol === 'string' && providerMetadata.provider_symbol.trim().length > 0 &&
          typeof providerMetadata.host === 'string' && providerMetadata.host.trim().length > 0 &&
          B1DataContract.canonicalSymbol(providerMetadata.provider_symbol) === (snapshot && snapshot.canonical_symbol) &&
          (providerMetadata.time_source === 'provider' || providerMetadata.time_source === 'local_fallback'));
        if (!snapshotIdentityValid) invalid('SNAPSHOT_SCHEMA_INVALID', 'Canonical contract version, snapshot id, symbol, and market identity fields must be valid.');
        if (!providerMetadataValid) invalid('PROVIDER_METADATA_INVALID', 'Provider id, venue, provider symbol, host, and recognized time source are required.');
        const emptyReport = {
          validator_version: VERSION,
          policy_version: policyValid ? policy.version : null,
          snapshot_id: snapshot && typeof snapshot.snapshot_id === 'string' ? snapshot.snapshot_id : null,
          status: 'INVALID',
          reasons,
          symbol: snapshot && snapshot.canonical_symbol || null,
          timeframe: null,
          analysis_as_of_ms: snapshot && snapshot.analysis_as_of_ms || null,
          received_at_ms: snapshot && snapshot.received_at_ms || null,
          expected_count: null, requested_count: null, raw_received_count: null, response_shortfall: null,
          received_count: 0, valid_count: 0, missing_count: null,
          duplicate_count: null, conflicting_duplicate_count: null, out_of_order_count: null,
          invalid_ohlc_count: 0, non_finite_count: 0, negative_volume_count: 0,
          misaligned_timestamp_count: 0, future_timestamp_count: 0, invalid_time_count: 0,
          transport_age_ms: null, market_series_lag_ms: null, stale_age_ms: null,
          insufficient_history: null, minimum_required_count: null,
          closed_count: 0, forming_count: 0, unknown_finality_count: 0,
          gap_ranges: [], checked_at_ms: nowValid ? validationNowMs : null
        };
        if (!policyValid || !nowValid || !snapshotIdentityValid || !providerMetadataValid) return { report: emptyReport };
        
        const maps = [
          snapshot.candles_by_timeframe,
          snapshot.forming_candle_by_timeframe,
          snapshot.unclassified_candles_by_timeframe
        ];
        if (maps.some(m => !m || typeof m !== 'object' || Array.isArray(m))) {
          invalid('CANDLE_MAP_INVALID', 'Canonical candle maps must be objects.');
          return { report: emptyReport };
        }
        const timeframeKeys = new Set(maps.flatMap(m => Object.keys(m)));
        if (timeframeKeys.size !== 1) {
          invalid('TIMEFRAME_SCOPE_INVALID', 'A B1 snapshot must contain exactly one timeframe in this contract version.');
          return { report: emptyReport };
        }
        const timeframe = [...timeframeKeys][0];
        const stepMs = TF_MS[timeframe];
        emptyReport.timeframe = timeframe;
        if (!stepMs || !Number.isSafeInteger(policy.max_market_series_lag_ms_by_timeframe[timeframe]) ||
            policy.max_market_series_lag_ms_by_timeframe[timeframe] < 0 ||
            !Number.isSafeInteger(policy.minimum_required_count_by_timeframe[timeframe]) ||
            policy.minimum_required_count_by_timeframe[timeframe] < 1) {
          invalid('TIMEFRAME_POLICY_INVALID', 'Unsupported timeframe or missing timeframe-specific freshness/history policy.');
          return { report: emptyReport };
        }
        const hasClosedKey = Object.prototype.hasOwnProperty.call(snapshot.candles_by_timeframe, timeframe);
        const hasFormingKey = Object.prototype.hasOwnProperty.call(snapshot.forming_candle_by_timeframe, timeframe);
        const hasUnknownKey = Object.prototype.hasOwnProperty.call(snapshot.unclassified_candles_by_timeframe, timeframe);
        if (!hasClosedKey || !hasFormingKey || !hasUnknownKey) {
          invalid('CANDLE_COLLECTION_KEY_MISSING', 'Each canonical candle map must explicitly define the selected timeframe.');
          return { report: emptyReport };
        }
        const closed = snapshot.candles_by_timeframe[timeframe];
        const formingValue = snapshot.forming_candle_by_timeframe[timeframe];
        const unknown = snapshot.unclassified_candles_by_timeframe[timeframe];
        if (!Array.isArray(closed) || !Array.isArray(unknown) ||
            !(formingValue === null || (formingValue && typeof formingValue === 'object' && !Array.isArray(formingValue)))) {
          invalid('CANDLE_COLLECTION_INVALID', 'Closed and unclassified collections must be arrays; forming candle must be null or one object.');
          return { report: emptyReport };
        }
        const forming = formingValue ? [formingValue] : [];
        const all = [...closed, ...forming, ...unknown];
        const providerTime = snapshot.provider_server_time_ms;
        const providerTimeValid = Number.isSafeInteger(providerTime) && providerTime > 0 &&
          snapshot.provider_metadata.time_source === 'provider';
        const receivedAt = snapshot.received_at_ms;
        const receivedAtValid = Number.isSafeInteger(receivedAt) && receivedAt > 0;
        const transportAge = receivedAtValid ? validationNowMs - receivedAt : null;
        const diagnostics = snapshot.source_diagnostics || {};
        const rawDiagnosticsPresent =
          Number.isSafeInteger(diagnostics.requested_count) && diagnostics.requested_count > 0 &&
          Number.isSafeInteger(diagnostics.response_shortfall) && diagnostics.response_shortfall >= 0 &&
          Number.isSafeInteger(diagnostics.raw_row_count) && diagnostics.raw_row_count >= 0 &&
          Number.isSafeInteger(diagnostics.invalid_row_count) && diagnostics.invalid_row_count >= 0 &&
          Number.isSafeInteger(diagnostics.duplicate_count) && diagnostics.duplicate_count >= 0 &&
          Number.isSafeInteger(diagnostics.identical_duplicate_count) && diagnostics.identical_duplicate_count >= 0 &&
          Number.isSafeInteger(diagnostics.conflicting_duplicate_count) && diagnostics.conflicting_duplicate_count >= 0 &&
          Array.isArray(diagnostics.conflicting_duplicate_timestamps) &&
          diagnostics.conflicting_duplicate_timestamps.every(ts => Number.isSafeInteger(ts) && ts > 0) &&
          new Set(diagnostics.conflicting_duplicate_timestamps).size === diagnostics.conflicting_duplicate_timestamps.length &&
          Number.isSafeInteger(diagnostics.raw_out_of_order_count) && diagnostics.raw_out_of_order_count >= 0 &&
          Number.isSafeInteger(diagnostics.excluded_after_cutoff_count) && diagnostics.excluded_after_cutoff_count >= 0 &&
          diagnostics.raw_order_expected === 'descending';
        
        Object.assign(emptyReport, {
          expected_count: Number.isSafeInteger(diagnostics.requested_count) ? diagnostics.requested_count : null,
          requested_count: Number.isSafeInteger(diagnostics.requested_count) ? diagnostics.requested_count : null,
          raw_received_count: Number.isSafeInteger(diagnostics.raw_row_count) ? diagnostics.raw_row_count : null,
          response_shortfall: Number.isSafeInteger(diagnostics.response_shortfall) ? diagnostics.response_shortfall : null,
          received_count: all.length,
          duplicate_count: Number.isSafeInteger(diagnostics.duplicate_count) ? diagnostics.duplicate_count : null,
          conflicting_duplicate_count: Number.isSafeInteger(diagnostics.conflicting_duplicate_count) ? diagnostics.conflicting_duplicate_count : null,
          out_of_order_count: Number.isSafeInteger(diagnostics.raw_out_of_order_count) ? diagnostics.raw_out_of_order_count : null,
          transport_age_ms: transportAge,
          stale_age_ms: transportAge,
          minimum_required_count: policy.minimum_required_count_by_timeframe[timeframe]
        });
        if (!rawDiagnosticsPresent) invalid('RAW_DIAGNOSTICS_MISSING', 'Requested count, raw row, invalid row, duplicate and source-order evidence is incomplete.');
        if (rawDiagnosticsPresent && diagnostics.raw_row_count > diagnostics.requested_count) {
          invalid('RAW_RESPONSE_EXCEEDS_REQUEST', { requested_count: diagnostics.requested_count, raw_row_count: diagnostics.raw_row_count });
        }
        if (rawDiagnosticsPresent && diagnostics.response_shortfall !== Math.max(0, diagnostics.requested_count - diagnostics.raw_row_count)) {
          invalid('RAW_COUNT_PROVENANCE_INCONSISTENT', {
            requested_count: diagnostics.requested_count,
            raw_row_count: diagnostics.raw_row_count,
            reported_shortfall: diagnostics.response_shortfall,
            expected_shortfall: Math.max(0, diagnostics.requested_count - diagnostics.raw_row_count)
          });
        }
        if (rawDiagnosticsPresent && diagnostics.invalid_row_count > diagnostics.raw_row_count) {
          invalid('INVALID_ROW_COUNT_EXCEEDS_RAW', { invalid_row_count: diagnostics.invalid_row_count, raw_row_count: diagnostics.raw_row_count });
        }
        if (rawDiagnosticsPresent && diagnostics.conflicting_duplicate_count > 0 && diagnostics.conflicting_duplicate_timestamps.length === 0) {
          invalid('CONFLICTING_DUPLICATE_TIMESTAMPS_MISSING', 'Conflicting duplicate rows require timestamp-level quarantine evidence.');
        }
        if (rawDiagnosticsPresent && diagnostics.conflicting_duplicate_timestamps.length > diagnostics.conflicting_duplicate_count) {
          invalid('CONFLICT_GROUP_COUNT_EXCEEDS_DUPLICATE_ROWS', {
            conflicting_timestamp_groups: diagnostics.conflicting_duplicate_timestamps.length,
            conflicting_duplicate_count: diagnostics.conflicting_duplicate_count
          });
        }
        if (rawDiagnosticsPresent) {
          // Raw rows = invalid rows + duplicate extras + retained normalized rows
          // + one quarantined representative per conflicting timestamp group.
          const expectedNormalizedCount = diagnostics.raw_row_count -
            diagnostics.invalid_row_count -
            diagnostics.duplicate_count -
            diagnostics.conflicting_duplicate_timestamps.length -
            diagnostics.excluded_after_cutoff_count;
          if (expectedNormalizedCount !== all.length) {
            invalid('NORMALIZED_ROW_ACCOUNTING_MISMATCH', {
              raw_row_count: diagnostics.raw_row_count,
              invalid_row_count: diagnostics.invalid_row_count,
              duplicate_count: diagnostics.duplicate_count,
              conflicting_timestamp_groups: diagnostics.conflicting_duplicate_timestamps.length,
              expected_normalized_count: expectedNormalizedCount,
              actual_normalized_count: all.length
            });
          }
        }
        if (rawDiagnosticsPresent && diagnostics.duplicate_count !== diagnostics.identical_duplicate_count + diagnostics.conflicting_duplicate_count) {
          invalid('DUPLICATE_COUNT_PROVENANCE_INCONSISTENT', {
            duplicate_count: diagnostics.duplicate_count,
            identical_duplicate_count: diagnostics.identical_duplicate_count,
            conflicting_duplicate_count: diagnostics.conflicting_duplicate_count
          });
        }
        if (rawDiagnosticsPresent && diagnostics.response_shortfall > 0) {
          add('RESPONSE_SHORTFALL', 'WARNING', timeframe, { requested_count: diagnostics.requested_count, raw_row_count: diagnostics.raw_row_count, shortfall: diagnostics.response_shortfall });
        }
        if (Number.isSafeInteger(diagnostics.conflicting_duplicate_count) && diagnostics.conflicting_duplicate_count > 0) {
          invalid('CONFLICTING_DUPLICATES', { count: diagnostics.conflicting_duplicate_count });
        }
        if (Number.isSafeInteger(diagnostics.invalid_row_count) && diagnostics.invalid_row_count > 0) {
          invalid('INVALID_RAW_ROWS', { count: diagnostics.invalid_row_count });
        }
        if (Number.isSafeInteger(diagnostics.duplicate_count) && diagnostics.duplicate_count > 0) {
          if (diagnostics.conflicting_duplicate_count > 0) {
            // Conflicting duplicates are already rejected above.
          } else if (!policy.allow_identical_duplicates) {
            invalid('IDENTICAL_DUPLICATES_NOT_ALLOWED', { count: diagnostics.identical_duplicate_count });
          } else {
            add('IDENTICAL_DUPLICATES_COLLAPSED', 'WARNING', timeframe, { count: diagnostics.identical_duplicate_count });
          }
        }
        if (Number.isSafeInteger(diagnostics.raw_out_of_order_count) && diagnostics.raw_out_of_order_count > 0) {
          add('RAW_SOURCE_ORDER_ANOMALY', 'WARNING', timeframe, { count: diagnostics.raw_out_of_order_count });
        }
        if (!receivedAtValid) invalid('RECEIVE_TIME_INVALID', 'Snapshot receive timestamp must be a positive safe integer Unix-millisecond timestamp.');
        else if (transportAge < -policy.future_tolerance_ms) invalid('RECEIVE_TIME_IN_FUTURE', { age_ms: transportAge });
        else if (transportAge > policy.max_transport_age_ms) add('TRANSPORT_STALE', 'STALE', timeframe, { age_ms: transportAge, max_age_ms: policy.max_transport_age_ms });
        if (!providerTimeValid) invalid('PROVIDER_TIME_UNAVAILABLE', 'Provider time is required for candle finality and market-series freshness.');
        if (providerTimeValid && providerTime - validationNowMs > policy.future_tolerance_ms) {
          invalid('PROVIDER_TIME_IN_FUTURE', {
            provider_time_ms: providerTime,
            validation_now_ms: validationNowMs,
            ahead_ms: providerTime - validationNowMs,
            tolerance_ms: policy.future_tolerance_ms
          });
        }
        if (providerTimeValid && snapshot.analysis_as_of_ms !== providerTime) {
          invalid('ANALYSIS_TIME_PROVENANCE_MISMATCH', {
            analysis_as_of_ms: snapshot.analysis_as_of_ms,
            provider_server_time_ms: providerTime
          });
        }
        
        const seen = new Set();
        const sorted = all.slice().sort((a,b) => (a && Number.isFinite(a.open_time_ms) ? a.open_time_ms : 0) - (b && Number.isFinite(b.open_time_ms) ? b.open_time_ms : 0));
        let validCount = 0, invalidOhlc = 0, nonFinite = 0, negativeVolume = 0;
        let misaligned = 0, future = 0, invalidTime = 0, closedCount = 0, formingCount = 0, unknownCount = 0;
        const groupEntries = [
          ...closed.map(c => ({ candle:c, group:'closed' })),
          ...forming.map(c => ({ candle:c, group:'forming' })),
          ...unknown.map(c => ({ candle:c, group:'unknown' }))
        ];
        for (const entry of groupEntries) {
          const c = entry.candle;
          if (!c || typeof c !== 'object' || Array.isArray(c)) {
            invalidTime++;
            add('CANDLE_ENTRY_INVALID','CRITICAL',timeframe,{group:entry.group});
            continue;
          }
          let candleValid = true;
          const identityMismatch = [];
          if (c.canonical_symbol !== snapshot.canonical_symbol) identityMismatch.push('canonical_symbol');
          if (c.market_type !== snapshot.market_type) identityMismatch.push('market_type');
          if (c.timeframe !== timeframe) identityMismatch.push('timeframe');
          if (c.provider_id !== snapshot.provider_metadata.provider_id) identityMismatch.push('provider_id');
          if (c.venue !== snapshot.provider_metadata.venue) identityMismatch.push('venue');
          if (c.provider_symbol !== snapshot.provider_metadata.provider_symbol) identityMismatch.push('provider_symbol');
          if (c.normalizer_version !== providerSpec.normalizer) identityMismatch.push('normalizer_version');
          if (!c.source_reference || typeof c.source_reference !== 'object' ||
              c.source_reference.endpoint !== providerSpec.endpoint ||
              c.source_reference.host !== snapshot.provider_metadata.host) identityMismatch.push('source_reference');
          if (providerTimeValid && c.provider_event_time_ms !== providerTime) identityMismatch.push('provider_event_time_ms');
          if (c.received_at_ms !== receivedAt) identityMismatch.push('received_at_ms');
          if (identityMismatch.length) {
            candleValid = false;
            add('CANDLE_PROVENANCE_MISMATCH','CRITICAL',timeframe,{
              fields:identityMismatch,
              open_time_ms:c.open_time_ms
            });
          }
          const openTime = c.open_time_ms, closeTime = c.close_time_ms;
          const timeOk = Number.isSafeInteger(openTime) && Number.isSafeInteger(closeTime) &&
            openTime > 0 && closeTime > openTime && closeTime - openTime === stepMs;
          if (!timeOk) { candleValid = false; invalidTime++; add('CANDLE_TIME_INVALID','CRITICAL',timeframe,{open_time_ms:openTime,close_time_ms:closeTime}); }
          else {
            if (openTime % stepMs !== 0) { candleValid = false; misaligned++; add('TIMESTAMP_MISALIGNED','CRITICAL',timeframe,{open_time_ms:openTime}); }
            if (providerTimeValid && openTime > providerTime + policy.future_tolerance_ms) { candleValid = false; future++; add('CANDLE_FROM_FUTURE','CRITICAL',timeframe,{open_time_ms:openTime}); }
            if (seen.has(openTime)) { candleValid = false; add('CANONICAL_DUPLICATE_TIMESTAMP','CRITICAL',timeframe,{open_time_ms:openTime}); }
            seen.add(openTime);
            if (providerTimeValid) {
              const expectedState = providerTime < closeTime ? 'OPEN' :
                (providerTime >= closeTime + policy.finality_safety_lag_ms ? (providerSpec.explicit ? 'CONFIRMED' : 'TIME_DERIVED') : 'UNKNOWN');
              if (providerSpec.explicit && (typeof c.source_reference?.provider_confirmed !== 'boolean' ||
                  c.source_reference.provider_confirmed !== (expectedState === 'CONFIRMED'))) {
                candleValid=false;add('PROVIDER_CONFIRMATION_MISMATCH','CRITICAL',timeframe,{open_time_ms:openTime});
              }
              if (c.closed_state !== expectedState) { candleValid = false; add('CANDLE_FINALITY_MISMATCH','CRITICAL',timeframe,{open_time_ms:openTime,expected:expectedState,actual:c.closed_state,group:entry.group}); }
              const expectedGroup = ['TIME_DERIVED','CONFIRMED'].includes(expectedState) ? 'closed' :
                (expectedState === 'OPEN' ? 'forming' : 'unknown');
              if (entry.group !== expectedGroup) {
                candleValid = false;
                add('CANDLE_COLLECTION_STATE_MISMATCH','CRITICAL',timeframe,{
                  open_time_ms:openTime, expected_group:expectedGroup, actual_group:entry.group,
                  expected_state:expectedState, actual_state:c.closed_state
                });
              }
            } else if (c.closed_state !== 'UNKNOWN') {
              candleValid = false;
              add('FINALITY_CLAIM_WITHOUT_PROVIDER_TIME','CRITICAL',timeframe,{open_time_ms:openTime,actual:c.closed_state});
            }
          }
          const values=[c.open,c.high,c.low,c.close];
          if (values.some(v => typeof v !== 'number' || !Number.isFinite(v))) { candleValid = false; nonFinite++; add('OHLC_NON_FINITE','CRITICAL',timeframe,{open_time_ms:openTime}); }
          else if (values.some(v => v <= 0) || c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high)) {
            candleValid = false;
            invalidOhlc++; add('OHLC_INVALID','CRITICAL',timeframe,{open_time_ms:openTime});
          }
          for (const key of ['volume_base','volume_quote']) {
            const v=c[key];
            if (v !== null && v !== undefined && (typeof v !== 'number' || !Number.isFinite(v))) {
              candleValid = false;
              nonFinite++; add('VOLUME_NON_FINITE','CRITICAL',timeframe,{open_time_ms:openTime,field:key});
            } else if (typeof v === 'number' && v < 0) {
              candleValid = false;
              negativeVolume++; add('VOLUME_NEGATIVE','CRITICAL',timeframe,{open_time_ms:openTime,field:key});
            }
          }
          if (entry.group==='closed' && candleValid) validCount++;
          if (entry.group==='closed') closedCount++;
          else if (entry.group==='forming') formingCount++;
          else unknownCount++;
        }
        let outOfOrder = 0;
        for (const list of [closed,forming,unknown]) {
          for (let i=1;i<list.length;i++) {
            if (Number.isSafeInteger(list[i-1] && list[i-1].open_time_ms) &&
                Number.isSafeInteger(list[i] && list[i].open_time_ms) &&
                list[i].open_time_ms <= list[i-1].open_time_ms) outOfOrder++;
          }
        }
        if (outOfOrder>0) add('CANONICAL_ORDER_INVALID','CRITICAL',timeframe,{count:outOfOrder});
        const gapRanges=[];
        let missingCount=0;
        for(let i=1;i<sorted.length;i++){
          const prev=sorted[i-1], curr=sorted[i];
          if(!prev || typeof prev!=='object' || Array.isArray(prev) || !curr || typeof curr!=='object' || Array.isArray(curr)) continue;
          if(Number.isSafeInteger(prev.open_time_ms)&&Number.isSafeInteger(curr.open_time_ms)){
            const diff=curr.open_time_ms-prev.open_time_ms;
            if(diff>stepMs && diff%stepMs===0){
              const missing=(diff/stepMs)-1;
              missingCount+=missing;
              gapRanges.push({from_open_time_ms:prev.open_time_ms+stepMs,to_open_time_ms:curr.open_time_ms-stepMs,missing_count:missing});
            } else if(diff<=0) {
              add('CANONICAL_DUPLICATE_TIMESTAMP','CRITICAL',timeframe,{open_time_ms:curr.open_time_ms});
            } else if(diff!==stepMs) {
              // A non-integral multiple is a broken interval boundary, not a normal missing-candle gap.
              add('IRREGULAR_CANDLE_INTERVAL','CRITICAL',timeframe,{
                from_open_time_ms:prev.open_time_ms,
                to_open_time_ms:curr.open_time_ms,
                delta_ms:diff,
                expected_interval_ms:stepMs
              });
            }
          }
        }
        if(missingCount>0) add('CANDLE_GAPS','WARNING',timeframe,{missing_count:missingCount});
        let marketLag=null;
        if(providerTimeValid && Number.isSafeInteger(policy.finality_safety_lag_ms) && closed.length > 0){
          const expectedClosedBoundary=Math.floor((providerTime-policy.finality_safety_lag_ms)/stepMs)*stepMs;
          const latestClosed=closed.reduce((best,c)=>Number.isSafeInteger(c&&c.close_time_ms)&&c.close_time_ms>best?c.close_time_ms:best,0);
          marketLag=Math.max(0,expectedClosedBoundary-latestClosed);
          if(marketLag>policy.max_market_series_lag_ms_by_timeframe[timeframe]){
            add('MARKET_SERIES_STALE','STALE',timeframe,{lag_ms:marketLag,max_lag_ms:policy.max_market_series_lag_ms_by_timeframe[timeframe]});
          }
        }
        const minRequired=policy.minimum_required_count_by_timeframe[timeframe];
        const insufficient=validCount<minRequired;
        if(insufficient) add('INSUFFICIENT_HISTORY','INSUFFICIENT',timeframe,{available:validCount,required:minRequired});
        Object.assign(emptyReport,{
          valid_count:validCount, missing_count:missingCount, invalid_ohlc_count:invalidOhlc,
          non_finite_count:nonFinite, negative_volume_count:negativeVolume,
          misaligned_timestamp_count:misaligned, future_timestamp_count:future, invalid_time_count:invalidTime,
          market_series_lag_ms:marketLag, insufficient_history:insufficient,
          closed_count:closedCount, forming_count:formingCount, unknown_finality_count:unknownCount,
          gap_ranges:gapRanges
        });
        const critical=reasons.some(r=>r.severity==='CRITICAL');
        const staleReason=reasons.some(r=>r.severity==='STALE');
        const insufficientReason=reasons.some(r=>r.severity==='INSUFFICIENT');
        const warning=reasons.some(r=>r.severity==='WARNING');
        emptyReport.status=critical?'INVALID':staleReason?'STALE':insufficientReason?'INSUFFICIENT':warning?'DEGRADED':'VALID';
        return { report: emptyReport };
      }

      return { VERSION, validate };
    })();

    // Versioned fail-closed policy used by the mandatory analytics gate.
    const B1_QUALITY_POLICY = Object.freeze({
      version: 'b1-quality-policy-2026-11-27-v1',
      finality_safety_lag_ms: 500,
      future_tolerance_ms: 30000,
      max_transport_age_ms: 120000,
      max_market_series_lag_ms_by_timeframe: Object.freeze({ '5m': 0, '15m': 1800000, '1h': 7200000, '4h': 28800000, '1d': 172800000 }),
      minimum_required_count_by_timeframe: Object.freeze({ '5m': 100, '15m': 100, '1h': 100, '4h': 100, '1d': 100 }),
      allow_identical_duplicates: true
    });


    // =========================================================================
    // B1-E: MULTI-TIMEFRAME COMMON-CUTOFF ASSEMBLY (CURRENT B1 CONTRACT)
    // Isolated from the selected-chart flow and directional engine until accepted.
    // =========================================================================

export { B1QualityValidator, B1_QUALITY_POLICY };
