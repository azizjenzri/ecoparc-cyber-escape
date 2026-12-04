# ÉcoParc et l'opération Phénix

Nuit de l'Info 2026 · défi **Cyber Escape Challenge** (SupNum)

Une plateforme qui donne une seconde vie aux ordinateurs du lycée, et une nuit où son serveur se fait chiffrer. Le joueur a jusqu'à 8 h pour le récupérer.

> Version mise en page (imprimable en PDF) : `/docs/` sur l'application.

## 1. Le projet

**ÉcoParc** est l'application principale. C'est l'outil d'un lycée (fictif) qui récupère les vieux ordinateurs, les fait effacer et passer sous Linux par ses élèves, puis les donne aux familles et aux écoles du secteur. On y trouve un tableau de bord, l'inventaire des machines et un formulaire pour proposer un don.

Le mini-jeu ne vit pas à côté de l'application, il est dedans. Quand on ouvre ÉcoParc, un bandeau rouge annonce que le serveur a été chiffré cette nuit par un rançongiciel, GOLIATH. Les chiffres du tableau de bord sont masqués et l'inventaire est illisible. Pour tout débloquer, il faut passer par la section **Cyber Escape** et résoudre la mission. À la fin, l'inventaire réapparaît en clair pour ce joueur et le bandeau passe au vert avec son pseudo.

## 2. Comment ça se joue

Briefing → Rack 01 · Web (injection SQL) → Rack 02 · Réseau (tunnel DNS) → Rack 03 · Noyau (reverse + XOR) → serveur récupéré.

