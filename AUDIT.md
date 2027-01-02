# Audit technique — streamlit-visualizer

## Périmètre et méthode

- Dépôt : https://github.com/ANWARTBT/streamlit-visualizer
- Révision initialement auditée : `928c2ba1086cc65101415ac44b940f6e5fd44665`, branche `master`.
- Copie locale : `/tmp/streamlit-visualizer`.
- Audit statique initial, suivi d’une phase de correction et de vérification sur la copie locale.
- Aucun Python n’est exécuté par l’application. Le simulateur interprète explicitement un sous-ensemble de code, sur un modèle de rendu et d’état déterministe.

## Synthèse

Les constats de l’audit initial ont été traités dans le code local : le moteur ne sélectionne plus un scénario à partir de sous-chaînes, les résultats proviennent de valeurs validées et de sorties calculées, l’édition invalide la simulation active, les étapes utilisent des positions source réelles, Monaco est embarqué localement, le dialogue utilise l’élément natif `dialog`, et les tests et workflows sont présents. La publication `docs/` est régénérée à partir des sources. Le droit de réutilisation reste explicitement réservé : aucune licence libre n’est attribuée à la place du titulaire des droits.

## Corrections apportées

### F1 — Prévisualisation fidèle au sous-ensemble annoncé

Le moteur `src/simulation.ts` analyse les instructions et expressions prises en charge, en ignorant les commentaires et en respectant les chaînes. Il extrait titre, widget, libellé, valeur initiale, options, branches, opérations numériques, sorties et données de graphique avec leurs lignes. Les constructions non prises en charge sont refusées avec un message situé dans la source ; aucune sortie n’est inventée pour un code invalide. Les graphiques en barres et en lignes sont distingués.

### F2 — Invalidation et transitions centralisées

`src/state.ts` sépare le brouillon de l’instantané compilé et exécuté. Toute édition invalide le programme, l’évaluation et la lecture en cours. Exécuter, lire ou avancer depuis l’état initial passe par la validation du code. Une simulation en cours ne peut pas être remplacée silencieusement par un autre scénario. Choisir un exemple réinitialise également les valeurs et les résultats.

### F3 — Valeurs saisies et sorties exécutées séparées

La valeur en cours d’édition est distincte de la valeur transmise. Les champs texte sont validés à la perte de focus ou avec Entrée ; les valeurs numériques finies sont transmises immédiatement ; les sélecteurs déclenchent un événement au changement ; les boutons sont transitoires. Le résultat affiché est celui du dernier passage réussi, et l’aperçu ne change qu’à l’étape finale de la trace. Une erreur d’exécution conserve le dernier résultat réussi et affiche le message.

### F4 — Lignes d’exécution calculées depuis le source

Les étapes initiales et les étapes d’événement sont construites à partir des positions du programme analysé. Les sorties renvoient à la ligne réellement évaluée, y compris dans les branches conditionnelles. Le surlignage Monaco et l’étiquette de timeline utilisent la même position. La durée de lecture est indépendante des numéros de ligne. Le rendu ne conserve plus l’ancien contenu pendant une animation de sortie : les changements rapides d’étape mettent immédiatement à jour la description et la position source.

### F5 — Monaco autonome et versions alignées

`src/editor.ts` configure le chargeur avec le paquet `monaco-editor` local, l’API de l’éditeur, la contribution Python et un worker local. Le point d’entrée importe cette configuration avant l’application. Les polices Google Fonts ont été retirées ; les polices système remplacent les polices distantes. Le bundle publié est régénéré par Vite et ne dépend plus d’un CDN à l’exécution.

### F6 — Dialogue accessible et mouvement réduit

La fenêtre explicative utilise `<dialog>` avec `showModal()`, un titre et une description liés par ARIA, un bouton de fermeture focalisé, la fermeture par Échap et le retour du focus à l’élément d’origine. Les changements d’étape et d’erreur disposent de rôles de statut ou d’alerte adaptés. Le rendu des étapes et des résultats est immédiat, sans animation d’entrée ou de sortie. La règle CSS de mouvement réduit désactive animations et transitions.

