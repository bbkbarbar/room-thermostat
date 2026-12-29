from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.const import CONF_NAME
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers import selector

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
    DOMAIN,
    PRESET_AWAY,
    PRESET_BOOST,
    PRESET_ECO,
    PRESET_NIGHT,
    PRESET_VENTILATION,
)

PRESET_LABELS = {
    PRESET_ECO: "Eco",
    PRESET_AWAY: "Távol",
    PRESET_VENTILATION: "Szellőztetés",
    PRESET_NIGHT: "Éjszaka",
    PRESET_BOOST: "Felfűt",
}

HVAC_MODE_LABELS = {
    "heat": "Fűtés (heat)",
    "cool": "Hűtés (cool)",
    "heat_cool": "Auto (heat_cool)",
}


def _optional_entity_selector(domains: list[str]) -> selector.EntitySelector:
    return selector.EntitySelector(
        selector.EntitySelectorConfig(domain=domains)
    )


def _clean_optional_keys(
    user_input: dict[str, Any], keys: list[str]
) -> dict[str, Any]:
    """Az üresen hagyott opcionális mezőket explicit None értékkel tárolja."""
    cleaned = dict(user_input)
    for key in keys:
        if not cleaned.get(key):
            cleaned[key] = None
    return cleaned


def _build_base_schema(defaults: dict[str, Any]) -> vol.Schema:
    fields: dict[Any, Any] = {
        vol.Required(CONF_NAME, default=defaults.get(CONF_NAME, "")): str,
        vol.Required(
            CONF_TARGET_SENSOR,
            default=defaults.get(CONF_TARGET_SENSOR),
        ): _optional_entity_selector(["sensor"]),
        vol.Optional(
            CONF_HUMIDITY_SENSOR,
            description={"suggested_value": defaults.get(CONF_HUMIDITY_SENSOR)},
        ): _optional_entity_selector(["sensor"]),
        vol.Optional(
            CONF_ABSOLUTE_HUMIDITY_SENSOR,
            description={"suggested_value": defaults.get(CONF_ABSOLUTE_HUMIDITY_SENSOR)},
        ): _optional_entity_selector(["sensor"]),
        vol.Optional(
            CONF_HEATER,
            description={"suggested_value": defaults.get(CONF_HEATER)},
        ): _optional_entity_selector(["switch", "input_boolean"]),
        vol.Optional(
            CONF_COOLER,
            description={"suggested_value": defaults.get(CONF_COOLER)},
        ): _optional_entity_selector(["switch", "input_boolean"]),
        vol.Required(
            CONF_MIN_TEMP,
            default=defaults.get(CONF_MIN_TEMP, DEFAULT_MIN_TEMP),
        ): vol.Coerce(float),
        vol.Required(
            CONF_MAX_TEMP,
            default=defaults.get(CONF_MAX_TEMP, DEFAULT_MAX_TEMP),
        ): vol.Coerce(float),
        vol.Required(
            CONF_COLD_TOLERANCE,
            default=defaults.get(CONF_COLD_TOLERANCE, DEFAULT_COLD_TOLERANCE),
        ): selector.NumberSelector(
            selector.NumberSelectorConfig(
                min=0.0,
                max=5.0,
                step=0.1,
                unit_of_measurement="°C",
                mode=selector.NumberSelectorMode.BOX,
            )
        ),
        vol.Required(
            CONF_HOT_TOLERANCE,
            default=defaults.get(CONF_HOT_TOLERANCE, DEFAULT_HOT_TOLERANCE),
        ): selector.NumberSelector(
            selector.NumberSelectorConfig(
                min=0.0,
                max=5.0,
                step=0.1,
                unit_of_measurement="°C",
                mode=selector.NumberSelectorMode.BOX,
            )
        ),
        vol.Required(
            CONF_MIN_CYCLE_DURATION,
            default=defaults.get(
                CONF_MIN_CYCLE_DURATION, DEFAULT_MIN_CYCLE_DURATION
            ),
        ): vol.Coerce(int),
        vol.Required(
            CONF_ENABLED_HVAC_MODES,
            default=defaults.get(
                CONF_ENABLED_HVAC_MODES, list(ALL_OPTIONAL_HVAC_MODES)
            ),
        ): selector.SelectSelector(
            selector.SelectSelectorConfig(
                options=[
                    {"value": m, "label": HVAC_MODE_LABELS[m]}
                    for m in ALL_OPTIONAL_HVAC_MODES
                ],
                multiple=True,
                mode=selector.SelectSelectorMode.LIST,
            )
        ),
        vol.Optional(
            CONF_ENABLED_PRESETS,
            default=defaults.get(CONF_ENABLED_PRESETS, list(ALL_OPTIONAL_PRESETS)),
        ): selector.SelectSelector(
            selector.SelectSelectorConfig(
                options=[
                    {"value": p, "label": PRESET_LABELS[p]}
                    for p in ALL_OPTIONAL_PRESETS
                ],
                multiple=True,
                mode=selector.SelectSelectorMode.LIST,
            )
        ),
    }

    return vol.Schema(fields)


