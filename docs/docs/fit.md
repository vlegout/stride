---
sidebar_label: FIT reference
---

# How Stride reads FIT files

The Rust parser decodes FIT messages. The API converts units and validates sensor readings before saving the activity. The field numbers below belong to their respective message types. For device compatibility and upload errors, see [Devices](./devices.md).

Stride reads the first available product identifier from **Device Info** field 4. A product it doesn't recognize is labeled **Unknown**.

## Session

The session provides the workout summary. Time and distance conversions to whole seconds and metres use integer division.

| Field number and name | Interpretation |
| --- | --- |
| 2 · `start_time`<br/>253 · `timestamp` | Start and end timestamps |
| 5 · `sport` | Running, cycling or swimming |
| 7 · `total_elapsed_time`<br/>8 · `total_timer_time` | Milliseconds ÷ 1,000. Elapsed time includes pauses |
| 9 · `total_distance` | Centimetres ÷ 100 |
| 11 · `total_calories` | Calories |
| 16 · `avg_heart_rate`<br/>17 · `max_heart_rate` | Beats per minute |
| 18 · `avg_cadence`<br/>19 · `max_cadence` | Device cadence |
| 20 · `avg_power`<br/>21 · `max_power` | Watts |
| 22 · `total_ascent` | Metres climbed |
| 24 · `total_training_effect` | Raw value ÷ 10 |
| 33 · `num_lengths`<br/>44 · `pool_length` | Length count and pool length in whole metres (raw ÷ 100) |
| 34 · `np_power` | Normalized power in watts |
| 35 · `training_stress_score` | Raw value ÷ 10 |
| 36 · `intensity_factor` | Raw value ÷ 1,000 |
| 57 · `avg_temperature`<br/>58 · `max_temperature`<br/>150 · `min_temperature` | Degrees Celsius |
| 124 · `avg_speed` | Raw value × 3.6 ÷ 1,000 in km/h |

For example, raw values of 815 for training stress and 875 for intensity factor become 81.5 and 0.875. The placeholder 65535 means either field is missing. For runs, Stride may [estimate missing TSS](./fitness.md#what-is-tss).

If average speed is zero or missing, Stride uses distance in metres divided by timer seconds, multiplied by 3.6, when both inputs are positive. Average speed is rounded to two decimal places.

## Lap

Stride numbers recorded laps from zero in file order. The [kilometre splits](./analysis.md#compare-laps-and-splits) shown in the app are calculated separately.

| Field number and name | Interpretation |
| --- | --- |
| 2 · `start_time` | Lap start timestamp |
| 7 · `total_elapsed_time`<br/>8 · `total_timer_time` | Whole seconds, raw ÷ 1,000 |
| 9 · `total_distance` | Whole metres, raw ÷ 100 |
| 15 · `avg_heart_rate`<br/>16 · `max_heart_rate` | Beats per minute |

## Record

Each record describes a sample. A sample can have valid sensor readings without a location.

| Field number and name | Interpretation |
| --- | --- |
| 0 · `lat`<br/>1 · `lon` | Latitude and longitude in degrees |
| 3 · `heart_rate` | Beats per minute |
| 4 · `cadence` | Device cadence |
| 5 · `distance` | Cumulative whole metres, raw ÷ 100 |
| 7 · `power` | Watts |
| 13 · `temperature` | Degrees Celsius |
| 73 · `speed` | Raw value × 3.6 ÷ 1,000 in km/h |
| 78 · `altitude` | Raw value ÷ 5 − 500 in metres |
| 253 · `timestamp` | Sample timestamp |

### Missing readings

- Coordinates must occur together. Latitude must be between −90° and 90° inclusive. Longitude must be at least −180° and below 180°. Stride clears both coordinates if either fails or both are zero.
- Heart rate values of 0 and 255 become missing readings.
- Altitudes at or below −500 m or at or above 10,000 m become missing readings. Sea level and valid negative elevations are preserved.
- Power of 65535 and temperature of 127 are placeholders. Zero watts and 0 °C are valid.

### Chart resolution

Starting with the tenth sample, Stride averages speed over the latest ten samples. The window counts samples, so its duration depends on the device's recording interval.

During import, Stride uses the full set of points for performance and zone calculations. It repeatedly keeps every other point until at most 500 remain for the stored trace. A brief peak can disappear from the chart while still contributing to a best effort.
