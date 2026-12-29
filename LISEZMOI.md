# Pupitre – la partition qui tourne ses pages toute seule

Application web installable pour Galaxy Tab A9+ (Android, Chrome). Gratuite, sans compte, sans publicité, sans Internet une fois installée.

## 1. La mettre en ligne (une seule fois)

Le micro n'est autorisé que sur une adresse en `https`. GitHub Pages en donne une gratuitement.

1. Créer un dépôt **public** nommé `pupitre` sur GitHub et y envoyer ce dossier. Les partitions sont exclues par `.gitignore`.
2. Sur la page du dépôt : **Settings → Pages → Build and deployment**. Source : *Deploy from a branch*. Branche : `main`, dossier : `/docs`. Puis **Save**.
3. Attendre une à deux minutes. L'adresse s'affiche en haut de la même page : `https://<votre-compte>.github.io/pupitre/`.

Sans GitHub : déposer le dossier `docs` sur <https://app.netlify.com/drop>, qui donne aussi une adresse `https` gratuite (compte gratuit à créer pour la conserver).

**Pourquoi les partitions ne sont pas en ligne :** le site est visible de tous, et *No Time For Caution* et *Stay* sont protégés par le droit d'auteur. On les ajoute directement sur la tablette, où elles restent.

## 2. L'installer sur la tablette

1. Ouvrir l'adresse dans **Chrome** (pas Samsung Internet).
2. Toucher **Installer sur la tablette**, ou le menu ⋮ → **Ajouter à l'écran d'accueil → Installer**.
3. Lancer l'icône **Pupitre** une fois avec Internet. Quand les Réglages affichent « Prêt à fonctionner sans Internet », l'avion ou l'église sans réseau ne posent plus de problème.

## 3. Ajouter les partitions

1. Copier les fichiers du dossier `scores` vers les **Téléchargements** de la tablette : câble USB, Quick Share ou Google Drive.
2. Dans Pupitre : **Ajouter des partitions**, puis sélectionner tous les fichiers d'un coup (appui long sur le premier). L'explorateur de fichiers s'ouvre : si les partitions ne sont pas visibles, toucher ☰ en haut à gauche, puis **Téléchargements**.

Formats acceptés : MusicXML (`.musicxml`, `.mxl`, `.xml`), projet Pupitre (`.pupitre`), et PDF pour accompagner un MusicXML.

**Voir la partition exactement comme l'original (PDF)** : ajouter le PDF en même temps que le fichier MusicXML du même morceau, ou après. Pupitre retrouve tout seul le bon morceau et les bonnes pages, même au milieu d'un recueil (80 pages au maximum).
- L'écran montre alors les vraies pages du PDF. Le MusicXML reste indispensable : c'est lui qui donne les notes au curseur, à l'écoute et à la lecture. Un PDF seul ne suffit pas.
- Tablette debout : une page entière. Tablette couchée : la page est coupée entre deux lignes de musique. Le réglage *Taille de la partition* choisit entre page entière (*Petite*) et pleine largeur (*Grande*).
- Réglages, *Affichage de ce morceau* : passer du PDF d'origine à la partition redessinée. Le bouton ⋯ permet d'ajouter ou de retirer le PDF.
- Un PDF numérisé marche s'il est net et bien droit.

Le bouton ⋯ à côté d'un morceau permet de le renommer, d'en enregistrer une copie ou un fichier, ou de le supprimer. Désinstaller l'application ou effacer les données de Chrome supprime aussi les partitions ajoutées et leurs annotations : gardez les fichiers d'origine, et enregistrez dans un fichier les projets auxquels vous tenez.

## 4. S'en servir

**Mode Tempo (la partition mène)** : toucher la mesure de départ, régler le tempo, **Jouer**. Après le décompte, le curseur avance ; la page tourne un temps avant la fin (réglable de 0 à 4). Le tempo se change pendant le jeu.

**Mode Écoute (la partition écoute)** : toucher la mesure de départ, **Écouter**, autoriser le micro la première fois, puis jouer.
- La barre verte est le niveau du micro, le trait blanc le seuil. En jouant, le vert doit dépasser le trait. Sinon, augmenter la sensibilité.
- Le curseur devient jaune quand le suivi hésite. Toucher la bonne mesure le recale tout de suite.
- Le tempo choisi en mode Tempo sert de point de départ : le régler près de votre vitesse réelle aide les premières mesures.

**Mode Lecture (l'application joue le morceau)** : toucher la mesure de départ, puis **Entendre**. L'orgue est calculé par la tablette : aucun enregistrement, aucun Internet.
- Le curseur et les pages suivent. Toucher une autre mesure y fait sauter la lecture ; le tempo se change en direct.
- **Mains séparées** : les boutons **MG**, **MD** et **Pédale** allument ou éteignent chaque partie, même pendant la lecture. La portée d'une partie muette pâlit. Pratique pour jouer soi-même la partie éteinte.
- Les jeux suivent les nuances et les registrations écrites dans la partition. Dans les réglages, *Jeux de l'orgue* impose Doux, Fonds ou Tutti.
- Un morceau s'ouvre toujours en mode Tempo, pour ne jamais faire de bruit par surprise pendant un office.

**Annoter** : à l'arrêt, toucher le **crayon** à côté du numéro de mesure.
- **Crayon** et **Fluo** se dessinent au doigt ou au stylet, en quatre couleurs. **Texte** : toucher l'endroit voulu, puis choisir un doigté, un signe de pédale (∧ pointe, ∪ talon) ou écrire un mot. Un texte se déplace au doigt ; le toucher permet de le changer.
- **Gomme** efface un trait entier, **Annuler** revient en arrière, les flèches changent de page, **Terminé** rend le pupitre.
- Chaque annotation est accrochée à sa note : elle la suit si la taille ou l'orientation change. La partition elle-même n'est jamais modifiée.

**Projets** : annotations, tempo, jeux et points d'orgue s'enregistrent tout seuls, morceau par morceau. Réglages, puis **Enregistrer le projet…** :
- **Enregistrer une copie** crée un second projet dans la bibliothèque (par exemple une version par orgue).
- **Enregistrer dans un fichier** met partition, annotations et réglages dans un fichier `.pupitre`, rangé dans les Téléchargements. **Ajouter des partitions** le rouvre, sur cette tablette ou une autre.

**Réglages utiles** : *Demi-page* montre le haut de la page suivante pendant qu'on joue le bas de la page en cours. *Papier nuit* évite d'éclairer toute la tribune.

## 5. Pour modifier l'application

```
npm install          outils de test (une fois)
npm start            essai sur ce PC : http://localhost:8123
npm test             tous les tests automatiques (environ 2 min)
npm run test:orgue   suivi vérifié avec les tuyaux d'Oloron (échantillons de ce PC)
npm run build        à lancer avant chaque nouvelle mise en ligne
```

`docs/` est l'application publiée. `docs/js/core/` contient la lecture du MusicXML, l'horloge du mode Tempo et le suivi du mode Écoute, et l'orgue calculé du mode Lecture (`pipes.js`, `nuances.js`, `playlist.js`).

Gravure musicale : [Verovio](https://www.verovio.org) 6.4.1, licence LGPL-3.0.
