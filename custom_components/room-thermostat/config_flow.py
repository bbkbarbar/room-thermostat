from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.const import CONF_NAME
from homeassistant.core import callback
from homeassistant.helpers import selector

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
    DEFAULT_COLD_TOLERANCE,
    DEFAULT_HIGH_TEMP,
    DEFAULT_HOT_TOLERANCE,
    DEFAULT_LOW_TEMP,
    DEFAULT_MAX_TEMP,
    DEFAULT_MIN_CYCLE_DURATION,
    DEFAULT_MIN_TEMP,
    DEFAULT_NIGHT_END_WEEKEND,
    DEFAULT_NIGHT_END_WORKDAY,
    DEFAULT_NIGHT_START_WEEKEND,
    DEFAULT_NIGHT_START_WORKDAY,
    DOMAIN,
    PRESET_AWAY,
    PRESET_ECO,
    PRESET_NIGHT,
    PRESET_VENTILATION,
)


def _base_schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_NAME, default=defaults.get(CONF_NAME, "Szoba termosztát")): str,
            vol.Required(CONF_SENSOR, default=defaults.get(CONF_SENSOR)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor", device_class="temperature")
            ),
            vol.Optional(
                CONF_HUMIDITY_SENSOR,
                default=defaults.get(CONF_HUMIDITY_SENSOR),
            ): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="sensor", device_class="humidity")
            ),
            vol.Required(CONF_HEATER, default=defaults.get(CONF_HEATER)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain=["switch", "input_boolean"])
            ),
            vol.Required(CONF_COOLER, default=defaults.get(CONF_COOLER)): selector.EntitySelector(
                selector.EntitySelectorConfig(domain=["switch", "input_boolean"])
            ),
            vol.Required(
                CONF_MIN_TEMP, default=defaults.get(CONF_MIN_TEMP, DEFAULT_MIN_TEMP)
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=5, max=30, step=0.5, mode="box")
            ),
            vol.Required(
                CONF_MAX_TEMP, default=defaults.get(CONF_MAX_TEMP, DEFAULT_MAX_TEMP)
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=10, max=35, step=0.5, mode="box")
            ),
            vol.Required(
                CONF_COLD_TOLERANCE,
                default=defaults.get(CONF_COLD_TOLERANCE, DEFAULT_COLD_TOLERANCE),
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=0.0, max=5.0, step=0.1, mode="box")
            ),
            vol.Required(
                CONF_HOT_TOLERANCE,
                default=defaults.get(CONF_HOT_TOLERANCE, DEFAULT_HOT_TOLERANCE),
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=0.0, max=5.0, step=0.1, mode="box")
            ),
            vol.Required(
                CONF_MIN_CYCLE_DURATION,
                default=defaults.get(CONF_MIN_CYCLE_DURATION, DEFAULT_MIN_CYCLE_DURATION),
            ): selector.NumberSelector(
                selector.NumberSelectorConfig(min=0, max=3600, step=10, mode="box")
            ),
            vol.Optional(
                CONF_ENABLED_PRESETS,
                default=defaults.get(CONF_ENABLED_PRESETS, CONFIGURABLE_PRESETS),
            ): selector.SelectSelector(
                selector.SelectSelectorConfig(
                    options=[
                        {"value": PRESET_ECO, "label": "Eco"},
                        {"value": PRESET_AWAY, "label": "Távol / Away"},
                        {"value": PRESET_VENTILATION, "label": "Szellőztetés / Ventilation"},
                        {"value": PRESET_NIGHT, "label": "Éjszaka / Night"},
                    ],
                    multiple=True,
                    mode=selector.SelectSelectorMode.LIST,
                )
            ),
        }
    )


def _presets_schema(defaults: dict[str, Any], enabled_presets: list[str]) -> vol.Schema:
    preset_defaults = defaults.get(CONF_PRESET_TEMPS, {})
    base_defaults = {
        "eco": {"low": 22.5, "high": 26.5},
        "away": {"low": 23.0, "high": 26.5},
        "ventilation": {"low": 21.0, "high": 27.0},
        "night": {"low": 22.8, "high": 26.7},
    }
    fields: dict[Any, Any] = {}
    fields: dict[Any, Any] = {}
    for preset in CONFIGURABLE_PRESETS:
        if preset not in enabled_presets:
            continue
        p = preset_defaults.get(preset, {})
        fields[
            vol.Required(f"{preset}_low", default=p.get("low", DEFAULT_LOW_TEMP))
        ] = selector.NumberSelector(
            selector.NumberSelectorConfig(min=5, max=35, step=0.1, mode="box")
        )
        fields[
            vol.Required(f"{preset}_high", default=p.get("high", DEFAULT_HIGH_TEMP))
        ] = selector.NumberSelector(
            selector.NumberSelectorConfig(min=5, max=35, step=0.1, mode="box")
        )
    return vol.Schema(fields)


