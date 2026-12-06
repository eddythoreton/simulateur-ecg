/*
  Simulateur ECG 12 dérivations — firmware ESP32
  ------------------------------------------------
  8 sorties analogiques indépendantes (2 x MCP4728, 12 bits) :
    Bus I2C A (SDA 18 / SCL 19) : LA, LL, V1, V2
    Bus I2C B (SDA 21 / SCL 22) : V3, V4, V5, V6
  RA et RL sont reliés à la masse commune du boîtier.

  Protocole USB (921600 bauds), une trame par échantillon (500 Hz) :
    0xFF, puis 8 valeurs 12 bits codées chacune en 2 octets de 6 bits
    (poids fort puis poids faible, chaque octet <= 63)  -> 17 octets.
  Rapport toutes les 50 ms : "B2:<trames en tampon> U:<coupures>"

  Bibliothèque requise : aucune (Wire est inclus dans le core ESP32).
*/
#include <Arduino.h>
#include <Wire.h>

const int SDA_A = 18, SCL_A = 19;   // carte PCB v1 : bus A sur 18/19
const int SDA_B = 21, SCL_B = 22;
const int CH = 8;
const int BUF = 2048;                // trames (~4 s)
const int PREFILL = 200;
const uint32_t PERIOD_US = 2000;     // 500 Hz
const uint16_t MID = 2048;           // 0 mV

TwoWire busB = TwoWire(1);
uint8_t addrA = 0, addrB = 0;

uint16_t buf[BUF][CH];
int head = 0, tail = 0;
bool running = false;
uint32_t nextT, lastReport = 0, underruns = 0;

int  pidx = -1;
uint8_t pb[2 * CH];

static inline int level() { return (head - tail + BUF) % BUF; }

uint8_t findMcp(TwoWire &w) {
  for (uint8_t a = 0x60; a <= 0x67; a++) {
    w.beginTransmission(a);
    if (w.endTransmission() == 0) return a;
  }
  return 0;
}

// "Fast write" MCP4728 : met à jour les 4 voies A..D (référence VDD, gain 1)
void writeMcp(TwoWire &w, uint8_t addr, const uint16_t *v) {
  if (!addr) return;
  w.beginTransmission(addr);
  for (int i = 0; i < 4; i++) {
    w.write((uint8_t)((v[i] >> 8) & 0x0F));
    w.write((uint8_t)(v[i] & 0xFF));
  }
  w.endTransmission();
}

void outputFrame(const uint16_t *f) {
  writeMcp(Wire, addrA, f);
  writeMcp(busB, addrB, f + 4);
}

void outputIdle() {
  uint16_t z[CH];
  for (int i = 0; i < CH; i++) z[i] = MID;
  outputFrame(z);
}

void setup() {
  Serial.setRxBufferSize(16384);
  Serial.begin(921600);
  Wire.begin(SDA_A, SCL_A, 400000);
  busB.begin(SDA_B, SCL_B, 400000);
  delay(50);
  addrA = findMcp(Wire);
  addrB = findMcp(busB);
  outputIdle();
  nextT = micros();
  Serial.println("ECGSIM v2 12D");
  Serial.printf("MCP4728 bus A: 0x%02X  bus B: 0x%02X  (0x00 = absent)\n", addrA, addrB);
}

void loop() {
  // 1) Décodage des trames reçues
  while (Serial.available()) {
    uint8_t c = (uint8_t)Serial.read();
    if (c == 0xFF) { pidx = 0; continue; }
    if (pidx < 0) continue;
    pb[pidx++] = c & 0x3F;
    if (pidx == 2 * CH) {
      pidx = -1;
      if (level() < BUF - 1) {
        for (int i = 0; i < CH; i++) buf[head][i] = ((uint16_t)pb[2 * i] << 6) | pb[2 * i + 1];
        head = (head + 1) % BUF;
      }
    }
}
  // 2) Sortie cadencée 500 Hz
  uint32_t now = micros();
  if ((int32_t)(now - nextT) >= 0) {
    nextT += PERIOD_US;
    if ((int32_t)(now - nextT) > 100000) nextT = now + PERIOD_US;

    if (!running && level() >= PREFILL) running = true;
    if (running) {
      if (level() > 0) {
        outputFrame(buf[tail]);
        tail = (tail + 1) % BUF;
      } else {
        running = false;
        underruns++;
        outputIdle();
      }
    }
  }
  

  // 3) Rapport
  if (now - lastReport >= 50000) {
    lastReport = now;
    Serial.printf("B2:%d U:%lu A:%02X B:%02X\n", level(), (unsigned long)underruns, addrA, addrB);
  }
}
