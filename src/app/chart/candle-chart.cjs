'use strict';

// The host supplies the browser environment. The original class body is reused
// by the compatibility build; independent hosts can instantiate it explicitly.
function createCandleChartClass({window, ResizeObserver, fmtPrice} = {}) {
  if (!window || typeof window.addEventListener !== 'function' || typeof fmtPrice !== 'function' ||
      (ResizeObserver !== undefined && typeof ResizeObserver !== 'function')) {
    throw new TypeError('Chart dependencies required');
  }
// @ca-compat-body:start
    // 3. ВИЗУАЛИЗАЦИЯ НА CANVAS (Свечи, EMA, уровни, зум по курсору/жесту)
    // =========================================================================
    class CandleChart {
      constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.candles = [];
        this.closedCount = 0;
        this.analysis = null;
        this.marketStructure = null;
        this.trendlineStructure = null;
        this.avwapStructure = null;
        this.marketPrice = null;
        this.displayMode = 'clean';
        this.displayLayers = {
          zones: false, pivots: false, events: false, retests: false, trendlines: false,
          avwap: false, emas: false, volume: true, legacyLevels: false
        };
        this.visibleCount = 80;
        this.offsetFromEnd = 0;
        this.isDragging = false;
        this.dragStartX = 0;
        this.dragStartOffset = 0;
        this.lastTouchDist = null;
        this.lastTouchMidX = null;

        this.bindEvents();
        // A canvas created inside a hidden tab initially measures 0x0. Observe
        // its actual chart stage so it is resized as soon as its tab is shown.
        if (typeof ResizeObserver !== 'undefined') {
          this.resizeObserver = new ResizeObserver(() => {
            if (this.canvas.clientWidth > 1 && this.canvas.clientHeight > 1) this.render();
          });
          this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
        }
      }

      setDisplayMode(mode) {
        const presets = {
          clean: { zones: false, pivots: false, events: false, retests: false, trendlines: false, avwap: false, emas: false, volume: true, legacyLevels: false },
          structure: { zones: true, pivots: true, events: true, retests: true, trendlines: true, avwap: false, emas: true, volume: true, legacyLevels: false },
          full: { zones: true, pivots: true, events: true, retests: true, trendlines: true, avwap: false, emas: true, volume: true, legacyLevels: true }
        };
        if (!Object.prototype.hasOwnProperty.call(presets, mode)) return false;
        this.displayMode = mode;
        this.displayLayers = { ...presets[mode] };
        this.render();
        return true;
      }

      setDisplayLayer(layer, enabled) {
        if (!Object.prototype.hasOwnProperty.call(this.displayLayers, layer) || typeof enabled !== 'boolean') return false;
        this.displayLayers = { ...this.displayLayers, [layer]: enabled };
        this.displayMode = 'custom';
        this.render();
        return true;
      }

      setData(candles, closedCount, analysis, marketPrice) {
        this.candles = candles || [];
        this.closedCount = typeof closedCount === 'number' ? closedCount : this.candles.length;
        this.analysis = analysis;
        this.marketStructure = null;
        this.trendlineStructure = null;
        this.avwapStructure = null;
        this.marketPrice = typeof marketPrice === 'number' ? marketPrice : null;
        this.clampOffset();
        this.render();
      }

      setMarketStructure(projection) {
        this.marketStructure = projection && projection.status === 'VALID' ? projection : null;
        this.render();
      }

      setTrendlineStructure(result) {
        this.trendlineStructure = result && result.status === 'VALID' ? result : null;
        this.render();
      }

      setAvwapStructure(result) {
        this.avwapStructure = result && ['VALID','PARTIAL'].includes(result.status) ? result : null;
        this.render();
      }

      updateMarketPrice(price) {
        if (!Number.isFinite(price) || price <= 0) return false;
        this.marketPrice = price;
        this.render();
        return true;
      }

      // Ticker fallback keeps the visible forming candle responsive even if the
      // exchange kline topic is delayed or unavailable. It never changes volume,
      // candle finality, closed-candle count, or the analytical input series.
      updateFormingCandleFromTicker(price) {
        if (!Number.isFinite(price) || price <= 0 || !this.candles.length) return false;
        const index = this.candles.length - 1;
        if (index < this.closedCount) return false;
        const last = this.candles[index];
        // A provider-confirmed candle is immutable even while REST has not yet
        // advanced the analytics closed-candle boundary.
        if (last.confirmed === true) return false;
        const high = Math.max(last.high, price);
        const low = Math.min(last.low, price);
        if (last.close === price && last.high === high && last.low === low) return false;
        this.candles = this.candles.slice();
        this.candles[index] = { ...last, high, low, close: price };
        this.render();
        return true;
      }

      candleVisualStyle(candle, isForming) {
        const isBull = candle.close >= candle.open;
        if (isForming) {
          return {
            wickColor: isBull ? '#4ade80' : '#f87171',
            bodyColor: isBull ? 'rgba(34,197,94,0.58)' : 'rgba(239,68,68,0.58)'
          };
        }
        return {
          wickColor: isBull ? '#22c55e' : '#ef4444',
          bodyColor: isBull ? '#22c55e' : '#ef4444'
        };
      }

      upsertLiveCandle(candle, stepMs) {
        if (!candle || !Number.isSafeInteger(candle.ts) || !Number.isFinite(stepMs) || stepMs <= 0 ||
            ![candle.open, candle.high, candle.low, candle.close, candle.volume, candle.turnover].every(Number.isFinite) ||
            candle.open <= 0 || candle.high <= 0 || candle.low <= 0 || candle.close <= 0 ||
            candle.volume < 0 || candle.turnover < 0 ||
            candle.high < Math.max(candle.open, candle.close, candle.low) ||
            candle.low > Math.min(candle.open, candle.close, candle.high)) {
          return { status: 'invalid' };
        }
        if (!this.candles.length) return { status: 'no-base' };
        const lastIndex = this.candles.length - 1;
        const last = this.candles[lastIndex];
        if (candle.ts < last.ts) return { status: 'older' };
        if (candle.ts === last.ts) {
          if (lastIndex < this.closedCount) return { status: 'closed-candle' };
          if (last.confirmed === true) {
            const identicalConfirmedPayload = ['open', 'high', 'low', 'close', 'volume', 'turnover']
              .every((key) => candle[key] === last[key]);
            // Ignore exact repeats, but never let a late delta rewrite a candle
            // after the provider has explicitly confirmed its final state.
            return identicalConfirmedPayload
              ? { status: 'duplicate' }
              : { status: 'closed-candle' };
          }
          const sameOpen = Math.abs(candle.open - last.open) <= 1e-10;
          const monotonic = candle.high >= last.high && candle.low <= last.low &&
            candle.volume >= last.volume && candle.turnover >= last.turnover;
          if (!sameOpen || !monotonic) return { status: 'conflict' };
          const next = { ...last, ...candle };
          const unchanged = ['high', 'low', 'close', 'volume', 'turnover', 'confirmed']
            .every((key) => next[key] === last[key]);
          if (unchanged) return { status: 'duplicate' };
          this.candles = this.candles.slice();
          this.candles[lastIndex] = next;
          this.render();
          return { status: 'updated' };
        }
        if (candle.ts !== last.ts + stepMs) return { status: 'gap' };
        if (lastIndex >= this.closedCount && last.confirmed !== true) return { status: 'unconfirmed-predecessor' };
        if (this.offsetFromEnd > 0) this.offsetFromEnd += 1;
        this.candles = this.candles.concat([{ ...candle }]);
        this.clampOffset();
        this.render();
        return { status: 'appended' };
      }

      resetView() {
        this.visibleCount = 80;
        this.offsetFromEnd = 0;
        this.render();
      }

      getPlotMetrics() {
        const w = this.canvas.clientWidth || 1;
        const h = this.canvas.clientHeight || 1;
        const padLeft = 10;
        const padRight = 68;
        const padTop = 16;
        const padBottom = 26;
        const plotW = Math.max(50, w - padLeft - padRight);
        const plotH = Math.max(50, h - padTop - padBottom);
        return { w, h, padLeft, padRight, padTop, padBottom, plotW, plotH };
      }

      clampOffset() {
        if (!this.candles.length) {
          this.offsetFromEnd = 0;
          return;
        }
        const maxOffset = Math.max(0, this.candles.length - Math.min(10, this.candles.length));
        this.offsetFromEnd = Math.min(maxOffset, Math.max(0, this.offsetFromEnd));
      }

      zoomAt(factor, anchorClientX) {
        if (!this.candles.length) return;
        const rect = this.canvas.getBoundingClientRect();
        const { padLeft, plotW } = this.getPlotMetrics();
        const relX = Number.isFinite(anchorClientX)
          ? Math.min(1, Math.max(0, (anchorClientX - rect.left - padLeft) / plotW))
          : 1;

        const oldVisible = Math.min(this.candles.length, Math.max(20, Math.min(200, this.visibleCount)));
        const newVisible = Math.min(200, Math.max(20, Math.round(oldVisible * factor)));
        if (newVisible === oldVisible) return;

        const oldRightIdx = this.candles.length - this.offsetFromEnd;
        const oldLeftIdx = oldRightIdx - oldVisible;
        const anchorGlobalIdx = oldLeftIdx + relX * oldVisible;

        const newLeftIdx = anchorGlobalIdx - relX * newVisible;
        const newRightIdx = newLeftIdx + newVisible;
        this.visibleCount = newVisible;
        this.offsetFromEnd = Math.round(this.candles.length - newRightIdx);
        this.clampOffset();
        this.render();
      }

      bindEvents() {
        window.addEventListener('resize', () => this.render());

        this.canvas.addEventListener('mousedown', (e) => {
          this.isDragging = true;
          this.dragStartX = e.clientX;
          this.dragStartOffset = this.offsetFromEnd;
        });

        window.addEventListener('mousemove', (e) => {
          if (!this.isDragging) return;
          const dx = e.clientX - this.dragStartX;
          const { plotW } = this.getPlotMetrics();
          const pxPerCandle = Math.max(4, plotW / this.visibleCount);
          const deltaCandles = Math.round(dx / pxPerCandle);
          this.offsetFromEnd = this.dragStartOffset + deltaCandles;
          this.clampOffset();
          this.render();
        });

        window.addEventListener('mouseup', () => {
          this.isDragging = false;
        });

        this.canvas.addEventListener('wheel', (e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 0.85 : 1.18;
          this.zoomAt(factor, e.clientX);
        }, { passive: false });

        this.canvas.addEventListener('touchstart', (e) => {
          if (e.touches.length === 1) {
            this.isDragging = true;
            this.lastTouchDist = null;
            this.lastTouchMidX = null;
            this.dragStartX = e.touches[0].clientX;
            this.dragStartOffset = this.offsetFromEnd;
          } else if (e.touches.length === 2) {
            this.isDragging = false;
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            this.lastTouchDist = Math.hypot(dx, dy);
            this.lastTouchMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          }
        }, { passive: true });

        this.canvas.addEventListener('touchmove', (e) => {
          if (e.touches.length === 1 && this.isDragging) {
            const dx = e.touches[0].clientX - this.dragStartX;
            const { plotW } = this.getPlotMetrics();
            const pxPerCandle = Math.max(4, plotW / this.visibleCount);
            const deltaCandles = Math.round(dx / pxPerCandle);
            this.offsetFromEnd = this.dragStartOffset + deltaCandles;
            this.clampOffset();
            this.render();
          } else if (e.touches.length === 2 && this.lastTouchDist) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.hypot(dx, dy);
            const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            if (dist > 0) {
              const factor = this.lastTouchDist / dist;
              this.zoomAt(factor, Number.isFinite(midX) ? midX : this.lastTouchMidX);
              this.lastTouchDist = dist;
              this.lastTouchMidX = midX;
            }
          }
        }, { passive: true });

        this.canvas.addEventListener('touchend', (e) => {
          if (e.touches.length === 0) {
            this.isDragging = false;
            this.lastTouchDist = null;
            this.lastTouchMidX = null;
          } else if (e.touches.length === 1) {
            this.lastTouchDist = null;
            this.lastTouchMidX = null;
            this.isDragging = true;
            this.dragStartX = e.touches[0].clientX;
            this.dragStartOffset = this.offsetFromEnd;
          }
        });
      }

      render() {
        const dpr = window.devicePixelRatio || 1;
        const { w, h, padLeft, padRight, padTop, plotW, plotH } = this.getPlotMetrics();
        if (!w || !h) return;

        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        const ctx = this.ctx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        ctx.clearRect(0, 0, w, h);

        if (!this.candles.length) {
          ctx.fillStyle = '#8fa1bf';
          ctx.font = '13px sans-serif';
          ctx.fillText('Нет данных для отображения', 16, 28);
          return;
        }

        const endIdx = Math.max(1, this.candles.length - this.offsetFromEnd);
        const startIdx = Math.max(0, endIdx - this.visibleCount);
        const slice = this.candles.slice(startIdx, endIdx);

        const tsToGlobalIdx = new Map();
        for (let g = 0; g < this.candles.length; g++) {
          tsToGlobalIdx.set(this.candles[g].ts, g);
        }
        const closedCandlesRef = (this.analysis && Array.isArray(this.analysis.closedCandlesRef))
          ? this.analysis.closedCandlesRef
          : [];
        const tsToClosedIdx = new Map();
        for (let idx = 0; idx < closedCandlesRef.length; idx++) {
          tsToClosedIdx.set(closedCandlesRef[idx].ts, idx);
        }

        let minP = Infinity;
        let maxP = -Infinity;
        const visibleEmaSeries = this.displayLayers.emas && this.analysis
          ? [this.analysis.ema20, this.analysis.ema50, this.analysis.ema200]
          : [];
        for (const c of slice) {
          if (c.low < minP) minP = c.low;
          if (c.high > maxP) maxP = c.high;
          const closedIdx = tsToClosedIdx.get(c.ts);
          if (closedIdx !== undefined) {
            for (const series of visibleEmaSeries) {
              const value = Array.isArray(series) ? series[closedIdx] : null;
              if (Number.isFinite(value)) {
                minP = Math.min(minP, value);
                maxP = Math.max(maxP, value);
              }
            }
          }
        }

        const levels = this.analysis && this.analysis.levels ? this.analysis.levels : {};
        for (const lvl of (this.displayLayers.legacyLevels ? [levels.resistance, levels.support] : [])) {
          if (typeof lvl === 'number' && lvl >= minP * 0.985 && lvl <= maxP * 1.015) {
            minP = Math.min(minP, lvl);
            maxP = Math.max(maxP, lvl);
          }
        }
        const b2ZonesForScale = this.displayLayers.zones && this.marketStructure && Array.isArray(this.marketStructure.zones)
          ? this.marketStructure.zones : [];
        const visibleEndCloseMs = this.candles[endIdx - 1] && this.candles[endIdx - 1].closeTs;
        const isCurrentZoneAtEdge = zone => endIdx === this.candles.length &&
          Number.isSafeInteger(visibleEndCloseMs) && zone.visible_from_ms >= visibleEndCloseMs &&
          zone.visible_from_ms === this.marketStructure.analysis_as_of_ms;
        for (const zone of b2ZonesForScale) {
          if (Number.isSafeInteger(visibleEndCloseMs) && zone.visible_from_ms > visibleEndCloseMs && !isCurrentZoneAtEdge(zone)) continue;
          if (Number.isFinite(zone.lower_bound) && Number.isFinite(zone.upper_bound) &&
              zone.upper_bound >= minP * 0.985 && zone.lower_bound <= maxP * 1.015) {
            minP = Math.min(minP, zone.lower_bound);
            maxP = Math.max(maxP, zone.upper_bound);
          }
        }
        // Include only technical evidence that had become available by the end
        // of the visible chart window. This prevents off-screen future pivots or
        // events from changing the historical price scale while scrolling back.
        const includeAvailablePrice = (availableAtMs, price) => {
          if (!Number.isSafeInteger(availableAtMs) || !Number.isFinite(price) ||
              !this.marketStructure || availableAtMs > this.marketStructure.analysis_as_of_ms) return;
          const idx = this.candles.findIndex(c => c.ts <= availableAtMs && availableAtMs < c.closeTs);
          if (idx >= startIdx && idx < endIdx) {
            minP = Math.min(minP, price);
            maxP = Math.max(maxP, price);
          }
        };
        if (this.marketStructure) {
          if (this.displayLayers.pivots) {
            for (const marker of this.marketStructure.swing_markers || []) {
              includeAvailablePrice(marker.visible_at_ms, marker.price);
            }
          }
          if (this.displayLayers.events) {
            for (const event of this.marketStructure.structure_events || []) {
              includeAvailablePrice(event.visible_at_ms, event.level_price);
            }
          }
        }

        const b2hLinesForScale = this.displayLayers.trendlines && this.trendlineStructure &&
          this.trendlineStructure.status === 'VALID' ?
          (this.offsetFromEnd===0 && Array.isArray(this.trendlineStructure.current_lines)
            ? this.trendlineStructure.current_lines : this.trendlineStructure.lines || []) : [];
        for (const line of b2hLinesForScale) {
          if (!Number.isSafeInteger(line.available_at_ms) || line.available_at_ms > this.trendlineStructure.analysis_as_of_ms ||
              Number.isSafeInteger(visibleEndCloseMs) && line.available_at_ms > visibleEndCloseMs) continue;
          const anchor1Global = tsToGlobalIdx.get(line.anchor_source_times_ms && line.anchor_source_times_ms[0]);
          if (!Number.isInteger(anchor1Global)) continue;
          const firstIndex = Math.max(startIdx, anchor1Global);
          const lastIndex = Math.max(firstIndex, endIdx - 1);
          const firstPrice = line.anchor_price_1 + line.slope_per_bar * (firstIndex - anchor1Global);
          const lastPrice = line.anchor_price_1 + line.slope_per_bar * (lastIndex - anchor1Global);
          for (const price of [firstPrice, lastPrice]) {
            if (Number.isFinite(price) && price >= minP * 0.985 && price <= maxP * 1.015) {
              minP = Math.min(minP, price);
              maxP = Math.max(maxP, price);
            }
          }
        }

        // Use only currently selected lines and only points available within the visible window.
        // This is a current-session view, not an as-of historical selection.
        const av = this.displayLayers.avwap && this.avwapStructure;
        const avStart = slice[0].ts, avEnd = slice.at(-1).closeTs;
        const avSeries = av ? av.display.map(id => ({
          anchor: av.active.find(a => a.anchorId === id),
          points: (av.series[id] || []).filter(p => p.at >= avStart && p.at < avEnd && Number.isFinite(p.vwap))
        })).filter(x => x.anchor && x.points.length) : [];
        // Keep distant old anchors from flattening the candle scale.
        for (const l of avSeries) for (const p of l.points) if (p.vwap >= minP*0.985 && p.vwap <= maxP*1.015) {
          minP=Math.min(minP,p.vwap); maxP=Math.max(maxP,p.vwap);
        }
        const span = Math.max(1e-9, maxP - minP);
        minP -= span * 0.06;
        maxP += span * 0.06;

        const pricePlotH = Math.max(50, plotH * (this.displayLayers.volume ? 0.72 : 0.9));
        const volumeTop = padTop + pricePlotH + 10;
        const volumeBottom = padTop + plotH - 12;
        const volumeHeight = Math.max(10, volumeBottom - volumeTop);
        const yForPrice = (p) => padTop + (1 - (p - minP) / (maxP - minP)) * pricePlotH;
        const stepX = plotW / slice.length;
        // Map an evidence-availability timestamp to its exact position inside the
        // candle interval that contains it. This keeps chart annotations causal
        // without delaying them by an entire extra candle.
        const xForAvailableTime = (timestampMs) => {
          if (!Number.isSafeInteger(timestampMs)) return null;
          for (let globalIdx = 0; globalIdx < endIdx; globalIdx++) {
            const candle = this.candles[globalIdx];
            if (!Number.isFinite(candle.ts) || !Number.isFinite(candle.closeTs) ||
                candle.closeTs <= candle.ts) continue;
            if (candle.ts <= timestampMs && timestampMs < candle.closeTs) {
              const fraction = (timestampMs - candle.ts) / (candle.closeTs - candle.ts);
              return {
                globalIdx,
                x: padLeft + ((globalIdx - startIdx) + fraction) * stepX
              };
            }
          }
          return null;
        };
        const drawCausalAvailability = (anchorGlobalIdx, availableAtMs, price, color, tag) => {
          if (!Number.isFinite(price) || price < minP || price > maxP) return;
          const point = xForAvailableTime(availableAtMs);
          if (!point || point.globalIdx < startIdx || point.globalIdx >= endIdx ||
              point.x < padLeft || point.x > padLeft + plotW) return;
          const y = yForPrice(price);
          if (Number.isInteger(anchorGlobalIdx) && anchorGlobalIdx >= startIdx &&
              anchorGlobalIdx < endIdx) {
            const anchorX = padLeft + ((anchorGlobalIdx - startIdx) + 0.5) * stepX;
            if (point.x > anchorX + 1) {
              ctx.save();
              ctx.strokeStyle = color;
              ctx.lineWidth = 1;
              ctx.setLineDash([2, 3]);
              ctx.beginPath();
              ctx.moveTo(anchorX, y);
              ctx.lineTo(point.x, y);
              ctx.stroke();
              ctx.restore();
            }
          }
          ctx.save();
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(point.x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = 'bold 8px sans-serif';
          ctx.fillText(tag, point.x + 3, y - 3);
          ctx.restore();
        };
        const bodyW = Math.max(2, Math.min(18, stepX * 0.65));

        ctx.strokeStyle = 'rgba(143, 161, 191, 0.10)';
        ctx.lineWidth = 1;
        ctx.fillStyle = '#8fa1bf';
        ctx.font = '11px monospace';
        const rows = 5;
        for (let r = 0; r <= rows; r++) {
          const ratio = r / rows;
          const y = padTop + ratio * pricePlotH;
          const priceVal = maxP - ratio * (maxP - minP);
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          ctx.stroke();
          ctx.fillText(fmtPrice(priceVal), padLeft + plotW + 6, y + 4);
        }

        const b2Zones = this.displayLayers.zones && this.marketStructure && Array.isArray(this.marketStructure.zones)
          ? this.marketStructure.zones : [];
        const visibleZoneIds = new Set(b2Zones.slice(-3).map(zone => zone.id));
        for (const zone of b2Zones) {
          if (!Number.isFinite(zone.lower_bound) || !Number.isFinite(zone.upper_bound) ||
              !Number.isSafeInteger(zone.visible_from_ms) ||
              zone.upper_bound < minP || zone.lower_bound > maxP) continue;
          // Never backdate a confirmed zone: begin at the first candle whose
          // open time is at or after the zone's causal availability timestamp.
          const zoneAvailabilityPoint = xForAvailableTime(zone.visible_from_ms);
          const atEdge = isCurrentZoneAtEdge(zone);
          if (!atEdge && (!zoneAvailabilityPoint || zoneAvailabilityPoint.globalIdx >= endIdx)) continue;
          // A current-cutoff zone can first appear after the last closed bar.
          // Mark its price interval in the axis gutter without painting past candles.
          const zoneStartX = atEdge ? padLeft + plotW : Math.max(padLeft, zoneAvailabilityPoint.x);
          const zoneWidth = atEdge ? 5 : Math.max(0, padLeft + plotW - zoneStartX);
          if (zoneWidth <= 0) continue;
          const yTop = yForPrice(zone.upper_bound);
          const yBottom = yForPrice(zone.lower_bound);
          const isSupport = zone.role === 'SUPPORT';
          ctx.save();
          ctx.fillStyle = isSupport ? 'rgba(56, 189, 248, 0.055)' : 'rgba(245, 158, 11, 0.055)';
          ctx.strokeStyle = isSupport ? 'rgba(56, 189, 248, 0.24)' : 'rgba(245, 158, 11, 0.24)';
          ctx.lineWidth = 1;
          ctx.fillRect(zoneStartX, yTop, zoneWidth, Math.max(1, yBottom - yTop));
          ctx.strokeRect(zoneStartX, yTop, zoneWidth, Math.max(1, yBottom - yTop));
          if (visibleZoneIds.has(zone.id) && yBottom - yTop >= 10) {
            ctx.fillStyle = isSupport ? 'rgba(125, 211, 252, 0.85)' : 'rgba(252, 211, 77, 0.85)';
            ctx.font = '9px sans-serif';
            ctx.fillText((isSupport ? 'S ' : 'R ') + fmtPrice(zone.representative_price), Math.max(padLeft + 3, zoneStartX + 4), Math.max(padTop + 10, yTop + 10));
          }
          ctx.restore();
        }

        const b2hLines = this.displayLayers.trendlines && this.trendlineStructure &&
          this.trendlineStructure.status === 'VALID' ?
          (this.offsetFromEnd===0 && Array.isArray(this.trendlineStructure.current_lines)
            ? this.trendlineStructure.current_lines : this.trendlineStructure.lines || []) : [];
        for (const line of b2hLines) {
          if (!Number.isSafeInteger(line.available_at_ms) || line.available_at_ms > this.trendlineStructure.analysis_as_of_ms ||
              Number.isSafeInteger(visibleEndCloseMs) && line.available_at_ms > visibleEndCloseMs) continue;
          const anchor1Global = tsToGlobalIdx.get(line.anchor_source_times_ms && line.anchor_source_times_ms[0]);
          const anchor2Global = tsToGlobalIdx.get(line.anchor_source_times_ms && line.anchor_source_times_ms[1]);
          if (!Number.isInteger(anchor1Global)) continue;
          const color = line.type.endsWith('_SUPPORT') ? '#38bdf8' : '#f59e0b';
          const priceAtIndex = index => line.anchor_price_1 + line.slope_per_bar * (index - anchor1Global);
          const liveReclaim = this.offsetFromEnd===0 && Array.isArray(this.trendlineStructure.current_lines) &&
            line.state==='RECLAIMED' ? (line.events||[]).filter(e=>e.type==='RECLAIM' && e.available_at_ms<=visibleEndCloseMs)
              .sort((a,b)=>b.available_at_ms-a.available_at_ms)[0] : null;
          const segmentStartMs = liveReclaim ? liveReclaim.available_at_ms : line.available_at_ms;
          const availabilityPoint = xForAvailableTime(segmentStartMs);
          const visibleStartTime = this.candles[startIdx] && this.candles[startIdx].ts;
          const startsBeforeWindow = Number.isFinite(visibleStartTime) && segmentStartMs < visibleStartTime;
          if (!availabilityPoint && !startsBeforeWindow) continue;
          let rayStartX = startsBeforeWindow ? padLeft : availabilityPoint.x;
          if (rayStartX < padLeft) rayStartX = padLeft;
          if (rayStartX > padLeft + plotW) continue;
          let rayEndX = padLeft + plotW;
          const terminalEvent = (line.events || []).filter(e => (e.type === 'CLOSE_THROUGH' || e.type === 'EXPIRED') && e.available_at_ms>=segmentStartMs)
            .sort((a,b) => a.available_at_ms-b.available_at_ms)[0];
          if (terminalEvent) {
            const terminalPoint = xForAvailableTime(terminalEvent.available_at_ms);
            if (terminalPoint) rayEndX = Math.min(rayEndX, terminalPoint.x);
            else if (terminalEvent.available_at_ms <= visibleStartTime) continue;
          }
          const firstBreak = (line.events || []).filter(e => e.type === 'CLOSE_THROUGH')
            .sort((a,b) => a.available_at_ms-b.available_at_ms)[0];
          const startCoord = startIdx + (rayStartX - padLeft) / stepX;
          const endCoord = startIdx + (rayEndX - padLeft) / stepX;
          if (rayEndX > rayStartX + 1) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(padLeft, padTop, plotW, pricePlotH);
            ctx.clip();
            ctx.strokeStyle = color;
            ctx.globalAlpha = line.state === 'THIRD_TOUCH_CONFIRMED' ? 0.95 : 0.72;
            ctx.lineWidth = line.state === 'THIRD_TOUCH_CONFIRMED' ? 2 : 1.35;
            ctx.setLineDash(line.state === 'THIRD_TOUCH_CONFIRMED' ? [] : [5, 4]);
            ctx.beginPath();
            ctx.moveTo(rayStartX, yForPrice(priceAtIndex(startCoord)));
            ctx.lineTo(rayEndX, yForPrice(priceAtIndex(endCoord)));
            ctx.stroke();
            ctx.restore();
          }
          if (Number.isInteger(anchor1Global) && Number.isInteger(anchor2Global) &&
              anchor1Global >= startIdx && anchor2Global < endIdx &&
              line.available_at_ms <= visibleEndCloseMs) {
            const x1 = padLeft + ((anchor1Global-startIdx)+0.5)*stepX;
            const x2 = padLeft + ((anchor2Global-startIdx)+0.5)*stepX;
            ctx.save();
            ctx.strokeStyle = color;
            ctx.globalAlpha = 0.55;
            ctx.lineWidth = 1;
            ctx.setLineDash([2,3]);
            ctx.beginPath();
            ctx.moveTo(x1,yForPrice(line.anchor_price_1));
            ctx.lineTo(x2,yForPrice(line.anchor_price_2));
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = color;
            ctx.beginPath();ctx.arc(x1,yForPrice(line.anchor_price_1),2.6,0,Math.PI*2);ctx.fill();
            ctx.beginPath();ctx.arc(x2,yForPrice(line.anchor_price_2),2.6,0,Math.PI*2);ctx.fill();
            ctx.restore();
          }
          if (firstBreak) {
            const breakPoint=xForAvailableTime(firstBreak.available_at_ms);
            if (breakPoint && breakPoint.globalIdx>=startIdx && breakPoint.globalIdx<endIdx) {
              ctx.save();ctx.fillStyle='#fb7185';ctx.beginPath();
              ctx.arc(breakPoint.x,yForPrice(firstBreak.line_price),3.2,0,Math.PI*2);ctx.fill();
              ctx.restore();
            }
          }
          if (rayEndX > padLeft + 10) {
            ctx.save();ctx.fillStyle=color;ctx.font='bold 8px sans-serif';
            ctx.fillText(line.type.endsWith('_SUPPORT')?'SUP':'RES',Math.min(padLeft+plotW-24,rayEndX-24),
              yForPrice(priceAtIndex(endCoord))-4);
            ctx.restore();
          }
        }

        for (const [i,line] of avSeries.entries()) {
          const color=line.anchor.direction==='BULLISH'?'#34d399':line.anchor.direction==='BEARISH'?'#f472b6':'#a78bfa';
          const points=line.points.map(p=>({p,x:xForAvailableTime(p.at)})).filter(q=>q.x && q.x.globalIdx>=startIdx && q.x.globalIdx<endIdx);
          if(!points.length)continue;
          ctx.save();ctx.beginPath();ctx.rect(padLeft,padTop,plotW,pricePlotH);ctx.clip();
          ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=i===0?2:1.2;ctx.setLineDash(i===0?[]:[4,3]);
          ctx.beginPath();for(const [j,q] of points.entries()){const y=yForPrice(q.p.vwap);if(j===0)ctx.moveTo(q.x.x,y);else ctx.lineTo(q.x.x,y);}ctx.stroke();ctx.setLineDash([]);
          const last=points.at(-1);ctx.beginPath();ctx.arc(last.x.x,yForPrice(last.p.vwap),2.3,0,Math.PI*2);ctx.fill();
          ctx.restore();
        }

        const drawLevelLine = (price, color, label) => {
          if (typeof price !== 'number' || price < minP || price > maxP) return;
          const y = yForPrice(price);
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = color;
          ctx.font = '11px sans-serif';
          ctx.fillText(`${label} ${fmtPrice(price)}`, padLeft + 6, y - 4);
          ctx.restore();
        };

        if (this.displayLayers.legacyLevels) {
          drawLevelLine(levels.resistance, 'rgba(245, 158, 11, 0.85)', 'SH');
          drawLevelLine(levels.support, 'rgba(56, 189, 248, 0.85)', 'SL');
        }

        for (let i = 0; i < slice.length; i++) {
          const globalIdx = startIdx + i;
          const c = slice[i];
          const isForming = globalIdx >= this.closedCount && c.confirmed !== true;
          const cx = padLeft + (i + 0.5) * stepX;
          const isBull = c.close >= c.open;

          const yHigh = yForPrice(c.high);
          const yLow = yForPrice(c.low);
          const yOpen = yForPrice(c.open);
          const yClose = yForPrice(c.close);

          const candleStyle = this.candleVisualStyle(c, isForming);
          const wickColor = candleStyle.wickColor;
          const bodyColor = candleStyle.bodyColor;

          ctx.strokeStyle = wickColor;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx, yHigh);
          ctx.lineTo(cx, yLow);
          ctx.stroke();

          const top = Math.min(yOpen, yClose);
          const height = Math.max(1.5, Math.abs(yClose - yOpen));
          ctx.fillStyle = bodyColor;
          ctx.strokeStyle = wickColor;
          ctx.fillRect(cx - bodyW / 2, top, bodyW, height);
          if (isForming) {
            ctx.strokeRect(cx - bodyW / 2, top, bodyW, height);
          }

          if (i === 0 || i === Math.floor(slice.length / 2) || i === slice.length - 1) {
            ctx.fillStyle = '#8fa1bf';
            ctx.font = '10px monospace';
            const d = new Date(c.ts);
            const label = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
            ctx.fillText(label, Math.max(padLeft, cx - 28), h - 8);
          }
        }

        if (this.displayLayers.volume) {
          // Volume uses the same candle slice/index and remains independent of analysis inputs.
          const volumeValues = slice.map(c => Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0);
          const maxVisibleVolume = Math.max(0, ...volumeValues);
          const volumeBaselineY = volumeBottom;
          ctx.save();
          ctx.strokeStyle = 'rgba(143, 161, 191, 0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padLeft, volumeTop);
          ctx.lineTo(padLeft + plotW, volumeTop);
          ctx.moveTo(padLeft, volumeBaselineY);
          ctx.lineTo(padLeft + plotW, volumeBaselineY);
          ctx.stroke();
          ctx.fillStyle = '#8fa1bf';
          ctx.font = '9px sans-serif';
          ctx.fillText('VOL', padLeft + 3, volumeTop + 10);
          if (maxVisibleVolume > 0) {
            for (let i = 0; i < slice.length; i++) {
              const c = slice[i];
              const value = volumeValues[i];
              if (value <= 0) continue;
              const globalIdx = startIdx + i;
              const isForming = globalIdx >= this.closedCount && c.confirmed !== true;
              const barHeight = Math.max(1, (value / maxVisibleVolume) * Math.max(4, volumeHeight - 4));
              const cx = padLeft + (i + 0.5) * stepX;
              ctx.fillStyle = isForming
                ? 'rgba(148, 163, 184, 0.35)'
                : (c.close >= c.open ? 'rgba(34, 197, 94, 0.62)' : 'rgba(239, 68, 68, 0.62)');
              ctx.fillRect(cx - Math.max(1, bodyW / 2), volumeBaselineY - barHeight, Math.max(1, bodyW), barHeight);
            }
          }
          ctx.restore();
        }

        const drawLineSeries = (arr, color) => {
          if (!arr || !arr.length || !tsToClosedIdx.size) return;
          ctx.save();
          ctx.beginPath();
          ctx.rect(padLeft, padTop, plotW, pricePlotH);
          ctx.clip();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < slice.length; i++) {
            const c = slice[i];
            const closedIdx = tsToClosedIdx.get(c.ts);
            if (closedIdx === undefined) continue;
            const val = arr[closedIdx];
            if (!Number.isFinite(val)) continue;
            const cx = padLeft + (i + 0.5) * stepX;
            const cy = yForPrice(val);
            if (!started) {
              ctx.moveTo(cx, cy);
              started = true;
            } else {
              ctx.lineTo(cx, cy);
            }
          }
          ctx.stroke();
          ctx.restore();
        };

        if (this.analysis) {
          if (this.displayLayers.emas) {
            drawLineSeries(this.analysis.ema20, '#38bdf8');
            drawLineSeries(this.analysis.ema50, '#a855f7');
            drawLineSeries(this.analysis.ema200, '#eab308');
          }

          if (!this.marketStructure && this.displayLayers.pivots) {
            const swings = this.analysis.swings || { highs: [], lows: [] };
            const visibleLimit = this.displayMode === 'clean' ? 3 : this.displayMode === 'structure' ? 7 : Infinity;
            const visibleHighs = swings.highs.filter(point => {
              const idx = tsToGlobalIdx.get(point.ts);
              return Number.isFinite(point.ts) && idx !== undefined && idx >= startIdx && idx < endIdx;
            }).slice(-visibleLimit);
            const visibleLows = swings.lows.filter(point => {
              const idx = tsToGlobalIdx.get(point.ts);
              return Number.isFinite(point.ts) && idx !== undefined && idx >= startIdx && idx < endIdx;
            }).slice(-visibleLimit);
            ctx.font = '10px sans-serif';
            for (const hPt of visibleHighs) {
              const gIdx = tsToGlobalIdx.get(hPt.ts);
              const i = gIdx - startIdx;
              const cx = padLeft + (i + 0.5) * stepX;
              const cy = yForPrice(hPt.price) - 6;
              ctx.fillStyle = '#f59e0b';
              ctx.fillText('SH', cx - 6, cy);
            }
            for (const lPt of visibleLows) {
              const gIdx = tsToGlobalIdx.get(lPt.ts);
              const i = gIdx - startIdx;
              const cx = padLeft + (i + 0.5) * stepX;
              const cy = yForPrice(lPt.price) + 13;
              ctx.fillStyle = '#38bdf8';
              ctx.fillText('SL', cx - 5, cy);
            }
          }

          const projection = this.marketStructure;
          if (projection) {
            if (this.displayLayers.pivots) {
              const visibleMarkers = (projection.swing_markers || []).filter(marker => {
                const gIdx = tsToGlobalIdx.get(marker.anchor_time_ms);
                const availablePoint = xForAvailableTime(marker.visible_at_ms);
                const confirmationVisible = availablePoint && availablePoint.globalIdx >= startIdx && availablePoint.globalIdx < endIdx;
                return Number.isFinite(marker.price) && Number.isSafeInteger(marker.visible_at_ms) &&
                  marker.visible_at_ms <= projection.analysis_as_of_ms && confirmationVisible;
              });
              const markerLimit = this.displayMode === 'clean' ? 6 : this.displayMode === 'structure' ? 14 : visibleMarkers.length;
              ctx.font = 'bold 9px sans-serif';
              for (const marker of visibleMarkers.slice(-markerLimit)) {
                const gIdx = tsToGlobalIdx.get(marker.anchor_time_ms);
                const isHigh = marker.pivot_type === 'SWING_HIGH';
                if (gIdx !== undefined && gIdx >= startIdx && gIdx < endIdx) {
                  const i = gIdx - startIdx;
                  const cx = padLeft + (i + 0.5) * stepX;
                  const cy = yForPrice(marker.price) + (isHigh ? -8 : 15);
                  ctx.fillStyle = isHigh ? 'rgba(251, 191, 36, 0.9)' : 'rgba(125, 211, 252, 0.9)';
                  ctx.fillText(marker.label || (isHigh ? 'SH' : 'SL'), cx - 9, cy);
                }
                // P marks the time the pivot became knowable; the source label
                // remains anchored to the actual swing candle.
                drawCausalAvailability(gIdx, marker.visible_at_ms, marker.price,
                  isHigh ? 'rgba(251, 191, 36, 0.9)' : 'rgba(125, 211, 252, 0.9)', 'P');
              }
            }

            if (this.displayLayers.events) {
              const visibleEvents = (projection.structure_events || []).filter(event => {
                const gIdx = tsToGlobalIdx.get(event.anchor_time_ms);
                const availablePoint = xForAvailableTime(event.visible_at_ms);
                const confirmationVisible = availablePoint && availablePoint.globalIdx >= startIdx && availablePoint.globalIdx < endIdx;
                return Number.isFinite(event.level_price) && Number.isSafeInteger(event.visible_at_ms) &&
                  event.visible_at_ms <= projection.analysis_as_of_ms && confirmationVisible;
              });
              const eventLimit = this.displayMode === 'full' ? 30 : 8;
              ctx.font = 'bold 9px sans-serif';
              for (const event of visibleEvents.slice(-eventLimit)) {
                const gIdx = tsToGlobalIdx.get(event.anchor_time_ms);
                if (gIdx !== undefined && gIdx >= startIdx && gIdx < endIdx) {
                  const i = gIdx - startIdx;
                  const cx = padLeft + (i + 0.5) * stepX;
                  const cy = yForPrice(event.level_price) + (event.direction === 'BULLISH' ? -10 : 17);
                  const label = String(event.event_type || '').replace('BULLISH_', '↑').replace('BEARISH_', '↓').replace('_', ' ');
                  ctx.fillStyle = event.direction === 'BULLISH' ? '#4ade80' : '#fb7185';
                  ctx.fillText(label.slice(0, 11), Math.max(padLeft, cx - 18), cy);
                }
                // E marks the first point at which the closed-candle break was available.
                drawCausalAvailability(gIdx, event.visible_at_ms, event.level_price,
                  event.direction === 'BULLISH' ? '#4ade80' : '#fb7185', 'E');
              }
            }

            if (this.displayLayers.retests) {
              const eventById = new Map((projection.structure_events || []).map(event => [event.id, event]));
              const visibleRetests = (projection.retest_lifecycles || []).filter(lifecycle => {
                const point = xForAvailableTime(lifecycle.visible_at_ms);
                return point && point.globalIdx >= startIdx && point.globalIdx < endIdx;
              });
              for (const lifecycle of visibleRetests.slice(-8)) {
                const availabilityPoint = xForAvailableTime(lifecycle.visible_at_ms);
                const gIdx = availabilityPoint ? availabilityPoint.globalIdx : -1;
                if (gIdx < 0) continue;
                const event = eventById.get(lifecycle.breakout_event_id);
                const price = lifecycle.touch && Number.isFinite(lifecycle.touch.price)
                  ? lifecycle.touch.price : event && Number.isFinite(event.level_price) ? event.level_price : null;
                if (!Number.isFinite(price)) continue;
                const cx = availabilityPoint.x;
                const cy = yForPrice(price) + (lifecycle.direction === 'BULLISH' ? -18 : 24);
                const label = lifecycle.status === 'RETEST_SUCCESSFUL' ? 'RT ✓'
                  : lifecycle.status === 'RETEST_FAILED' ? 'RT ×'
                  : lifecycle.status === 'RETEST_UNRESOLVED' || lifecycle.status === 'RETEST_PENDING_CONFIRMATION' ? 'RT ?' : 'RT …';
                ctx.font = 'bold 9px sans-serif';
                ctx.fillStyle = lifecycle.status === 'RETEST_SUCCESSFUL' ? '#4ade80'
                  : lifecycle.status === 'RETEST_FAILED' ? '#fb7185' : '#fbbf24';
                ctx.fillText(label, Math.max(padLeft, cx - 10), cy);
              }
            }
          }
        }

        const refPrice = Number.isFinite(this.marketPrice)
          ? this.marketPrice
          : (this.candles.length ? this.candles[this.candles.length - 1].close : null);

        if (Number.isFinite(refPrice) && refPrice >= minP && refPrice <= maxP) {
          const yCur = yForPrice(refPrice);
          ctx.save();
          ctx.strokeStyle = 'rgba(230, 237, 247, 0.45)';
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(padLeft, yCur);
          ctx.lineTo(padLeft + plotW, yCur);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(padLeft + plotW + 2, yCur - 9, padRight - 4, 18);
          ctx.fillStyle = '#e6edf7';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(fmtPrice(refPrice), padLeft + plotW + 6, yCur + 4);
          ctx.restore();
        }
      }
    }

    // =========================================================================
// @ca-compat-body:end
  return CandleChart;
}
module.exports = { createCandleChartClass };