L’atelier place le choix d’exemple et l’action principale avant le code et l’aperçu. Sur mobile, les onglets Code/Preview gardent les deux panneaux montés, y compris Monaco, et ne réinitialisent pas la simulation. Ils prennent en charge les flèches gauche/droite et Home/End. La trace précède l’architecture, initialement repliée, et son lien source ouvre le code et focalise l’éditeur. Les erreurs restent visibles quelle que soit la vue mobile sélectionnée.

La vérification visuelle a également révélé une ancienne règle CSS qui positionnait le nœud `app.py` hors du bloc serveur et une hauteur fixe de Monaco qui recouvrait son pied sur mobile. Les parcours vérifient désormais le confinement géométrique du nœud et l’absence de chevauchement de l’éditeur aux largeurs 320, 390, 768 et 1280 px. Le texte des contrôles sur fond vert utilise une couleur adaptée au thème clair ou sombre.

### F7 — Tests et CI

Les tests unitaires du moteur, des transitions et de l’interface sont dans `src/*.test.ts(x)`. Les parcours Chromium sont dans `tests/app.spec.ts`. La CI vérifie le typage, les tests, la compilation et les parcours navigateur. Le workflow Pages publie l’artefact `docs/` après ces vérifications. Node 22 est épinglé dans `.nvmrc` et déclaré dans le manifeste.

### F8 — Droits de réutilisation

`LICENSE` précise qu’aucun droit de réutilisation du code original n’est accordé par la publication du dépôt, sans modifier les licences des composants tiers. `package.json` porte `UNLICENSED`. Ce n’est pas une licence open source et ce choix préserve les droits du titulaire.

## Vérifications

Contrôles ciblés exécutés sur la refonte finale. Le moteur `src/simulation.ts` et les règles de `src/state.ts` n’ont pas été modifiés ; leurs suites n’ont pas été relancées pour cette refonte visuelle.

| Commande | Résultat observé |
| --- | --- |
| `npm run check` | Typage réussi |
| `npm test -- src/App.test.tsx` | 5 tests d’interface réussis |
| `npm run build` | Compilation réussie et `docs/` régénéré |
| `CI= npm run test:e2e` | 17 parcours Chromium réussis sur le site compilé |

La variable `CI` est vidée pour réutiliser le serveur de prévisualisation déjà lancé. Les parcours couvrent les cinq exemples, le vrai Monaco local, l’absence de requêtes externes et d’erreurs JavaScript non interceptées, l’édition de calculs et d’options, les valeurs zéro et négatives, les graphiques, la division par zéro et sa reprise, le refus du code non pris en charge, les contrôles de lecture, les lignes source et le dialogue clavier.

Les largeurs 320, 390, 768 et 1280 px sont vérifiées dans les deux thèmes : absence de débordement de page et de chevauchement de l’éditeur sur son pied, confinement des nœuds dans le serveur, aperçu contenu dans son panneau, cibles principales d’au moins 44 × 44 px et contrastes de texte échantillonnés d’au moins 4,5:1. Les mesures couvrent les statuts, libellés, action principale, résultat, explication et erreur, pas l’intégralité des couleurs de Monaco. Les autres parcours vérifient le clavier des onglets, la conservation du source réel copié depuis Monaco, des valeurs, des résultats et de la progression entre vues, ainsi que la préférence de mouvement réduit. L’inspection visuelle supplémentaire dans Chromium a porté sur les quatre largeurs, les deux thèmes, le graphique, l’architecture, le dialogue et le retour du focus.

Limites : les commandes locales ont tourné sous Node 26.12.1 et npm 12.2.1, pas sous Node 22, bien que la configuration du projet et de la CI cible Node 22. Vite signale encore un chunk principal volumineux avec Monaco embarqué : environ 2,59 Mo minifiés, 686 ko gzip. Les résultats ne certifient ni l’absence de CVE ni une conformité WCAG complète ; aucun audit de vulnérabilités des dépendances n’a été exécuté. Aucun commit, push ou déploiement distant n’a été effectué.
