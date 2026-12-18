# FloodWatch Dashboard

A live monitoring dashboard for **FloodWatch**, an ESP32-based flood early-warning prototype for flood-prone areas in Sibu, Sarawak.

**Live demo:** https://stevelcl.github.io/Floodwatch/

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

## Notes

- The dashboard reads a public ThingSpeak channel (3587774). This repository contains no passwords or API keys.
- Field 1 is raw ADC. The dashboard also shows ADC relative to the danger threshold (200). Field 2 estimates probe immersion, not water depth, by linear interpolation between Table 9.2 points (ADC → %): 2.33 → 0, 79 → 47.5, 131.67 → 67.5, 213 → 82.5. Estimates are capped at 82.5%. Earlier entries without Field 2 remain blank.
- This is a student prototype for demonstration. Do not rely on it for real safety decisions.

## Credits

Steven Ling - Team Lead
Kong Chun Shen
Wong Ling Yin
