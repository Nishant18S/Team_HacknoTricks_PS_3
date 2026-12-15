// Copy this file to secrets.h (same folder) and fill in your values.
// secrets.h is git-ignored, so your WiFi password never reaches GitHub.
#pragma once
#define WIFI_SSID     "your-wifi-name"
#define WIFI_PASSWORD "your-wifi-password"
// IP address of the laptop running Mosquitto (find it with `ipconfig` / `ip addr`).
// The ESP32 and the laptop must be on the same WiFi / hotspot.
#define MQTT_HOST     "192.168.1.50"
#define MQTT_PORT     1883
#define NODE_ID       "DT-BBSR-01"