def _build_presets_schema(
    defaults: dict[str, Any], enabled: list[str], hvac_modes: list[str]
) -> vol.Schema:
    fields: dict[Any, Any] = {}
    need_heat = "heat" in hvac_modes or "heat_cool" in hvac_modes
    need_cool = "cool" in hvac_modes or "heat_cool" in hvac_modes

    num_sel = selector.NumberSelector(
        selector.NumberSelectorConfig(
            min=5.0,
            max=35.0,
            step=0.1,
            unit_of_measurement="°C",
            mode=selector.NumberSelectorMode.BOX,
        )
    )

    if PRESET_ECO in enabled:
        if need_heat:
            fields[
                vol.Required(
                    CONF_ECO_HEAT_TEMP,
                    default=defaults.get(CONF_ECO_HEAT_TEMP, DEFAULT_ECO_HEAT_TEMP),
                )
            ] = num_sel
        if need_cool:
            fields[
                vol.Required(
                    CONF_ECO_COOL_TEMP,
                    default=defaults.get(CONF_ECO_COOL_TEMP, DEFAULT_ECO_COOL_TEMP),
                )
            ] = num_sel

    if PRESET_AWAY in enabled:
        if need_heat:
            fields[
                vol.Required(
                    CONF_AWAY_HEAT_TEMP,
                    default=defaults.get(CONF_AWAY_HEAT_TEMP, DEFAULT_AWAY_HEAT_TEMP),
                )
            ] = num_sel
        if need_cool:
            fields[
                vol.Required(
                    CONF_AWAY_COOL_TEMP,
                    default=defaults.get(CONF_AWAY_COOL_TEMP, DEFAULT_AWAY_COOL_TEMP),
                )
            ] = num_sel

    if PRESET_VENTILATION in enabled:
        if need_heat:
            fields[
                vol.Required(
                    CONF_VENTILATION_HEAT_TEMP,
                    default=defaults.get(
                        CONF_VENTILATION_HEAT_TEMP, DEFAULT_VENTILATION_HEAT_TEMP
                    ),
                )
            ] = num_sel
        if need_cool:
            fields[
                vol.Required(
                    CONF_VENTILATION_COOL_TEMP,
                    default=defaults.get(
                        CONF_VENTILATION_COOL_TEMP, DEFAULT_VENTILATION_COOL_TEMP
                    ),
                )
            ] = num_sel

    if PRESET_NIGHT in enabled:
        if need_heat:
            fields[
                vol.Required(
                    CONF_NIGHT_HEAT_TEMP,
                    default=defaults.get(CONF_NIGHT_HEAT_TEMP, DEFAULT_NIGHT_HEAT_TEMP),
                )
            ] = num_sel
        if need_cool:
            fields[
                vol.Required(
                    CONF_NIGHT_COOL_TEMP,
                    default=defaults.get(CONF_NIGHT_COOL_TEMP, DEFAULT_NIGHT_COOL_TEMP),
                )
            ] = num_sel

    if PRESET_BOOST in enabled:
        if need_heat:
            fields[
                vol.Required(
                    CONF_BOOST_HEAT_TEMP,
                    default=defaults.get(CONF_BOOST_HEAT_TEMP, DEFAULT_BOOST_HEAT_TEMP),
                )
            ] = num_sel
        if need_cool:
            fields[
                vol.Required(
                    CONF_BOOST_COOL_TEMP,
                    default=defaults.get(CONF_BOOST_COOL_TEMP, DEFAULT_BOOST_COOL_TEMP),
                )
            ] = num_sel

    return vol.Schema(fields)


