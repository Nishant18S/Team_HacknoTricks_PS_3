// Copy this file to "secrets.h" in the same folder and fill in your values.
// Never share or commit secrets.h.
#pragma once

#define WIFI_SSID     "your-wifi-or-hotspot"
#define WIFI_PASSWORD "your-password"

// IP address of the laptop running Mosquitto (Windows: ipconfig, Mac/Linux: ip addr).
// The ESP32 and the laptop must be on the same Wi-Fi / hotspot.
#define MQTT_HOST     "192.168.1.50"
#define MQTT_PORT     1883
