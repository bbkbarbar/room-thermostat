const MODE_META = {
  off: { label: "Ki", icon: "mdi:power", color: "#9e9e9e" },
  heat: { label: "Fűtés", icon: "mdi:fire", color: "#ff7043" },
  cool: { label: "Hűtés", icon: "mdi:snowflake", color: "#2196f3" },
  heat_cool: { label: "Auto", icon: "mdi:autorenew", color: "#4caf50" },
};

const PRESET_META = {
  none: { label: "Normál", icon: "mdi:home-thermometer" },
  eco: { label: "Eco", icon: "mdi:leaf" },
  away: { label: "Távol", icon: "mdi:car" },
  ventilation: { label: "Szellőztetés", icon: "mdi:window-open-variant" },
  night: { label: "Éjszaka", icon: "mdi:bed-clock" },
};

const ACTION_LABELS = {
  heating: "Fűtés",
  cooling: "Hűtés",
  idle: "Készenlét",
  off: "Kikapcsolva",
  drying: "Szárítás",
  fan: "Ventilátor",
};

class RoomThermostatCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._renderedKey = null;
    this._graphPoints = [];
    this._lastGraphFetch = 0;
    this._fetchingGraph = false;
    this._graphFetchKey = null;
  }

  setConfig(config) {
    if (!config.entity) {
      throw new Error("Add meg az 'entity' mezőt (pl. climate.nappali)!");
    }
    this._config = {
      step: 0.1,
      show_header: true,
      show_humidity: true,
      show_action: true,
      font_scale: 1,
      show_graph: false,
      graph_hours: 12,
      graph_opacity: 0.28,
      heating_bg: "rgba(235, 141, 26, 0.3)",
      heating_border: "2px solid #eb8d1a",
      cooling_bg: "rgba(33, 150, 243, 0.3)",
      cooling_border: "2px solid #2196F3",
      idle_border: "1px solid var(--divider-color, rgba(255, 255, 255, 0.12))",
      ...config,
    };
    this._renderedKey = null;
    this._lastGraphFetch = 0;
    if (this._hass) {
      this._maybeFetchGraph();
      this._render();
    }
  }

  set hass(hass) {
    this._hass = hass;
    this._maybeFetchGraph();
    this._render();
  }

  getCardSize() {
    return 4;
  }

  _getEntity() {
    return this._hass?.states?.[this._config.entity];
  }

  _formatTemp(val) {
    if (val === undefined || val === null || Number.isNaN(Number(val))) {
      return "–";
    }
    return `${Number(val).toFixed(1).replace(".", ",")} °C`;
  }

  _formatHoursToDuration(val) {
    const hoursFloat = Number(val);
    if (Number.isNaN(hoursFloat)) return val;
    const totalMinutes = Math.round(hoursFloat * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h} ó és ${m} p`;
  }

  async _maybeFetchGraph() {
    if (!this._config.show_graph || !this._hass || this._fetchingGraph) return;

    const targetEntity = this._config.graph_entity || this._config.entity;
    const hours = Number(this._config.graph_hours) > 0 ? Number(this._config.graph_hours) : 12;
    const fetchKey = `${targetEntity}|${hours}`;
    const now = Date.now();
    const refreshMs = 5 * 60 * 1000; // 5 percenként frissít

    if (this._graphFetchKey === fetchKey && now - this._lastGraphFetch < refreshMs) {
      return;
    }

    this._fetchingGraph = true;
    this._graphFetchKey = fetchKey;
    const start = new Date(now - hours * 3600 * 1000).toISOString();
    const isClimate = targetEntity.startsWith("climate.");
    const url = `history/period/${start}?filter_entity_id=${encodeURIComponent(targetEntity)}&minimal_response=0&no_attributes=0`;

    try {
      const resp = await this._hass.callApi("GET", url);
      const series = Array.isArray(resp) && Array.isArray(resp[0]) ? resp[0] : [];
      const points = [];

      for (const item of series) {
        const ts = new Date(item.last_updated || item.last_changed).getTime();
        if (Number.isNaN(ts)) continue;
        const rawVal = isClimate
          ? item.attributes?.current_temperature
          : item.state;
        if (rawVal === undefined || rawVal === null || rawVal === "unavailable" || rawVal === "unknown") {
          continue;
        }
        const num = Number(rawVal);
        if (!Number.isNaN(num)) {
          points.push({ t: ts, v: num });
        }
      }

      this._graphPoints = points;
      this._lastGraphFetch = Date.now();
      this._renderedKey = null;
      this._render();
    } catch (_err) {
      this._graphPoints = [];
      this._lastGraphFetch = Date.now();
    } finally {
      this._fetchingGraph = false;
    }
  }

  _buildGraphSvg(hvacAction, hvacMode) {
    if (!this._config.show_graph || this._graphPoints.length < 2) {
      return "";
    }

    const pts = this._graphPoints;
    const minT = pts[0].t;
    const maxT = pts[pts.length - 1].t;
    const spanT = maxT - minT || 1;

    // így eltűnik a 0,1 °C-os oda-vissza "fűrészfog"
    // 1. Simítás: 6-8 órás ablakban ~10-15 perces bontás (max 40 pont),
    // így a rövidebb fűtési ciklusok felfutása is szépen kirajzolódik
    const bucketCount = Math.min(40, Math.max(12, Math.round(pts.length / 4)));
    const bucketSize = spanT / bucketCount;
    const smoothed = [];

    for (let i = 0; i < bucketCount; i++) {
      const bStart = minT + i * bucketSize;
      const bEnd = bStart + bucketSize;
      const inBucket = pts.filter(
        (p) => p.t >= bStart && (i === bucketCount - 1 ? p.t <= bEnd : p.t < bEnd)
      );
      if (inBucket.length > 0) {
        const avgT = inBucket.reduce((s, p) => s + p.t, 0) / inBucket.length;
        const avgV = inBucket.reduce((s, p) => s + p.v, 0) / inBucket.length;
        smoothed.push({ t: avgT, v: avgV });
      }
    }

    const data = smoothed.length >= 2 ? smoothed : pts;

    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of data) {
      if (p.v < minV) minV = p.v;
      if (p.v > maxV) maxV = p.v;
    }
    const spanV = maxV - minV;
    const padV = spanV < 0.2 ? 0.5 : spanV * 0.22;
    const lo = minV - padV;
    const hi = maxV + padV;
    const rangeV = hi - lo || 1;

    const W = 300;
    const H = 100;
    const coords = data.map((p) => ({
      x: ((p.t - data[0].t) / (data[data.length - 1].t - data[0].t || 1)) * W,
      y: H - ((p.v - lo) / rangeV) * (H - 16) - 6,
    }));

    // 2. Lekerekített görbe (smooth quadratic Bézier)
    let linePath = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length - 1; i++) {
      const mx = (coords[i].x + coords[i + 1].x) / 2;
      const my = (coords[i].y + coords[i + 1].y) / 2;
      linePath += ` Q ${coords[i].x.toFixed(1)},${coords[i].y.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    linePath += ` T ${last.x.toFixed(1)},${last.y.toFixed(1)}`;

    const areaPath = `${linePath} L ${W},${H} L 0,${H} Z`;

    const color =
      this._config.graph_color ||
      (hvacAction === "heating" || hvacMode === "heat"
        ? "#ff9800"
        : hvacAction === "cooling" || hvacMode === "cool"
        ? "#2196f3"
        : "var(--primary-text-color, #ffffff)");

    const lineOpacity = Number(this._config.graph_opacity ?? 0.35);
    const fillOpacity = Math.max(0, lineOpacity * 0.3); // nagyon halvány, ~7%-os kitöltés alul
    const gradId = `rt-grad-${Math.random().toString(36).slice(2, 8)}`;

    return `
      <svg class="bg-graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="${fillOpacity.toFixed(3)}" />
            <stop offset="100%" stop-color="${color}" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#${gradId})" />
        <path d="${linePath}" fill="none" stroke="${color}" stroke-opacity="${Math.min(1, lineOpacity + 0.1)}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
      </svg>
    `;
  }

  _openMoreInfo(entityId) {
    if (!entityId) return;
    const event = new CustomEvent("hass-more-info", {
      bubbles: true,
      composed: true,
      detail: { entityId },
    });
    this.dispatchEvent(event);
  }

  _callService(service, data) {
    this._hass.callService("climate", service, {
      entity_id: this._config.entity,
      ...data,
    });
  }

  _adjustTemp(type, delta) {
    const entity = this._getEntity();
    if (!entity) return;
    const attrs = entity.attributes;
    const step = Number(this._config.step || attrs.target_temp_step || 0.1);
    const min = Number(attrs.min_temp ?? 5);
    const max = Number(attrs.max_temp ?? 35);
    const clamp = (v) =>
      Math.min(max, Math.max(min, Math.round(v * 10) / 10));

    if (entity.state === "heat_cool") {
      const low = Number(attrs.target_temp_low ?? 22);
      const high = Number(attrs.target_temp_high ?? 25.5);
      if (type === "low") {
        this._callService("set_temperature", {
          target_temp_low: clamp(low + delta * step),
          target_temp_high: high,
        });
      } else {
        this._callService("set_temperature", {
          target_temp_low: low,
          target_temp_high: clamp(high + delta * step),
        });
      }
    } else {
      const current = Number(attrs.temperature ?? 22);
      this._callService("set_temperature", {
        temperature: clamp(current + delta * step),
      });
    }
  }

  _buildSensorRows(entity) {
    const attrs = entity.attributes;
    const rows = [];

    if (attrs.current_temperature !== undefined) {
      rows.push({
        name: "Aktuális",
        value: this._formatTemp(attrs.current_temperature),
        entity_id: this._config.entity,
      });
    }

    if (this._config.show_action) {
      const action = attrs.hvac_action || "off";
      rows.push({
        name: "Jelenleg",
        value: ACTION_LABELS[action] || action,
        entity_id: this._config.entity,
      });
    }

    if (Array.isArray(this._config.sensors)) {
      for (const s of this._config.sensors) {
        if (!s.entity) continue;
        const st = this._hass.states[s.entity];
        if (!st) continue;
        const rawUnit = st.attributes.unit_of_measurement || "";
        const unit = rawUnit ? ` ${rawUnit}` : "";
        let val = st.state;
        let display = `${val}${unit}`;

        if (
          s.format === "duration" ||
          (rawUnit === "h" && !Number.isNaN(Number(val)))
        ) {
          display = this._formatHoursToDuration(val);
        } else if (s.unit_precision !== undefined && !Number.isNaN(Number(val))) {
          val = Number(val).toFixed(s.unit_precision).replace(".", ",");
          display = `${val}${unit}`;
        } else if (rawUnit === "°C" && !Number.isNaN(Number(val))) {
          val = Number(val).toFixed(1).replace(".", ",");
          display = `${val}${unit}`;
        }

        rows.push({
          name: s.name || s.label || st.attributes.friendly_name || s.entity,
          value: display,
          entity_id: s.entity,
        });
      }
    }

    if (this._config.show_humidity && attrs.current_humidity !== undefined) {
      rows.push({
        name: "Pára",
        value: `${Math.round(Number(attrs.current_humidity))}%`,
        entity_id: this._config.entity,
      });
    }

    return rows;
  }

  _computeRenderKey(entity, rows) {
    const attrs = entity.attributes;
    return JSON.stringify([
      entity.state,
      attrs.hvac_action,
      attrs.preset_mode,
      attrs.temperature,
      attrs.target_temp_low,
      attrs.target_temp_high,
      attrs.current_temperature,
      attrs.current_humidity,
      attrs.hvac_modes,
      attrs.enabled_presets || attrs.preset_modes,
      this._config.font_scale,
      this._config.title_size,
      this._config.sensor_size,
      this._config.temp_size,
      this._config.arrow_size,
      this._config.show_graph,
      this._config.graph_opacity,
      this._config.graph_color,
      this._graphPoints.length,
      this._graphPoints.length ? this._graphPoints[this._graphPoints.length - 1].t : 0,
      rows,
    ]);
  }

  _render() {
    if (!this._hass || !this._config.entity) return;
    const entity = this._getEntity();
    if (!entity) {
      const missingKey = `missing:${this._config.entity}`;
      if (this._renderedKey === missingKey) return;
      this._renderedKey = missingKey;
      this.shadowRoot.innerHTML = `
        <ha-card style="padding:16px;">
          Entitás nem található: <b>${this._config.entity}</b>
        </ha-card>`;
      return;
    }

    const rows = this._buildSensorRows(entity);
    const renderKey = this._computeRenderKey(entity, rows);
    if (this._renderedKey === renderKey) {
      return;
    }
    this._renderedKey = renderKey;

    const attrs = entity.attributes;
    const hvacMode = entity.state;
    const hvacAction = attrs.hvac_action || "off";
    const presetMode = attrs.preset_mode || "none";
    const name = this._config.name || attrs.friendly_name || entity.entity_id;
    const icon = this._config.icon || "mdi:air-conditioner";

    const scale = Number(this._config.font_scale) > 0 ? Number(this._config.font_scale) : 1;
    const titleSize = this._config.title_size || `calc(1.25rem * ${scale})`;
    const sensorSize = this._config.sensor_size || `calc(0.92rem * ${scale})`;
    const tempValSize = this._config.temp_size || `calc(1.6rem * ${scale})`;
    const arrowSize = this._config.arrow_size || `calc(26px * ${scale})`;
    const modeLabelSize = `calc(0.78rem * ${scale})`;

    const hvacModes = Array.isArray(attrs.hvac_modes)
      ? attrs.hvac_modes
      : ["off", "heat", "cool", "heat_cool"];

    const presets = Array.isArray(attrs.enabled_presets)
      ? attrs.enabled_presets
      : Array.isArray(attrs.preset_modes)
      ? attrs.preset_modes
      : ["none"];

    const cardBg =
      hvacAction === "heating"
        ? this._config.heating_bg
        : hvacAction === "cooling"
        ? this._config.cooling_bg
        : "var(--ha-card-background, var(--card-background-color, rgba(30, 30, 30, 0.55)))";

    const cardBorder =
      hvacAction === "heating"
        ? this._config.heating_border
        : hvacAction === "cooling"
        ? this._config.cooling_border
        : this._config.idle_border;

    const isDual = hvacMode === "heat_cool";
    const lowTemp = attrs.target_temp_low;
    const highTemp = attrs.target_temp_high;
    const singleTemp = attrs.temperature;

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          container-type: inline-size;
        }
        ha-card {
          background: ${cardBg};
          border: ${cardBorder};
          border-radius: var(--ha-card-border-radius, 12px);
          color: var(--primary-text-color);
          padding: 14px 12px 12px 12px;
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          transition: background 0.25s ease, border-color 0.25s ease;
          box-sizing: border-box;
          overflow: hidden;
        }
        .top-area {
          position: relative;
          margin: -14px -12px 12px -12px;
          padding: 14px 12px 10px 12px;
          overflow: hidden;
        }
        .bg-graph {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
          z-index: 0;
        }
        .header,
        .body {
          position: relative;
          z-index: 1;
        }
        .header {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
          font-size: ${titleSize};
          font-weight: 500;
          cursor: pointer;
        }
        .header ha-icon {
          --mdc-icon-size: calc(24px * ${scale});
          color: var(--primary-text-color);
          opacity: 0.9;
        }
        .body {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .sensors {
          display: grid;
          grid-template-columns: max-content 1fr;
          justify-content: start;
          column-gap: 10px;
          row-gap: 4px;
          font-size: ${sensorSize};
          line-height: 1.3;
          padding-left: 4px;
        }
        .sensor-row {
          display: contents;
          cursor: pointer;
        }
        .sensor-row:hover .sensor-label,
        .sensor-row:hover .sensor-value {
          opacity: 0.8;
        }
        .sensor-label {
          color: var(--secondary-text-color);
          text-align: right;
          white-space: nowrap;
        }
        .sensor-value {
          color: var(--primary-text-color);
          font-weight: 500;
          white-space: nowrap;
          text-align: left;
        }
        .controls {
          display: flex;
          align-items: center;
          justify-content: space-evenly;
          gap: 12px;
        }
        .temp-control {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
        }
        .temp-btn {
          background: transparent;
          border: none;
          color: var(--primary-text-color);
          cursor: pointer;
          padding: 4px 12px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s ease;
        }
        .temp-btn:hover {
          background: rgba(255, 255, 255, 0.12);
        }
        .temp-btn ha-icon {
          --mdc-icon-size: ${arrowSize};
        }
        .temp-val {
          font-size: ${tempValSize};
          font-weight: 400;
          line-height: 1.2;
          text-align: center;
          white-space: nowrap;
        }
        @container (min-width: 400px) {
          .body {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
          }
          .sensors {
            flex: 0 0 auto;
          }
          .controls {
            flex: 1 1 auto;
            justify-content: flex-end;
            gap: 18px;
            padding-right: 4px;
          }
        }
        .mode-row {
          position: relative;
          z-index: 1;
          display: grid;
          grid-template-columns: repeat(${hvacModes.length}, 1fr);
          gap: 6px;
          margin-bottom: ${presets.length > 1 ? "6px" : "0"};
        }
        .mode-btn {
          border: none;
          border-radius: 8px;
          padding: 8px 4px;
          background: rgba(120, 120, 120, 0.28);
          color: var(--secondary-text-color);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
          font-size: ${modeLabelSize};
          transition: background 0.15s ease, color 0.15s ease;
        }
        .mode-btn ha-icon {
          --mdc-icon-size: calc(22px * ${scale});
        }
        .mode-btn.active {
          color: #ffffff;
          background: var(--mode-color, var(--primary-color));
          font-weight: 500;
        }
        .preset-row {
          position: relative;
          z-index: 1;
          display: grid;
          grid-template-columns: repeat(${presets.length}, 1fr);
          gap: 6px;
        }
        .preset-btn {
          border: none;
          border-radius: 8px;
          padding: 6px 4px;
          background: rgba(120, 120, 120, 0.24);
          color: var(--secondary-text-color);
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .preset-btn ha-icon {
          --mdc-icon-size: calc(20px * ${scale});
        }
        .preset-btn.active {
          background: var(--primary-color, #03a9f4);
          color: #ffffff;
        }
      </style>

      <ha-card>
        <div class="top-area">
          ${this._buildGraphSvg(hvacAction)}
          ${
            this._config.show_header
              ? `<div class="header" data-entity="${this._config.entity}">
                   <ha-icon icon="${icon}"></ha-icon>
                   <span>${name}</span>
                 </div>`
              : ""
          }

          <div class="body">
            <div class="sensors">
              ${rows
                .map(
                  (r) => `
                    <div class="sensor-row" data-entity="${r.entity_id}">
                      <div class="sensor-label">${r.name}:</div>
                      <div class="sensor-value">${r.value}</div>
                    </div>`
                )
                .join("")}
            </div>

            <div class="controls">
              ${
                isDual
                  ? `
                    <div class="temp-control" title="Fűtési cél">
                      <button class="temp-btn" data-type="low" data-delta="1">
                        <ha-icon icon="mdi:chevron-up"></ha-icon>
                      </button>
                      <span class="temp-val">${this._formatTemp(lowTemp)}</span>
                      <button class="temp-btn" data-type="low" data-delta="-1">
                        <ha-icon icon="mdi:chevron-down"></ha-icon>
                      </button>
                    </div>
                    <div class="temp-control" title="Hűtési cél">
                      <button class="temp-btn" data-type="high" data-delta="1">
                        <ha-icon icon="mdi:chevron-up"></ha-icon>
                      </button>
                      <span class="temp-val">${this._formatTemp(highTemp)}</span>
                      <button class="temp-btn" data-type="high" data-delta="-1">
                        <ha-icon icon="mdi:chevron-down"></ha-icon>
                      </button>
                    </div>
                  `
                  : `
                    <div class="temp-control">
                      <button class="temp-btn" data-type="single" data-delta="1">
                        <ha-icon icon="mdi:chevron-up"></ha-icon>
                      </button>
                      <span class="temp-val">${this._formatTemp(singleTemp)}</span>
                      <button class="temp-btn" data-type="single" data-delta="-1">
                        <ha-icon icon="mdi:chevron-down"></ha-icon>
                      </button>
                    </div>
                  `
              }
            </div>
          </div>
        </div>

        <div class="mode-row">
          ${hvacModes
            .map((m) => {
              const meta = MODE_META[m] || {
                label: m,
                icon: "mdi:thermostat",
                color: "var(--primary-color)",
              };
              const active = hvacMode === m ? "active" : "";
              return `
                <button class="mode-btn ${active}" data-mode="${m}" style="--mode-color: ${meta.color};">
                  <ha-icon icon="${meta.icon}"></ha-icon>
                  <span>${meta.label}</span>
                </button>`;
            })
            .join("")}
        </div>

        ${
          presets.length > 1
            ? `<div class="preset-row">
                ${presets
                  .map((p) => {
                    const meta = PRESET_META[p] || {
                      label: p,
                      icon: "mdi:tune",
                    };
                    const active = presetMode === p ? "active" : "";
                    return `
                      <button class="preset-btn ${active}" data-preset="${p}" title="${meta.label}">
                        <ha-icon icon="${meta.icon}"></ha-icon>
                      </button>`;
                  })
                  .join("")}
              </div>`
            : ""
        }
      </ha-card>
    `;

    this.shadowRoot.querySelector(".header")?.addEventListener("click", (e) => {
      this._openMoreInfo(e.currentTarget.dataset.entity);
    });

    this.shadowRoot.querySelectorAll(".sensor-row").forEach((row) => {
      row.addEventListener("click", () => {
        this._openMoreInfo(row.dataset.entity);
      });
    });

    this.shadowRoot.querySelectorAll(".temp-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._adjustTemp(btn.dataset.type, Number(btn.dataset.delta));
      });
    });

    this.shadowRoot.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.shadowRoot
          .querySelectorAll(".mode-btn")
          .forEach((b) => b.classList.toggle("active", b === btn));
        this._callService("set_hvac_mode", { hvac_mode: btn.dataset.mode });
      });
    });

    this.shadowRoot.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.shadowRoot
          .querySelectorAll(".preset-btn")
          .forEach((b) => b.classList.toggle("active", b === btn));
        this._callService("set_preset_mode", {
          preset_mode: btn.dataset.preset,
        });
      });
    });
  }
}

customElements.define("room-thermostat-card", RoomThermostatCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "room-thermostat-card",
  name: "Room Thermostat Card",
  description: "Áttetsző, témakövető termosztát kártya fűtés/hűtés színezéssel, opcionális háttérgrafikonnal és dinamikus presetekkel.",
});