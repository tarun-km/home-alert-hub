// Home Alert Hub helpers for the ESPHome node: ids, JSON and URL encoding, and the wire format
// shared with the app (see app/src/core/protocol.ts). Kept dependency-free on purpose.
#pragma once

#include <string>
#include <cstdio>
#include <cstdint>
#include "esp_random.h"

namespace hah {

static const char *ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

inline std::string new_id() {
  std::string out;
  for (int i = 0; i < 10; i++) out += ALPHABET[esp_random() % 32];
  return out;
}

inline std::string json_escape(const std::string &s) {
  std::string out;
  for (char c : s) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': break;
      default:
        if (static_cast<unsigned char>(c) >= 0x20) out += c;
    }
  }
  return out;
}

inline std::string url_encode(const std::string &s) {
  std::string out;
  char buf[4];
  for (unsigned char c : s) {
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
      out += static_cast<char>(c);
    } else {
      snprintf(buf, sizeof(buf), "%%%02X", c);
      out += buf;
    }
  }
  return out;
}

inline std::string u64(uint64_t v) {
  char buf[24];
  snprintf(buf, sizeof(buf), "%llu", static_cast<unsigned long long>(v));
  return buf;
}

inline std::string title_for(const std::string &code, const std::string &from, int step) {
  std::string t;
  if (code == "help") t = from + " needs help";
  else if (code == "door-open") t = from + ": door opened at night";
  else if (code == "bed-exit") t = from + ": out of bed";
  else if (code == "power-out") t = from + ": power cut, on battery";
  else if (code == "battery-low") t = from + ": battery low";
  else if (code == "self-test") t = "Test: " + from;
  else t = from + ": " + code;
  if (step > 0) t += " (call " + std::to_string(step + 1) + ")";
  return t;
}

// ntfy JSON publish body. The click URL carries the machine-readable alert for the app;
// the action button lets a caregiver answer from the ntfy notification itself.
inline std::string alert_json(const std::string &server, const std::string &topic, const std::string &id,
                              const std::string &kind, const std::string &code, const std::string &urgency,
                              const std::string &device, const std::string &from, uint64_t epoch_ms, int step) {
  const bool test = kind == "test";
  const int priority = urgency == "urgent" || step > 0 ? 5 : (urgency == "normal" ? 4 : 3);
  std::string click = "homealerthub://alert?i=" + id + "&k=" + kind + "&c=" + code + "&u=" + urgency +
                      "&d=" + url_encode(device) + "&f=" + url_encode(from) + "&t=" + u64(epoch_ms) +
                      "&s=" + std::to_string(step) + (test ? "&x=1" : "");
  std::string body = "{";
  body += "\"topic\":\"" + json_escape(topic) + "\",";
  body += "\"title\":\"" + json_escape(title_for(code, from, step)) + "\",";
  body += "\"message\":\"" + std::string(test ? "This is only a test." : "Please check now.") + "\",";
  body += "\"priority\":" + std::to_string(priority) + ",";
  body += "\"tags\":[\"" + std::string(test ? "white_check_mark" : "rotating_light") + "\"],";
  body += "\"click\":\"" + json_escape(click) + "\"";
  if (!test) {
    body += ",\"actions\":[{\"action\":\"http\",\"label\":\"On my way\",\"url\":\"" + json_escape(server) + "/" +
            json_escape(topic) + "-ctl\",\"method\":\"POST\",\"body\":\"ack|" + id + "|phone\",\"clear\":true}]";
  }
  body += "}";
  return body;
}

// Heartbeat on the control topic: hb|deviceId|name|role|time|battery|mains
inline std::string heartbeat(const std::string &device, const std::string &from, uint64_t epoch_ms, int battery, bool mains) {
  std::string b = battery >= 0 ? std::to_string(battery) : "";
  return "hb|" + device + "|" + from + "|call|" + u64(epoch_ms) + "|" + b + "|" + (mains ? "1" : "0");
}

// True when the control topic text contains an acknowledgement for this alert.
inline bool has_ack(const std::string &text, const std::string &id) {
  return !id.empty() && text.find("ack|" + id) != std::string::npos;
}

// Night window check with hours, e.g. from 21 to 7.
inline bool in_night(int hour, int from_hour, int to_hour) {
  if (from_hour <= to_hour) return hour >= from_hour && hour < to_hour;
  return hour >= from_hour || hour < to_hour;
}

}  // namespace hah
