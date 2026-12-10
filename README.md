# 🪱 Vers de Terre

Jeu mobile de type **Worms** en HTML5 / Canvas, 100 % sans dépendance : terrain destructible,
tour par tour, IA adverse, armes variées, sons synthétisés et contrôles tactiles.

## Lancer le jeu

Aucune installation nécessaire — ouvrez simplement `index.html` dans un navigateur,
ou servez le dossier :

```bash
python3 -m http.server 8080
# puis http://localhost:8080 sur votre téléphone (même réseau Wi-Fi)
```

Sur mobile, jouez **en mode paysage** (un message vous le demande sinon).

## Gameplay

- Chaque équipe possède plusieurs vers, un tour à la fois (35 s), avec vent aléatoire.
- Terrain généré procéduralement (collines + îles flottantes), **entièrement destructible**.
- L'eau monte après le 8ᵉ tour — les vers qui tombent à l'eau se noient.
- Chutes de haut = dégâts. Dernière équipe en vie gagne.
- Munitions limitées régénérées toutes les 4 manches.

## Armes

| Arme | Particularité |
|---|---|
| 🚀 Bazooka | Infini, influencé par le vent |
| 💣 Grenade | Infinie, rebonds, mèche 3 s |
| 🔫 Fusil à pompe | 2 tirs instantanés par tir, x2 par tour |
| 🧨 Dynamite | x1, énorme dégâts, mèche 4 s |
| ⛪ Grenade sacrée | x1, cratère géant, choeur angélique |
| ✈️ Frappe aérienne | x2, touchez la carte pour cibler |

## Contrôles (tactile)

- **Glisser à gauche de l'écran** : joystick de déplacement
- **Glisser à droite** : viser (viseur + trajectoire prévue)
- **Maintenir 🔥 TIR** : charger la puissance, relâcher pour tirer
- **⬆️ Saut**, **🎒 Armes**, **⏭ Passer**

Clavier (test desktop) : `←/→` ou `A/D` marcher · souris viser · `Espace` (maintenir) tirer · `W` sauter · `1-6` armes · `N` passer.

## IA

3 niveaux de difficulté. L'IA simule de vraies trajectoires (vent et gravité inclus)
pour choisir ses tirs, se déplace vers ses cibles et adapte ses armes à la distance.

## Tests

Harnais headless Node (stubs DOM/Canvas) validant physique, tirs, noyades, IA et fin de partie :

```bash
node test-harness.js
```

## Structure

```
index.html      — page + HUD + menus
style.css       — interface tactile (safe-area, paysage)
game.js         — moteur complet (terrain, physique, IA, armes, sons, rendu)
test-harness.js — harnais de test headless Node
test-snippet.js — scénarios de test injectés dans le jeu
```
