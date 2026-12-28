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
      heating_bg: "rgba(235, 141, 26, 0.3)",
      heating_border: "2px solid #eb8d1a",
      cooling_bg: "rgba(33, 150, 243, 0.3)",
      cooling_border: "2px solid #2196F3",
      idle_border: "1px solid var(--divider-color, rgba(255, 255, 255, 0.12))",
      ...config,
    };
    this._renderedKey = null;
    if (this._hass) {
      this._render();
    }
  }

  set hass(hass) {
    this._hass = hass;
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
        label: "Aktuális",
        value: this._formatTemp(attrs.current_temperature),
      });
    }

    if (this._config.show_action) {
      const action = attrs.hvac_action || "off";
      rows.push({
        label: "Jelenleg",
        value: ACTION_LABELS[action] || action,
      });
    }

    if (Array.isArray(this._config.sensors)) {
      for (const s of this._config.sensors) {
        if (!s.entity) continue;
        const st = this._hass.states[s.entity];
        if (!st) continue;
        const unit = st.attributes.unit_of_measurement
          ? ` ${st.attributes.unit_of_measurement}`
          : "";
        let val = st.state;
        if (s.unit_precision !== undefined && !Number.isNaN(Number(val))) {
          val = Number(val).toFixed(s.unit_precision).replace(".", ",");
        } else if (
          st.attributes.unit_of_measurement === "°C" &&
          !Number.isNaN(Number(val))
        ) {
          val = Number(val).toFixed(1).replace(".", ",");
        }
        rows.push({
          label: s.label || st.attributes.friendly_name || s.entity,
          value: `${val}${unit}`,
        });
      }
    }

    if (this._config.show_humidity && attrs.current_humidity !== undefined) {
      rows.push({
        label: "Pára",
        value: `${Number(attrs.current_humidity).toFixed(1).replace(".", ",")}%`,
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
        }
        ha-card {
          background: ${cardBg};
          border: ${cardBorder};
          border-radius: var(--ha-card-border-radius, 12px);
          color: var(--primary-text-color);
          padding: 14px 14px 12px 14px;
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          transition: background 0.25s ease, border-color 0.25s ease;
          box-sizing: border-box;
        }
        .header {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
          font-size: 1.25rem;
          font-weight: 500;
        }
        .header ha-icon {
          --mdc-icon-size: 24px;
          color: var(--primary-text-color);
          opacity: 0.9;
        }
        .body {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 14px;
        }
        .sensors {
          display: grid;
          grid-template-columns: auto auto;
          column-gap: 12px;
          row-gap: 4px;
          font-size: 0.92rem;
          line-height: 1.3;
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
        }
        .controls {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 14px;
          flex-wrap: wrap;
        }
        .temp-control {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .temp-btn {
          background: transparent;
          border: none;
          color: var(--primary-text-color);
          cursor: pointer;
          padding: 4px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s ease;
        }
        .temp-btn:hover {
          background: rgba(255, 255, 255, 0.12);
        }
        .temp-btn ha-icon {
          --mdc-icon-size: 24px;
        }
        .temp-val {
          font-size: 1.45rem;
          font-weight: 400;
          min-width: 70px;
          text-align: center;
          white-space: nowrap;
        }
        .mode-row {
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
          font-size: 0.78rem;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .mode-btn ha-icon {
          --mdc-icon-size: 22px;
        }
        .mode-btn.active {
          color: #ffffff;
          background: var(--mode-color, var(--primary-color));
          font-weight: 500;
        }
        .preset-row {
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
          --mdc-icon-size: 20px;
        }
        .preset-btn.active {
          background: var(--primary-color, #03a9f4);
          color: #ffffff;
        }
      </style>

      <ha-card>
        ${
          this._config.show_header
            ? `<div class="header">
                 <ha-icon icon="${icon}"></ha-icon>
                 <span>${name}</span>
               </div>`
            : ""
        }

        <div class="body">
          <div class="sensors">
            ${rows
              .map(
                (r) =>
                  `<div class="sensor-label">${r.label}:</div>
                   <div class="sensor-value">${r.value}</div>`
              )
              .join("")}
          </div>

          <div class="controls">
            ${
              isDual
                ? `
                  <div class="temp-control" title="Fűtési cél">
                    <button class="temp-btn" data-type="low" data-delta="-1">
                      <ha-icon icon="mdi:minus"></ha-icon>
                    </button>
                    <span class="temp-val">${this._formatTemp(lowTemp)}</span>
                    <button class="temp-btn" data-type="low" data-delta="1">
                      <ha-icon icon="mdi:plus"></ha-icon>
                    </button>
                  </div>
                  <div class="temp-control" title="Hűtési cél">
                    <button class="temp-btn" data-type="high" data-delta="-1">
                      <ha-icon icon="mdi:minus"></ha-icon>
                    </button>
                    <span class="temp-val">${this._formatTemp(highTemp)}</span>
                    <button class="temp-btn" data-type="high" data-delta="1">
                      <ha-icon icon="mdi:plus"></ha-icon>
                    </button>
                  </div>
                `
                : `
                  <div class="temp-control">
                    <button class="temp-btn" data-type="single" data-delta="-1">
                      <ha-icon icon="mdi:minus"></ha-icon>
                    </button>
                    <span class="temp-val">${this._formatTemp(singleTemp)}</span>
                    <button class="temp-btn" data-type="single" data-delta="1">
                      <ha-icon icon="mdi:plus"></ha-icon>
                    </button>
                  </div>
                `
            }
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
  description: "Áttetsző, témakövető termosztát kártya fűtés/hűtés színezéssel és dinamikus presetekkel.",
});