# ALYSTORETECH

Boutique en ligne d’ordinateurs portables, de tablettes, d’iPad et d’accessoires, avec son back office et son application mobile iOS / Android. Vente au **Sénégal**, prix en **francs CFA (XOF)**, TVA 18 %, produits visibles en **3D**.

| Partie | Dossier | Technologie |
| --- | --- | --- |
| API + base de données | `server/src` | Node.js 26, Express 5, SQLite intégré à Node (`node:sqlite`) |
| Site boutique | `server/public` | HTML, CSS, JavaScript (aucune compilation), three.js pour la 3D |
| Back office | `server/public/admin` | HTML, JavaScript |
| Application mobile | `mobile` | Expo SDK 58 / React Native, expo-gl + three.js pour la 3D |

> **Version de démonstration.** Les paiements sont simulés (aucun débit réel) et les e-mails ne sont pas encore envoyés. Le catalogue (20 produits dans 4 catégories) est un exemple : prix et stocks indicatifs.

## 1. Lancer le site et le back office

```powershell
cd server
copy .env.example .env      # une seule fois
npm install                 # une seule fois
npm start
```

- Boutique : http://alythiobane.sn (ou http://localhost:4000)
- Back office : http://alythiobane.sn/admin — connexion avec un compte administrateur (votre e-mail et votre mot de passe). Un administrateur connecté sur la boutique voit aussi un bouton « Back office » en haut de page ; lien « Espace administrateur » dans le pied de page.
- Donner les droits d’administrateur à un compte créé sur la boutique : `npm.cmd run admin -- adresse@exemple.com` (les retirer : ajouter `--retirer`), ou depuis le back office › Clients et comptes › Modifier › Rôle.
- L’adresse alythiobane.sn ne fonctionne que sur ce PC : elle est déclarée dans le fichier hosts de Windows par `scripts/domaine-local.ps1` (à lancer une fois en administrateur ; déjà fait sur ce PC). Le serveur écoute aussi sur le port 80 (`PORT_HTTP=80` et `SITE_HOST=alythiobane.sn` dans `server/.env`) ; le port 4000 reste utilisé par l’application mobile.
- Code promo de test : `BIENVENUE5` (−5 %)
- Une base créée avant le passage au franc CFA est convertie automatiquement au démarrage (parité fixe 1 € = 655,957 FCFA ; les produits d’exemple reprennent leurs prix FCFA).

Autres commandes :

| Commande | Effet |
| --- | --- |
| `npm run dev` | Redémarre le serveur à chaque modification du code |
| `npm test` | Lance les tests de l’API |
| `npm run seed` | **Efface** la base (commandes et comptes compris, le vôtre aussi) et recharge le catalogue d’exemple ; recréez ensuite votre compte puis `npm.cmd run admin -- votre@email.com` |

## 2. Lancer l’application mobile

1. Installez **Expo Go** sur le téléphone (App Store ou Google Play).
2. Le serveur doit tourner (étape 1). Le téléphone doit être sur **le même Wi-Fi** que le PC.
3. Vérifiez l’adresse du PC dans `mobile/src/config.js`. Le serveur l’affiche au démarrage (ligne « Réseau local »). Elle se change aussi dans l’application : Compte › Serveur.
4. Lancez :

```powershell
cd mobile
npm install     # une seule fois
npx expo start
```

5. Scannez le QR code affiché avec l’appareil photo (iPhone) ou avec Expo Go (Android).

Aperçu dans le navigateur : `npx expo start --web`.

## 3. Fonctions réalisées

**3D et relief** : scène 3D animée en page d’accueil (portable, tablette, iPad, accessoires qui suivent la souris), visionneuse 3D sur chaque fiche produit (rotation à la souris ou au doigt, zoom, ouverture et fermeture de l’écran des portables, rotation automatique), cartes qui s’inclinent sous le pointeur avec un reflet, boutons qui s’enfoncent au clic. Les modèles sont construits en code dans `server/public/js/models3d.js` (aucun fichier 3D à télécharger) ; leur couleur se règle dans le back office. Sans WebGL, les illustrations 2D s’affichent à la place. Ce fichier est recopié dans `mobile/src/models3d.js` : après une modification, recopiez-le.

