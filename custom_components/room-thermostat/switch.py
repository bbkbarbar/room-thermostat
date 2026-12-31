from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_NAME
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from .const import (
    ALL_OPTIONAL_PRESETS,
    CONF_ENABLED_PRESETS,
    PRESET_NIGHT,
)


def _get_cfg(data: dict[str, Any], options: dict[str, Any], key: str, default: Any = None) -> Any:
    if key in options:
        return options[key]
    return data.get(key, default)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Létrehozza az éjszakai ütemezés felülbíráló kapcsolóit, ha a night preset aktív."""
    data = entry.data
    options = entry.options

    enabled_opt = _get_cfg(data, options, CONF_ENABLED_PRESETS, list(ALL_OPTIONAL_PRESETS))
    if PRESET_NIGHT not in (enabled_opt or []):
        return

    base_name = _get_cfg(data, options, CONF_NAME, "Room Thermostat")

    runtime = hass.data.setdefault("room_thermostat_switches", {}).setdefault(
        entry.entry_id, {}
    )

    start_switch = NightScheduleSwitch(
        entry=entry,
        base_name=base_name,
        role="start",
        name_suffix="Auto Night Start",
        unique_suffix="auto_night_start",
        runtime=runtime,
    )
    end_switch = NightScheduleSwitch(
        entry=entry,
        base_name=base_name,
        role="end",
        name_suffix="Auto Night End",
        unique_suffix="auto_night_end",
        runtime=runtime,
    )

    async_add_entities([start_switch, end_switch])


class NightScheduleSwitch(SwitchEntity, RestoreEntity):
    """Kapcsoló az automatikus éjszakai belépés / kilépés engedélyezéséhez."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(
        self,
        entry: ConfigEntry,
        base_name: str,
        role: str,
        name_suffix: str,
        unique_suffix: str,
        runtime: dict[str, Any],
    ) -> None:
        self._entry = entry
        self._role = role
        self._runtime = runtime
        self._attr_unique_id = f"{entry.entry_id}_{unique_suffix}"
        self._attr_translation_key = unique_suffix
        self._attr_name = name_suffix
        self._attr_device_info = DeviceInfo(
            identifiers={(entry.domain, entry.entry_id)},
            name=base_name,
        )
        self._is_on: bool = True

    @property
    def is_on(self) -> bool:
        return self._is_on

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        last_state = await self.async_get_last_state()
        if last_state is not None and last_state.state in ("on", "off"):
            self._is_on = last_state.state == "on"
        else:
            self._is_on = True

        self._runtime[self._role] = self
        self.async_write_ha_state()

    async def async_will_remove_from_hass(self) -> None:
        self._runtime.pop(self._role, None)

    async def async_turn_on(self, **kwargs: Any) -> None:
        self._is_on = True
        self.async_write_ha_state()

    async def async_turn_off(self, **kwargs: Any) -> None:
        self._is_on = False
        self.async_write_ha_state()

    @callback
    def is_enabled(self) -> bool:
        return self._is_on