# FloodWatch Dashboard

A live monitoring dashboard for **FloodWatch**, an ESP32-based flood early-warning prototype for flood-prone areas in Sibu, Sarawak.

**Live demo:** [add your GitHub Pages link here]

<!-- Add a screenshot of the dashboard here -->

## What it does

- Shows the current flood status: **Normal**, **Warning** or **Danger**
- Displays the live water level, rain detection and float switch state
- Plots a water-level trend chart with recent activity
- Provides historical data for 1, 6 or 24 hours, with CSV download
- Lists past warning and danger events
- Warns you when the data is out of date (no update for 90 seconds)

## How it works

```
ESP32 sensors → local alarm (LEDs + buzzer) → Wi-Fi → ThingSpeak → this dashboard
```

The ESP32 decides the flood status and sounds a local alarm, even without internet. The dashboard simply displays the status the device uploads; it does not make its own decision.

## Prototype hardware

ESP32 DevKit V1, YW01 water-level sensor, MH-RD rain sensor, float switch, green/yellow/red LEDs and an active buzzer.

## Run locally

Use a simple web server (opening `index.html` directly will not work):

```
python -m http.server 8000
```

Then open http://localhost:8000

## Notes

- The dashboard reads a public ThingSpeak channel (3587774). This repository contains no passwords or API keys.
- Water level is shown as a raw sensor value and is not yet calibrated to depth.
- This is a student prototype for demonstration. Do not rely on it for real safety decisions.

## Credits

[add team members, course and university]

## License

[add a license, or delete this section]