def _extract_presets(
    user_input: dict[str, Any],
    enabled_presets: list[str],
    existing_presets: dict[str, dict[str, float]] | None = None,
) -> dict[str, dict[str, float]]:
    result = dict(existing_presets or {})
    for preset in enabled_presets:
        if f"{preset}_low" in user_input and f"{preset}_high" in user_input:
            result[preset] = {
                "low": float(user_input[f"{preset}_low"]),
                "high": float(user_input[f"{preset}_high"]),
            }
    return result


def _schedule_schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Optional(
                CONF_NIGHT_SCHEDULE_ENABLED,
                default=defaults.get(CONF_NIGHT_SCHEDULE_ENABLED, False),
            ): bool,
            vol.Optional(
                CONF_WEEKEND_SENSOR,
                default=defaults.get(CONF_WEEKEND_SENSOR),
            ): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="binary_sensor")
            ),
            vol.Optional(
                CONF_NEXT_DAY_WEEKEND_SENSOR,
                default=defaults.get(CONF_NEXT_DAY_WEEKEND_SENSOR),
            ): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="binary_sensor")
            ),
            vol.Required(
                CONF_NIGHT_START_TIME_WORKDAY,
                default=defaults.get(
                    CONF_NIGHT_START_TIME_WORKDAY, DEFAULT_NIGHT_START_WORKDAY
                ),
            ): selector.TimeSelector(),
            vol.Required(
                CONF_NIGHT_START_TIME_WEEKEND,
                default=defaults.get(
                    CONF_NIGHT_START_TIME_WEEKEND, DEFAULT_NIGHT_START_WEEKEND
                ),
            ): selector.TimeSelector(),
            vol.Required(
                CONF_NIGHT_END_TIME_WORKDAY,
                default=defaults.get(CONF_NIGHT_END_TIME_WORKDAY, DEFAULT_NIGHT_END_WORKDAY),
            ): selector.TimeSelector(),
            vol.Required(
                CONF_NIGHT_END_TIME_WEEKEND,
                default=defaults.get(CONF_NIGHT_END_TIME_WEEKEND, DEFAULT_NIGHT_END_WEEKEND),
            ): selector.TimeSelector(),
        }
    )


def _opening_schema() -> vol.Schema:
    return vol.Schema(
        {
            vol.Optional(CONF_OPENING_ENTITY): selector.EntitySelector(
                selector.EntitySelectorConfig(domain="binary_sensor")
            ),
            vol.Optional(CONF_OPEN_DELAY, default=1): selector.NumberSelector(
                selector.NumberSelectorConfig(min=0, max=120, step=1, mode="box")
            ),
            vol.Optional(CONF_CLOSE_DELAY, default=1): selector.NumberSelector(
                selector.NumberSelectorConfig(min=0, max=120, step=1, mode="box")
            ),
            vol.Optional("add_another", default=False): bool,
        }
    )


class RoomThermostatConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    def __init__(self) -> None:
        self._data: dict[str, Any] = {}
        self._openings: list[dict[str, Any]] = []

    def _enabled_presets(self) -> list[str]:
        return list(self._data.get(CONF_ENABLED_PRESETS, CONFIGURABLE_PRESETS))

    async def async_step_user(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._data.update(user_input)
            if self._enabled_presets():
                return await self.async_step_presets()
            self._data[CONF_PRESET_TEMPS] = {}
            self._data[CONF_NIGHT_SCHEDULE_ENABLED] = False
            self._data[CONF_OPENINGS] = []
            return self.async_create_entry(title=self._data[CONF_NAME], data=self._data)
        return self.async_show_form(step_id="user", data_schema=_base_schema({}))

    async def async_step_presets(self, user_input: dict[str, Any] | None = None):
        enabled = self._enabled_presets()
        if user_input is not None:
            self._data[CONF_PRESET_TEMPS] = _extract_presets(user_input, enabled)
            return await self._async_after_presets()
        return self.async_show_form(
            step_id="presets", data_schema=_presets_schema({}, enabled)
        )

    async def _async_after_presets(self):
        enabled = self._enabled_presets()
        if PRESET_NIGHT in enabled:
            return await self.async_step_schedule()
        self._data[CONF_NIGHT_SCHEDULE_ENABLED] = False
        if PRESET_VENTILATION in enabled:
            return await self.async_step_openings()
        self._data[CONF_OPENINGS] = []
        return self.async_create_entry(title=self._data[CONF_NAME], data=self._data)

    async def async_step_schedule(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._data.update(user_input)
            if PRESET_VENTILATION in self._enabled_presets():
                return await self.async_step_openings()
            self._data[CONF_OPENINGS] = []
            return self.async_create_entry(title=self._data[CONF_NAME], data=self._data)
        return self.async_show_form(step_id="schedule", data_schema=_schedule_schema({}))

    async def async_step_openings(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            if entity := user_input.get(CONF_OPENING_ENTITY):
                self._openings.append(
                    {
                        CONF_OPENING_ENTITY: entity,
                        CONF_OPEN_DELAY: int(user_input.get(CONF_OPEN_DELAY, 0)),
                        CONF_CLOSE_DELAY: int(user_input.get(CONF_CLOSE_DELAY, 0)),
                    }
                )
            if user_input.get("add_another"):
                return self.async_show_form(step_id="openings", data_schema=_opening_schema())
            self._data[CONF_OPENINGS] = self._openings
            return self.async_create_entry(title=self._data[CONF_NAME], data=self._data)

        return self.async_show_form(step_id="openings", data_schema=_opening_schema())

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry):
        return RoomThermostatOptionsFlow(config_entry)


class RoomThermostatOptionsFlow(config_entries.OptionsFlow):
    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry
        self._data: dict[str, Any] = {**config_entry.data, **config_entry.options}
        self._openings: list[dict[str, Any]] = []

    def _enabled_presets(self) -> list[str]:
        return list(self._data.get(CONF_ENABLED_PRESETS, CONFIGURABLE_PRESETS))

    async def async_step_init(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._data.update(user_input)
            if self._enabled_presets():
                return await self.async_step_presets()
            self._data[CONF_NIGHT_SCHEDULE_ENABLED] = False
            return self.async_create_entry(title="", data=self._data)
        return self.async_show_form(step_id="init", data_schema=_base_schema(self._data))

    async def async_step_presets(self, user_input: dict[str, Any] | None = None):
        enabled = self._enabled_presets()
        if user_input is not None:
            self._data[CONF_PRESET_TEMPS] = _extract_presets(
                user_input, enabled, self._data.get(CONF_PRESET_TEMPS)
            )
            return await self._async_after_presets()
        return self.async_show_form(
            step_id="presets", data_schema=_presets_schema(self._data, enabled)
        )

    async def _async_after_presets(self):
        enabled = self._enabled_presets()
        if PRESET_NIGHT in enabled:
            return await self.async_step_schedule()
        self._data[CONF_NIGHT_SCHEDULE_ENABLED] = False
        if PRESET_VENTILATION in enabled:
            return await self.async_step_openings_menu()
        return self.async_create_entry(title="", data=self._data)

    async def async_step_schedule(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            self._data.update(user_input)
            if PRESET_VENTILATION in self._enabled_presets():
                return await self.async_step_openings_menu()
            return self.async_create_entry(title="", data=self._data)
        return self.async_show_form(step_id="schedule", data_schema=_schedule_schema(self._data))

    async def async_step_openings_menu(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            if user_input.get("reset_openings"):
                self._openings = []
                return await self.async_step_openings()
            return self.async_create_entry(title="", data=self._data)

        existing = self._data.get(CONF_OPENINGS, [])
        desc = ", ".join(
            f"{o[CONF_OPENING_ENTITY]} (+{o[CONF_OPEN_DELAY]}p / -{o[CONF_CLOSE_DELAY]}p)"
            for o in existing
        ) or "Nincs beállítva"
        return self.async_show_form(
            step_id="openings_menu",
            data_schema=vol.Schema({vol.Optional("reset_openings", default=False): bool}),
            description_placeholders={"current_openings": desc},
        )

    async def async_step_openings(self, user_input: dict[str, Any] | None = None):
        if user_input is not None:
            if entity := user_input.get(CONF_OPENING_ENTITY):
                self._openings.append(
                    {
                        CONF_OPENING_ENTITY: entity,
                        CONF_OPEN_DELAY: int(user_input.get(CONF_OPEN_DELAY, 0)),
                        CONF_CLOSE_DELAY: int(user_input.get(CONF_CLOSE_DELAY, 0)),
                    }
                )
            if user_input.get("add_another"):
                return self.async_show_form(step_id="openings", data_schema=_opening_schema())
            self._data[CONF_OPENINGS] = self._openings
            return self.async_create_entry(title="", data=self._data)

        return self.async_show_form(step_id="openings", data_schema=_opening_schema())