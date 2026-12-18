
#include <WiFi.h>
#include <ThingSpeak.h>
#include "secrets.h"

WiFiClient client;

// =====================================
// SENSOR PIN CONFIGURATION
// =====================================
const int waterPin = 34;
const int rainPin = 27;
const int floatPin = 26;

// Water sensor power: the sensor "+" pin is wired to GPIO22
// instead of 3V3. It is switched on only while the sensor is
// read (about 50 ms every 500 ms), which slows the
// electrolytic corrosion of the probe traces.
const int waterPowerPin = 22;
const int sensorSettleMs = 10;

// =====================================
// WARNING LED CONFIGURATION
// =====================================
const int redLED = 18;
const int yellowLED = 19;
const int greenLED = 21;

// =====================================
// BUZZER CONFIGURATION
// =====================================
// GPIO23 controls an active-HIGH buzzer driver.
// Do not power a high-current buzzer directly
// from the ESP32 GPIO.
const int buzzerPin = 23;

// =====================================
// WATER LEVEL THRESHOLDS
// =====================================
// Provisional thresholds from sensor tests
const int warningLevel = 100;
const int dangerLevel = 200;
const int hysteresis = 10;

// =====================================
// TIMING CONFIGURATION
// =====================================
const unsigned long uploadInterval = 16000;
const unsigned long readingInterval = 500;
const unsigned long wifiLogInterval = 5000;

unsigned long lastUpload = 0;
unsigned long lastReading = 0;
unsigned long lastWiFiLog = 0;

// =====================================
// SENSOR AND SYSTEM VARIABLES
// =====================================
int waterADC = 0;
int waterStatus = 0;
int status = 0;

bool rainWet = false;
bool floatUp = false;

// =====================================
// FUNCTION: UPDATE WARNING OUTPUTS
// =====================================
void updateWarnings() {

  // NORMAL: Green LED, buzzer OFF
  // WARNING: Yellow LED, buzzer OFF
  // DANGER: Red LED, buzzer ON

  digitalWrite(greenLED, status == 0 ? HIGH : LOW);
  digitalWrite(yellowLED, status == 1 ? HIGH : LOW);
  digitalWrite(redLED, status == 2 ? HIGH : LOW);

  // Active-HIGH buzzer driver
  digitalWrite(buzzerPin, status == 2 ? HIGH : LOW);
}

// =====================================
// FUNCTION: READ SENSORS
// =====================================
void readSensors() {

  // Power the water sensor only while reading it
  digitalWrite(waterPowerPin, HIGH);
  delay(sensorSettleMs);

  // Average water-level readings
  long total = 0;

  for (int i = 0; i < 20; i++) {
    total += analogRead(waterPin);
    delay(2);
  }

  waterADC = total / 20;

  digitalWrite(waterPowerPin, LOW);

  // Confirmed sensor mappings
  // Rain: HIGH = WET
  // Float: HIGH = UP
  rainWet = (digitalRead(rainPin) == HIGH);
  floatUp = (digitalRead(floatPin) == HIGH);

  // ===================================
  // WATER LEVEL HYSTERESIS
  // ===================================
  if (waterStatus == 0) {

    if (waterADC >= dangerLevel) {
      waterStatus = 2;
    }
    else if (waterADC >= warningLevel) {
      waterStatus = 1;
    }

  }
  else if (waterStatus == 1) {

    if (waterADC >= dangerLevel) {
      waterStatus = 2;
    }
    else if (waterADC < warningLevel - hysteresis) {
      waterStatus = 0;
    }

  }
  else {

    if (waterADC < dangerLevel - hysteresis) {
      waterStatus = (waterADC >= warningLevel) ? 1 : 0;
    }

  }

  // Float switch overrides water-level status
  status = floatUp ? 2 : waterStatus;

  // Update LEDs and buzzer
  updateWarnings();

  // ===================================
  // SERIAL MONITOR OUTPUT
  // ===================================
  Serial.print("Water ADC: ");
  Serial.print(waterADC);

  Serial.print(" | Rain: ");
  Serial.print(rainWet ? "WET" : "DRY");

  Serial.print(" | Float: ");
  Serial.print(floatUp ? "UP" : "DOWN");

  Serial.print(" | Status: ");

  if (status == 2) {
    Serial.print("DANGER");
  }
  else if (status == 1) {
    Serial.print("WARNING");
  }
  else {
    Serial.print("NORMAL");
  }

  Serial.print(" | Buzzer: ");
  Serial.println(status == 2 ? "ON" : "OFF");
}

