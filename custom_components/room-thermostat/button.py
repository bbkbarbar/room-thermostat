from __future__ import annotations

from typing import Any

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_NAME
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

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
    """Létrehozza a Night preset gomb entitást, ha a night preset aktív."""
    data = entry.data
    options = entry.options

    enabled_opt = _get_cfg(data, options, CONF_ENABLED_PRESETS, list(ALL_OPTIONAL_PRESETS))
    if PRESET_NIGHT not in (enabled_opt or []):
        return

    base_name = _get_cfg(data, options, CONF_NAME, "Room Thermostat")
    runtime = hass.data.setdefault("room_thermostat_entities", {}).setdefault(
        entry.entry_id, {}
    )

    button = NightPresetButton(
        entry=entry,
        base_name=base_name,
        runtime=runtime,
    )
    async_add_entities([button])


class NightPresetButton(ButtonEntity):
    """Gomb, amely night módra vált, vagy szellőztetés alatt night-ra állítja a visszatérési presetet."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(
        self,
        entry: ConfigEntry,
        base_name: str,
        runtime: dict[str, Any],
    ) -> None:
        self._entry = entry
        self._runtime = runtime
        self._attr_unique_id = f"{entry.entry_id}_set_night_preset"
        self._attr_translation_key = "set_night_preset"
        self._attr_name = "Set Night Preset"
        self._attr_device_info = DeviceInfo(
            identifiers={(entry.domain, entry.entry_id)},
            name=base_name,
        )

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self._runtime["night_button"] = self

    async def async_will_remove_from_hass(self) -> None:
        self._runtime.pop("night_button", None)

    async def async_press(self) -> None:
        climate_entity = self._runtime.get("climate")
        if climate_entity is None:
            return
        await climate_entity.async_request_night_preset_from_button()
