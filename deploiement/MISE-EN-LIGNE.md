# Mettre ALYSTORETECH en ligne

Objectif : la boutique accessible partout (4G, Wi-Fi, iPhone, Android) à l'adresse
**https://alystoretech.com**, sans que votre PC reste allumé.

Il faut trois choses, que vous seul pouvez acheter : un **serveur**, un **nom de domaine**, et 20 minutes.
Le reste (installation, https, sauvegardes) est automatique.

---

## 1. Louer un serveur (VPS)

Conseillé : **OVHcloud VPS-1**, localisation **France**, système **Ubuntu 24.04**, sans option
(environ 3 000 FCFA par mois). Tout autre VPS sous Ubuntu 24.04 convient aussi.

À la commande, notez :
- l'**adresse IP** du serveur (ex. `51.75.12.34`) ;
- le **mot de passe root** (ou ajoutez votre clé SSH).

> Un hébergement « mutualisé » classique (pour sites PHP) ne convient pas : il faut un VPS.

## 2. Acheter le nom de domaine

Achetez **alystoretech.com** chez OVHcloud, avec le même compte que le VPS
(ou chez n'importe quel registraire : un .com n'a aucune condition, environ 10 à 15 € par an).

Une fois le VPS prêt, dans l'espace client (Noms de domaine › alystoretech.com › Zone DNS),
créez ou modifiez deux enregistrements **A** :

| Nom | Type | Valeur |
|-----|------|--------|
| `@` (le domaine seul) | A | l'adresse IP du serveur |
| `www` | A | l'adresse IP du serveur |

Comptez de quelques minutes à quelques heures avant que l'adresse fonctionne partout.

## 3. Première mise en ligne (une seule commande)

Sur le PC, dans le dossier ALYTHIOBANE, ouvrez PowerShell et lancez
(remplacez l'adresse IP, et le domaine s'il est différent) :

```powershell
powershell -ExecutionPolicy Bypass -File $HOME\Desktop\ALYTHIOBANE\deploiement\envoyer.ps1 -Serveur root@51.75.12.34 -Installer alystoretech.com -AvecDonnees
```

Le mot de passe du serveur est demandé plusieurs fois : c'est normal.
Le script :
1. installe sur le serveur Node.js, Caddy (https gratuit et renouvelé tout seul), le pare-feu et une sauvegarde chaque nuit ;
2. envoie le code de la boutique ;
3. envoie votre base actuelle (produits, clients, commandes, réglages, photos). Il demande de taper `oui` avant.

Ensuite, ouvrez **https://alystoretech.com** : c'est en ligne.
Le back office est à **https://alystoretech.com/admin**, avec votre compte habituel.

## 4. Mettre à jour la boutique plus tard

Après une modification sur le PC, envoyez seulement le code :

```powershell
powershell -ExecutionPolicy Bypass -File $HOME\Desktop\ALYTHIOBANE\deploiement\envoyer.ps1 -Serveur root@51.75.12.34
```

Les commandes, clients et produits **en ligne** sont conservés.
Si la nouvelle version ne démarre pas, le serveur revient tout seul à la précédente.

> N'utilisez plus `-AvecDonnees` une fois la boutique ouverte au public : cela remplacerait
> les commandes en ligne par la base du PC (une sauvegarde est tout de même faite avant).

## 5. Réglages et clés de paiement en ligne

Les réglages sont dans le fichier `/etc/alystoretech.env` du serveur. Pour le modifier :

```powershell
ssh root@51.75.12.34
```

puis sur le serveur : `nano /etc/alystoretech.env`, et après enregistrement : `systemctl restart alystoretech`.

C'est là que vous mettrez plus tard les clés Wave Business ou PayDunya (voir `server/.env.example`).
Les adresses de notification à déclarer chez eux :
- Wave : `https://alystoretech.com/api/payments/wave/webhook`
- PayDunya : `https://alystoretech.com/api/payments/paydunya/ipn`

## 6. Sauvegardes

Chaque nuit à 3 h 30, la base et les photos sont copiées dans `/var/backups/alystoretech`
(14 jours gardés). Pour en récupérer une sur le PC :

```powershell
scp root@51.75.12.34:/var/backups/alystoretech/base-2026-12-12.db .
```

## 7. Application mobile

L'application publiée utilise l'adresse écrite dans `mobile/src/config.js` (`https://alystoretech.com`).
Si vous choisissez un autre domaine, changez-la avant de fabriquer l'application.
En développement avec Expo Go, l'application continue d'utiliser votre PC automatiquement.

## En cas de souci

| Problème | Que faire |
|----------|-----------|
| La page ne s'ouvre pas | Vérifiez les enregistrements DNS (étape 2) ; attendez quelques heures après un changement. |
| « Certificat » ou https en erreur | Le DNS ne pointe pas encore vers le serveur. Caddy réessaie tout seul. |
| La boutique affiche une erreur | Sur le serveur : `journalctl -u alystoretech -n 50` montre les derniers messages. |
| Redémarrer la boutique | Sur le serveur : `systemctl restart alystoretech`. |