// =====================================
// FUNCTION: WI-FI DIAGNOSTICS
// =====================================
void checkWiFi() {

  Serial.print("Wi-Fi status code: ");
  Serial.println(WiFi.status());

  if (WiFi.status() == WL_CONNECTED) {

    Serial.print("Wi-Fi Connected! IP: ");
    Serial.println(WiFi.localIP());

  }
  else {

    Serial.println("Wi-Fi OFFLINE");
    Serial.println(
      "Local flood monitoring remains active"
    );

  }
}

// =====================================
// FUNCTION: UPLOAD TO THINGSPEAK
// =====================================
// Table 9.2: mean ADC readings and midpoints of the observed immersion bands.
// This estimate is display-only. Alarm decisions continue to use raw ADC.
float probeImmersion(int adc) {
  const float raw[] = {2.33f, 79.0f, 131.67f, 213.0f};
  const float pct[] = {0.0f, 47.5f, 67.5f, 82.5f};
  if (adc <= raw[0]) return 0.0f;
  for (int i = 1; i < 4; ++i) {
    if (adc <= raw[i]) {
      float fraction = (adc - raw[i-1]) / (raw[i] - raw[i-1]);
      return roundf(10 * (pct[i-1] + fraction * (pct[i] - pct[i-1]))) / 10;
    }
  }
  return pct[3]; // Cap at the last observed point instead of extrapolating.
}

void uploadToThingSpeak() {

  if (WiFi.status() != WL_CONNECTED) {

    Serial.println(
      "Cloud upload skipped: Wi-Fi offline"
    );

    return;
  }

  // Field 1: Water-level ADC
  ThingSpeak.setField(1, waterADC);

  // Field 2: estimated percentage of the sensing strip submerged
  ThingSpeak.setField(2, probeImmersion(waterADC));

  // Field 3: Rain detection
  ThingSpeak.setField(3, rainWet ? 1 : 0);

  // Field 4: Float switch
  ThingSpeak.setField(4, floatUp ? 1 : 0);

  // Field 5: Flood status
  ThingSpeak.setField(5, status);

  Serial.println("Uploading data to ThingSpeak...");

  int result = ThingSpeak.writeFields(
    CHANNEL_ID,
    WRITE_API_KEY
  );

  if (result == 200) {

    Serial.println("Cloud upload SUCCESS");

  }
  else {

    Serial.print("Cloud upload FAILED. Error code: ");
    Serial.println(result);

  }
}

// =====================================
// SETUP
// =====================================
void setup() {

  Serial.begin(115200);
  analogReadResolution(12);

  // Sensor inputs
  pinMode(rainPin, INPUT_PULLUP);
  pinMode(floatPin, INPUT_PULLUP);

  // Water sensor power (off until a reading is taken)
  pinMode(waterPowerPin, OUTPUT);
  digitalWrite(waterPowerPin, LOW);

  // LED outputs
  pinMode(redLED, OUTPUT);
  pinMode(yellowLED, OUTPUT);
  pinMode(greenLED, OUTPUT);

  // Buzzer driver control
  pinMode(buzzerPin, OUTPUT);

  // Start with all outputs OFF
  digitalWrite(redLED, LOW);
  digitalWrite(yellowLED, LOW);
  digitalWrite(greenLED, LOW);
  digitalWrite(buzzerPin, LOW);

  Serial.println();
  Serial.println("==============================");
  Serial.println("FloodWatch IoT Monitoring");
  Serial.println("==============================");

  // Wi-Fi initialization
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  // ThingSpeak initialization
  ThingSpeak.begin(client);

  Serial.println("Connecting to Wi-Fi...");
  Serial.println("FloodWatch system started");
}

// =====================================
// MAIN LOOP
// =====================================
void loop() {

  unsigned long now = millis();

  // 1. Read sensors and update alarms
  if (now - lastReading >= readingInterval) {

    lastReading = now;
    readSensors();

  }

  // 2. Print Wi-Fi diagnostics
  if (now - lastWiFiLog >= wifiLogInterval) {

    lastWiFiLog = now;
    checkWiFi();

  }

  // 3. Upload real readings
  if (now - lastUpload >= uploadInterval) {

    lastUpload = now;
    uploadToThingSpeak();

  }
}
