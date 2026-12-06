# Carte électronique du simulateur ECG — v1

Carte 2 couches, 100 × 100 mm, tous les composants traversants (faciles à souder).
Vérifiée dans KiCad 10 : contrôle électrique (ERC) sans erreur, contrôle de carte (DRC)
sans erreur, schéma et carte identiques.

## Contenu

| Fichier | Rôle |
|---|---|
| `projet/simulateur-ecg.kicad_pro` | Projet KiCad (ouvrir celui-ci) |
| `projet/simulateur-ecg.kicad_sch` | Schéma |
| `projet/simulateur-ecg.kicad_pcb` | Carte |
| `projet/fab/simulateur-ecg-gerbers-JLCPCB.zip` | **À envoyer au fabricant** |
| `projet/fab/schema.pdf` | Schéma à imprimer |
| `projet/fab/nomenclature.csv` | Liste des composants |
| `projet/fab/carte-dessus.png`, `carte-dessous.png` | Rendus 3D |
| `tools/gen_pcb.py`, `tools/gen_sch.py` | Scripts qui ont généré la carte et le schéma |

## Avant de commander : 2 vérifications sur TON ESP32

1. **Ordre des broches.** Avec l'antenne en haut, la rangée de gauche doit commencer par
   `3V3, EN, VP, VN…` et finir par `5V` ; celle de droite commencer par `GND, 23, 22, TX, RX, 21, GND, 19, 18…`.
   C'est le cas des ESP32 DevKitC V4 38 broches. Sinon, ne commande pas : dis-le-moi.
2. **Écartement des rangées.** Mesure d'axe en axe entre les deux rangées de broches :
   25,4 mm ou 22,86 mm. La carte a les deux : soude la barrette du bas dans la bonne rangée
   (sérigraphie « rangée 25,4 mm » / « rangée 22,86 mm »).

## Commander chez JLCPCB (ou PCBWay)

1. jlcpcb.com → *Order now* → *Add gerber file* → `simulateur-ecg-gerbers-JLCPCB.zip`.
2. Laisser les options par défaut : 2 couches, 1,6 mm, HASL, 5 exemplaires.
   Couleur au choix (vert = le moins cher).
3. Pas d'assemblage (« PCB Assembly » décoché) : tout se soude à la main.

## Montage

- **R1–R8 = 22 kΩ**, **R9–R16 = 100 Ω**, **C1, C2 = 100 nF**, **C3 = 10 µF** (patte + vers le « + » sérigraphié).
- **U1** : deux barrettes femelles 1×19 (rangée du haut + la bonne rangée du bas), l'ESP32 s'embroche dessus, USB vers le bord gauche.
- **U2, U3** : barrette mâle 1×9. Chaque module MCP4728 est collé dans la « zone de fixation »
  et relié par 9 fils (ou fils Dupont femelle-femelle) en respectant les noms :
  3V3→VCC, GND→GND, SDA→SDA, SCL→SCL, LDAC→LDAC (si le module l'a), VA…VD→VA…VD.
  **U2 = module des voies LA, LL, V1, V2 ; U3 = module des voies V3 à V6.**
- **Plots LA…V6, RA, RL** : un fil de 0,5 mm² vers chaque borne électrode du boîtier.

## Logiciel ESP32

Utiliser `firmware/esp32_ecg_sim_12d` (bus A sur GPIO18/19, bus B sur GPIO21/22, déjà adapté à cette carte).

## Modifier la carte

Ouvrir `simulateur-ecg.kicad_pro` dans KiCad. Au premier lancement, KiCad propose de configurer
les bibliothèques : accepter la configuration par défaut.