**Boutique web** : accueil, catalogue par catégorie, recherche, filtres de prix, tri, fiche produit (caractéristiques, options : extension de garantie, assurance casse, configuration, housse, coque, stylet, clavier), comparateur (4 produits), panier, code promo, 3 modes de livraison (retrait en boutique à Dakar, livraison à domicile à Dakar en 24 h à 2 000 FCFA, offerte dès 100 000 FCFA, livraison en régions en 48 à 72 h à 5 000 FCFA), paiement Wave, Orange Money, carte, paiement à la livraison ou virement, commande avec ou sans compte, acceptation des CGV, bouton « Commande avec obligation de paiement », demande de devis (entreprises, écoles), compte client (commandes et suivi, « Mes appareils » avec n° de série et garantie, SAV, devis, profil), pages légales à compléter.

**Paiement en ligne (Wave, Orange Money, Free Money, carte)** : Wave est branché en direct sur l’API Wave Business (Checkout), et Orange Money, Free Money et la carte bancaire passent par PayDunya (qui peut aussi traiter Wave si vous n’avez pas de clé Wave). Le client est envoyé sur la page sécurisée de l’opérateur, puis revient sur la page de confirmation. La commande n’est marquée « Payée » qu’après une vérification faite par le serveur auprès de l’opérateur, et seulement si le montant payé est exactement le total ; sinon elle passe en « Montant à vérifier ». Les notifications de Wave (webhook signé) et de PayDunya (IPN) mettent aussi la commande à jour si le client ferme la page. Si le paiement échoue ou est annulé, la commande est gardée et le client peut réessayer (bouton « Payer », sur le site et dans l’application). Sans clé dans `server/.env`, le site reste en simulation (aucun argent réel). Réglages : voir `server/.env.example` (WAVE_API_KEY, WAVE_WEBHOOK_SECRET, PAYDUNYA_MASTER_KEY, PAYDUNYA_PRIVATE_KEY, PAYDUNYA_TOKEN, PAYDUNYA_MODE, PUBLIC_URL). Code : `server/src/payments.js`.

**QR codes des appareils** : chaque n° de série a son QR code (`/api/qr/<n° de série>.svg` ou `.png`), affiché sur le détail de commande (facture) côté client et dans le back office, dans « Mes appareils » sur le site et dans l’application (bouton « QR code »). Il contient l’adresse `…/#/appareil?code=<n° de série>` : l’appareil photo de n’importe quel téléphone ouvre la fiche du produit, et le scanner de l’application en extrait le n° de série. Le serveur ne génère un QR code que pour un n° de série ou une référence existants. L’impression d’une commande depuis le back office n’imprime plus que la facture.

**Photos des produits** : dans le back office, Produits › Modifier › « Photos du produit » (jusqu’à 8 photos JPEG, PNG ou WebP de 8 Mo max, la première étant la photo principale) et Catégories › Photo (une photo d’illustration par catégorie, avec son crédit). Un produit sans photo affiche la photo de sa catégorie avec la mention « Photo d’illustration, non contractuelle », sinon le dessin et la vue 3D. Sur la fiche produit, boutons « Photos » / « Vue 3D » et vignettes. Les photos sont enregistrées dans `server/data/uploads` : à sauvegarder avec la base. Utilisez des photos dont vous avez les droits (fournisseur, distributeur, vos propres photos, ou licence libre comme CC0).

**Contact WhatsApp et e-mail** : page « Nous contacter » (`#/contact`) avec un formulaire qui prépare le message puis l’ouvre dans WhatsApp ou dans la messagerie, bouton « Une question sur ce produit ? » sur chaque fiche (message prérempli avec le produit), lien d’aide dans le panier, bouton WhatsApp flottant sur ordinateur et tablette, onglet Contact sur téléphone, bloc « Nous contacter » dans l’application. Les coordonnées (WhatsApp +221 77 353 37 98, alythiobane2000@gmail.com, Dakar) se changent dans le back office, rubrique « Contenu du site » ; `CONTACT_WHATSAPP`, `CONTACT_EMAIL`, `CONTACT_CITY` dans `server/.env` ne servent que de valeurs de départ.

