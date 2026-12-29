from __future__ import annotations

DOMAIN = "room_thermostat"

# Alapbeállítások
CONF_TARGET_SENSOR = "target_sensor"
CONF_HUMIDITY_SENSOR = "humidity_sensor"
CONF_ABSOLUTE_HUMIDITY_SENSOR = "absolute_humidity_sensor"
CONF_HEATER = "heater"
CONF_COOLER = "cooler"
CONF_MIN_TEMP = "min_temp"
CONF_MAX_TEMP = "max_temp"
CONF_COLD_TOLERANCE = "cold_tolerance"
CONF_HOT_TOLERANCE = "hot_tolerance"
CONF_MIN_CYCLE_DURATION = "min_cycle_duration"
CONF_ENABLED_PRESETS = "enabled_presets"
CONF_ENABLED_HVAC_MODES = "enabled_hvac_modes"
ALL_OPTIONAL_HVAC_MODES = ["heat", "cool", "heat_cool"]

# Preset nevek
PRESET_NONE = "none"
PRESET_ECO = "eco"
PRESET_AWAY = "away"
PRESET_VENTILATION = "ventilation"
PRESET_NIGHT = "night"
PRESET_BOOST = "boost"

ALL_OPTIONAL_PRESETS = [
    PRESET_ECO,
    PRESET_AWAY,
    PRESET_VENTILATION,
    PRESET_NIGHT,
    PRESET_BOOST,
]

# Preset hőmérsékletek
CONF_ECO_HEAT_TEMP = "eco_heat_temp"
CONF_ECO_COOL_TEMP = "eco_cool_temp"
CONF_AWAY_HEAT_TEMP = "away_heat_temp"
CONF_AWAY_COOL_TEMP = "away_cool_temp"
CONF_VENTILATION_HEAT_TEMP = "ventilation_heat_temp"
CONF_VENTILATION_COOL_TEMP = "ventilation_cool_temp"
CONF_NIGHT_HEAT_TEMP = "night_heat_temp"
CONF_NIGHT_COOL_TEMP = "night_cool_temp"
CONF_BOOST_HEAT_TEMP = "boost_heat_temp"
CONF_BOOST_COOL_TEMP = "boost_cool_temp"

# Éjszakai ütemezés
CONF_NIGHT_SCHEDULE_ENABLED = "night_schedule_enabled"
CONF_WEEKEND_SENSOR = "weekend_sensor"
CONF_NEXT_DAY_WEEKEND_SENSOR = "next_day_weekend_sensor"
CONF_NIGHT_START_TIME_WORKDAY = "night_start_time_workday"
CONF_NIGHT_START_TIME_WEEKEND = "night_start_time_weekend"
CONF_NIGHT_END_TIME_WORKDAY = "night_end_time_workday"
CONF_NIGHT_END_TIME_WEEKEND = "night_end_time_weekend"

# Nyílászárók
CONF_OPENINGS = "openings"
CONF_OPENING_ENTITY = "entity"
CONF_OPENING_OPEN_DELAY = "open_delay_minutes"
CONF_OPENING_CLOSE_DELAY = "close_delay_minutes"

# Alapértelmezett értékek
DEFAULT_MIN_TEMP = 19.0
DEFAULT_MAX_TEMP = 29.0
DEFAULT_COLD_TOLERANCE = 0.1
DEFAULT_HOT_TOLERANCE = 0.4
DEFAULT_MIN_CYCLE_DURATION = 120

DEFAULT_ECO_HEAT_TEMP = 22.5
DEFAULT_ECO_COOL_TEMP = 26.6
DEFAULT_AWAY_HEAT_TEMP = 23.1
DEFAULT_AWAY_COOL_TEMP = 26.5
DEFAULT_VENTILATION_HEAT_TEMP = 22
DEFAULT_VENTILATION_COOL_TEMP = 26.6
DEFAULT_NIGHT_HEAT_TEMP = 22.8
DEFAULT_NIGHT_COOL_TEMP = 26.7
DEFAULT_BOOST_HEAT_TEMP = 24.0
DEFAULT_BOOST_COOL_TEMP = 24.0

DEFAULT_NIGHT_START_TIME_WORKDAY = "22:00:00"
DEFAULT_NIGHT_START_TIME_WEEKEND = "23:00:00"
DEFAULT_NIGHT_END_TIME_WORKDAY = "06:30:00"
DEFAULT_NIGHT_END_TIME_WEEKEND = "08:00:00"