from __future__ import annotations

from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant

from .const import DOMAIN

PLATFORMS: list[Platform] = [
    Platform.CLIMATE,
    Platform.SWITCH,
    Platform.BUTTON,
]

CARD_URL = "/room_thermostat/room-thermostat-card.js"
CARD_FILE = Path(__file__).parent / "www" / "room-thermostat-card.js"


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Regisztrálja az egyedi Lovelace kártyát."""
    if CARD_FILE.exists():
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    url_path=CARD_URL,
                    path=str(CARD_FILE),
                    cache_headers=False,
                )
            ]
        )
        add_extra_js_url(hass, CARD_URL)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Beállít egy Room Thermostat config entry-t."""
    hass.data.setdefault(DOMAIN, {})
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Újratölti az entitást, ha az Options Flow-ban módosítják."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Eltávolítja a config entry-t."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)