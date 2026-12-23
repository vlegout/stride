# Devices and import problems

Stride reads FIT activities for running, cycling and swimming. These Garmin devices have been tested.

| Device | Models |
| --- | --- |
| Forerunner | 10, 110, 235, 745, 965 |
| Edge | 530, 840 |

Another device may work if it exports the [FIT fields Stride reads](./fit.md). The device name can appear as **Unknown** even when the workout imports correctly.

## An upload failed

- **Unsupported file** — Export the original FIT activity. Check that the filename ends in lowercase `.fit`. Renaming a GPX or TCX file won't convert it.
- **ZIP error** — Extract the archive and [upload one FIT file](./intro.md) at a time. A ZIP with multiple FIT files won't import.
- **Activity already exists** — Check your log for an earlier import. Stride checks the FIT filename for your account. If two different workouts share a filename, give the new file a unique name before uploading.

## A workout is missing data

A watch can record laps, distance and heart rate without GPS. For an indoor session, check the charts and laps even if the map is empty. On an outdoor route, a break in the line can indicate a gap in GPS reception.

For missing heart rate, power or cadence, check whether the device recorded that sensor during the session. A summary value alone doesn't provide enough data to draw a chart.

## Report a problem

[Open an issue](https://github.com/vlegout/stride/issues/new) with the device model, sport, export method, file type and exact error message. Include what you expected and whether another activity from the same device works.

FIT files can reveal your home address, route and workout times. Remove personal details from screenshots and avoid attaching private recordings to public issues.
