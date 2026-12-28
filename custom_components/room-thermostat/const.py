from __future__ import annotations

DOMAIN = "room_thermostat"

# Alapbeállítások
CONF_TARGET_SENSOR = "target_sensor"
CONF_HUMIDITY_SENSOR = "humidity_sensor"
CONF_HEATER = "heater"
CONF_COOLER = "cooler"
CONF_MIN_TEMP = "min_temp"
CONF_MAX_TEMP = "max_temp"
CONF_COLD_TOLERANCE = "cold_tolerance"
CONF_HOT_TOLERANCE = "hot_tolerance"
CONF_MIN_CYCLE_DURATION = "min_cycle_duration"
CONF_ENABLED_PRESETS = "enabled_presets"

# Preset nevek
PRESET_NONE = "none"
PRESET_ECO = "eco"
PRESET_AWAY = "away"
PRESET_VENTILATION = "ventilation"
PRESET_NIGHT = "night"

ALL_OPTIONAL_PRESETS = [
    PRESET_ECO,
    PRESET_AWAY,
    PRESET_VENTILATION,
    PRESET_NIGHT,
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
DEFAULT_MIN_TEMP = 15.0
DEFAULT_MAX_TEMP = 30.0
DEFAULT_COLD_TOLERANCE = 0.2
DEFAULT_HOT_TOLERANCE = 0.2
DEFAULT_MIN_CYCLE_DURATION = 180

DEFAULT_ECO_HEAT_TEMP = 20.0
DEFAULT_ECO_COOL_TEMP = 26.0
DEFAULT_AWAY_HEAT_TEMP = 18.0
DEFAULT_AWAY_COOL_TEMP = 28.0
DEFAULT_VENTILATION_HEAT_TEMP = 16.0
DEFAULT_VENTILATION_COOL_TEMP = 30.0
DEFAULT_NIGHT_HEAT_TEMP = 20.5
DEFAULT_NIGHT_COOL_TEMP = 25.0

DEFAULT_NIGHT_START_TIME_WORKDAY = "22:00:00"
DEFAULT_NIGHT_START_TIME_WEEKEND = "23:00:00"
DEFAULT_NIGHT_END_TIME_WORKDAY = "06:30:00"
DEFAULT_NIGHT_END_TIME_WEEKEND = "08:00:00"