// Three made-up quotes. The companies, people and numbers are fictional: their company
// numbers start with 000 000, which the real register never issues.
export const DEMO_COMPANIES = {
  "000000018": {name: "ATELIER DES OLIVIERS", names: [], active: true, createdOn: "2011-03-14", closedOn: null, activity: "43.22A", building: true, rge: false, town: "HYÈRES", postcode: "83400"},
  "000000026": {name: "TOITURE PRESTIGE SUD", names: [], active: true, createdOn: "2026-10-02", closedOn: null, activity: "47.99A", building: false, rge: false, town: "MARSEILLE", postcode: "13008"},
  "000000034": {name: "CHAUFFAGE DU LITTORAL", names: [], active: false, createdOn: "2004-06-01", closedOn: "2025-09-30", activity: "43.22B", building: true, rge: false, town: "TOULON", postcode: "83000"},
};

export const SAMPLES = {
  roof: {
    title: {en: "The roof, sold at the door", fr: "La toiture vendue à la porte"},
    context: {atHome: true, urgent: false, olderThan2: true},
    text: `SARL TOITURE PRESTIGE SUD
12 avenue des Pins 13008 MARSEILLE
SIRET : 000 000 026 00013

DEVIS N° 2026-118
Date : 14/12/2026
Client : Mme Harper, 4 chemin des Vignes 83330 LE BEAUSSET

Désignation                              Qté   Unité   P.U. HT      Total HT
Nettoyage haute pression toiture         120   m2      18,00        2 160,00
Traitement hydrofuge coloré              120   m2      24,50        3 240,00
Remplacement de tuiles cassées           35    u       12,00        420,00
Reprise complète de zinguerie            1     forfait 4 800,00     4 800,00

Total HT                                                            10 620,00
TVA 10 %                                                            1 162,00
Total TTC                                                           11 782,00

Entreprise certifiée RGE
Remise de 15 % si signature ce jour
Acompte de 50 % à la signature
Virement IBAN : LT12 1000 0111 0100 1000`,
  },
  boiler: {
    title: {en: "The new gas boiler", fr: "La chaudière gaz neuve"},
    context: {atHome: false, urgent: false, olderThan2: true},
    text: `CHAUFFAGE DU LITTORAL SAS
8 rue du Port 83000 TOULON
SIRET 000 000 034 00017

Devis n° D-4471 du 3 décembre 2026
Client : M. Whitfield
Lieu des travaux : 21 rue des Lauriers 83400 HYÈRES

Fourniture chaudière gaz condensation 24 kW     1     u     2 890,00     2 890,00
Pose et raccordement                            9     h        52,00       468,00
Kit évacuation ventouse                         1     u       214,00       214,00
Dépose de l'ancienne chaudière                  1     u       180,00       180,00
Frais de déplacement                            1     u        45,00        45,00

Total HT                                                                 3 797,00
TVA 5,5 %                                                                  208,84
Total TTC                                                                4 005,84

Devis gratuit, valable 30 jours
Logement achevé depuis plus de 2 ans
Assurance décennale : AXA, contrat n° 000000, France métropolitaine
Acompte de 30 % à la commande`,
  },
  bathroom: {
    title: {en: "The bathroom, done properly", fr: "La salle de bains, bien faite"},
    context: {atHome: false, urgent: false, olderThan2: true},
    text: `ATELIER DES OLIVIERS, entreprise individuelle
3 place du Marché 83400 HYÈRES
SIRET : 000 000 018 00010

Devis n° 2026-052
Date : 10/12/2026
Client : Mme Lindqvist
Lieu d'exécution : 9 impasse des Cigales 83400 HYÈRES

Dépose baignoire et évacuation                  6     h        48,00       288,00
Receveur extra-plat 120 x 80                    1     u       310,00       310,00
Paroi de douche verre 8 mm                      1     u       465,00       465,00
Carrelage mural fourni posé                    14     m2       62,00       868,00
Plomberie et raccordements                     11     h        48,00       528,00
Frais de déplacement                            4     u        22,00        88,00

Total HT                                                                 2 547,00
TVA 10 %                                                                   254,70
Total TTC                                                                2 801,70

Le client certifie que le logement est achevé depuis plus de 2 ans.
Devis gratuit, valable 60 jours
Taux horaire de main-d'œuvre : 52,80 € TTC
Assurance décennale : MAAF, contrat n° 000000, couverture géographique France
Acompte de 30 % à la commande, solde à la fin des travaux`,
  },
};