def _build_schedule_schema(defaults: dict[str, Any]) -> vol.Schema:
    time_sel = selector.TimeSelector()
    fields: dict[Any, Any] = {
        vol.Required(
            CONF_NIGHT_SCHEDULE_ENABLED,
            default=defaults.get(CONF_NIGHT_SCHEDULE_ENABLED, False),
        ): bool,
        vol.Optional(
            CONF_WEEKEND_SENSOR,
            description={"suggested_value": defaults.get(CONF_WEEKEND_SENSOR)},
        ): _optional_entity_selector(["binary_sensor"]),
        vol.Optional(
            CONF_NEXT_DAY_WEEKEND_SENSOR,
            description={
                "suggested_value": defaults.get(CONF_NEXT_DAY_WEEKEND_SENSOR)
            },
        ): _optional_entity_selector(["binary_sensor"]),
        vol.Required(
            CONF_NIGHT_START_TIME_WORKDAY,
            default=defaults.get(
                CONF_NIGHT_START_TIME_WORKDAY,
                DEFAULT_NIGHT_START_TIME_WORKDAY,
            ),
        ): time_sel,
        vol.Required(
            CONF_NIGHT_START_TIME_WEEKEND,
            default=defaults.get(
                CONF_NIGHT_START_TIME_WEEKEND,
                DEFAULT_NIGHT_START_TIME_WEEKEND,
            ),
        ): time_sel,
        vol.Required(
            CONF_NIGHT_END_TIME_WORKDAY,
            default=defaults.get(
                CONF_NIGHT_END_TIME_WORKDAY,
                DEFAULT_NIGHT_END_TIME_WORKDAY,
            ),
        ): time_sel,
        vol.Required(
            CONF_NIGHT_END_TIME_WEEKEND,
            default=defaults.get(
                CONF_NIGHT_END_TIME_WEEKEND,
                DEFAULT_NIGHT_END_TIME_WEEKEND,
            ),
        ): time_sel,
    }

    return vol.Schema(fields)


def _build_openings_schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Optional(
                CONF_OPENINGS,
                default=defaults.get(CONF_OPENINGS, []),
            ): selector.ObjectSelector(
                selector.ObjectSelectorConfig(
                    multiple=True,
                    fields={
                        CONF_OPENING_ENTITY: {
                            "selector": {
                                "entity": {"domain": "binary_sensor"}
                            }
                        },
                        CONF_OPENING_OPEN_DELAY: {
                            "selector": {
                                "number": {
                                    "min": 0,
                                    "max": 60,
                                    "step": 1,
                                    "unit_of_measurement": "perc",
                                }
                            }
                        },
                        CONF_OPENING_CLOSE_DELAY: {
                            "selector": {
                                "number": {
                                    "min": 0,
                                    "max": 60,
                                    "step": 1,
                                    "unit_of_measurement": "perc",
                                }
                            }
                        },
                    },
                )
            )
        }
    )


class RoomThermostatConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Config Flow a Room Thermostat integrációhoz."""

    VERSION = 1

    def __init__(self) -> None:
        self._data: dict[str, Any] = {}

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> RoomThermostatOptionsFlow:
        return RoomThermostatOptionsFlow(config_entry)

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            if not user_input.get(CONF_ENABLED_HVAC_MODES):
                errors[CONF_ENABLED_HVAC_MODES] = "min_one_hvac_mode"
            else:
                cleaned = _clean_optional_keys(
                    user_input,
                    [
                        CONF_HUMIDITY_SENSOR,
                        CONF_ABSOLUTE_HUMIDITY_SENSOR,
                        CONF_HEATER,
                        CONF_COOLER,
                    ],
                )
                self._data.update(cleaned)
                enabled = self._data.get(CONF_ENABLED_PRESETS, [])
                if enabled:
                    return await self.async_step_presets()
                return self.async_create_entry(
                    title=self._data[CONF_NAME], data=self._data
                )

        return self.async_show_form(
            step_id="user",
            data_schema=_build_base_schema(self._data),
            errors=errors,
        )

    async def async_step_presets(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        enabled = self._data.get(CONF_ENABLED_PRESETS, [])
        hvac_modes = self._data.get(
            CONF_ENABLED_HVAC_MODES, list(ALL_OPTIONAL_HVAC_MODES)
        )
        if user_input is not None:
            self._data.update(user_input)
            if PRESET_NIGHT in enabled:
                return await self.async_step_schedule()
            if PRESET_VENTILATION in enabled:
                return await self.async_step_openings()
            return self.async_create_entry(
                title=self._data[CONF_NAME], data=self._data
            )

        return self.async_show_form(
            step_id="presets",
            data_schema=_build_presets_schema(self._data, enabled, hvac_modes),
        )

    async def async_step_schedule(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        enabled = self._data.get(CONF_ENABLED_PRESETS, [])
        if user_input is not None:
            cleaned = _clean_optional_keys(
                user_input,
                [CONF_WEEKEND_SENSOR, CONF_NEXT_DAY_WEEKEND_SENSOR],
            )
            self._data.update(cleaned)
            if PRESET_VENTILATION in enabled:
                return await self.async_step_openings()
            return self.async_create_entry(
                title=self._data[CONF_NAME], data=self._data
            )

        return self.async_show_form(
            step_id="schedule",
            data_schema=_build_schedule_schema(self._data),
        )

    async def async_step_openings(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        if user_input is not None:
            self._data.update(user_input)
            return self.async_create_entry(
                title=self._data[CONF_NAME], data=self._data
            )

        return self.async_show_form(
            step_id="openings",
            data_schema=_build_openings_schema(self._data),
        )


class RoomThermostatOptionsFlow(config_entries.OptionsFlow):
    """Options Flow a Room Thermostat integrációhoz."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._config_entry = config_entry
        self._data: dict[str, Any] = {
            **config_entry.data,
            **config_entry.options,
        }

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            if not user_input.get(CONF_ENABLED_HVAC_MODES):
                errors[CONF_ENABLED_HVAC_MODES] = "min_one_hvac_mode"
            else:
                cleaned = _clean_optional_keys(
                    user_input,
                    [
                        CONF_HUMIDITY_SENSOR,
                        CONF_ABSOLUTE_HUMIDITY_SENSOR,
                        CONF_HEATER,
                        CONF_COOLER,
                    ],
                )
                self._data.update(cleaned)
                enabled = self._data.get(CONF_ENABLED_PRESETS, [])
                if enabled:
                    return await self.async_step_presets()
                return self.async_create_entry(title="", data=self._data)

        return self.async_show_form(
            step_id="init",
            data_schema=_build_base_schema(self._data),
            errors=errors,
        )

    async def async_step_presets(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        enabled = self._data.get(CONF_ENABLED_PRESETS, [])
        hvac_modes = self._data.get(
            CONF_ENABLED_HVAC_MODES, list(ALL_OPTIONAL_HVAC_MODES)
        )
        if user_input is not None:
            self._data.update(user_input)
            if PRESET_NIGHT in enabled:
                return await self.async_step_schedule()
            if PRESET_VENTILATION in enabled:
                return await self.async_step_openings()
            return self.async_create_entry(title="", data=self._data)

        return self.async_show_form(
            step_id="presets",
            data_schema=_build_presets_schema(self._data, enabled, hvac_modes),
        )

    async def async_step_schedule(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        enabled = self._data.get(CONF_ENABLED_PRESETS, [])
        if user_input is not None:
            cleaned = _clean_optional_keys(
                user_input,
                [CONF_WEEKEND_SENSOR, CONF_NEXT_DAY_WEEKEND_SENSOR],
            )
            self._data.update(cleaned)
            if PRESET_VENTILATION in enabled:
                return await self.async_step_openings()
            return self.async_create_entry(title="", data=self._data)

        return self.async_show_form(
            step_id="schedule",
            data_schema=_build_schedule_schema(self._data),
        )

    async def async_step_openings(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        if user_input is not None:
            self._data.update(user_input)
            return self.async_create_entry(title="", data=self._data)

        return self.async_show_form(
            step_id="openings",
            data_schema=_build_openings_schema(self._data),
        )