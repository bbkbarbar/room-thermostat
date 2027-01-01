from __future__ import annotations

import asyncio
from datetime import datetime, time, timedelta
import logging
from typing import Any, Coroutine

from homeassistant.components.climate import (
    ATTR_TARGET_TEMP_HIGH,
    ATTR_TARGET_TEMP_LOW,
    PRESET_AWAY,
    PRESET_ECO,
    PRESET_NONE,
    ClimateEntity,
    ClimateEntityFeature,
    HVACAction,
    HVACMode,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import (
    ATTR_ENTITY_ID,
    ATTR_TEMPERATURE,
    CONF_NAME,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
    UnitOfTemperature,
)
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.util import dt as dt_util

from .const import (
    ALL_OPTIONAL_HVAC_MODES,
    ALL_OPTIONAL_PRESETS,
    CONF_ABSOLUTE_HUMIDITY_SENSOR,
    CONF_AWAY_COOL_TEMP,
    CONF_AWAY_HEAT_TEMP,
    CONF_BOOST_COOL_TEMP,
    CONF_BOOST_HEAT_TEMP,
    CONF_COLD_TOLERANCE,
    CONF_COOLER,
    CONF_ECO_COOL_TEMP,
    CONF_ECO_HEAT_TEMP,
    CONF_ENABLED_HVAC_MODES,
    CONF_ENABLED_PRESETS,
    CONF_HEATER,
    CONF_HOT_TOLERANCE,
    CONF_HUMIDITY_SENSOR,
    CONF_MAX_TEMP,
    CONF_MIN_CYCLE_DURATION,
    CONF_MIN_TEMP,
    CONF_NEXT_DAY_WEEKEND_SENSOR,
    CONF_NIGHT_COOL_TEMP,
    CONF_NIGHT_END_TIME_WEEKEND,
    CONF_NIGHT_END_TIME_WORKDAY,
    CONF_NIGHT_HEAT_TEMP,
    CONF_NIGHT_SCHEDULE_ENABLED,
    CONF_NIGHT_START_TIME_WEEKEND,
    CONF_NIGHT_START_TIME_WORKDAY,
    CONF_OPENING_CLOSE_DELAY,
    CONF_OPENING_ENTITY,
    CONF_OPENING_OPEN_DELAY,
    CONF_OPENINGS,
    CONF_TARGET_SENSOR,
    CONF_VENTILATION_COOL_TEMP,
    CONF_VENTILATION_HEAT_TEMP,
    CONF_WEEKEND_SENSOR,
    DEFAULT_AWAY_COOL_TEMP,
    DEFAULT_AWAY_HEAT_TEMP,
    DEFAULT_BOOST_COOL_TEMP,
    DEFAULT_BOOST_HEAT_TEMP,
    DEFAULT_COLD_TOLERANCE,
    DEFAULT_ECO_COOL_TEMP,
    DEFAULT_ECO_HEAT_TEMP,
    DEFAULT_HOT_TOLERANCE,
    DEFAULT_MAX_TEMP,
    DEFAULT_MIN_CYCLE_DURATION,
    DEFAULT_MIN_TEMP,
    DEFAULT_NIGHT_COOL_TEMP,
    DEFAULT_NIGHT_END_TIME_WEEKEND,
    DEFAULT_NIGHT_END_TIME_WORKDAY,
    DEFAULT_NIGHT_HEAT_TEMP,
    DEFAULT_NIGHT_START_TIME_WEEKEND,
    DEFAULT_NIGHT_START_TIME_WORKDAY,
    DEFAULT_VENTILATION_COOL_TEMP,
    DEFAULT_VENTILATION_HEAT_TEMP,
    PRESET_BOOST,
    PRESET_NIGHT,
    PRESET_VENTILATION,
)

_LOGGER = logging.getLogger(__name__)

STARTUP_OPENING_CHECK_DELAY_SECONDS = 120


def _get_cfg(data: dict[str, Any], options: dict[str, Any], key: str, default: Any = None) -> Any:
    """Az options kulcsa akkor is felülírja a data-t, ha explicit None."""
    if key in options:
        return options[key]
    return data.get(key, default)


def _parse_time_str(val: str | time | None, fallback: str) -> time:
    if isinstance(val, time):
        return val
    raw = val or fallback
    parts = [int(p) for p in str(raw).split(":")]
    return time(hour=parts[0], minute=parts[1], second=parts[2] if len(parts) > 2 else 0)


@callback
def _schedule_coro(hass: HomeAssistant, coro: Coroutine[Any, Any, Any]) -> None:
    """Thread-safe módon ütemez egy koroutint a Home Assistant event loopján."""
    hass.loop.call_soon_threadsafe(hass.async_create_task, coro)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Létrehozza a Room Thermostat climate entitást."""
    async_add_entities([RoomThermostatEntity(hass, entry)], update_before_add=True)


class RoomThermostatEntity(ClimateEntity, RestoreEntity):
    """Szobatermosztát switch/input_boolean alapú vezérléshez."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_target_temperature_step = 0.1
    _attr_translation_key = "room_thermostat"

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self._entry = entry
        data = entry.data
        options = entry.options

        base_name = _get_cfg(data, options, CONF_NAME, "Room Thermostat")
        self._attr_unique_id = entry.entry_id
        self._attr_name = None
        self._attr_device_info = DeviceInfo(
            identifiers={(entry.domain, entry.entry_id)},
            name=base_name,
        )

        self._target_sensor: str = _get_cfg(data, options, CONF_TARGET_SENSOR)
        self._humidity_sensor: str | None = (
            _get_cfg(data, options, CONF_HUMIDITY_SENSOR) or None
        )
        self._absolute_humidity_sensor: str | None = (
            _get_cfg(data, options, CONF_ABSOLUTE_HUMIDITY_SENSOR) or None
        )
        self._heater: str | None = _get_cfg(data, options, CONF_HEATER) or None
        self._cooler: str | None = _get_cfg(data, options, CONF_COOLER) or None

        self._min_temp: float = float(
            _get_cfg(data, options, CONF_MIN_TEMP, DEFAULT_MIN_TEMP)
        )
        self._max_temp: float = float(
            _get_cfg(data, options, CONF_MAX_TEMP, DEFAULT_MAX_TEMP)
        )
        self._cold_tolerance: float = float(
            _get_cfg(data, options, CONF_COLD_TOLERANCE, DEFAULT_COLD_TOLERANCE)
        )
        self._hot_tolerance: float = float(
            _get_cfg(data, options, CONF_HOT_TOLERANCE, DEFAULT_HOT_TOLERANCE)
        )
        self._min_cycle_duration: int = int(
            _get_cfg(data, options, CONF_MIN_CYCLE_DURATION, DEFAULT_MIN_CYCLE_DURATION)
        )

        # Dinamikus HVAC módok (OFF mindig aktív)
        enabled_modes_opt = _get_cfg(
            data, options, CONF_ENABLED_HVAC_MODES, list(ALL_OPTIONAL_HVAC_MODES)
        )
        optional_modes = [
            HVACMode(m) for m in (enabled_modes_opt or []) if m in ALL_OPTIONAL_HVAC_MODES
        ]
        if not optional_modes:
            optional_modes = [HVACMode(m) for m in ALL_OPTIONAL_HVAC_MODES]
        self._attr_hvac_modes: list[HVACMode] = [HVACMode.OFF] + optional_modes

        enabled_opt = _get_cfg(
            data, options, CONF_ENABLED_PRESETS, list(ALL_OPTIONAL_PRESETS)
        )
        self._enabled_presets: list[str] = [PRESET_NONE] + [
            p for p in enabled_opt if p in ALL_OPTIONAL_PRESETS
        ]

        self._preset_temps: dict[str, tuple[float, float]] = {
            PRESET_ECO: (
                float(_get_cfg(data, options, CONF_ECO_HEAT_TEMP, DEFAULT_ECO_HEAT_TEMP)),
                float(_get_cfg(data, options, CONF_ECO_COOL_TEMP, DEFAULT_ECO_COOL_TEMP)),
            ),
            PRESET_AWAY: (
                float(_get_cfg(data, options, CONF_AWAY_HEAT_TEMP, DEFAULT_AWAY_HEAT_TEMP)),
                float(_get_cfg(data, options, CONF_AWAY_COOL_TEMP, DEFAULT_AWAY_COOL_TEMP)),
            ),
            PRESET_VENTILATION: (
                float(
                    _get_cfg(
                        data,
                        options,
                        CONF_VENTILATION_HEAT_TEMP,
                        DEFAULT_VENTILATION_HEAT_TEMP,
                    )
                ),
                float(
                    _get_cfg(
                        data,
                        options,
                        CONF_VENTILATION_COOL_TEMP,
                        DEFAULT_VENTILATION_COOL_TEMP,
                    )
                ),
            ),
            PRESET_NIGHT: (
                float(_get_cfg(data, options, CONF_NIGHT_HEAT_TEMP, DEFAULT_NIGHT_HEAT_TEMP)),
                float(_get_cfg(data, options, CONF_NIGHT_COOL_TEMP, DEFAULT_NIGHT_COOL_TEMP)),
            ),
            PRESET_BOOST: (
                float(_get_cfg(data, options, CONF_BOOST_HEAT_TEMP, DEFAULT_BOOST_HEAT_TEMP)),
                float(_get_cfg(data, options, CONF_BOOST_COOL_TEMP, DEFAULT_BOOST_COOL_TEMP)),
            ),
        }

        self._night_schedule_enabled: bool = bool(
            PRESET_NIGHT in self._enabled_presets
            and _get_cfg(data, options, CONF_NIGHT_SCHEDULE_ENABLED, False)
        )
        self._weekend_sensor: str | None = (
            _get_cfg(data, options, CONF_WEEKEND_SENSOR) or None
        )
        self._next_day_weekend_sensor: str | None = (
            _get_cfg(data, options, CONF_NEXT_DAY_WEEKEND_SENSOR) or None
        )
        self._night_start_workday = _parse_time_str(
            _get_cfg(data, options, CONF_NIGHT_START_TIME_WORKDAY),
            DEFAULT_NIGHT_START_TIME_WORKDAY,
        )
        self._night_start_weekend = _parse_time_str(
            _get_cfg(data, options, CONF_NIGHT_START_TIME_WEEKEND),
            DEFAULT_NIGHT_START_TIME_WEEKEND,
        )
        self._night_end_workday = _parse_time_str(
            _get_cfg(data, options, CONF_NIGHT_END_TIME_WORKDAY),
            DEFAULT_NIGHT_END_TIME_WORKDAY,
        )
        self._night_end_weekend = _parse_time_str(
            _get_cfg(data, options, CONF_NIGHT_END_TIME_WEEKEND),
            DEFAULT_NIGHT_END_TIME_WEEKEND,
        )

        raw_openings = (
            _get_cfg(data, options, CONF_OPENINGS, [])
            if PRESET_VENTILATION in self._enabled_presets
            else []
        )
        self._openings: list[dict[str, Any]] = [
            o for o in (raw_openings or []) if o.get(CONF_OPENING_ENTITY)
        ]

        # Belső állapot
        self._hvac_mode: HVACMode = HVACMode.OFF
        self._preset_mode: str = PRESET_NONE
        self._saved_none_low: float = 22.0
        self._saved_none_high: float = 25.0
        self._target_temp_low: float = 22.0
        self._target_temp_high: float = 25.0
        self._current_temp: float | None = None
        self._current_humidity: float | None = None
        self._current_absolute_humidity: float | None = None
        self._last_switch_time: datetime | None = None
        self._preset_before_ventilation: str | None = None
        self._triggered_openings: set[str] = set()
        self._opening_timers: dict[str, CALLBACK_TYPE] = {}
        self._close_timer: CALLBACK_TYPE | None = None
        self._startup_opening_check_timer: CALLBACK_TYPE | None = None
        self._unsub_listeners: list[CALLBACK_TYPE] = []
        self._control_lock = asyncio.Lock()

    @property
    def min_temp(self) -> float:
        return self._min_temp

    @property
    def max_temp(self) -> float:
        return self._max_temp

    @property
    def hvac_mode(self) -> HVACMode:
        return self._hvac_mode

    @property
    def hvac_action(self) -> HVACAction:
        if self._hvac_mode == HVACMode.OFF:
            return HVACAction.OFF
        if self._heater and self._is_entity_on(self._heater):
            return HVACAction.HEATING
        if self._cooler and self._is_entity_on(self._cooler):
            return HVACAction.COOLING
        return HVACAction.IDLE

    @property
    def current_temperature(self) -> float | None:
        return self._current_temp

    @property
    def current_humidity(self) -> float | None:
        return self._current_humidity

    @property
    def preset_mode(self) -> str:
        return self._preset_mode

    @property
    def preset_modes(self) -> list[str]:
        return list(self._enabled_presets)

    @property
    def supported_features(self) -> ClimateEntityFeature:
        features = (
            ClimateEntityFeature.PRESET_MODE
            | ClimateEntityFeature.TURN_ON
            | ClimateEntityFeature.TURN_OFF
            | ClimateEntityFeature.TARGET_TEMPERATURE
            | ClimateEntityFeature.TARGET_TEMPERATURE_RANGE
        )
        return features

    @property
    def target_temperature(self) -> float | None:
        if self._hvac_mode == HVACMode.COOL:
            return self._target_temp_high
        if self._hvac_mode == HVACMode.HEAT:
            return self._target_temp_low
        return None

    @property
    def target_temperature_low(self) -> float | None:
        if self._hvac_mode == HVACMode.HEAT_COOL:
            return self._target_temp_low
        return None

    @property
    def target_temperature_high(self) -> float | None:
        if self._hvac_mode == HVACMode.HEAT_COOL:
            return self._target_temp_high
        return None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        remaining = 0
        if self._last_switch_time and self._min_cycle_duration > 0:
            elapsed = (dt_util.utcnow() - self._last_switch_time).total_seconds()
            remaining = max(0, int(round(self._min_cycle_duration - elapsed)))

        attrs: dict[str, Any] = {
            "enabled_presets": list(self._enabled_presets),
            "enabled_hvac_modes": [m.value for m in self._attr_hvac_modes],
            "humidity_sensor": self._humidity_sensor,
            "absolute_humidity_sensor": self._absolute_humidity_sensor,
            "current_absolute_humidity": self._current_absolute_humidity,
            "saved_none_low": self._saved_none_low,
            "saved_none_high": self._saved_none_high,
            "preset_before_ventilation": self._preset_before_ventilation,
            "triggered_openings": sorted(self._triggered_openings),
            "last_switch_time": (
                self._last_switch_time.isoformat() if self._last_switch_time else None
            ),
            "remaining_cycle_lock_seconds": remaining,
            "night_schedule_enabled": self._night_schedule_enabled,
        }
        if self._night_schedule_enabled:
            attrs["is_weekend_mode"] = self._is_weekend_today()
            attrs["is_tomorrow_weekend_mode"] = self._is_weekend_tomorrow()
        return attrs

    def _is_entity_on(self, entity_id: str | None) -> bool:
        if not entity_id:
            return False
        st = self.hass.states.get(entity_id)
        return st is not None and st.state == STATE_ON

    def _is_weekend_today(self) -> bool:
        if self._weekend_sensor:
            st = self.hass.states.get(self._weekend_sensor)
            if st and st.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return st.state == STATE_ON
        return dt_util.now().weekday() >= 5

    def _is_weekend_tomorrow(self) -> bool:
        if self._next_day_weekend_sensor:
            st = self.hass.states.get(self._next_day_weekend_sensor)
            if st and st.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return st.state == STATE_ON
        return (dt_util.now() + timedelta(days=1)).weekday() >= 5

    def _is_auto_night_start_enabled(self) -> bool:
        runtime = self.hass.data.get("room_thermostat_switches", {}).get(self._entry.entry_id)
        sw = runtime.get("start") if runtime else None
        return True if sw is None else sw.is_enabled()

    def _is_auto_night_end_enabled(self) -> bool:
        runtime = self.hass.data.get("room_thermostat_switches", {}).get(self._entry.entry_id)
        sw = runtime.get("end") if runtime else None
        return True if sw is None else sw.is_enabled()

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()

        old_state = await self.async_get_last_state()
        if old_state is not None:
            if old_state.state in [m.value for m in self._attr_hvac_modes]:
                self._hvac_mode = HVACMode(old_state.state)
            else:
                self._hvac_mode = HVACMode.OFF

            attrs = old_state.attributes
            if attrs.get("saved_none_low") is not None:
                self._saved_none_low = float(attrs["saved_none_low"])
            if attrs.get("saved_none_high") is not None:
                self._saved_none_high = float(attrs["saved_none_high"])

            restored_preset = attrs.get("preset_mode", PRESET_NONE)
            if restored_preset in self._enabled_presets:
                self._preset_mode = restored_preset
            else:
                self._preset_mode = PRESET_NONE

            if self._preset_mode == PRESET_NONE:
                self._target_temp_low = self._saved_none_low
                self._target_temp_high = self._saved_none_high
            elif self._preset_mode in self._preset_temps:
                self._target_temp_low, self._target_temp_high = self._preset_temps[
                    self._preset_mode
                ]

            if attrs.get("last_switch_time"):
                parsed = dt_util.parse_datetime(attrs["last_switch_time"])
                if parsed is not None:
                    self._last_switch_time = parsed

            prev_vent = attrs.get("preset_before_ventilation")
            if prev_vent in self._enabled_presets:
                self._preset_before_ventilation = prev_vent

            configured_openings = {o[CONF_OPENING_ENTITY] for o in self._openings}
            restored_openings = attrs.get("triggered_openings") or []
            if isinstance(restored_openings, list):
                self._triggered_openings = {
                    eid for eid in restored_openings if eid in configured_openings
                }

        # Szenzorok kezdeti beolvasása
        self._update_sensor_values()

        # Állapotfigyelők
        tracked = [self._target_sensor]
        if self._humidity_sensor:
            tracked.append(self._humidity_sensor)
        if self._absolute_humidity_sensor:
            tracked.append(self._absolute_humidity_sensor)
        if self._heater:
            tracked.append(self._heater)
        if self._cooler:
            tracked.append(self._cooler)

        self._unsub_listeners.append(
            async_track_state_change_event(
                self.hass, tracked, self._async_sensor_or_switch_changed
            )
        )

        # Nyílászárók figyelése
        if self._openings:
            opening_ids = [o[CONF_OPENING_ENTITY] for o in self._openings]
            self._unsub_listeners.append(
                async_track_state_change_event(
                    self.hass, opening_ids, self._async_opening_changed
                )
            )
            await self._async_sync_openings_on_startup()
            self._schedule_startup_opening_recheck()

        # Éjszakai ütemezés
        if self._night_schedule_enabled:
            self._register_night_schedules()
            await self._async_evaluate_night_schedule_catchup()

        runtime = self.hass.data.setdefault("room_thermostat_entities", {}).setdefault(
            self._entry.entry_id, {}
        )
        runtime["climate"] = self

        await self._async_control_hvac()
        self.async_write_ha_state()

    async def _async_evaluate_night_schedule_catchup(self) -> None:
        """Naplózza az aktuális éjszakai ütemezési ablakot induláskor/reloadkor."""
        now_local = dt_util.now()
        today_wk = self._is_weekend_today()
        tomorrow_wk = self._is_weekend_tomorrow()
        start_t = self._night_start_weekend if tomorrow_wk else self._night_start_workday
        end_t = self._night_end_weekend if today_wk else self._night_end_workday
        _LOGGER.debug(
            "Night schedule catchup check (%s): now=%s today_wk=%s tomorrow_wk=%s start=%s end=%s preset=%s start_sw=%s end_sw=%s",
            self.entity_id or self._entry.entry_id,
            now_local.strftime("%H:%M:%S"),
            today_wk,
            tomorrow_wk,
            start_t,
            end_t,
            self._preset_mode,
            self._is_auto_night_start_enabled(),
            self._is_auto_night_end_enabled(),
        )

    def _schedule_startup_opening_recheck(self) -> None:
        """2 perccel indulás után újra ellenőrzi a nyílászárókat (Zigbee visszatéréshez)."""
        if self._startup_opening_check_timer:
            self._startup_opening_check_timer()
            self._startup_opening_check_timer = None
        if not self._openings or PRESET_VENTILATION not in self._enabled_presets:
            return
        self._startup_opening_check_timer = async_call_later(
            self.hass,
            STARTUP_OPENING_CHECK_DELAY_SECONDS,
            lambda _now: _schedule_coro(
                self.hass, self._async_startup_opening_recheck()
            ),
        )

    async def _async_startup_opening_recheck(self) -> None:
        """Újraindítás után 2 perccel szinkronizálja a nyílászárókat (OFF módban is)."""
        self._startup_opening_check_timer = None
        if PRESET_VENTILATION not in self._enabled_presets:
            return

        open_found = False
        for cfg in self._openings:
            eid = cfg[CONF_OPENING_ENTITY]
            st = self.hass.states.get(eid)
            if st and st.state == STATE_ON:
                open_found = True
                self._triggered_openings.add(eid)
            elif st and st.state == STATE_OFF:
                self._triggered_openings.discard(eid)

        if open_found:
            if self._preset_mode != PRESET_VENTILATION:
                self._preset_before_ventilation = self._preset_mode
                await self._async_apply_preset(PRESET_VENTILATION, manual=False)
            else:
                self.async_write_ha_state()
        elif (
            not self._triggered_openings
            and self._preset_mode == PRESET_VENTILATION
            and self._preset_before_ventilation is not None
        ):
            restore = self._preset_before_ventilation
            self._preset_before_ventilation = None
            await self._async_apply_preset(restore, manual=False)

    async def _async_sync_openings_on_startup(self) -> None:
        """Újraindítás után szinkronizálja a nyílászárók állapotát és a szellőztetési presetet."""
        currently_open: list[tuple[str, float]] = []
        for cfg in self._openings:
            eid = cfg[CONF_OPENING_ENTITY]
            st = self.hass.states.get(eid)
            if st and st.state == STATE_ON:
                delay_min = float(cfg.get(CONF_OPENING_OPEN_DELAY, 0))
                currently_open.append((eid, delay_min))
            else:
                self._triggered_openings.discard(eid)

        if currently_open:
            for eid, delay_min in currently_open:
                if eid in self._triggered_openings:
                    continue
                if delay_min <= 0:
                    await self._async_handle_opening_triggered(eid)
                elif eid not in self._opening_timers:
                    self._opening_timers[eid] = async_call_later(
                        self.hass,
                        delay_min * 60,
                        lambda _now, entity_id=eid: _schedule_coro(
                            self.hass, self._async_handle_opening_triggered(entity_id)
                        ),
                    )
            if (
                self._triggered_openings
                and PRESET_VENTILATION in self._enabled_presets
                and self._preset_mode != PRESET_VENTILATION
            ):
                self._preset_before_ventilation = self._preset_mode
                await self._async_apply_preset(PRESET_VENTILATION, manual=False)
        elif (
            not self._triggered_openings
            and self._preset_mode == PRESET_VENTILATION
            and self._preset_before_ventilation is not None
        ):
            restore = self._preset_before_ventilation
            self._preset_before_ventilation = None
            await self._async_apply_preset(restore, manual=False)

    async def async_request_night_preset_from_button(self) -> None:
        """Automatizmusokhoz szánt night-preset kérés: szellőztetés alatt csak a visszatérési presetet írja át."""
        if PRESET_NIGHT not in self._enabled_presets:
            return
        if self._preset_mode == PRESET_VENTILATION:
            self._preset_before_ventilation = PRESET_NIGHT
            _LOGGER.debug(
                "Night button pressed during ventilation (%s): preset_before_ventilation set to %s",
                self.entity_id or self._entry.entry_id,
                PRESET_NIGHT,
            )
            self.async_write_ha_state()
            return
        await self._async_apply_preset(PRESET_NIGHT, manual=False)

    async def async_will_remove_from_hass(self) -> None:
        runtime = self.hass.data.get("room_thermostat_entities", {}).get(self._entry.entry_id)
        if runtime and runtime.get("climate") is self:
            runtime.pop("climate", None)
        for unsub in self._unsub_listeners:
            unsub()
        self._unsub_listeners.clear()
        for cancel in self._opening_timers.values():
            cancel()
        self._opening_timers.clear()
        if self._close_timer:
            self._close_timer()
            self._close_timer = None
        if self._startup_opening_check_timer:
            self._startup_opening_check_timer()
            self._startup_opening_check_timer = None

    def _register_night_schedules(self) -> None:
        _LOGGER.debug(
            "Registering night schedules for %s: start_wd=%s start_we=%s end_wd=%s end_we=%s",
            self.entity_id or self._entry.entry_id,
            self._night_start_workday,
            self._night_start_weekend,
            self._night_end_workday,
            self._night_end_weekend,
        )
        for t, is_weekend_target in (
            (self._night_start_workday, False),
            (self._night_start_weekend, True),
        ):
            self._unsub_listeners.append(
                async_track_time_change(
                    self.hass,
                    lambda _now, wk=is_weekend_target: _schedule_coro(
                        self.hass, self._async_night_start_trigger(wk)
                    ),
                    hour=t.hour,
                    minute=t.minute,
                    second=t.second,
                )
            )
        for t, is_weekend_target in (
            (self._night_end_workday, False),
            (self._night_end_weekend, True),
        ):
            self._unsub_listeners.append(
                async_track_time_change(
                    self.hass,
                    lambda _now, wk=is_weekend_target: _schedule_coro(
                        self.hass, self._async_night_end_trigger(wk)
                    ),
                    hour=t.hour,
                    minute=t.minute,
                    second=t.second,
                )
            )

    async def _async_night_start_trigger(self, for_weekend: bool) -> None:
        enabled = self._is_auto_night_start_enabled()
        tomorrow_wk = self._is_weekend_tomorrow()
        _LOGGER.debug(
            "Night start trigger (%s): for_weekend=%s tomorrow_wk=%s enabled=%s preset=%s",
            self.entity_id or self._entry.entry_id,
            for_weekend,
            tomorrow_wk,
            enabled,
            self._preset_mode,
        )
        if not enabled or tomorrow_wk != for_weekend:
            return
        if self._preset_mode == PRESET_VENTILATION:
            if self._preset_before_ventilation in (None, PRESET_NONE):
                self._preset_before_ventilation = PRESET_NIGHT
                self.async_write_ha_state()
            return
        if self._preset_mode == PRESET_NONE:
            await self._async_apply_preset(PRESET_NIGHT, manual=False)

    async def _async_night_end_trigger(self, for_weekend: bool) -> None:
        enabled = self._is_auto_night_end_enabled()
        today_wk = self._is_weekend_today()
        _LOGGER.debug(
            "Night end trigger (%s): for_weekend=%s today_wk=%s enabled=%s preset=%s",
            self.entity_id or self._entry.entry_id,
            for_weekend,
            today_wk,
            enabled,
            self._preset_mode,
        )
        if not enabled or today_wk != for_weekend:
            return
        if self._preset_mode == PRESET_VENTILATION:
            if self._preset_before_ventilation == PRESET_NIGHT:
                self._preset_before_ventilation = PRESET_NONE
                self.async_write_ha_state()
            return
        if self._preset_mode == PRESET_NIGHT:
            await self._async_apply_preset(PRESET_NONE, manual=False)

    def _update_sensor_values(self) -> None:
        temp_st = self.hass.states.get(self._target_sensor)
        if temp_st and temp_st.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            try:
                self._current_temp = float(temp_st.state)
            except ValueError:
                pass

        if self._humidity_sensor:
            hum_st = self.hass.states.get(self._humidity_sensor)
            if hum_st and hum_st.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                try:
                    self._current_humidity = float(hum_st.state)
                except ValueError:
                    pass
        else:
            self._current_humidity = None

        if self._absolute_humidity_sensor:
            abs_hum_st = self.hass.states.get(self._absolute_humidity_sensor)
            if abs_hum_st and abs_hum_st.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                try:
                    self._current_absolute_humidity = float(abs_hum_st.state)
                except ValueError:
                    pass
        else:
            self._current_absolute_humidity = None

    @callback
    def _async_sensor_or_switch_changed(self, event: Event) -> None:
        self._update_sensor_values()
        self.hass.async_create_task(self._async_control_hvac())
        self.async_write_ha_state()

    @callback
    def _async_opening_changed(self, event: Event) -> None:
        entity_id = event.data.get("entity_id")
        new_state = event.data.get("new_state")
        if not entity_id or not new_state:
            return

        cfg = next(
            (o for o in self._openings if o[CONF_OPENING_ENTITY] == entity_id),
            None,
        )
        if not cfg:
            return

        if new_state.state == STATE_ON:
            if self._close_timer:
                self._close_timer()
                self._close_timer = None
            if entity_id in self._opening_timers:
                self._opening_timers[entity_id]()
            delay_min = float(cfg.get(CONF_OPENING_OPEN_DELAY, 0))
            if delay_min <= 0:
                self.hass.async_create_task(
                    self._async_handle_opening_triggered(entity_id)
                )
            else:
                self._opening_timers[entity_id] = async_call_later(
                    self.hass,
                    delay_min * 60,
                    lambda _now, eid=entity_id: _schedule_coro(
                        self.hass, self._async_handle_opening_triggered(eid)
                    ),
                )
        elif new_state.state == STATE_OFF:
            if entity_id in self._opening_timers:
                self._opening_timers.pop(entity_id)()
            if entity_id in self._triggered_openings:
                self._triggered_openings.discard(entity_id)
                if not self._triggered_openings:
                    close_delay_min = float(cfg.get(CONF_OPENING_CLOSE_DELAY, 0))
                    if self._close_timer:
                        self._close_timer()
                    if close_delay_min <= 0:
                        self.hass.async_create_task(
                            self._async_handle_all_openings_closed()
                        )
                    else:
                        self._close_timer = async_call_later(
                            self.hass,
                            close_delay_min * 60,
                            lambda _now: _schedule_coro(
                                self.hass, self._async_handle_all_openings_closed()
                            ),
                        )
                self.async_write_ha_state()

    async def _async_handle_opening_triggered(self, entity_id: str) -> None:
        self._opening_timers.pop(entity_id, None)
        st = self.hass.states.get(entity_id)
        if not st or st.state != STATE_ON:
            return
        first = not self._triggered_openings
        self._triggered_openings.add(entity_id)
        if first and self._preset_mode != PRESET_VENTILATION:
            self._preset_before_ventilation = self._preset_mode
            await self._async_apply_preset(PRESET_VENTILATION, manual=False)
        else:
            self.async_write_ha_state()

    async def _async_handle_all_openings_closed(self) -> None:
        self._close_timer = None
        if self._triggered_openings:
            return
        if (
            self._preset_mode == PRESET_VENTILATION
            and self._preset_before_ventilation is not None
        ):
            restore = self._preset_before_ventilation
            self._preset_before_ventilation = None
            await self._async_apply_preset(restore, manual=False)

    async def _async_apply_preset(self, preset_mode: str, manual: bool) -> None:
        if preset_mode not in self._enabled_presets:
            return
        if preset_mode == PRESET_VENTILATION:
            if (
                self._preset_mode != PRESET_VENTILATION
                and self._preset_before_ventilation is None
            ):
                self._preset_before_ventilation = self._preset_mode
        elif manual:
            self._preset_before_ventilation = None

        self._preset_mode = preset_mode
        if preset_mode == PRESET_NONE:
            self._target_temp_low = self._saved_none_low
            self._target_temp_high = self._saved_none_high
        elif preset_mode in self._preset_temps:
            self._target_temp_low, self._target_temp_high = self._preset_temps[
                preset_mode
            ]
        await self._async_control_hvac(force=True)
        self.async_write_ha_state()

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        if hvac_mode not in self._attr_hvac_modes:
            return
        self._hvac_mode = hvac_mode
        await self._async_control_hvac(force=True)
        self.async_write_ha_state()

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        await self._async_apply_preset(preset_mode, manual=True)

    async def async_set_temperature(self, **kwargs: Any) -> None:
        has_low = (
            ATTR_TARGET_TEMP_LOW in kwargs and kwargs[ATTR_TARGET_TEMP_LOW] is not None
        )
        has_high = (
            ATTR_TARGET_TEMP_HIGH in kwargs and kwargs[ATTR_TARGET_TEMP_HIGH] is not None
        )
        has_single = ATTR_TEMPERATURE in kwargs and kwargs[ATTR_TEMPERATURE] is not None

        if has_single:
            temp = round(float(kwargs[ATTR_TEMPERATURE]), 1)
            if self._hvac_mode == HVACMode.COOL:
                self._target_temp_high = temp
                if self._preset_mode == PRESET_NONE:
                    self._saved_none_high = temp
            else:
                self._target_temp_low = temp
                if self._preset_mode == PRESET_NONE:
                    self._saved_none_low = temp

        if has_low:
            low = round(float(kwargs[ATTR_TARGET_TEMP_LOW]), 1)
            self._target_temp_low = low
            if self._preset_mode == PRESET_NONE:
                self._saved_none_low = low

        if has_high:
            high = round(float(kwargs[ATTR_TARGET_TEMP_HIGH]), 1)
            self._target_temp_high = high
            if self._preset_mode == PRESET_NONE:
                self._saved_none_high = high

        await self._async_control_hvac(force=True)
        self.async_write_ha_state()

    async def async_turn_on(self) -> None:
        if HVACMode.HEAT_COOL in self._attr_hvac_modes:
            await self.async_set_hvac_mode(HVACMode.HEAT_COOL)
        elif HVACMode.HEAT in self._attr_hvac_modes:
            await self.async_set_hvac_mode(HVACMode.HEAT)
        elif HVACMode.COOL in self._attr_hvac_modes:
            await self.async_set_hvac_mode(HVACMode.COOL)

    async def async_turn_off(self) -> None:
        await self.async_set_hvac_mode(HVACMode.OFF)

    def _can_switch(self, force: bool = False) -> bool:
        if force or self._min_cycle_duration <= 0 or self._last_switch_time is None:
            return True
        elapsed = (dt_util.utcnow() - self._last_switch_time).total_seconds()
        return elapsed >= self._min_cycle_duration

    async def _async_set_switch(self, entity_id: str | None, turn_on: bool) -> None:
        if not entity_id:
            return
        if self._is_entity_on(entity_id) == turn_on:
            return
        domain = entity_id.split(".")[0]
        service = SERVICE_TURN_ON if turn_on else SERVICE_TURN_OFF
        await self.hass.services.async_call(
            domain, service, {ATTR_ENTITY_ID: entity_id}, blocking=False
        )
        self._last_switch_time = dt_util.utcnow()

    async def _async_control_hvac(self, force: bool = False) -> None:
        async with self._control_lock:
            if self._hvac_mode == HVACMode.OFF:
                await self._async_set_switch(self._heater, False)
                await self._async_set_switch(self._cooler, False)
                return

            if self._current_temp is None:
                return

            heater_on = self._is_entity_on(self._heater)
            cooler_on = self._is_entity_on(self._cooler)
            temp = self._current_temp

            if self._hvac_mode == HVACMode.HEAT:
                if cooler_on:
                    await self._async_set_switch(self._cooler, False)
                if not heater_on and temp <= self._target_temp_low - self._cold_tolerance:
                    if self._can_switch(force):
                        await self._async_set_switch(self._heater, True)
                elif heater_on and temp >= self._target_temp_low + self._hot_tolerance:
                    if self._can_switch(force):
                        await self._async_set_switch(self._heater, False)

            elif self._hvac_mode == HVACMode.COOL:
                if heater_on:
                    await self._async_set_switch(self._heater, False)
                if not cooler_on and temp >= self._target_temp_high + self._hot_tolerance:
                    if self._can_switch(force):
                        await self._async_set_switch(self._cooler, True)
                elif cooler_on and temp <= self._target_temp_high - self._cold_tolerance:
                    if self._can_switch(force):
                        await self._async_set_switch(self._cooler, False)

            elif self._hvac_mode == HVACMode.HEAT_COOL:
                want_heat = temp <= self._target_temp_low - self._cold_tolerance
                stop_heat = temp >= self._target_temp_low + self._hot_tolerance
                want_cool = temp >= self._target_temp_high + self._hot_tolerance
                stop_cool = temp <= self._target_temp_high - self._cold_tolerance

                if want_heat and not heater_on and self._can_switch(force):
                    await self._async_set_switch(self._cooler, False)
                    await self._async_set_switch(self._heater, True)
                elif want_cool and not cooler_on and self._can_switch(force):
                    await self._async_set_switch(self._heater, False)
                    await self._async_set_switch(self._cooler, True)
                else:
                    if heater_on and stop_heat and self._can_switch(force):
                        await self._async_set_switch(self._heater, False)
                    if cooler_on and stop_cool and self._can_switch(force):
                        await self._async_set_switch(self._cooler, False)
