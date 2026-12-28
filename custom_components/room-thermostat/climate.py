from __future__ import annotations

from datetime import datetime, time, timedelta
import logging
from typing import Any

from homeassistant.components.climate import (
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
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.util import dt as dt_util

from .const import (
    CONFIGURABLE_PRESETS,
    CONF_CLOSE_DELAY,
    CONF_COLD_TOLERANCE,
    CONF_COOLER,
    CONF_ENABLED_PRESETS,
    CONF_HEATER,
    CONF_HOT_TOLERANCE,
    CONF_HUMIDITY_SENSOR,
    CONF_MAX_TEMP,
    CONF_MIN_CYCLE_DURATION,
    CONF_MIN_TEMP,
    CONF_NEXT_DAY_WEEKEND_SENSOR,
    CONF_NIGHT_END_TIME_WEEKEND,
    CONF_NIGHT_END_TIME_WORKDAY,
    CONF_NIGHT_SCHEDULE_ENABLED,
    CONF_NIGHT_START_TIME_WEEKEND,
    CONF_NIGHT_START_TIME_WORKDAY,
    CONF_OPEN_DELAY,
    CONF_OPENING_ENTITY,
    CONF_OPENINGS,
    CONF_PRESET_TEMPS,
    CONF_SENSOR,
    CONF_WEEKEND_SENSOR,
    DEFAULT_HIGH_TEMP,
    DEFAULT_LOW_TEMP,
    DEFAULT_NIGHT_END_WEEKEND,
    DEFAULT_NIGHT_END_WORKDAY,
    DEFAULT_NIGHT_START_WEEKEND,
    DEFAULT_NIGHT_START_WORKDAY,
    PRESET_NIGHT,
    PRESET_NONE,
    PRESET_VENTILATION,
)

_LOGGER = logging.getLogger(__name__)

ATTR_TARGET_TEMP_HIGH = "target_temp_high"
ATTR_TARGET_TEMP_LOW = "target_temp_low"


def _parse_time_str(value: str | time | None, fallback: str) -> time:
    if isinstance(value, time):
        return value
    raw = value or fallback
    parts = [int(p) for p in str(raw).split(":")]
    while len(parts) < 3:
        parts.append(0)
    return time(hour=parts[0], minute=parts[1], second=parts[2])


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    cfg = {**entry.data, **entry.options}
    async_add_entities([RoomThermostatEntity(entry.entry_id, cfg)])


class RoomThermostatEntity(ClimateEntity, RestoreEntity):
    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_hvac_modes = [
        HVACMode.OFF,
        HVACMode.HEAT,
        HVACMode.COOL,
        HVACMode.HEAT_COOL,
    ]
    _attr_translation_key = "room_thermostat"
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_precision = 0.1
    _attr_target_temperature_step = 0.1

    def __init__(self, entry_id: str, cfg: dict[str, Any]) -> None:
        self._attr_unique_id = entry_id
        self._attr_name = cfg[CONF_NAME]
        self._heater_entity_id: str = cfg[CONF_HEATER]
        self._cooler_entity_id: str = cfg[CONF_COOLER]
        self._sensor_entity_id: str = cfg[CONF_SENSOR]
        self._humidity_entity_id: str | None = cfg.get(CONF_HUMIDITY_SENSOR)
        self._attr_min_temp = float(cfg[CONF_MIN_TEMP])
        self._attr_max_temp = float(cfg[CONF_MAX_TEMP])
        self._cold_tolerance = float(cfg[CONF_COLD_TOLERANCE])
        self._hot_tolerance = float(cfg[CONF_HOT_TOLERANCE])
        self._min_cycle_duration = timedelta(seconds=int(cfg[CONF_MIN_CYCLE_DURATION]))

        self._enabled_presets: list[str] = [
            p
            for p in CONFIGURABLE_PRESETS
            if p in cfg.get(CONF_ENABLED_PRESETS, CONFIGURABLE_PRESETS)
        ]
        self._attr_preset_modes = [PRESET_NONE, *self._enabled_presets]
        self._preset_temps: dict[str, dict[str, float]] = cfg.get(CONF_PRESET_TEMPS, {})
        self._openings: list[dict[str, Any]] = cfg.get(CONF_OPENINGS, [])

        # Éjszakai ütemezés (csak ha a night preset engedélyezve van)
        self._night_schedule_enabled: bool = (
            bool(cfg.get(CONF_NIGHT_SCHEDULE_ENABLED, False))
            and PRESET_NIGHT in self._enabled_presets
        )
        self._weekend_sensor: str | None = cfg.get(CONF_WEEKEND_SENSOR)
        self._next_day_weekend_sensor: str | None = cfg.get(CONF_NEXT_DAY_WEEKEND_SENSOR)
        self._night_start_workday: time = _parse_time_str(
            cfg.get(CONF_NIGHT_START_TIME_WORKDAY), DEFAULT_NIGHT_START_WORKDAY
        )
        self._night_start_weekend: time = _parse_time_str(
            cfg.get(CONF_NIGHT_START_TIME_WEEKEND), DEFAULT_NIGHT_START_WEEKEND
        )
        self._night_end_workday: time = _parse_time_str(
            cfg.get(CONF_NIGHT_END_TIME_WORKDAY), DEFAULT_NIGHT_END_WORKDAY
        )
        self._night_end_weekend: time = _parse_time_str(
            cfg.get(CONF_NIGHT_END_TIME_WEEKEND), DEFAULT_NIGHT_END_WEEKEND
        )

        self._hvac_mode: HVACMode = HVACMode.HEAT_COOL
        self._preset_mode: str = PRESET_NONE
        self._preset_before_ventilation: str | None = None
        self._cur_temp: float | None = None
        self._cur_humidity: float | None = None

        self._target_temp_low: float = DEFAULT_LOW_TEMP
        self._target_temp_high: float = DEFAULT_HIGH_TEMP

        self._saved_none_low: float = DEFAULT_LOW_TEMP
        self._saved_none_high: float = DEFAULT_HIGH_TEMP

        self._last_switch_time = None
        self._open_timers: dict[str, Any] = {}
        self._close_timers: dict[str, Any] = {}
        self._triggered_openings: set[str] = set()

    @property
    def supported_features(self) -> ClimateEntityFeature:
        base = ClimateEntityFeature.TURN_ON | ClimateEntityFeature.TURN_OFF
        if len(self._attr_preset_modes) > 1:
            base |= ClimateEntityFeature.PRESET_MODE
        if self._hvac_mode == HVACMode.HEAT_COOL:
            return base | ClimateEntityFeature.TARGET_TEMPERATURE_RANGE
        return base | ClimateEntityFeature.TARGET_TEMPERATURE

    @property
    def current_temperature(self) -> float | None:
        return self._cur_temp

    @property
    def current_humidity(self) -> float | None:
        return self._cur_humidity

    @property
    def target_temperature(self) -> float | None:
        if self._hvac_mode == HVACMode.HEAT:
            return self._target_temp_low
        if self._hvac_mode == HVACMode.COOL:
            return self._target_temp_high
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
    def hvac_mode(self) -> HVACMode:
        return self._hvac_mode

    @property
    def preset_mode(self) -> str:
        return self._preset_mode

    @property
    def hvac_action(self) -> HVACAction:
        if self._hvac_mode == HVACMode.OFF:
            return HVACAction.OFF
        if self.hass.states.is_state(self._heater_entity_id, STATE_ON):
            return HVACAction.HEATING
        if self.hass.states.is_state(self._cooler_entity_id, STATE_ON):
            return HVACAction.COOLING
        return HVACAction.IDLE

    def _is_weekend_mode(self) -> bool:
        if self._weekend_sensor:
            state = self.hass.states.get(self._weekend_sensor)
            if state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return state.state == STATE_ON
        return dt_util.now().weekday() >= 5

    def _is_tomorrow_weekend_mode(self) -> bool:
        if self._next_day_weekend_sensor:
            state = self.hass.states.get(self._next_day_weekend_sensor)
            if state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                return state.state == STATE_ON
        return (dt_util.now() + timedelta(days=1)).weekday() >= 5

    def _remaining_cycle_lock_seconds(self) -> int:
        if (
            self._min_cycle_duration.total_seconds() <= 0
            or self._last_switch_time is None
        ):
            return 0
        elapsed = (dt_util.utcnow() - self._last_switch_time).total_seconds()
        remaining = self._min_cycle_duration.total_seconds() - elapsed
        return max(0, int(round(remaining)))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "enabled_presets": self._attr_preset_modes,
            "saved_none_low": self._saved_none_low,
            "saved_none_high": self._saved_none_high,
            "preset_before_ventilation": self._preset_before_ventilation,
            "triggered_openings": sorted(self._triggered_openings),
            "last_switch_time": (
                self._last_switch_time.isoformat() if self._last_switch_time else None
            ),
            "remaining_cycle_lock_seconds": self._remaining_cycle_lock_seconds(),
            "night_schedule_enabled": self._night_schedule_enabled,
            "is_weekend_mode": self._is_weekend_mode() if self._night_schedule_enabled else None,
            "is_tomorrow_weekend_mode": (
                self._is_tomorrow_weekend_mode() if self._night_schedule_enabled else None
            ),
        }

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()

        old_state = await self.async_get_last_state()
        if old_state is not None:
            if old_state.state in self._attr_hvac_modes:
                self._hvac_mode = HVACMode(old_state.state)
            attrs = old_state.attributes
            if "saved_none_low" in attrs:
                self._saved_none_low = float(attrs["saved_none_low"])
            if "saved_none_high" in attrs:
                self._saved_none_high = float(attrs["saved_none_high"])
            if (prev_p := attrs.get("preset_before_ventilation")) in self._attr_preset_modes:
                self._preset_before_ventilation = prev_p
            if (pm := attrs.get("preset_mode")) in self._attr_preset_modes:
                self._preset_mode = pm
            else:
                self._preset_mode = PRESET_NONE

            if self._preset_mode == PRESET_NONE:
                self._target_temp_low = self._saved_none_low
                self._target_temp_high = self._saved_none_high
            elif self._preset_mode in self._preset_temps:
                self._target_temp_low = self._preset_temps[self._preset_mode]["low"]
                self._target_temp_high = self._preset_temps[self._preset_mode]["high"]

        self.async_on_remove(
            async_track_state_change_event(
                self.hass, [self._sensor_entity_id], self._async_sensor_changed
            )
        )
        if self._humidity_entity_id:
            self.async_on_remove(
                async_track_state_change_event(
                    self.hass, [self._humidity_entity_id], self._async_humidity_changed
                )
            )
        self.async_on_remove(
            async_track_state_change_event(
                self.hass,
                [self._heater_entity_id, self._cooler_entity_id],
                self._async_switch_changed,
            )
        )
        if PRESET_VENTILATION in self._enabled_presets and (
            opening_ids := [o[CONF_OPENING_ENTITY] for o in self._openings]
        ):
            self.async_on_remove(
                async_track_state_change_event(
                    self.hass, opening_ids, self._async_opening_changed
                )
            )

        if self._night_schedule_enabled:
            self.async_on_remove(
                async_track_time_change(
                    self.hass,
                    self._async_night_start_workday_triggered,
                    hour=self._night_start_workday.hour,
                    minute=self._night_start_workday.minute,
                    second=self._night_start_workday.second,
                )
            )
            self.async_on_remove(
                async_track_time_change(
                    self.hass,
                    self._async_night_start_weekend_triggered,
                    hour=self._night_start_weekend.hour,
                    minute=self._night_start_weekend.minute,
                    second=self._night_start_weekend.second,
                )
            )
            self.async_on_remove(
                async_track_time_change(
                    self.hass,
                    self._async_night_end_workday_triggered,
                    hour=self._night_end_workday.hour,
                    minute=self._night_end_workday.minute,
                    second=self._night_end_workday.second,
                )
            )
            self.async_on_remove(
                async_track_time_change(
                    self.hass,
                    self._async_night_end_weekend_triggered,
                    hour=self._night_end_weekend.hour,
                    minute=self._night_end_weekend.minute,
                    second=self._night_end_weekend.second,
                )
            )

        self._read_initial_sensors()
        await self._async_control_climate()

    @callback
    def _async_night_start_workday_triggered(self, _now: datetime) -> None:
        if self._is_tomorrow_weekend_mode():
            return
        self._trigger_night_start("munkanap előtti este")

    @callback
    def _async_night_start_weekend_triggered(self, _now: datetime) -> None:
        if not self._is_tomorrow_weekend_mode():
            return
        self._trigger_night_start("hétvége előtti este")

    def _trigger_night_start(self, label: str) -> None:
        if self._preset_mode == PRESET_VENTILATION:
            self._preset_before_ventilation = PRESET_NIGHT
            self.async_write_ha_state()
            return
        if self._preset_mode == PRESET_NONE:
            _LOGGER.debug(
                "%s: ütemezett átváltás éjszakai módra (%s)",
                self._attr_name,
                label,
            )
            self.hass.async_create_task(self.async_set_preset_mode(PRESET_NIGHT))

    @callback
    def _async_night_end_workday_triggered(self, _now: datetime) -> None:
        if self._is_weekend_mode():
            return
        self._trigger_morning_restore("munkanap")

    @callback
    def _async_night_end_weekend_triggered(self, _now: datetime) -> None:
        if not self._is_weekend_mode():
            return
        self._trigger_morning_restore("hétvége")

    def _trigger_morning_restore(self, label: str) -> None:
        if (
            self._preset_mode == PRESET_VENTILATION
            and self._preset_before_ventilation == PRESET_NIGHT
        ):
            self._preset_before_ventilation = PRESET_NONE
            self.async_write_ha_state()
            return
        if self._preset_mode == PRESET_NIGHT:
            _LOGGER.debug(
                "%s: ütemezett reggeli visszaállás Normál módra (%s)",
                self._attr_name,
                label,
            )
            self.hass.async_create_task(self.async_set_preset_mode(PRESET_NONE))

    def _read_initial_sensors(self) -> None:
        s = self.hass.states.get(self._sensor_entity_id)
        if s and s.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            try:
                self._cur_temp = float(s.state)
            except ValueError:
                pass
        if self._humidity_entity_id:
            h = self.hass.states.get(self._humidity_entity_id)
            if h and h.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                try:
                    self._cur_humidity = float(h.state)
                except ValueError:
                    pass

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        self._hvac_mode = hvac_mode
        if hvac_mode == HVACMode.OFF:
            await self._async_turn_off(self._heater_entity_id)
            await self._async_turn_off(self._cooler_entity_id)
        else:
            await self._async_control_climate(force=True)
        self.async_write_ha_state()

    async def async_set_temperature(self, **kwargs: Any) -> None:
        if self._hvac_mode == HVACMode.HEAT_COOL:
            if (low := kwargs.get(ATTR_TARGET_TEMP_LOW)) is not None:
                self._target_temp_low = float(low)
            if (high := kwargs.get(ATTR_TARGET_TEMP_HIGH)) is not None:
                self._target_temp_high = float(high)
        elif self._hvac_mode == HVACMode.HEAT:
            if (temp := kwargs.get(ATTR_TEMPERATURE)) is not None:
                self._target_temp_low = float(temp)
        elif self._hvac_mode == HVACMode.COOL:
            if (temp := kwargs.get(ATTR_TEMPERATURE)) is not None:
                self._target_temp_high = float(temp)

        if self._preset_mode == PRESET_NONE:
            self._saved_none_low = self._target_temp_low
            self._saved_none_high = self._target_temp_high

        await self._async_control_climate(force=True)
        self.async_write_ha_state()

    async def async_set_preset_mode(
        self, preset_mode: str, *, _from_opening: bool = False
    ) -> None:
        if preset_mode not in self._attr_preset_modes:
            return

        if not _from_opening and preset_mode != PRESET_VENTILATION:
            self._preset_before_ventilation = None

        if preset_mode == PRESET_NONE:
            self._preset_mode = PRESET_NONE
            self._target_temp_low = self._saved_none_low
            self._target_temp_high = self._saved_none_high
        elif preset_mode in self._preset_temps:
            self._preset_mode = preset_mode
            self._target_temp_low = self._preset_temps[preset_mode]["low"]
            self._target_temp_high = self._preset_temps[preset_mode]["high"]

        await self._async_control_climate(force=True)
        self.async_write_ha_state()

    @callback
    def _async_sensor_changed(self, event) -> None:
        new_state = event.data.get("new_state")
        if new_state is None or new_state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return
        try:
            self._cur_temp = float(new_state.state)
        except ValueError:
            return
        self.hass.async_create_task(self._async_control_climate())
        self.async_write_ha_state()

    @callback
    def _async_humidity_changed(self, event) -> None:
        new_state = event.data.get("new_state")
        if new_state is None or new_state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return
        try:
            self._cur_humidity = float(new_state.state)
        except ValueError:
            return
        self.async_write_ha_state()

    @callback
    def _async_switch_changed(self, event) -> None:
        self.async_write_ha_state()

    @callback
    def _async_opening_changed(self, event) -> None:
        entity_id = event.data.get("entity_id")
        new_state = event.data.get("new_state")
        if not new_state or not entity_id:
            return

        cfg = next((o for o in self._openings if o[CONF_OPENING_ENTITY] == entity_id), None)
        if not cfg:
            return

        open_delay = timedelta(minutes=int(cfg.get(CONF_OPEN_DELAY, 0)))
        close_delay = timedelta(minutes=int(cfg.get(CONF_CLOSE_DELAY, 0)))

        if entity_id in self._open_timers:
            self._open_timers.pop(entity_id)()
        if entity_id in self._close_timers:
            self._close_timers.pop(entity_id)()

        if new_state.state == STATE_ON:
            @callback
            def _on_open_timeout(_now) -> None:
                self._open_timers.pop(entity_id, None)
                self._triggered_openings.add(entity_id)
                if self._preset_mode != PRESET_VENTILATION:
                    self._preset_before_ventilation = self._preset_mode
                    _LOGGER.debug(
                        "%s: %s nyitva maradt, átváltás szellőztetésre (előző preset: %s)",
                        self._attr_name,
                        entity_id,
                        self._preset_before_ventilation,
                    )
                    self.hass.async_create_task(
                        self.async_set_preset_mode(PRESET_VENTILATION, _from_opening=True)
                    )
                else:
                    self.async_write_ha_state()

            if open_delay.total_seconds() > 0:
                self._open_timers[entity_id] = async_call_later(
                    self.hass, open_delay, _on_open_timeout
                )
            else:
                _on_open_timeout(None)
        else:
            @callback
            def _on_close_timeout(_now) -> None:
                self._close_timers.pop(entity_id, None)
                self._triggered_openings.discard(entity_id)
                if not self._triggered_openings and self._preset_mode == PRESET_VENTILATION:
                    restore_preset = self._preset_before_ventilation or PRESET_NONE
                    self._preset_before_ventilation = None
                    _LOGGER.debug(
                        "%s: minden nyílászáró bezárult, visszaállás presetre: %s",
                        self._attr_name,
                        restore_preset,
                    )
                    self.hass.async_create_task(
                        self.async_set_preset_mode(restore_preset, _from_opening=True)
                    )
                else:
                    self.async_write_ha_state()

            if close_delay.total_seconds() > 0:
                self._close_timers[entity_id] = async_call_later(
                    self.hass, close_delay, _on_close_timeout
                )
            else:
                _on_close_timeout(None)

    def _can_switch(self, force: bool) -> bool:
        if force or self._remaining_cycle_lock_seconds() == 0:
            return True
        return False

    async def _async_control_climate(self, force: bool = False) -> None:
        if self._hvac_mode == HVACMode.OFF or self._cur_temp is None:
            return

        heater_on = self.hass.states.is_state(self._heater_entity_id, STATE_ON)
        cooler_on = self.hass.states.is_state(self._cooler_entity_id, STATE_ON)

        if self._hvac_mode in (HVACMode.HEAT, HVACMode.HEAT_COOL):
            too_cold = self._cur_temp <= self._target_temp_low - self._cold_tolerance
            warm_enough = self._cur_temp >= self._target_temp_low + self._hot_tolerance

            if too_cold and not heater_on and self._can_switch(force):
                if cooler_on:
                    await self._async_turn_off(self._cooler_entity_id)
                await self._async_turn_on(self._heater_entity_id)
            elif warm_enough and heater_on and self._can_switch(force):
                await self._async_turn_off(self._heater_entity_id)

        if self._hvac_mode == HVACMode.HEAT and cooler_on:
            await self._async_turn_off(self._cooler_entity_id)

        if self._hvac_mode in (HVACMode.COOL, HVACMode.HEAT_COOL):
            too_hot = self._cur_temp >= self._target_temp_high + self._hot_tolerance
            cool_enough = self._cur_temp <= self._target_temp_high - self._cold_tolerance

            if too_hot and not cooler_on and self._can_switch(force):
                if heater_on:
                    await self._async_turn_off(self._heater_entity_id)
                await self._async_turn_on(self._cooler_entity_id)
            elif cool_enough and cooler_on and self._can_switch(force):
                await self._async_turn_off(self._cooler_entity_id)

        if self._hvac_mode == HVACMode.COOL and heater_on:
            await self._async_turn_off(self._heater_entity_id)

    async def _async_turn_on(self, entity_id: str) -> None:
        if self.hass.states.is_state(entity_id, STATE_ON):
            return
        self._last_switch_time = dt_util.utcnow()
        await self.hass.services.async_call(
            "homeassistant", SERVICE_TURN_ON, {ATTR_ENTITY_ID: entity_id}, context=self._context
        )

    async def _async_turn_off(self, entity_id: str) -> None:
        if self.hass.states.is_state(entity_id, STATE_OFF):
            return
        self._last_switch_time = dt_util.utcnow()
        await self.hass.services.async_call(
            "homeassistant", SERVICE_TURN_OFF, {ATTR_ENTITY_ID: entity_id}, context=self._context
        )