**Interface responsive** : sur téléphone, en-tête compact, barre de navigation en bas (Accueil, Catalogue, Panier, Compte, Contact), produits sur deux colonnes, filtres repliables, barre fixe « Ajouter » sur la fiche produit et « Commander » dans le panier, champs en 16 px (pas de zoom automatique sur iPhone), visionneuse 3D qui laisse défiler la page. Vérifié sans débordement de 320 px à 1280 px. Pied de page : boutique, aide et services, coordonnées, moyens de paiement, liens légaux.

**Back office** (gestion complète du site) : tableau de bord (CA, panier moyen, stocks bas, meilleures ventes) ; commandes (statut, n° de suivi, virement reçu, facture imprimable) ; produits (création, modification, stock modifiable dans la liste, désactivation et réactivation, suppression définitive d’un produit jamais commandé, recherche et filtres) ; catégories (création, modification, suppression si vide) ; codes promo (création, remise, date de fin, activation, suppression, nombre d’utilisations) ; devis et SAV (réponse, statut, suppression) ; clients et comptes (modification, passage en administrateur, suppression d’un compte sans commande, export CSV) ; **contenu du site** : coordonnées WhatsApp / e-mail / ville, bandeau, titre et texte de l’accueil, texte du pied de page, frais de livraison (Dakar, seuil de gratuité, régions), pages CGV, mentions légales et confidentialité. Les commandes ne se suppriment pas (factures) : on les annule, ce qui remet le stock.

**Application mobile** : scène 3D d’accueil, catalogue et recherche, fiche produit avec visionneuse 3D, panier et commande partagés avec l’API, recherche d’un appareil par n° de série saisi ou scanné avec la caméra (QR code ou code-barres de l’étiquette ; un QR peut contenir le code seul ou une adresse web qui le contient), mes appareils (garantie, fiche, déclaration de panne), SAV, devis, compte et historique des commandes. Le client reste connecté après la fermeture de l’application : la session et l’adresse du serveur sont enregistrées dans le stockage sécurisé du téléphone (trousseau iOS, Keystore Android ; `localStorage` dans l’aperçu web), puis vérifiées auprès du serveur au lancement. Côté serveur, une session dure 30 jours et se prolonge automatiquement tant que le client utilise le site ou l’application.

## 4. Reste à faire avant la mise en ligne

- Paiements : ouvrir un compte Wave Business (clé API « Checkout ») et un compte PayDunya (application en mode test, puis en production), mettre les clés dans `server/.env`, déclarer l’adresse du webhook Wave (`https://VOTRE-SITE/api/payments/wave/webhook`), puis faire un vrai petit paiement de bout en bout. Le site doit être en ligne en **https** avec `PUBLIC_URL` renseignée : Wave refuse les adresses de retour en http, et les opérateurs ne peuvent pas joindre un PC local.
- Vérifier les prix d’exemple en FCFA et les frais de livraison (`server/src/pricing.js`).
- Tester la 3D de l’application sur de vrais téléphones Android et iPhone (elle n’a été vérifiée que dans l’aperçu web).
- Optionnel : remplacer les modèles 3D simplifiés par de vrais modèles (fichiers glTF fournis par les marques ou réalisés par un graphiste 3D).
- Envoyer les e-mails (confirmation, expédition, mot de passe oublié) via un service d’e-mailing.
- Remplacer le catalogue d’exemple, ajouter les vraies photos produits.
- Faire rédiger les CGV, mentions légales et la politique de confidentialité.
- Acheter le nom de domaine alystoretech.com (libre au 12/12/2026), louer le serveur, puis suivre [deploiement/MISE-EN-LIGNE.md](deploiement/MISE-EN-LIGNE.md) ; publier l’application avec EAS (`npx eas-cli build`) sur l’App Store et Google Play.
- Application : notifications push. Tester le scan par la caméra sur de vrais téléphones (il n’a pas pu être essayé dans l’aperçu web, qui bloque la caméra).
- Renseigner `PUBLIC_URL` dans `server/.env` (adresse publique de la boutique) avant d’imprimer des QR codes : sinon ils contiennent l’adresse utilisée pour ouvrir la page (par exemple `localhost`).

## Mise en ligne

Pour rendre la boutique accessible partout (https, nom de domaine, sauvegardes) : voir [deploiement/MISE-EN-LIGNE.md](deploiement/MISE-EN-LIGNE.md).