| Quoi | Comment |
|---|---|
| Accès | Le menu **Cyber Escape** de l'application (`/#/cyber-escape`). |
| La mission | Un briefing, puis une salle serveurs en 3D avec trois racks. Rouge = piraté, vert = réparé. On clique sur un rack (ou sur sa carte si la 3D ne marche pas sur l'appareil). |
| Répondre | Chaque énigme cache un flag `ECOPARC{...}`. On le colle dans le champ, le serveur répond tout de suite. |
| Ordre | Le rack suivant et ses fichiers ne sont envoyés qu'une fois le précédent réussi. |
| Indices | Trois par énigme, de plus en plus précis, 150 points chacun. |
| Score | 1000 par énigme, −150 par indice, −1 point toutes les 6 secondes. Classement des meilleurs scores. |
| Outils | Boîte à outils intégrée : Base64, hexadécimal, XOR, ROT13, décodage `\xNN`. Rien à installer. |

## 3. Comment c'est construit

Un seul serveur Node.js, sans framework, qui sert l'application et l'API du jeu.

- **Des réponses qu'on ne trouve pas dans la page** : les flags ne sont jamais envoyés au navigateur. Le serveur compare l'empreinte SHA-256 de la réponse.
- **Une progression qu'on ne peut pas trafiquer** : l'avancement tient dans un jeton signé (HMAC-SHA256). Le modifier le rend invalide. Il survit à un redémarrage du serveur.
- **Une vraie injection SQL, sans danger** : l'énigme 1 tourne sur une vraie base SQLite (sql.js, WebAssembly), créée en mémoire pour chaque tentative puis jetée. Les requêtes empilées ne passent pas.
- **Une interface de console** : le style reprend le Relic Interface System (angles coupés à 45°, graphite et ambre). Salle serveurs en three.js, simplifiée si l'utilisateur a réduit les animations.
- **Sécurité** : limite de tentatives par IP, validation des entrées, chemins de fichiers bloqués hors du dossier public.
- **Tests** : `npm test` joue la mission de bout en bout et vérifie qu'un jeton falsifié est refusé.

```
server/index.js      routes, fichiers statiques, limite de tentatives
server/puzzles.js    flags (hachés), indices, capture réseau, script du rançongiciel
server/sqli.js       la base SQLite jetable de l'énigme 1
server/token.js      jeton de partie signé
public/js/escape.js  la mission : briefing, énigmes, boîte à outils, victoire
public/js/scene3d.js la salle serveurs en 3D
test/escape.test.js  joue toute la mission via l'API
```

## 4. Solutions des énigmes

### 1 · Le panneau Goliath (Web Security)

La page de connexion des attaquants affiche en mode DEBUG la requête exacte :

```sql
SELECT username, role, note FROM operators WHERE username = '<identifiant>' AND password = '<mot de passe>'
```

1. Le compte admin est `test`, mot de passe `test` (identifiants volontairement faibles : on peut entrer directement).
2. Par injection : identifiant `test'--`, mot de passe quelconque. La requête devient `WHERE username = 'test'--' AND password = ...` et le mot de passe n'est plus vérifié.
3. Autre possibilité : `' OR '1'='1' --`, qui renvoie toutes les lignes.
4. La note de l'admin affiche le flag.

**Flag 1 : `ECOPARC{sql_1nj3ct10n_byp4ss}`**

À retenir : une requête préparée (`?`) aurait rendu l'apostrophe inoffensive.

### 2 · La capture de la nuit (Network Security, Digital Forensics)

Avant de chiffrer, le rançongiciel a fait sortir des données en les cachant dans des requêtes DNS.

1. Filtre `dns`, ou `ip.src==10.0.4.23 && dns`. Le serveur interroge `cmd.x.goliath-cdn.net`, puis des noms comme `00-686f7374…x.goliath-cdn.net`.
2. Les sous-domaines sont numérotés de `00-` à `04-`, la suite est de l'hexadécimal. On les met bout à bout dans l'ordre.
3. Boîte à outils, « Depuis Hex » :

```
host=SRV-ECOPARC-01|file=inventaire.db|flag=ECOPARC{dns_tunn3l_d3t3ct3d}
```

**Flag 2 : `ECOPARC{dns_tunn3l_d3t3ct3d}`**. On garde le nom de la machine, `SRV-ECOPARC-01`, pour l'énigme 3.

À retenir : des requêtes en rafale vers des sous-domaines bizarres, ça se repère avec des logs DNS.

### 3 · Le cœur de Goliath (Reverse Engineering, Cryptography)

1. « Décoder \xNN » sur le tableau `_0x4f2a` : `split`, `reverse`, `join`, `toLowerCase`, `charCodeAt`, `-`, `length`.
2. `_0xk(h)` = `h.split('-').reverse().join('').toLowerCase()`. `_0xl` fait un XOR avec cette clé puis encode en Base64. La clé part de `os.hostname()`.
3. `SRV-ECOPARC-01` → `["SRV","ECOPARC","01"]` → `01ECOPARCSRV` → **`01ecoparcsrv`**.
4. Boîte à outils : coller `master.enc`, « Depuis Base64 », puis « XOR » avec la clé :

```
MASTER_KEY=ECOPARC{g0l14th_k3y_r3c0v3r3d}
```

**Flag 3 : `ECOPARC{g0l14th_k3y_r3c0v3r3d}`**. L'inventaire d'ÉcoParc redevient lisible.

À retenir : une clé fabriquée à partir d'une info connue se devine, et une sauvegarde hors ligne rend la rançon inutile.

## 5. Le défi, point par point

| Demandé | Où le trouver |
|---|---|
| Section « Cyber Escape Challenge » dans l'application | Menu Cyber Escape d'ÉcoParc |
| Mission de deux ou trois énigmes | Trois énigmes enchaînées, objectif : récupérer le serveur avant 8 h |
| Proposer une réponse et savoir si c'est bon | Champ de flag vérifié par le serveur, réponse immédiate |
| Lien avec l'application principale | Le jeu part d'un incident sur ÉcoParc, et le réussir débloque ses données |
| Bonus graphismes 2D/3D | Salle serveurs 3D interactive, racks qui changent de couleur, animation de fin |
| Catégories | Web Security, Network Security, Digital Forensics, Reverse Engineering, Cryptography |

## 6. Lancer et déployer

```
npm install
npm start      # http://localhost:3000
npm test
```

Variables : `PORT`, `ESCAPE_SECRET` (à changer en production, il signe les jetons), `LEADERBOARD_FILE`. Hébergeur Node quelconque (Render, Railway, Fly.io…) : `npm install` pour construire, `npm start` pour démarrer.

## 7. Crédits

Interface inspirée du **Relic Interface System v2.8** de yuzushi-dev ([github.com/yuzushi-dev/relic-interface-system](https://github.com/yuzushi-dev/relic-interface-system)), licence MIT, et de sa version Figma Community (CC BY 4.0). 3D : three.js (MIT). Base de l'énigme 1 : sql.js (MIT). Le lycée, le serveur, le rançongiciel et les adresses IP sont inventés.
