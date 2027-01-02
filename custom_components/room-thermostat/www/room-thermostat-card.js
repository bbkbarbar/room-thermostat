const MODE_META = {
  off: { label: "Ki", icon: "mdi:power", color: "#9e9e9e" },
  heat: { label: "Fűtés", icon: "mdi:fire", color: "#ff7043" },
  cool: { label: "Hűtés", icon: "mdi:snowflake", color: "#2196f3" },
  heat_cool: { label: "Auto", icon: "mdi:autorenew", color: "#4caf50" },
  auto: { label: "Automatikus", icon: "mdi:autorenew", color: "#4caf50" },
};

const PRESET_META = {
  none: { label: "Normál", icon: "mdi:home-thermometer" },
  eco: { label: "Eco", icon: "mdi:leaf" },
  away: { label: "Távol", icon: "mdi:car" },
  ventilation: { label: "Szellőztetés", icon: "mdi:window-open-variant" },
  night: { label: "Éjszaka", icon: "mdi:bed-clock" },
  boost: { label: "Felfűt", icon: "mdi:heat-wave" },
};

const ACTION_LABELS = {
  heating: "Fűtés",
  cooling: "Hűtés",
  idle: "Készenlét",
  off: "Kikapcsolva",
  drying: "Szárítás",
  fan: "Ventilátor",
};

const DEFAULT_HEATING_BG = "rgba(235, 141, 26, 0.3)";
const DEFAULT_COOLING_BG = "rgba(33, 150, 243, 0.3)";

// Világos témában: krém/tejfehér áttetsző alap + meleg narancsos / hűvös kékes réteg
const DEFAULT_LIGHT_HEATING_BG =
  "linear-gradient(180deg, rgba(255, 246, 234, 0.88) 0%, rgba(255, 224, 184, 0.84) 100%), rgba(235, 141, 26, 0.22)";
const DEFAULT_LIGHT_COOLING_BG =
  "linear-gradient(180deg, rgba(238, 247, 255, 0.88) 0%, rgba(205, 231, 255, 0.84) 100%), rgba(33, 150, 243, 0.22)";

const GRAPH_CACHE = new Map();
const GRAPH_IN_FLIGHT = new Map();
const GRAPH_CACHE_TTL_MS = 5 * 60 * 1000;
const LIVE_ANCHOR_MAX_GAP_MS = 45 * 60 * 1000;

let CARD_UID_SEQ = 0;

function resolveModeLabel(mode, config) {
  const customMap = config?.mode_labels;
  if (
    customMap &&
    typeof customMap === "object" &&
    Object.prototype.hasOwnProperty.call(customMap, mode) &&
    customMap[mode] !== undefined &&
    customMap[mode] !== null &&
    String(customMap[mode]).trim() !== ""
  ) {
    return String(customMap[mode]);
  }
  return MODE_META[mode]?.label || mode;
}

function resolvePresetLabel(preset, config) {
  const customMap = config?.preset_labels;
  if (
    customMap &&
    typeof customMap === "object" &&
    Object.prototype.hasOwnProperty.call(customMap, preset) &&
    customMap[preset] !== undefined &&
    customMap[preset] !== null &&
    String(customMap[preset]).trim() !== ""
  ) {
    return String(customMap[preset]);
  }
  return PRESET_META[preset]?.label || preset;
}

function isValidTempAttr(val) {
  if (val === undefined || val === null || val === "") return false;
  if (typeof val === "string") {
    const s = val.trim().toLowerCase();
    if (s === "unavailable" || s === "unknown" || s === "none") return false;
  }
  return Number.isFinite(Number(val));
}

function hasDualSetpointTargets(attrs) {
  return (
    isValidTempAttr(attrs?.target_temp_low) ||
    isValidTempAttr(attrs?.target_temp_high)
  );
}

function isDualSetpointMode(hvacMode, attrs) {
  return (
    hvacMode === "heat_cool" ||
    (hvacMode === "auto" && hasDualSetpointTargets(attrs))
  );
}

function isEntityActiveFlag(stateObj) {
  if (!stateObj) return false;
  const raw = stateObj.state;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    return s === "on" || s === "true" || s === "1";
  }
  return false;
}

function parseCssColorLuminance(cssColor) {
  if (!cssColor || typeof cssColor !== "string") return null;
  const s = cssColor.trim().toLowerCase();
  if (s === "transparent" || s === "initial" || s === "inherit") return null;
  const m = s.match(
    /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.%]+))?\s*\)/
  );
  if (!m) return null;
  let alpha = 1;
  if (m[4] !== undefined) {
    alpha = m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  }
  if (!Number.isFinite(alpha) || alpha < 0.15) return null;
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  if ([r, g, b].some((v) => !Number.isFinite(v))) return null;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function parseNumericState(stateObj, isClimate = false) {
  if (!stateObj) return null;
  const rawVal = isClimate
    ? stateObj.attributes?.current_temperature
    : stateObj.state;
  if (
    rawVal === undefined ||
    rawVal === null ||
    rawVal === "unavailable" ||
    rawVal === "unknown"
  ) {
    return null;
  }
  const num = Number(rawVal);
  if (Number.isNaN(num) || !Number.isFinite(num)) return null;
  const tsRaw = stateObj.last_updated || stateObj.last_changed;
  const ts = tsRaw ? new Date(tsRaw).getTime() : Date.now();
  return { v: num, t: Number.isNaN(ts) ? Date.now() : ts };
}

function anchorSeriesWithLive(points, liveSample, maxGapMs = LIVE_ANCHOR_MAX_GAP_MS) {
  if (!Array.isArray(points) || points.length === 0) {
    return liveSample ? [{ ...liveSample, live: true }] : [];
  }
  if (!liveSample) return points;

  const out = points.slice();
  const last = out[out.length - 1];
  if (liveSample.t > last.t && liveSample.t - last.t <= maxGapMs) {
    out.push({ t: liveSample.t, v: liveSample.v, live: true });
  } else if (liveSample.t >= last.t) {
    out[out.length - 1] = { t: last.t, v: liveSample.v, live: true };
  }
  return out;
}

function normalizeSetpointHistoryMode(val) {
  const s = String(val || "line").toLowerCase();
  if (s === "off" || s === "line" || s === "history" || s === "both") {
    return s;
  }
  return "line";
}

function carryForwardStepSeries(pts, startMs, fallbackValue) {
  const valid = (Array.isArray(pts) ? pts : [])
    .filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);

  if (valid.length === 0) {
    if (!Number.isFinite(fallbackValue)) return [];
    return [{ t: startMs, v: fallbackValue, carried: true }];
  }

  const out = [];
  if (valid[0].t > startMs) {
    out.push({ t: startMs, v: valid[0].v, carried: true });
  }
  for (const p of valid) {
    out.push({ t: Math.max(startMs, p.t), v: p.v });
  }
  return out;
}

class RoomThermostatCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._uid = `rtc${++CARD_UID_SEQ}`;
    this._config = {};
    this._hass = null;
    this._renderedKey = null;
    this._graphPoints = [];
    this._humidityPoints = [];
    this._absHumidityPoints = [];
    this._overlayPoints = [];
    this._setpointHistory = [];
    this._setpointLowHistory = [];
    this._setpointHighHistory = [];
    this._ventIntervals = [];
    this._ventOpenOngoing = false;
    this._actionIntervals = [];
    this._historyStartMs = 0;
    this._historyEndMs = 0;
    this._lastGraphFetch = 0;
    this._graphFetchKey = null;
    this._lastObservedAction = null;
    this._lastObservedVent = false;
    this._isVisible = true;
    this._isDark = true;
    this._themeObserver = null;
    this._rafThemeId = null;
    this._mediaQuery =
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    this._boundMediaChange = () => this._scheduleThemeSync();
    this._boundVisibilityChange = () => {
      this._isVisible = !document.hidden;
      if (this._isVisible && this._hass && this._config.show_graph) {
        this._maybeFetchGraph();
      }
      if (this._isVisible) {
        this._scheduleThemeSync();
      }
    };
  }

  connectedCallback() {
    document.addEventListener("visibilitychange", this._boundVisibilityChange);
    this._startThemeObservers();
    this._isVisible = !document.hidden;
    this._scheduleThemeSync();
    if (this._hass && this._config.show_graph) {
      this._maybeFetchGraph();
    }
  }

  disconnectedCallback() {
    document.removeEventListener("visibilitychange", this._boundVisibilityChange);
    if (this._themeObserver) {
      this._themeObserver.disconnect();
      this._themeObserver = null;
    }
    if (this._mediaQuery?.removeEventListener) {
      this._mediaQuery.removeEventListener("change", this._boundMediaChange);
    }
    if (this._rafThemeId !== null) {
      cancelAnimationFrame(this._rafThemeId);
      this._rafThemeId = null;
    }
  }

  _startThemeObservers() {
    if (!this._themeObserver && typeof MutationObserver !== "undefined") {
      this._themeObserver = new MutationObserver(() => this._scheduleThemeSync());
      const targets = [document.documentElement, document.body].filter(Boolean);
      targets.forEach((el) => {
        this._themeObserver.observe(el, {
          attributes: true,
          attributeFilter: ["style", "class", "data-theme"],
        });
      });
    }
    if (this._mediaQuery?.addEventListener) {
      this._mediaQuery.addEventListener("change", this._boundMediaChange);
    }
  }

  _scheduleThemeSync() {
    if (this._rafThemeId !== null) return;
    this._rafThemeId = requestAnimationFrame(() => {
      this._rafThemeId = null;
      this._syncThemeState();
    });
  }

  _detectDisplayedDarkTheme() {
    const override = String(this._config?.theme || "auto").toLowerCase();
    if (override === "dark") return true;
    if (override === "light") return false;

    const cardEl = this.shadowRoot?.querySelector("ha-card");
    const probeTargets = [cardEl, this, document.body, document.documentElement].filter(
      Boolean
    );

    for (const el of probeTargets) {
      const cs = getComputedStyle(el);
      const fgLum = parseCssColorLuminance(cs.color);
      if (fgLum !== null) {
        return fgLum > 0.55;
      }
    }

    for (const el of probeTargets) {
      const cs = getComputedStyle(el);
      const bgLum = parseCssColorLuminance(cs.backgroundColor);
      if (bgLum !== null) {
        return bgLum < 0.5;
      }
    }

    if (typeof this._hass?.themes?.darkMode === "boolean") {
      return this._hass.themes.darkMode;
    }

    return this._mediaQuery?.matches ?? true;
  }

  _syncThemeState() {
    const nextDark = this._detectDisplayedDarkTheme();
    const cardEl = this.shadowRoot?.querySelector("ha-card");
    if (cardEl) {
      cardEl.dataset.theme = nextDark ? "dark" : "light";
    }
    if (nextDark !== this._isDark) {
      this._isDark = nextDark;
      this._renderedKey = null;
      this._render();
    }
  }

  static getConfigElement() {
    return document.createElement("room-thermostat-card-editor");
  }

  static getStubConfig() {
    return {
      entity: "",
      force_row: "auto",
      show_graph: false,
      show_graph_humidity: false,
      graph_humidity_color: "#00bcd4",
      show_graph_absolute_humidity: false,
      graph_absolute_humidity_color: "#fdd835",
      show_abs_humidity_inline: "auto",
      abs_humidity_muted: false,
      show_graph_hvac_action: false,
      graph_heating_color: "#ff7043",
      graph_cooling_color: "#2196f3",
      graph_overlay_entity: "",
      graph_overlay_color: "#ab47bc",
      setpoint_history: "line",
      setpoint_step: true,
      cheap_energy_entity: "",
      cheap_energy_color: "#2e7d32",
      cheap_energy_style: "glow",
    };
  }

  setConfig(config) {
    if (!config.entity) {
      throw new Error("Add meg az 'entity' mezőt (pl. climate.nappali)!");
    }
    const legacyShowTarget = Boolean(config.show_graph_target);
    const resolvedSetpointHistory =
      config.setpoint_history !== undefined
        ? normalizeSetpointHistoryMode(config.setpoint_history)
        : legacyShowTarget
        ? "line"
        : "off";

    this._config = {
      step: 0.1,
      show_header: true,
      show_humidity: true,
      show_abs_humidity_inline: "auto", // "auto" | true | false
      abs_humidity_muted: false,
      show_action: true,
      font_scale: 1,
      force_row: "auto", // "auto" | true | false
      theme: "auto", // "auto" | "dark" | "light"
      mode_labels: {},
      preset_labels: {},
      cheap_energy_entity: "",
      cheap_energy_color: "#2e7d32",
      cheap_energy_style: "glow", // "glow" | "border" | "both"
      show_graph: false,
      show_graph_target: legacyShowTarget,
      setpoint_history: resolvedSetpointHistory, // "off" | "line" | "history" | "both"
      setpoint_step: true,
      show_graph_ventilation: false,
      show_graph_humidity: false,
      graph_humidity_color: "#00bcd4",
      show_graph_absolute_humidity: false,
      graph_absolute_humidity_color: "#fdd835",
      show_graph_hvac_action: false,
      graph_heating_color: "#ff7043",
      graph_cooling_color: "#2196f3",
      graph_overlay_entity: "",
      graph_overlay_color: "#ab47bc",
      graph_ventilation_style: "gradient", // "gradient" | "bar" | "hatched" | "line"
      graph_hours: 12,
      graph_opacity: 0.35,
      heating_bg: DEFAULT_HEATING_BG,
      heating_border: "2px solid #eb8d1a",
      light_heating_bg: DEFAULT_LIGHT_HEATING_BG,
      cooling_bg: DEFAULT_COOLING_BG,
      cooling_border: "2px solid #2196F3",
      light_cooling_bg: DEFAULT_LIGHT_COOLING_BG,
      idle_border: "1px solid var(--divider-color, rgba(255, 255, 255, 0.12))",
      ...config,
    };
    this._config.setpoint_history = normalizeSetpointHistoryMode(
      this._config.setpoint_history
    );
    this._renderedKey = null;
    this._lastGraphFetch = 0;
    this._lastObservedAction = null;
    this._lastObservedVent = false;
    if (this._hass) {
      this._maybeFetchGraph();
      this._render();
    }
    this._scheduleThemeSync();
  }

  set hass(hass) {
    this._hass = hass;
    const entity = this._getEntity();
    const attrs = entity?.attributes || {};
    const liveAction =
      attrs.hvac_action === "heating" || attrs.hvac_action === "cooling"
        ? attrs.hvac_action
        : "idle";
    const liveVent = Boolean(
      attrs.preset_mode === "ventilation" ||
        (Array.isArray(attrs.triggered_openings) &&
          attrs.triggered_openings.length > 0)
    );

    if (
      this._config.show_graph &&
      ((this._lastObservedAction !== null && liveAction !== this._lastObservedAction) ||
        liveVent !== this._lastObservedVent)
    ) {
      if (this._graphFetchKey) {
        GRAPH_CACHE.delete(this._graphFetchKey);
      }
      this._lastGraphFetch = 0;
    }
    this._lastObservedAction = liveAction;
    this._lastObservedVent = liveVent;

    if (this._isVisible) {
      this._maybeFetchGraph();
    }
    this._render();
    this._scheduleThemeSync();
  }

  _resolveCardBackground(hvacAction, isDark) {
    if (hvacAction === "heating") {
      return isDark
        ? this._config.heating_bg || DEFAULT_HEATING_BG
        : this._config.light_heating_bg || DEFAULT_LIGHT_HEATING_BG;
    }
    if (hvacAction === "cooling") {
      return isDark
        ? this._config.cooling_bg || DEFAULT_COOLING_BG
        : this._config.light_cooling_bg || DEFAULT_LIGHT_COOLING_BG;
    }
    return "var(--ha-card-background, var(--card-background-color, rgba(30, 30, 30, 0.55)))";
  }

  getCardSize() {
    return 4;
  }

  _getEntity() {
    return this._hass?.states?.[this._config.entity];
  }

  _isCheapEnergyActive() {
    const entityId = String(this._config?.cheap_energy_entity || "").trim();
    if (!entityId) return false;
    return isEntityActiveFlag(this._hass?.states?.[entityId]);
  }

  _resolveHumidityEntity(entity) {
    const attrs = entity?.attributes || {};
    if (attrs.humidity_sensor && this._hass?.states?.[attrs.humidity_sensor]) {
      return attrs.humidity_sensor;
    }
    if (Array.isArray(this._config.sensors)) {
      for (const s of this._config.sensors) {
        if (!s?.entity) continue;
        const st = this._hass?.states?.[s.entity];
        if (!st) continue;
        const dc = st.attributes?.device_class;
        const unit = st.attributes?.unit_of_measurement;
        if (dc === "humidity" || unit === "%") {
          return s.entity;
        }
      }
    }
    return null;
  }

  _resolveAbsoluteHumidityEntity(entity) {
    const attrs = entity?.attributes || {};
    if (
      attrs.absolute_humidity_sensor &&
      this._hass?.states?.[attrs.absolute_humidity_sensor]
    ) {
      return attrs.absolute_humidity_sensor;
    }
    if (Array.isArray(this._config.sensors)) {
      for (const s of this._config.sensors) {
        if (!s?.entity) continue;
        const st = this._hass?.states?.[s.entity];
        if (!st) continue;
        const unit = String(st.attributes?.unit_of_measurement || "").toLowerCase();
        if (unit === "g/m³" || unit === "g/m3") {
          return s.entity;
        }
      }
    }
    return null;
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

  _applyHistoryPayload(payload, fetchKey, fetchedAt) {
    this._graphPoints = payload.points;
    this._humidityPoints = payload.humPoints;
    this._absHumidityPoints = payload.absHumPoints;
    this._overlayPoints = payload.overlayPoints || [];
    this._setpointHistory = payload.setpointHistory || [];
    this._setpointLowHistory = payload.setpointLowHistory || [];
    this._setpointHighHistory = payload.setpointHighHistory || [];
    this._ventIntervals = payload.ventIntervals;
    this._ventOpenOngoing = payload.ventOpenOngoing;
    this._actionIntervals = payload.actionIntervals || [];
    this._historyStartMs = payload.historyStartMs || 0;
    this._historyEndMs = payload.historyEndMs;
    this._graphFetchKey = fetchKey;
    this._lastGraphFetch = fetchedAt;
    this._renderedKey = null;
    this._render();
  }

  async _maybeFetchGraph() {
    if (!this._config.show_graph || !this._hass) return;

    const entity = this._getEntity();
    const targetEntity = this._config.graph_entity || this._config.entity;
    const overlayEntity = String(this._config.graph_overlay_entity || "").trim() || null;
    const needVent = Boolean(this._config.show_graph_ventilation);
    const needAction = Boolean(this._config.show_graph_hvac_action);
    const setpointMode = normalizeSetpointHistoryMode(this._config.setpoint_history);
    const needSetpointHistory = setpointMode === "history" || setpointMode === "both";
    const useMinimalResponse = !needVent && !needAction && !needSetpointHistory;
    const humidityEntity = this._config.show_graph_humidity
      ? this._resolveHumidityEntity(entity)
      : null;
    const absHumidityEntity = this._config.show_graph_absolute_humidity
      ? this._resolveAbsoluteHumidityEntity(entity)
      : null;
    const hours =
      Number(this._config.graph_hours) > 0 ? Number(this._config.graph_hours) : 12;
    const fetchKey = `${targetEntity}|${hours}|${needVent}|${needAction}|${needSetpointHistory}|${useMinimalResponse}|${
      humidityEntity || ""
    }|${absHumidityEntity || ""}|${overlayEntity || ""}|${this._config.entity}`;
    const now = Date.now();

    const cached = GRAPH_CACHE.get(fetchKey);
    if (cached && now - cached.fetchedAt < GRAPH_CACHE_TTL_MS) {
      if (
        this._graphFetchKey !== fetchKey ||
        this._lastGraphFetch !== cached.fetchedAt
      ) {
        this._applyHistoryPayload(cached.payload, fetchKey, cached.fetchedAt);
      }
      return;
    }

    if (GRAPH_IN_FLIGHT.has(fetchKey)) {
      try {
        const shared = await GRAPH_IN_FLIGHT.get(fetchKey);
        if (shared && this._hass) {
          this._applyHistoryPayload(shared.payload, fetchKey, shared.fetchedAt);
        }
      } catch (_err) {
        // Hibakezelés a kezdeményezőnél
      }
      return;
    }

    const startMs = now - hours * 3600 * 1000;
    const start = new Date(startMs).toISOString();

    const entitySet = new Set([targetEntity]);
    if (needVent || needAction || needSetpointHistory) entitySet.add(this._config.entity);
    if (humidityEntity) entitySet.add(humidityEntity);
    if (absHumidityEntity) entitySet.add(absHumidityEntity);
    if (overlayEntity) entitySet.add(overlayEntity);

    const entities = Array.from(entitySet);
    const minimalSuffix = useMinimalResponse ? "&minimal_response" : "";
    const url = `history/period/${start}?filter_entity_id=${encodeURIComponent(
      entities.join(",")
    )}${minimalSuffix}`;

    const requestPromise = (async () => {
      try {
        const resp = await this._hass.callApi("GET", url);
        const lists = Array.isArray(resp) ? resp : [];

        const findSeries = (id) =>
          lists.find(
            (arr) =>
              Array.isArray(arr) &&
              arr.some((item) => item && item.entity_id === id)
          ) || [];

        const tempSeries = findSeries(targetEntity);
        const isClimate = targetEntity.startsWith("climate.");
        const points = [];
        let maxTs = startMs;

        for (const item of tempSeries) {
          const ts = new Date(item.last_updated || item.last_changed).getTime();
          if (Number.isNaN(ts)) continue;
          if (ts > maxTs) maxTs = ts;
          const rawVal = isClimate ? item.attributes?.current_temperature : item.state;
          if (
            rawVal === undefined ||
            rawVal === null ||
            rawVal === "unavailable" ||
            rawVal === "unknown"
          ) {
            continue;
          }
          const num = Number(rawVal);
          if (!Number.isNaN(num)) {
            points.push({ t: ts, v: num });
          }
        }

        const humPoints = [];
        if (humidityEntity) {
          const humSeries = findSeries(humidityEntity);
          for (const item of humSeries) {
            const ts = new Date(item.last_updated || item.last_changed).getTime();
            if (Number.isNaN(ts)) continue;
            if (ts > maxTs) maxTs = ts;
            const rawVal = item.state;
            if (
              rawVal === undefined ||
              rawVal === null ||
              rawVal === "unavailable" ||
              rawVal === "unknown"
            ) {
              continue;
            }
            const num = Number(rawVal);
            if (!Number.isNaN(num)) {
              humPoints.push({ t: ts, v: num });
            }
          }
        }

        const absHumPoints = [];
        if (absHumidityEntity) {
          const absSeries = findSeries(absHumidityEntity);
          for (const item of absSeries) {
            const ts = new Date(item.last_updated || item.last_changed).getTime();
            if (Number.isNaN(ts)) continue;
            if (ts > maxTs) maxTs = ts;
            const rawVal = item.state;
            if (
              rawVal === undefined ||
              rawVal === null ||
              rawVal === "unavailable" ||
              rawVal === "unknown"
            ) {
              continue;
            }
            const num = Number(rawVal);
            if (!Number.isNaN(num)) {
              absHumPoints.push({ t: ts, v: num });
            }
          }
        }

        const overlayPoints = [];
        if (overlayEntity) {
          const overlaySeries = findSeries(overlayEntity);
          const isOverlayClimate = overlayEntity.startsWith("climate.");
          for (const item of overlaySeries) {
            const ts = new Date(item.last_updated || item.last_changed).getTime();
            if (Number.isNaN(ts)) continue;
            if (ts > maxTs) maxTs = ts;
            const rawVal = isOverlayClimate
              ? item.attributes?.current_temperature
              : item.state;
            if (
              rawVal === undefined ||
              rawVal === null ||
              rawVal === "unavailable" ||
              rawVal === "unknown"
            ) {
              continue;
            }
            const num = Number(rawVal);
            if (!Number.isNaN(num) && Number.isFinite(num)) {
              overlayPoints.push({ t: ts, v: num });
            }
          }
        }

        const climateSeries = findSeries(this._config.entity);
        const setpointHistory = [];
        const setpointLowHistory = [];
        const setpointHighHistory = [];

        if (needSetpointHistory) {
          let lastSingle = null;
          let lastLow = null;
          let lastHigh = null;
          for (const item of climateSeries) {
            const ts = new Date(item.last_updated || item.last_changed).getTime();
            if (Number.isNaN(ts)) continue;
            const attrs = item?.attributes || {};
            const state = item?.state;
            if (state === "off") {
              continue;
            }
            const dual = isDualSetpointMode(state, attrs);
            if (dual) {
              if (isValidTempAttr(attrs.target_temp_low)) {
                const v = Number(attrs.target_temp_low);
                if (v !== lastLow) {
                  setpointLowHistory.push({ t: ts, v });
                  lastLow = v;
                }
              }
              if (isValidTempAttr(attrs.target_temp_high)) {
                const v = Number(attrs.target_temp_high);
                if (v !== lastHigh) {
                  setpointHighHistory.push({ t: ts, v });
                  lastHigh = v;
                }
              }
            } else if (isValidTempAttr(attrs.temperature)) {
              const v = Number(attrs.temperature);
              if (v !== lastSingle) {
                setpointHistory.push({ t: ts, v });
                lastSingle = v;
              }
            }
          }
        }

        const ventIntervals = [];
        let ventOpenOngoing = false;
        if (needVent) {
          let openStart = null;
          for (const item of climateSeries) {
            const ts = new Date(item.last_updated || item.last_changed).getTime();
            if (Number.isNaN(ts)) continue;
            const attrs = item?.attributes;
            if (!attrs || attrs.preset_mode === undefined) {
              continue;
            }
            const hasOpenings =
              Array.isArray(attrs.triggered_openings) &&
              attrs.triggered_openings.length > 0;
            const isVent = attrs.preset_mode === "ventilation" || hasOpenings;
            if (isVent && openStart === null) {
              openStart = Math.max(startMs, ts);
            } else if (!isVent && openStart !== null) {
              ventIntervals.push({ start: openStart, end: ts, ongoing: false });
              openStart = null;
            }
          }
          if (openStart !== null) {
            ventIntervals.push({ start: openStart, end: now, ongoing: true });
            ventOpenOngoing = true;
          }
        }

        const actionIntervals = [];
        if (needAction) {
          let activeAction = null;
          let activeStart = null;
          for (const item of climateSeries) {
            const ts = new Date(item.last_updated || item.last_changed).getTime();
            if (Number.isNaN(ts)) continue;
            const act = item.attributes?.hvac_action;
            if (act === undefined) {
              continue;
            }
            const isHeatOrCool = act === "heating" || act === "cooling";
            if (isHeatOrCool && activeAction !== act) {
              if (activeAction !== null && activeStart !== null) {
                actionIntervals.push({
                  start: activeStart,
                  end: ts,
                  action: activeAction,
                  ongoing: false,
                });
              }
              activeAction = act;
              activeStart = Math.max(startMs, ts);
            } else if (!isHeatOrCool && activeAction !== null) {
              actionIntervals.push({
                start: activeStart,
                end: ts,
                action: activeAction,
                ongoing: false,
              });
              activeAction = null;
              activeStart = null;
            }
          }
          if (activeAction !== null && activeStart !== null) {
            actionIntervals.push({
              start: activeStart,
              end: now,
              action: activeAction,
              ongoing: true,
            });
          }
        }

        const payload = {
          points,
          humPoints,
          absHumPoints,
          overlayPoints,
          setpointHistory,
          setpointLowHistory,
          setpointHighHistory,
          ventIntervals,
          ventOpenOngoing,
          actionIntervals,
          historyStartMs: startMs,
          historyEndMs: maxTs,
        };
        const fetchedAt = Date.now();
        GRAPH_CACHE.set(fetchKey, { payload, fetchedAt });
        return { payload, fetchedAt };
      } catch (_err) {
        const payload = {
          points: [],
          humPoints: [],
          absHumPoints: [],
          overlayPoints: [],
          setpointHistory: [],
          setpointLowHistory: [],
          setpointHighHistory: [],
          ventIntervals: [],
          ventOpenOngoing: false,
          actionIntervals: [],
          historyStartMs: startMs,
          historyEndMs: now,
        };
        const fetchedAt = Date.now();
        return { payload, fetchedAt };
      } finally {
        GRAPH_IN_FLIGHT.delete(fetchKey);
      }
    })();

    GRAPH_IN_FLIGHT.set(fetchKey, requestPromise);
    const result = await requestPromise;
    if (this._hass) {
      this._applyHistoryPayload(result.payload, fetchKey, result.fetchedAt);
    }
  }

  _getAnchoredSeries(entity, humidityEntity, absHumidityEntity) {
    const targetEntity = this._config.graph_entity || this._config.entity;
    const isClimate = targetEntity.startsWith("climate.");
    const liveTemp = parseNumericState(this._hass?.states?.[targetEntity], isClimate);
    const points = anchorSeriesWithLive(this._graphPoints, liveTemp);

    const liveHum = humidityEntity
      ? parseNumericState(this._hass?.states?.[humidityEntity], false)
      : null;
    const humPoints = anchorSeriesWithLive(this._humidityPoints, liveHum);

    const liveAbsHum = absHumidityEntity
      ? parseNumericState(this._hass?.states?.[absHumidityEntity], false)
      : null;
    const absHumPoints = anchorSeriesWithLive(this._absHumidityPoints, liveAbsHum);

    const overlayEntity = String(this._config.graph_overlay_entity || "").trim() || null;
    const liveOverlay = overlayEntity
      ? parseNumericState(
          this._hass?.states?.[overlayEntity],
          overlayEntity.startsWith("climate.")
        )
      : null;
    const overlayPoints = anchorSeriesWithLive(this._overlayPoints, liveOverlay);

    const now = Date.now();
    const attrs = entity?.attributes || {};
    const hvacMode = entity?.state;

    const liveSingleSetpoint =
      hvacMode !== "off" && isValidTempAttr(attrs.temperature)
        ? { t: now, v: Number(attrs.temperature) }
        : null;
    const liveLowSetpoint =
      hvacMode !== "off" && isValidTempAttr(attrs.target_temp_low)
        ? { t: now, v: Number(attrs.target_temp_low) }
        : null;
    const liveHighSetpoint =
      hvacMode !== "off" && isValidTempAttr(attrs.target_temp_high)
        ? { t: now, v: Number(attrs.target_temp_high) }
        : null;

    const setpointHistory = anchorSeriesWithLive(
      this._setpointHistory,
      liveSingleSetpoint,
      Number.POSITIVE_INFINITY
    );
    const setpointLowHistory = anchorSeriesWithLive(
      this._setpointLowHistory,
      liveLowSetpoint,
      Number.POSITIVE_INFINITY
    );
    const setpointHighHistory = anchorSeriesWithLive(
      this._setpointHighHistory,
      liveHighSetpoint,
      Number.POSITIVE_INFINITY
    );

    const isCurrentlyVent =
      attrs.preset_mode === "ventilation" ||
      (Array.isArray(attrs.triggered_openings) && attrs.triggered_openings.length > 0);

    const ventIntervals = this._ventIntervals.map((iv, idx) => {
      if (idx === this._ventIntervals.length - 1) {
        if (isCurrentlyVent) {
          return { start: iv.start, end: Math.max(iv.end, now), ongoing: true };
        }
        if (iv.ongoing) {
          return { start: iv.start, end: Math.min(iv.end, now), ongoing: false };
        }
      }
      return iv;
    });

    if (this._config.show_graph_ventilation && isCurrentlyVent && ventIntervals.length === 0) {
      ventIntervals.push({ start: now - 60 * 1000, end: now, ongoing: true });
    }

    const liveAction =
      attrs.hvac_action === "heating" || attrs.hvac_action === "cooling"
        ? attrs.hvac_action
        : null;

    const actionIntervals = this._actionIntervals.map((iv, idx) => {
      if (idx === this._actionIntervals.length - 1) {
        if (liveAction && iv.action === liveAction) {
          return { ...iv, end: Math.max(iv.end, now), ongoing: true };
        }
        if (iv.ongoing) {
          return { ...iv, end: Math.min(iv.end, now), ongoing: false };
        }
      }
      return iv;
    });

    if (this._config.show_graph_hvac_action && liveAction && actionIntervals.length === 0) {
      actionIntervals.push({
        start: now - 60 * 1000,
        end: now,
        action: liveAction,
        ongoing: true,
      });
    }

    return {
      points,
      humPoints,
      absHumPoints,
      overlayPoints,
      setpointHistory,
      setpointLowHistory,
      setpointHighHistory,
      ventIntervals,
      actionIntervals,
    };
  }

  _smoothSeries(pts, W, H, minTGlobal, spanTGlobal, preserveExtremes = true) {
    if (!pts || pts.length < 2) return null;
    const minT = pts[0].t;
    const maxT = pts[pts.length - 1].t;
    const spanT = maxT - minT || 1;

    const bucketCount = Math.min(44, Math.max(14, Math.round(pts.length / 3)));
    const bucketSize = spanT / bucketCount;
    const smoothed = [];

    let rawMinV = Infinity;
    let rawMaxV = -Infinity;
    for (const p of pts) {
      if (p.v < rawMinV) rawMinV = p.v;
      if (p.v > rawMaxV) rawMaxV = p.v;
    }

    for (let i = 0; i < bucketCount; i++) {
      const bStart = minT + i * bucketSize;
      const bEnd = bStart + bucketSize;
      let sumT = 0;
      let sumV = 0;
      let count = 0;
      let bMin = Infinity;
      let bMax = -Infinity;

      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        const inB = i === bucketCount - 1 ? p.t >= bStart && p.t <= bEnd : p.t >= bStart && p.t < bEnd;
        if (inB) {
          sumT += p.t;
          sumV += p.v;
          count++;
          if (p.v < bMin) bMin = p.v;
          if (p.v > bMax) bMax = p.v;
        }
      }

      if (count > 0) {
        let v = sumV / count;
        if (preserveExtremes) {
          if (bMin === rawMinV && bMax !== rawMaxV) v = bMin;
          else if (bMax === rawMaxV && bMin !== rawMinV) v = bMax;
        }
        smoothed.push({ t: sumT / count, v });
      }
    }

    const lastRaw = pts[pts.length - 1];
    if (smoothed.length >= 1 && lastRaw.live) {
      const lastSmooth = smoothed[smoothed.length - 1];
      if (Math.abs(lastSmooth.t - lastRaw.t) > 1000) {
        smoothed.push(lastRaw);
      } else {
        smoothed[smoothed.length - 1] = lastRaw;
      }
    }

    const data = smoothed.length >= 2 ? smoothed : pts;
    const spanV = rawMaxV - rawMinV;
    const padV = spanV < 0.2 ? 0.5 : spanV * 0.22;
    const lo = rawMinV - padV;
    const hi = rawMaxV + padV;
    const rangeV = hi - lo || 1;

    const coords = data.map((p) => ({
      x: ((p.t - minTGlobal) / spanTGlobal) * W,
      y: H - ((p.v - lo) / rangeV) * (H - 16) - 6,
    }));

    let linePath = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length - 1; i++) {
      const isExtreme = preserveExtremes && (data[i].v === rawMinV || data[i].v === rawMaxV);
      if (isExtreme) {
        linePath += ` L ${coords[i].x.toFixed(1)},${coords[i].y.toFixed(1)}`;
      } else {
        const mx = (coords[i].x + coords[i + 1].x) / 2;
        const my = (coords[i].y + coords[i + 1].y) / 2;
        linePath += ` Q ${coords[i].x.toFixed(1)},${coords[i].y.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
      }
    }
    const last = coords[coords.length - 1];
    linePath += ` T ${last.x.toFixed(1)},${last.y.toFixed(1)}`;

    return { linePath, lo, hi, rangeV, data, lastCoord: last, lastPoint: data[data.length - 1] };
  }

  _buildOverlayLineSvg(pts, W, H, minTGlobal, spanTGlobal, lo, rangeV, color, opacity) {
    if (!pts || pts.length < 2) return "";
    const coords = pts.map((p) => ({
      x: ((p.t - minTGlobal) / spanTGlobal) * W,
      y: H - ((p.v - lo) / rangeV) * (H - 16) - 6,
    }));

    let d = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length - 1; i++) {
      const mx = (coords[i].x + coords[i + 1].x) / 2;
      const my = (coords[i].y + coords[i + 1].y) / 2;
      d += ` Q ${coords[i].x.toFixed(1)},${coords[i].y.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    d += ` T ${last.x.toFixed(1)},${last.y.toFixed(1)}`;

    return `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${opacity.toFixed(
      2
    )}" stroke-width="1.5" stroke-dasharray="5 3" stroke-linejoin="round" stroke-linecap="round" />`;
  }

  _buildStepSeriesSvg(
    pts,
    W,
    H,
    minTGlobal,
    maxTGlobal,
    spanTGlobal,
    lo,
    hi,
    rangeV,
    color,
    opacity,
    strokeWidth,
    dashArray,
    useStep
  ) {
    const carried = carryForwardStepSeries(pts, minTGlobal, Number.NaN);
    if (carried.length === 0) return "";

    const yForTemp = (val) => {
      const clamped = Math.min(hi, Math.max(lo, Number(val)));
      return H - ((clamped - lo) / rangeV) * (H - 16) - 6;
    };

    const coords = carried.map((p) => ({
      x: Math.max(0, Math.min(W, ((p.t - minTGlobal) / spanTGlobal) * W)),
      y: yForTemp(p.v),
    }));

    let d = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      if (useStep) {
        d += ` L ${coords[i].x.toFixed(1)},${coords[i - 1].y.toFixed(1)} L ${coords[i].x.toFixed(1)},${coords[i].y.toFixed(1)}`;
      } else {
        d += ` L ${coords[i].x.toFixed(1)},${coords[i].y.toFixed(1)}`;
      }
    }
    const endX = Math.max(coords[coords.length - 1].x, W);
    d += ` L ${endX.toFixed(1)},${coords[coords.length - 1].y.toFixed(1)}`;

    const dashAttr = dashArray ? `stroke-dasharray="${dashArray}"` : "";
    return `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="${opacity.toFixed(
      2
    )}" stroke-width="${strokeWidth}" ${dashAttr} stroke-linejoin="round" stroke-linecap="round" />`;
  }

  _buildGraphSvg(
    hvacAction,
    hvacMode,
    attrs,
    hasHumiditySensor,
    hasAbsHumiditySensor,
    seriesBundle
  ) {
    if (!this._config.show_graph || !seriesBundle || seriesBundle.points.length < 2) {
      return "";
    }

    const W = 300;
    const H = 100;
    const {
      points: pts,
      humPoints,
      absHumPoints,
      overlayPoints,
      setpointHistory,
      setpointLowHistory,
      setpointHighHistory,
      ventIntervals,
      actionIntervals,
    } = seriesBundle;
    const minTGlobal = pts[0].t;
    const maxTGlobal = pts[pts.length - 1].t;
    const spanTGlobal = maxTGlobal - minTGlobal || 1;

    const tempGraph = this._smoothSeries(pts, W, H, minTGlobal, spanTGlobal, true);
    if (!tempGraph) return "";

    const { linePath, lo, hi, rangeV, lastCoord, lastPoint } = tempGraph;
    const areaPath = `${linePath} L ${W},${H} L 0,${H} Z`;

    const color =
      this._config.graph_color ||
      (hvacAction === "heating" || hvacMode === "heat"
        ? "#ff9800"
        : hvacAction === "cooling" || hvacMode === "cool"
        ? "#2196f3"
        : hvacMode === "heat_cool" || hvacMode === "auto"
        ? "#6fa882"
        : "var(--primary-text-color, #ffffff)");

    const lineOpacity = Number(this._config.graph_opacity ?? 0.35);
    const strokeOpacity = Math.min(1, lineOpacity + 0.1);
    const fillOpacity = Math.max(0, lineOpacity * 0.25);

    const gradId = `${this._uid}-grad`;
    const humGradId = `${this._uid}-hum-grad`;
    const absHumGradId = `${this._uid}-abshum-grad`;
    const ventGradId = `${this._uid}-vent-grad`;
    const ventHatchId = `${this._uid}-vent-hatch`;
    const ventClipId = `${this._uid}-vent-clip`;
    const ventBlurId = `${this._uid}-vent-blur`;

    let humSvg = "";
    if (this._config.show_graph_humidity && hasHumiditySensor && humPoints.length >= 2) {
      const humGraph = this._smoothSeries(humPoints, W, H, minTGlobal, spanTGlobal, false);
      if (humGraph) {
        const humColor = this._config.graph_humidity_color || "#00bcd4";
        const humStrokeOp = Math.min(0.95, Math.max(0.18, lineOpacity * 0.9));
        const humAreaPath = `${humGraph.linePath} L ${W},${H} L 0,${H} Z`;
        humSvg = `
          <path d="${humAreaPath}" fill="url(#${humGradId})" />
          <path d="${humGraph.linePath}" fill="none" stroke="${humColor}" stroke-opacity="${humStrokeOp.toFixed(2)}" stroke-width="1.35" stroke-dasharray="3 2" stroke-linejoin="round" stroke-linecap="round" />
        `;
      }
    }

    let absHumSvg = "";
    if (
      this._config.show_graph_absolute_humidity &&
      hasAbsHumiditySensor &&
      absHumPoints.length >= 2
    ) {
      const absHumGraph = this._smoothSeries(absHumPoints, W, H, minTGlobal, spanTGlobal, false);
      if (absHumGraph) {
        const absHumColor = this._config.graph_absolute_humidity_color || "#fdd835";
        const absStrokeOp = Math.min(0.95, Math.max(0.2, lineOpacity * 0.95));
        const absAreaPath = `${absHumGraph.linePath} L ${W},${H} L 0,${H} Z`;
        absHumSvg = `
          <path d="${absAreaPath}" fill="url(#${absHumGradId})" />
          <path d="${absHumGraph.linePath}" fill="none" stroke="${absHumColor}" stroke-opacity="${absStrokeOp.toFixed(2)}" stroke-width="1.35" stroke-dasharray="1.5 2.5" stroke-linejoin="round" stroke-linecap="round" />
        `;
      }
    }

    const overlayEntity = String(this._config.graph_overlay_entity || "").trim();
    const overlayColor = this._config.graph_overlay_color || "#ab47bc";
    const overlayOp = Math.min(0.95, Math.max(0.25, lineOpacity * 1.15));
    const overlaySvg = overlayEntity
      ? this._buildOverlayLineSvg(
          overlayPoints,
          W,
          H,
          minTGlobal,
          spanTGlobal,
          lo,
          rangeV,
          overlayColor,
          overlayOp
        )
      : "";

    const ventStyle = this._config.graph_ventilation_style || "gradient";
    let extraDefs = "";
    let ventSvg = "";
    let ventLineOverlay = "";

    if (this._config.show_graph_ventilation && ventIntervals.length > 0) {
      const rects = [];
      for (const iv of ventIntervals) {
        const x1 = Math.max(0, Math.min(W, ((iv.start - minTGlobal) / spanTGlobal) * W));
        const x2 = Math.max(0, Math.min(W, ((iv.end - minTGlobal) / spanTGlobal) * W));
        if (x2 > x1) {
          rects.push({ x: x1, w: Math.max(1.5, x2 - x1) });
        }
      }

      if (rects.length > 0) {
        if (ventStyle === "bar") {
          ventSvg = rects
            .map(
              (r) =>
                `<rect x="${r.x.toFixed(1)}" y="${H - 4.5}" width="${r.w.toFixed(1)}" height="4.5" fill="#4fc3f7" fill-opacity="0.7" rx="1.5" />`
            )
            .join("");
        } else if (ventStyle === "hatched") {
          extraDefs += `
            <pattern id="${ventHatchId}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="6" stroke="#4fc3f7" stroke-opacity="0.32" stroke-width="1.2" />
            </pattern>
          `;
          ventSvg = rects
            .map(
              (r) =>
                `<rect x="${r.x.toFixed(1)}" y="0" width="${r.w.toFixed(1)}" height="${H}" fill="url(#${ventHatchId})" />`
            )
            .join("");
        } else if (ventStyle === "line") {
          extraDefs += `
            <clipPath id="${ventClipId}">
              ${rects
                .map(
                  (r) =>
                    `<rect x="${r.x.toFixed(1)}" y="0" width="${r.w.toFixed(1)}" height="${H}" />`
                )
                .join("")}
            </clipPath>
          `;
          ventLineOverlay = `<path d="${linePath}" clip-path="url(#${ventClipId})" fill="none" stroke="#4fc3f7" stroke-opacity="${Math.min(1, strokeOpacity + 0.35)}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" />`;
        } else {
          extraDefs += `
            <linearGradient id="${ventGradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#4fc3f7" stop-opacity="0.72" />
              <stop offset="55%" stop-color="#4fc3f7" stop-opacity="0.14" />
              <stop offset="100%" stop-color="#4fc3f7" stop-opacity="0" />
            </linearGradient>
            <filter id="${ventBlurId}" x="-20%" y="0%" width="140%" height="100%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="4 0" />
            </filter>
          `;
          ventSvg =
            `<g filter="url(#${ventBlurId})">` +
            rects
              .map(
                (r) =>
                  `<rect x="${r.x.toFixed(1)}" y="0" width="${Math.max(3, r.w).toFixed(1)}" height="${H}" fill="url(#${ventGradId})" />`
              )
              .join("") +
            `</g>`;
        }
      }
    }

    let actionSvg = "";
    if (this._config.show_graph_hvac_action && actionIntervals?.length > 0) {
      const heatColor = this._config.graph_heating_color || "#ff7043";
      const coolColor = this._config.graph_cooling_color || "#2196f3";
      actionSvg = actionIntervals
        .map((iv) => {
          const x1 = Math.max(0, Math.min(W, ((iv.start - minTGlobal) / spanTGlobal) * W));
          const x2 = Math.max(0, Math.min(W, ((iv.end - minTGlobal) / spanTGlobal) * W));
          if (x2 <= x1) return "";
          const fill = iv.action === "cooling" ? coolColor : heatColor;
          return `<rect x="${x1.toFixed(1)}" y="${(H - 3.2).toFixed(1)}" width="${Math.max(
            1.5,
            x2 - x1
          ).toFixed(1)}" height="3.2" fill="${fill}" fill-opacity="0.85" rx="1.2" />`;
        })
        .join("");
    }

    let targetSvg = "";
    const setpointMode = normalizeSetpointHistoryMode(this._config.setpoint_history);
    const useStep = this._config.setpoint_step !== false;
    const showLine = setpointMode === "line" || setpointMode === "both";
    const showHist = setpointMode === "history" || setpointMode === "both";

    if (setpointMode !== "off" && hvacMode !== "off" && attrs) {
      const yForTemp = (val) => {
        if (val === undefined || val === null || Number.isNaN(Number(val))) return null;
        const num = Number(val);
        const clamped = Math.min(hi, Math.max(lo, num));
        return H - ((clamped - lo) / rangeV) * (H - 16) - 6;
      };

      const isDual = isDualSetpointMode(hvacMode, attrs);

      if (showHist) {
        const histOpacity = setpointMode === "both" ? 0.34 : 0.58;
        const histWidth = setpointMode === "both" ? 1.15 : 1.45;
        if (isDual) {
          if (setpointLowHistory.length > 0) {
            targetSvg += this._buildStepSeriesSvg(
              setpointLowHistory,
              W,
              H,
              minTGlobal,
              maxTGlobal,
              spanTGlobal,
              lo,
              hi,
              rangeV,
              "#ff9800",
              histOpacity,
              histWidth,
              "3 2",
              useStep
            );
          }
          if (setpointHighHistory.length > 0) {
            targetSvg += this._buildStepSeriesSvg(
              setpointHighHistory,
              W,
              H,
              minTGlobal,
              maxTGlobal,
              spanTGlobal,
              lo,
              hi,
              rangeV,
              "#2196f3",
              histOpacity,
              histWidth,
              "3 2",
              useStep
            );
          }
        } else if (setpointHistory.length > 0) {
          const histColor = hvacMode === "cool" ? "#2196f3" : "#ff9800";
          targetSvg += this._buildStepSeriesSvg(
            setpointHistory,
            W,
            H,
            minTGlobal,
            maxTGlobal,
            spanTGlobal,
            lo,
            hi,
            rangeV,
            histColor,
            histOpacity,
            histWidth,
            "3 2",
            useStep
          );
        }
      }

      if (showLine) {
        if (isDual) {
          const yLow = yForTemp(attrs.target_temp_low);
          const yHigh = yForTemp(attrs.target_temp_high);
          if (yLow !== null && yHigh !== null) {
            const top = Math.min(yLow, yHigh);
            const height = Math.max(1, Math.abs(yLow - yHigh));
            targetSvg += `<rect x="0" y="${top.toFixed(1)}" width="${W}" height="${height.toFixed(1)}" fill="#4caf50" fill-opacity="0.06" />`;
          }
          if (yLow !== null) {
            targetSvg += `<line x1="0" y1="${yLow.toFixed(1)}" x2="${W}" y2="${yLow.toFixed(1)}" stroke="#ff9800" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="4 4" />`;
          }
          if (yHigh !== null) {
            targetSvg += `<line x1="0" y1="${yHigh.toFixed(1)}" x2="${W}" y2="${yHigh.toFixed(1)}" stroke="#2196f3" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="4 4" />`;
          }
        } else {
          const yTarget = yForTemp(attrs.temperature);
          if (yTarget !== null) {
            const tColor = hvacMode === "cool" ? "#2196f3" : "#ff9800";
            targetSvg += `<line x1="0" y1="${yTarget.toFixed(1)}" x2="${W}" y2="${yTarget.toFixed(1)}" stroke="${tColor}" stroke-opacity="0.5" stroke-width="1.2" stroke-dasharray="4 4" />`;
          }
        }
      }
    }

    const liveDotSvg =
      lastCoord && lastPoint?.live
        ? `<circle cx="${lastCoord.x.toFixed(1)}" cy="${lastCoord.y.toFixed(1)}" r="2.6" fill="${color}" fill-opacity="${Math.min(1, strokeOpacity + 0.25).toFixed(2)}" />`
        : "";

    const humColor = this._config.graph_humidity_color || "#00bcd4";
    const humFillOp = Math.max(0.03, lineOpacity * 0.14);
    const absHumColor = this._config.graph_absolute_humidity_color || "#fdd835";
    const absHumFillOp = Math.max(0.03, lineOpacity * 0.12);

    return `
      <svg class="bg-graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="${fillOpacity.toFixed(3)}" />
            <stop offset="100%" stop-color="${color}" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="${humGradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${humColor}" stop-opacity="${humFillOp.toFixed(3)}" />
            <stop offset="100%" stop-color="${humColor}" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="${absHumGradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${absHumColor}" stop-opacity="${absHumFillOp.toFixed(3)}" />
            <stop offset="100%" stop-color="${absHumColor}" stop-opacity="0" />
          </linearGradient>
          ${extraDefs}
        </defs>
        ${ventSvg}
        ${targetSvg}
        ${humSvg}
        ${absHumSvg}
        <path d="${areaPath}" fill="url(#${gradId})" />
        <path d="${linePath}" fill="none" stroke="${color}" stroke-opacity="${strokeOpacity}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
        ${overlaySvg}
        ${ventLineOverlay}
        ${actionSvg}
        ${liveDotSvg}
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

    if (isDualSetpointMode(entity.state, attrs)) {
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
      const current = Number(attrs.temperature ?? attrs.current_temperature ?? 22);
      this._callService("set_temperature", {
        temperature: clamp(current + delta * step),
      });
    }
  }

  _resolveInlineAbsHumidityValue(entity, absHumidityEntity) {
    const mode = this._config.show_abs_humidity_inline ?? "auto";
    if (mode === false) return null;

    const attrs = entity?.attributes || {};
    let rawVal = null;
    if (absHumidityEntity && this._hass?.states?.[absHumidityEntity]) {
      rawVal = this._hass.states[absHumidityEntity].state;
    } else if (isValidTempAttr(attrs.current_absolute_humidity)) {
      rawVal = attrs.current_absolute_humidity;
    }
    if (rawVal === null || rawVal === undefined) return null;
    const num = Number(rawVal);
    if (!Number.isFinite(num)) return null;
    return `${num.toFixed(1).replace(".", ",")}g/m³`;
  }

  _buildSensorRows(entity, absHumidityEntity) {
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
      const relStr = `${Math.round(Number(attrs.current_humidity))}%`;
      const absStr = this._resolveInlineAbsHumidityValue(entity, absHumidityEntity);
      const isDual = isDualSetpointMode(entity.state, attrs);
      const hasExtraSensors = Array.isArray(this._config.sensors) && this._config.sensors.length > 0;
      const forceRow = this._config.force_row;
      const tightLayout = forceRow === true && (isDual || hasExtraSensors);

      const mutedClass = this._config.abs_humidity_muted === true ? " muted" : "";
      const valueHtml = absStr
        ? `${relStr} <span class="abs-hum-inline${mutedClass}${tightLayout ? " compact" : ""}">${absStr}</span>`
        : relStr;

      rows.push({
        name: "Pára",
        value: valueHtml,
        entity_id: attrs.humidity_sensor || this._config.entity,
      });
    }

    return rows;
  }

  _computeRenderKey(
    entity,
    rows,
    hasHumiditySensor,
    hasAbsHumiditySensor,
    seriesBundle,
    isDark,
    cheapEnergyActive
  ) {
    const attrs = entity.attributes;
    const pts = seriesBundle?.points || [];
    const lastPt = pts.length ? pts[pts.length - 1] : null;
    const overlayPts = seriesBundle?.overlayPoints || [];
    const lastOverlayPt = overlayPts.length ? overlayPts[overlayPts.length - 1] : null;
    const lastVent = seriesBundle?.ventIntervals?.length
      ? seriesBundle.ventIntervals[seriesBundle.ventIntervals.length - 1]
      : null;
    const lastAction = seriesBundle?.actionIntervals?.length
      ? seriesBundle.actionIntervals[seriesBundle.actionIntervals.length - 1]
      : null;

    return JSON.stringify([
      isDark,
      this._config.theme,
      this._config.mode_labels,
      this._config.preset_labels,
      cheapEnergyActive,
      this._config.cheap_energy_entity,
      this._config.cheap_energy_color,
      this._config.cheap_energy_style,
      this._config.show_abs_humidity_inline,
      this._config.abs_humidity_muted,
      entity.state,
      attrs.hvac_action,
      attrs.preset_mode,
      attrs.temperature,
      attrs.target_temp_low,
      attrs.target_temp_high,
      attrs.current_temperature,
      attrs.current_humidity,
      attrs.current_absolute_humidity,
      attrs.humidity_sensor,
      attrs.absolute_humidity_sensor,
      hasHumiditySensor,
      hasAbsHumiditySensor,
      attrs.hvac_modes,
      attrs.enabled_presets || attrs.preset_modes,
      Array.isArray(attrs.triggered_openings) ? attrs.triggered_openings.join(",") : "",
      this._config.font_scale,
      this._config.force_row,
      this._config.title_size,
      this._config.sensor_size,
      this._config.temp_size,
      this._config.arrow_size,
      this._config.show_graph,
      this._config.show_graph_target,
      this._config.setpoint_history,
      this._config.setpoint_step,
      this._config.show_graph_ventilation,
      this._config.show_graph_humidity,
      this._config.graph_humidity_color,
      this._config.show_graph_absolute_humidity,
      this._config.graph_absolute_humidity_color,
      this._config.show_graph_hvac_action,
      this._config.graph_heating_color,
      this._config.graph_cooling_color,
      this._config.graph_overlay_entity,
      this._config.graph_overlay_color,
      this._config.graph_ventilation_style,
      this._config.graph_opacity,
      this._config.graph_color,
      this._config.heating_bg,
      this._config.light_heating_bg,
      this._config.cooling_bg,
      this._config.light_cooling_bg,
      pts.length,
      lastPt ? `${Math.round(lastPt.t / 30000)}:${lastPt.v}` : "",
      seriesBundle?.humPoints?.length || 0,
      seriesBundle?.absHumPoints?.length || 0,
      seriesBundle?.setpointHistory?.length || 0,
      seriesBundle?.setpointLowHistory?.length || 0,
      seriesBundle?.setpointHighHistory?.length || 0,
      overlayPts.length,
      lastOverlayPt ? `${Math.round(lastOverlayPt.t / 30000)}:${lastOverlayPt.v}` : "",
      seriesBundle?.ventIntervals?.length || 0,
      lastVent
        ? `${lastVent.ongoing ? 1 : 0}:${Math.round(lastVent.end / 60000)}`
        : "",
      seriesBundle?.actionIntervals?.length || 0,
      lastAction
        ? `${lastAction.action}:${lastAction.ongoing ? 1 : 0}:${Math.round(
            lastAction.end / 60000
          )}`
        : "",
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

    const isDark = this._isDark;
    const attrs = entity.attributes;
    const humidityEntity = this._resolveHumidityEntity(entity);
    const hasHumiditySensor = Boolean(humidityEntity);
    const absHumidityEntity = this._resolveAbsoluteHumidityEntity(entity);
    const hasAbsHumiditySensor = Boolean(absHumidityEntity);
    const cheapEnergyActive = this._isCheapEnergyActive();
    const rows = this._buildSensorRows(entity, absHumidityEntity);
    const seriesBundle = this._config.show_graph
      ? this._getAnchoredSeries(entity, humidityEntity, absHumidityEntity)
      : null;

    const renderKey = this._computeRenderKey(
      entity,
      rows,
      hasHumiditySensor,
      hasAbsHumiditySensor,
      seriesBundle,
      isDark,
      cheapEnergyActive
    );
    if (this._renderedKey === renderKey) {
      return;
    }
    this._renderedKey = renderKey;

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

    const openList = Array.isArray(attrs.triggered_openings)
      ? attrs.triggered_openings
      : [];
    const isVentOpen = openList.length > 0 || presetMode === "ventilation";

    const cardBg = this._resolveCardBackground(hvacAction, isDark);

    const cardBorder = isVentOpen
      ? "2px dashed #4fc3f7"
      : hvacAction === "heating"
      ? this._config.heating_border
      : hvacAction === "cooling"
      ? this._config.cooling_border
      : this._config.idle_border;

    const cheapColor = this._config.cheap_energy_color || "#2e7d32";
    const cheapStyle = this._config.cheap_energy_style || "glow";
    const cheapGlow =
      cheapEnergyActive && (cheapStyle === "glow" || cheapStyle === "both")
        ? `0 0 0 2px ${cheapColor}, 0 0 18px 3px color-mix(in srgb, ${cheapColor} 65%, transparent)`
        : "none";
    const cheapOutline =
      cheapEnergyActive && (cheapStyle === "border" || cheapStyle === "both")
        ? `2px solid ${cheapColor}`
        : "none";
    const cheapOutlineOffset = cheapStyle === "both" ? "3px" : "2px";

    const isDual = isDualSetpointMode(hvacMode, attrs);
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
          backdrop-filter: ${isDark ? "blur(8px)" : "blur(4px)"};
          -webkit-backdrop-filter: ${isDark ? "blur(8px)" : "blur(4px)"};
          box-shadow: ${cheapGlow};
          outline: ${cheapOutline};
          outline-offset: ${cheapOutlineOffset};
          transition: background 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease, outline-color 0.25s ease;
          box-sizing: border-box;
          overflow: visible;
        }
        .top-area {
          position: relative;
          margin: -14px -12px 12px -12px;
          padding: 14px 12px 10px 12px;
          border-top-left-radius: var(--ha-card-border-radius, 12px);
          border-top-right-radius: var(--ha-card-border-radius, 12px);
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
        .vent-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 7px;
          border-radius: 999px;
          background: rgba(79, 195, 247, 0.18);
          color: #4fc3f7;
          font-size: calc(0.75rem * ${scale});
          font-weight: 600;
        }
        .vent-badge ha-icon {
          --mdc-icon-size: calc(16px * ${scale});
          color: #4fc3f7;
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
          min-width: 0;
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
        .abs-hum-inline {
          color: inherit;
          font-size: 0.88em;
          font-weight: 400;
          margin-left: 2px;
        }
        .abs-hum-inline.muted {
          color: var(--secondary-text-color);
          opacity: 0.72;
        }
        .abs-hum-inline.compact {
          display: none;
        }
        @container (max-width: 240px) {
          .abs-hum-inline {
            display: none;
          }
        }
        .controls {
          display: flex;
          align-items: center;
          justify-content: space-evenly;
          gap: 12px;
          flex-shrink: 0;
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
        ${
          this._config.force_row === false
            ? ""
            : this._config.force_row === true
            ? `
        .body {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          gap: ${isDual ? "8px" : "10px"};
        }
        .sensors {
          flex: 1 1 auto;
          min-width: ${isDual ? "100px" : "0"};
        }
        .controls {
          flex: 0 0 auto;
          justify-content: flex-end;
          gap: ${isDual ? "6px" : "10px"};
          padding-right: 2px;
        }
        .temp-btn {
          padding: ${isDual ? "2px 6px" : "4px 10px"};
        }
        `
            : `
        @container (min-width: ${isDual ? "340px" : "260px"}) {
          .body {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: ${isDual ? "8px" : "10px"};
          }
          .sensors {
            flex: 1 1 auto;
            min-width: ${isDual ? "100px" : "0"};
          }
          .controls {
            flex: 0 0 auto;
            justify-content: flex-end;
            gap: ${isDual ? "6px" : "8px"};
            padding-right: 2px;
          }
          .temp-btn {
            padding: ${isDual ? "2px 6px" : "4px 10px"};
          }
        }
        `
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

      <ha-card data-theme="${isDark ? "dark" : "light"}">
        <div class="top-area">
          ${this._buildGraphSvg(
            hvacAction,
            hvacMode,
            attrs,
            hasHumiditySensor,
            hasAbsHumiditySensor,
            seriesBundle
          )}
          ${
            this._config.show_header
              ? `<div class="header" data-entity="${this._config.entity}">
                   <ha-icon icon="${icon}"></ha-icon>
                   <span style="flex:1;">${name}</span>
                   ${
                     isVentOpen
                       ? `<span class="vent-badge" title="Szellőztetés aktív${
                           openList.length ? ": " + openList.join(", ") : ""
                         }">
                            <ha-icon icon="mdi:window-open-variant"></ha-icon>
                            ${openList.length > 1 ? `<span>${openList.length}</span>` : ""}
                          </span>`
                       : ""
                   }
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
              const label = resolveModeLabel(m, this._config);
              const active = hvacMode === m ? "active" : "";
              return `
                <button class="mode-btn ${active}" data-mode="${m}" style="--mode-color: ${meta.color};">
                  <ha-icon icon="${meta.icon}"></ha-icon>
                  <span>${label}</span>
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
                    const label = resolvePresetLabel(p, this._config);
                    const active = presetMode === p ? "active" : "";
                    return `
                      <button class="preset-btn ${active}" data-preset="${p}" title="${label}">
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

class RoomThermostatCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._emitTimer = null;
    this._isInteracting = false;
    this._initialized = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized) {
      this._render();
    }
  }

  setConfig(config) {
    const incomingJson = JSON.stringify(config || {});
    const currentJson = JSON.stringify(this._config || {});
    this._config = { ...(config || {}) };

    if (!this._initialized) {
      this._render();
      return;
    }
    if (!this._isInteracting && incomingJson !== currentJson) {
      this._syncInputsFromConfig();
    }
  }

  _scheduleEmit(patch, immediate = false) {
    const next = { ...this._config, ...patch };
    Object.keys(next).forEach((k) => {
      if (next[k] === "" || next[k] === undefined) {
        delete next[k];
      }
    });
    this._config = next;

    if (this._emitTimer) {
      clearTimeout(this._emitTimer);
      this._emitTimer = null;
    }

    const fire = () => {
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: { ...this._config } },
          bubbles: true,
          composed: true,
        })
      );
    };

    if (immediate) {
      fire();
    } else {
      this._emitTimer = setTimeout(fire, 180);
    }
  }

  _toHex6(val, fallback) {
    return typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())
      ? val.trim()
      : fallback;
  }

  _syncInputsFromConfig() {
    const c = this._config || {};
    const root = this.shadowRoot;
    if (!root) return;

    root.querySelectorAll("[data-k]").forEach((el) => {
      const k = el.dataset.k;
      const type = el.dataset.type;
      const v = c[k];
      if (el.type === "checkbox") {
        const defaultChecked =
          k === "show_header" ||
          k === "show_action" ||
          k === "show_humidity" ||
          k === "setpoint_step";
        el.checked = v === undefined ? defaultChecked : Boolean(v);
      } else if (type === "force_row") {
        el.value = v === true ? "true" : v === false ? "false" : "auto";
      } else if (type === "inline_abs_hum") {
        el.value = v === true ? "true" : v === false ? "false" : "auto";
      } else if (k === "setpoint_history") {
        el.value = normalizeSetpointHistoryMode(
          v !== undefined ? v : c.show_graph_target ? "line" : "off"
        );
      } else {
        el.value = v ?? "";
      }
    });

    const colorDefaults = {
      cheap_energy_color: "#2e7d32",
      graph_heating_color: "#ff7043",
      graph_cooling_color: "#2196f3",
      graph_humidity_color: "#00bcd4",
      graph_absolute_humidity_color: "#fdd835",
      graph_overlay_color: "#ab47bc",
    };

    Object.entries(colorDefaults).forEach(([k, fb]) => {
      const picker = root.querySelector(`input[type="color"][data-color-sync="${k}"]`);
      if (picker) picker.value = this._toHex6(c[k], fb);
    });
  }

  _render() {
    if (!this.shadowRoot) return;
    const c = this._config || {};
    const ventStyle = c.graph_ventilation_style || "gradient";
    const forceRow = c.force_row ?? "auto";
    const inlineAbsHum = c.show_abs_humidity_inline ?? "auto";
    const themeMode = c.theme || "auto";
    const cheapStyle = c.cheap_energy_style || "glow";
    const setpointHistory = normalizeSetpointHistoryMode(
      c.setpoint_history !== undefined ? c.setpoint_history : c.show_graph_target ? "line" : "off"
    );
    const setpointStep = c.setpoint_step !== false;

    const colorField = (label, key, fallback, placeholder = "") => {
      const val = c[key] || fallback;
      const hex = this._toHex6(val, fallback);
      return `
        <label>${label}
          <div class="color-wrap">
            <input type="color" data-color-sync="${key}" value="${hex}">
            <input type="text" data-k="${key}" value="${val}" placeholder="${placeholder || fallback}">
          </div>
        </label>
      `;
    };

    this.shadowRoot.innerHTML = `
      <style>
        .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .full { grid-column: 1 / -1; }
        label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--secondary-text-color); }
        .row { flex-direction: row; align-items: center; gap: 8px; font-size: 14px; color: var(--primary-text-color); }
        .color-wrap { display: flex; align-items: center; gap: 8px; }
        .color-wrap input[type="color"] { width: 42px; height: 36px; padding: 2px; border-radius: 6px; border: 1px solid var(--divider-color, #555); background: transparent; cursor: pointer; flex: 0 0 auto; }
        .color-wrap input[type="text"] { flex: 1; min-width: 0; }
        input, select {
          padding: 8px; border-radius: 6px;
          border: 1px solid var(--divider-color, #555);
          background: var(--card-background-color, #1c1c1c);
          color: var(--primary-text-color); font-size: 14px;
        }
        input[type="checkbox"] { width: 18px; height: 18px; padding: 0; }
        .section { margin: 14px 0 6px; font-weight: 600; font-size: 13px; color: var(--primary-text-color); }
      </style>
      <div class="grid">
        <label class="full">Entitás (climate.*)
          <input data-k="entity" value="${c.entity || ""}" placeholder="climate.nappali">
        </label>
        <label>Név
          <input data-k="name" value="${c.name || ""}">
        </label>
        <label>Ikon
          <input data-k="icon" value="${c.icon || ""}" placeholder="mdi:air-conditioner">
        </label>
        <label>Elrendezés (force_row)
          <select data-k="force_row" data-type="force_row">
            <option value="auto" ${forceRow === "auto" ? "selected" : ""}>auto</option>
            <option value="true" ${forceRow === true ? "selected" : ""}>true (mindig sor)</option>
            <option value="false" ${forceRow === false ? "selected" : ""}>false (mindig oszlop)</option>
          </select>
        </label>
        <label>Téma (theme)
          <select data-k="theme">
            <option value="auto" ${themeMode === "auto" ? "selected" : ""}>auto</option>
            <option value="light" ${themeMode === "light" ? "selected" : ""}>light</option>
            <option value="dark" ${themeMode === "dark" ? "selected" : ""}>dark</option>
          </select>
        </label>
        <label>Lépésköz (°C)
          <input data-k="step" data-type="number" type="number" step="0.1" value="${c.step ?? 0.1}">
        </label>
        <label>Abszolút pára a Pára sorban
          <select data-k="show_abs_humidity_inline" data-type="inline_abs_hum">
            <option value="auto" ${inlineAbsHum === "auto" ? "selected" : ""}>auto (ha elfér)</option>
            <option value="true" ${inlineAbsHum === true ? "selected" : ""}>true (mindig)</option>
            <option value="false" ${inlineAbsHum === false ? "selected" : ""}>false (kikapcsolva)</option>
          </select>
        </label>
        <label class="row"><input data-k="abs_humidity_muted" data-type="bool" type="checkbox" ${c.abs_humidity_muted === true ? "checked" : ""}> Halványított abszolút pára</label>

        <div class="section full">Olcsó energia jelzés</div>
        <label>Entitás (binary_sensor / input_boolean)
          <input data-k="cheap_energy_entity" value="${c.cheap_energy_entity || ""}" placeholder="binary_sensor.olcso_aram">
        </label>
        <label>Stílus
          <select data-k="cheap_energy_style">
            <option value="glow" ${cheapStyle === "glow" ? "selected" : ""}>glow (ragyogás)</option>
            <option value="border" ${cheapStyle === "border" ? "selected" : ""}>border (külső keret)</option>
            <option value="both" ${cheapStyle === "both" ? "selected" : ""}>both (mindkettő)</option>
          </select>
        </label>
        <div class="full">${colorField("Szín", "cheap_energy_color", "#2e7d32")}</div>

        <div class="section full">Megjelenítés és méretezés</div>
        <label class="row"><input data-k="show_header" data-type="bool" type="checkbox" ${c.show_header !== false ? "checked" : ""}> Fejléc</label>
        <label class="row"><input data-k="show_action" data-type="bool" type="checkbox" ${c.show_action !== false ? "checked" : ""}> Jelenleg sor</label>
        <label class="row"><input data-k="show_humidity" data-type="bool" type="checkbox" ${c.show_humidity !== false ? "checked" : ""}> Pára sor</label>
        <label>Font scale
          <input data-k="font_scale" data-type="number" type="number" step="0.05" value="${c.font_scale ?? 1}">
        </label>

        <div class="section full">Háttérgrafikon</div>
        <label class="row"><input data-k="show_graph" data-type="bool" type="checkbox" ${c.show_graph ? "checked" : ""}> Grafikon</label>
        <label class="row"><input data-k="show_graph_ventilation" data-type="bool" type="checkbox" ${c.show_graph_ventilation ? "checked" : ""}> Szellőztetés</label>
        <label class="row"><input data-k="show_graph_hvac_action" data-type="bool" type="checkbox" ${c.show_graph_hvac_action ? "checked" : ""}> Fűtés/hűtés aktivitás</label>
        <label class="row"><input data-k="show_graph_humidity" data-type="bool" type="checkbox" ${c.show_graph_humidity ? "checked" : ""}> Relatív pára-grafikon</label>
        <label class="row"><input data-k="show_graph_absolute_humidity" data-type="bool" type="checkbox" ${c.show_graph_absolute_humidity ? "checked" : ""}> Abszolút pára-grafikon</label>
        <label>Célérték megjelenítése (setpoint_history)
          <select data-k="setpoint_history">
            <option value="off" ${setpointHistory === "off" ? "selected" : ""}>off (kikapcsolva)</option>
            <option value="line" ${setpointHistory === "line" ? "selected" : ""}>line (aktuális szaggatott vonal)</option>
            <option value="history" ${setpointHistory === "history" ? "selected" : ""}>history (historikus sorozat)</option>
            <option value="both" ${setpointHistory === "both" ? "selected" : ""}>both (historikus + aktuális)</option>
          </select>
        </label>
        <label class="row"><input data-k="setpoint_step" data-type="bool" type="checkbox" ${setpointStep ? "checked" : ""}> Lépcsős (step) célérték</label>
        <label>Szellőztetés stílus
          <select data-k="graph_ventilation_style">
            <option value="gradient" ${ventStyle === "gradient" ? "selected" : ""}>gradient</option>
            <option value="bar" ${ventStyle === "bar" ? "selected" : ""}>bar</option>
            <option value="hatched" ${ventStyle === "hatched" ? "selected" : ""}>hatched</option>
            <option value="line" ${ventStyle === "line" ? "selected" : ""}>line</option>
          </select>
        </label>
        ${colorField("Fűtés aktivitás színe", "graph_heating_color", "#ff7043")}
        ${colorField("Hűtés aktivitás színe", "graph_cooling_color", "#2196f3")}
        ${colorField("Relatív pára színe", "graph_humidity_color", "#00bcd4")}
        ${colorField("Abszolút pára színe", "graph_absolute_humidity_color", "#fdd835")}
        <label>Overlay entitás (közös skála)
          <input data-k="graph_overlay_entity" value="${c.graph_overlay_entity || ""}" placeholder="sensor.kulso_homerseklet">
        </label>
        ${colorField("Overlay vonal színe", "graph_overlay_color", "#ab47bc")}
        <label>Órák száma
          <input data-k="graph_hours" data-type="number" type="number" min="1" max="168" value="${c.graph_hours ?? 12}">
        </label>
        <label>Grafikon entitás
          <input data-k="graph_entity" value="${c.graph_entity || ""}" placeholder="sensor....">
        </label>

        <div class="section full">Színek (opcionális)</div>
        <label>Fűtés háttér
          <input data-k="heating_bg" value="${c.heating_bg || ""}">
        </label>
        <label>Fűtés háttér (világos)
          <input data-k="light_heating_bg" value="${c.light_heating_bg || ""}">
        </label>
        <label>Hűtés háttér
          <input data-k="cooling_bg" value="${c.cooling_bg || ""}">
        </label>
        <label>Hűtés háttér (világos)
          <input data-k="light_cooling_bg" value="${c.light_cooling_bg || ""}">
        </label>
      </div>
    `;

    this._initialized = true;

    const parseElValue = (el) => {
      const type = el.dataset.type;
      if (type === "bool") return el.checked;
      if (type === "number") return el.value === "" ? undefined : Number(el.value);
      if (type === "force_row") {
        return el.value === "true" ? true : el.value === "false" ? false : "auto";
      }
      if (type === "inline_abs_hum") {
        return el.value === "true" ? true : el.value === "false" ? false : "auto";
      }
      return el.value;
    };

    this.shadowRoot.querySelectorAll("[data-k]").forEach((el) => {
      const key = el.dataset.k;
      el.addEventListener("focusin", () => {
        this._isInteracting = true;
      });
      el.addEventListener("focusout", () => {
        this._isInteracting = false;
        this._scheduleEmit({ [key]: parseElValue(el) }, true);
      });
      el.addEventListener("input", () => {
        const val = parseElValue(el);
        const picker = this.shadowRoot.querySelector(
          `input[type="color"][data-color-sync="${key}"]`
        );
        if (picker && typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
          picker.value = val.trim();
        }
        this._scheduleEmit({ [key]: val }, el.type === "checkbox");
      });
      el.addEventListener("change", () => {
        const val = parseElValue(el);
        if (key === "setpoint_history") {
          this._scheduleEmit(
            {
              setpoint_history: val,
              show_graph_target: val === "line" || val === "both",
            },
            true
          );
        } else {
          this._scheduleEmit({ [key]: val }, true);
        }
      });
    });

    this.shadowRoot.querySelectorAll("[data-color-sync]").forEach((picker) => {
      const key = picker.dataset.colorSync;
      picker.addEventListener("focusin", () => {
        this._isInteracting = true;
      });
      picker.addEventListener("input", () => {
        const textInput = this.shadowRoot.querySelector(
          `input[type="text"][data-k="${key}"]`
        );
        if (textInput) textInput.value = picker.value;
        this._scheduleEmit({ [key]: picker.value }, false);
      });
      picker.addEventListener("change", () => {
        this._isInteracting = false;
        const textInput = this.shadowRoot.querySelector(
          `input[type="text"][data-k="${key}"]`
        );
        if (textInput) textInput.value = picker.value;
        this._scheduleEmit({ [key]: picker.value }, true);
      });
    });
  }
}

customElements.define("room-thermostat-card-editor", RoomThermostatCardEditor);
customElements.define("room-thermostat-card", RoomThermostatCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "room-thermostat-card",
  name: "Room Thermostat Card",
  description: "Áttetsző, témakövető termosztát kártya fűtés/hűtés színezéssel, opcionális háttérgrafikonnal és dinamikus presetekkel.",
});
