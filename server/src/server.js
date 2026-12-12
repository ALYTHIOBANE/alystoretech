import { networkInterfaces } from 'node:os';
import { createApp } from './app.js';
import { seed, syncCatalog, migrateCurrency } from './seed.js';

if (seed()) {
  console.log('Première exécution : catalogue d’exemple créé.');
  if (!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD)) console.log('Aucun administrateur : créez votre compte sur la boutique, puis lancez « npm.cmd run admin -- votre@email.com ».');
}
else {
  if (migrateCurrency()) console.log('Base convertie en francs CFA (XOF).');
  const added = syncCatalog();
  if (added) console.log(`${added} nouvelle(s) catégorie(s) ou produit(s) d’exemple ajouté(s).`);
}

const port = Number(process.env.PORT) || 4000;
// Port web standard (80) facultatif : l'adresse s'écrit alors sans « :4000 » (http://alythiobane.sn).
const httpPort = Number(process.env.PORT_HTTP) || 0;
// Nom du site sur ce PC (déclaré dans le fichier hosts de Windows), sinon localhost.
const siteHost = process.env.SITE_HOST || 'localhost';
const url = (p) => `http://${siteHost}${p === 80 ? '' : `:${p}`}`;

const app = createApp();
app.listen(port, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  console.log(`ALYSTORETECH en ligne :`);
  if (process.env.PUBLIC_URL) console.log(`  Adresse publique  ${process.env.PUBLIC_URL}`);
  console.log(`  Boutique      ${url(port)}`);
  console.log(`  Back office   ${url(port)}/admin`);
  if (lan) console.log(`  Réseau local  http://${lan}:${port}  (adresse à mettre dans l’application mobile)`);
});

if (httpPort && httpPort !== port) {
  app.listen(httpPort, '0.0.0.0')
    .on('listening', () => console.log(`  Aussi sur     ${url(httpPort)}  ·  back office ${url(httpPort)}/admin`))
    .on('error', (e) => console.warn(`  Port ${httpPort} indisponible (${e.code}) : utilisez ${url(port)}`));
}
