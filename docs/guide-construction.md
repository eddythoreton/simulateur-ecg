# Simulateur ECG 12 dérivations — pour tester les Edan SE-601

Un logiciel Windows génère un vrai ECG 12 dérivations (synthétique **ou
enregistré sur de vrais patients**) et un boîtier ESP32 l'applique sur les
10 électrodes du câble patient, exactement comme le ferait un patient.

```
 Logiciel "Simulateur ECG"  ──USB──►  Boîtier ESP32 + 2 DAC  ──►  câble patient 10 brins  ──►  SE-601
```

## 1. Installer le logiciel

Télécharger `Simulateur-ECG-Setup-x.y.z.exe` depuis la page [Releases](https://github.com/eddythoreton/simulateur-ecg/releases/latest) puis le lancer. Windows peut
afficher « Windows a protégé votre ordinateur » car le logiciel n'est pas signé :
**Informations complémentaires → Exécuter quand même**. Un raccourci est créé
sur le bureau.

Sans boîtier, le logiciel tourne en **mode démo** : tout est visible à l'écran.

## 2. Construire le boîtier 12 dérivations (~25 €)

| Qté | Pièce |
|----|-------|
| 1 | ESP32 DevKit (n'importe quel modèle avec I2C ; WROOM-32 conseillé) |
| 2 | Modules DAC **MCP4728** (4 voies, 12 bits, I2C) |
| 8 | Résistances **22 kΩ** 1 % |
| 8 | Résistances **100 Ω** 1 % |
| 10 | Boutons-pression mâles ECG (ou vis/rivets) pour clipper pinces et ventouses |
| 1 | Plaque à pastilles, fils, boîtier plastique |

### Branchement des DAC

| MCP4728 n°1 | ESP32 | | MCP4728 n°2 | ESP32 |
|---|---|---|---|---|
| VCC | 3V3 | | VCC | 3V3 |
| GND | GND | | GND | GND |
| SDA | GPIO 18 | | SDA | GPIO 21 |
| SCL | GPIO 19 | | SCL | GPIO 22 |
| LDAC | GND | | LDAC | GND |

Les deux modules ont souvent la même adresse (0x60) : c'est pour ça qu'ils sont
sur deux bus I2C séparés. Rien à configurer.

### Réseau de sortie (identique pour chaque voie)

```
 sortie DAC ──[ 22 kΩ ]──┬──► électrode
                         │
                      [ 100 Ω ]
                         │
                  masse commune (GND)
```

| DAC | Voie | Électrode |
|-----|------|-----------|
| n°1 | A | LA (L, bras gauche) |
| n°1 | B | LL (F, jambe gauche) |
| n°1 | C | V1 |
| n°1 | D | V2 |
| n°2 | A | V3 |
| n°2 | B | V4 |
| n°2 | C | V5 |
| n°2 | D | V6 |
| — | masse commune | **RA** (R, bras droit) **et RL** (N, jambe droite) |

Rapport du diviseur : 22 100 / 100 = **221** (valeur par défaut du logiciel).
Plage ±7,4 mV par électrode, résolution 3,6 µV.

### Option « impédance de peau » (conditions encore plus réelles)

Pour reproduire l'impédance électrode-peau des normes IEC 60601-2-25/2-51,
ajouter en série sur chaque électrode une résistance **51 kΩ en parallèle avec un
condensateur 47 nF**, avec un interrupteur pour la court-circuiter. Le SE-601 doit
continuer à afficher un tracé propre.

## 3. Programmer l'ESP32

1. Arduino IDE + carte « esp32 by Espressif » (Gestionnaire de cartes).
2. Ouvrir `firmware/esp32_ecg_sim_12d/esp32_ecg_sim_12d.ino`, carte *ESP32 Dev Module*, **Téléverser**.
3. Moniteur série à **921600** bauds : `ECGSIM v2 12D` puis les adresses des deux MCP4728.
   Si l'un affiche `0x00`, vérifier son câblage. **Fermer le moniteur série** ensuite.

L'ancien montage 1 voie (`firmware/esp32_ecg_sim_1voie`) reste compatible : le logiciel
le détecte tout seul, mais seule la dérivation II est alors fidèle.

## 4. Utiliser des ECG de vrais patients (PTB-XL)

PTB-XL est une base publique de 21 799 ECG 12 dérivations de 10 s, annotés par des
cardiologues (licence CC BY 4.0) : https://physionet.org/content/ptb-xl/1.0.3/

1. Télécharger quelques enregistrements dans `records500/` (un `.hea` + un `.dat` par patient)
   et le fichier `ptbxl_database.csv`.
2. Logiciel → onglet **Enregistrement réel** → **Ouvrir des fichiers…** → sélectionner
   ensemble le `.hea`, le `.dat` et `ptbxl_database.csv`.
3. Le logiciel affiche le **diagnostic de référence** : compare-le à l'interprétation
   automatique imprimée par le SE-601.

Les bases MIT-BIH (format 212, 2 dérivations) sont aussi lisibles, mais seule la
dérivation II est alors réaliste.

## 5. Protocole de test proposé pour le SE-601

| Test | Préréglage | Attendu |
|------|-----------|---------|
| Étalonnage | Étalonnage 1 mV | 10 mm à 10 mm/mV (±5 %) — ajuster le rapport du diviseur |
| Vitesse papier | Vitesse papier (1/s) | 25 mm entre impulsions à 25 mm/s (±5 %) |
| Constante de temps | Passe-haut 0,05 Hz | décroissance lente (≥ 3,2 s) |
| Réponse en fréquence | Réponse 0,67 / 40 / 150 Hz | amplitude cohérente avec le filtre réglé |
| Mesure FC | Sinusal 40 / 60 / 120 / 180 | FC ±1 bpm ou ±2 % |
| Filtre secteur | Parasite 50 Hz | parasite supprimé avec filtre AC |
| Filtres EMG / dérive | Patient agité | tracé exploitable avec filtres actifs |
| Inversion d'électrodes | Inversion bras | alerte « inversion RA/LA » (si le SE-601 la propose), I négatif |
| Électrode débranchée | décrocher une pince en cours d'acquisition | message « électrode débranchée » |
| Détection pacemaker | Pacemaker VVI 70 | spicules marqués, interprétation « rythme électro-entraîné » |
| Interprétation | STEMI ant./inf., FA, flutter, BAV 1 et 3, TV, FV, asystolie | diagnostic automatique cohérent |
| Interprétation réelle | ECG PTB-XL | concordance avec le diagnostic du cardiologue |

## Limites

- Outil de **vérification fonctionnelle**. Pour un contrôle opposable (traçabilité
  métrologique), comparer une fois le boîtier à un simulateur étalonné (Fluke ProSim…)
  ou mesurer à l'oscilloscope avant les diviseurs (1 mV = 221 mV en sortie DAC).
- Échantillonnage 500 Hz : sinus fiables jusqu'à ~150 Hz ; les spicules de pacemaker
  durent 2 ms (au lieu de 0,5 ms) et 2,5 mV, ce qui peut ne pas déclencher toutes les détections.
- RA et RL sont reliés à la masse : le test de réjection de mode commun (CMRR) n'est pas reproduit.
- Ne jamais brancher sur un patient. Le boîtier n'est relié qu'au PC (USB) et au câble patient.
