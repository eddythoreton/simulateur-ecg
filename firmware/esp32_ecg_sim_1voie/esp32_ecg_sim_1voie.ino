/*
  Simulateur ECG — firmware ESP32 (DevKit classique ESP32-WROOM-32)
  ------------------------------------------------------------------
  Reçoit des échantillons 8 bits par USB (115200 bauds) depuis
  simulateur-ecg.html et les restitue sur le DAC GPIO25 à 500 Hz.

  - 128 = 0 mV (ligne de base)
  - Tampon circulaire de 4096 échantillons (~8 s)
  - Envoie "B:<niveau> U:<coupures>" toutes les 50 ms pour que le PC
    régule le débit (compense la dérive d'horloge PC / ESP32).
  - Si le PC s'arrête, la sortie revient à la ligne de base.

  ATTENTION : ESP32-S3 / ESP32-C3 n'ont PAS de DAC. Utiliser un ESP32
  "classique" (WROOM-32 / DevKitC V4) ou un ESP32-S2 (DAC sur GPIO17).
*/
#include <Arduino.h>

const int      DAC_PIN   = 25;      // DAC1 (ESP32 classique)
const uint32_t PERIOD_US = 2000;    // 500 Hz
const int      BUF       = 4096;
const int      PREFILL   = 200;     // échantillons avant de (re)démarrer

uint8_t  buf[BUF];
int      head = 0, tail = 0;
bool     running = false;
uint32_t nextT, lastReport = 0, underruns = 0;

static inline int level() { return (head - tail + BUF) % BUF; }

void setup() {
  Serial.setRxBufferSize(4096);
  Serial.begin(115200);
  dacWrite(DAC_PIN, 128);
  nextT = micros();
  Serial.println("ECGSIM v1");
}

void loop() {
  // 1) Lire tout ce qui arrive du PC
  while (Serial.available() && level() < BUF - 1) {
    buf[head] = (uint8_t)Serial.read();
    head = (head + 1) % BUF;
  }

  // 2) Sortie cadencée à 500 Hz
  uint32_t now = micros();
  if ((int32_t)(now - nextT) >= 0) {
    nextT += PERIOD_US;
    if ((int32_t)(now - nextT) > 100000) nextT = now + PERIOD_US;  // rattrapage après blocage

    if (!running && level() >= PREFILL) running = true;
    if (running) {
      if (level() > 0) {
        dacWrite(DAC_PIN, buf[tail]);
        tail = (tail + 1) % BUF;
      } else {
        running = false;
        underruns++;
        dacWrite(DAC_PIN, 128);
      }
    }
  }

  // 3) Rapport de niveau du tampon
  if (now - lastReport >= 50000) {
    lastReport = now;
    Serial.print("B:");
    Serial.print(level());
    Serial.print(" U:");
    Serial.println(underruns);
  }
}
