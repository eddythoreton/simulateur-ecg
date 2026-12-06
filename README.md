# Simulateur ECG 12 dérivations

[![Dernière version](https://img.shields.io/github/v/release/eddythoreton/simulateur-ecg?label=version)](https://github.com/eddythoreton/simulateur-ecg/releases/latest)
![Plateforme](https://img.shields.io/badge/Windows-10%20%7C%2011-blue)
![Électronique](https://img.shields.io/badge/ESP32-MCP4728-green)

Outil de **vérification fonctionnelle des électrocardiographes** (testé sur Edan SE-601).
Un logiciel Windows génère un ECG 12 dérivations, synthétique ou enregistré sur de vrais
patients, et un boîtier ESP32 l'applique sur les 10 électrodes du câble patient.

```
 Logiciel "Simulateur ECG"  ──USB──►  Boîtier ESP32 + 2 DAC  ──►  câble patient 10 brins  ──►  Électrocardiographe
```

![Capture du logiciel](docs/capture.png)

## Télécharger

**[➡ Dernière version (installateur Windows .exe)](https://github.com/eddythoreton/simulateur-ecg/releases/latest)**

Windows peut afficher « Windows a protégé votre ordinateur », car le logiciel n'est pas signé :
cliquer sur *Informations complémentaires* puis *Exécuter quand même*.
Sans boîtier, le logiciel fonctionne en **mode démo**.

## Fonctionnalités

- ECG 12 dérivations synthétiques : rythmes, STEMI, FA, flutter, BAV, TV, FV, asystolie, pacemaker…
- Signaux de test : étalonnage 1 mV, vitesse papier, réponses en fréquence, parasite 50 Hz
- Lecture d'ECG réels de la base publique PTB-XL, avec diagnostic de référence
- Historique et rapport de contrôle (PDF / CSV)
- Boîtier à ~25 € piloté en USB

## Documentation

| Document | Contenu |
|---|---|
| [Guide de construction et d'utilisation](docs/guide-construction.md) | Pièces, branchements, firmware, PTB-XL, protocole de test |
| [Vue 3D de la carte et du montage](https://eddythoreton.github.io/simulateur-ecg/viewer-3d.html) | Carte, composants et boîtier en 3D, vue éclatée (à ouvrir dans un navigateur) |
| [Guide du boîtier (HTML)](docs/guide-boitier.html) | Montage pas à pas, à ouvrir dans un navigateur |
| [Schéma de la carte (HTML)](docs/schema-carte.html) | Schéma illustré |
| [Carte électronique](pcb/LISEZMOI-carte.md) | PCB KiCad 100 × 100 mm, fichiers de fabrication JLCPCB |

## Structure du dépôt

```
app/        Application Electron (Windows)
firmware/   Programmes ESP32 (Arduino) : 12 dérivations et ancien montage 1 voie
pcb/        Projet KiCad, gerbers, nomenclature, scripts de génération
docs/       Guides et schémas
```

## Développement

Prérequis : [Node.js](https://nodejs.org) 18 ou plus.

```bash
cd app
npm install
npm start          # lance l'application
npm run dist       # construit l'installateur dans app/dist
```

Firmware : ouvrir `firmware/esp32_ecg_sim_12d/esp32_ecg_sim_12d.ino` avec l'Arduino IDE
(carte *ESP32 Dev Module*, moniteur série à 921600 bauds).

## Avertissement

Outil de contrôle fonctionnel uniquement. Il n'est pas un dispositif médical, ne remplace pas un
simulateur étalonné pour un contrôle métrologique opposable, et **ne doit jamais être branché sur un
patient**. Le boîtier se relie seulement au PC (USB) et au câble patient.

## Licence

Aucune licence n'est définie pour l'instant : tous droits réservés par défaut.
