# reenis

Bändin treenisoitin, Drive-biisit, sanat ja soinnut, MIDI-näkymä ja yhteissoitto. Käyttöohje avautuu sovelluksen yläpalkin **?**-painikkeesta.

## Käynnistä paikallisesti

Luo Drive-käyttöä varten projektin juureen `.env.local` ja täytä kolme asetusta. Git ohittaa tiedoston. Demo toimii ilman asetustiedostoa.

```dotenv
REENIS_GOOGLE_CLIENT_ID=
REENIS_GOOGLE_PICKER_API_KEY=
REENIS_GOOGLE_PROJECT_NUMBER=
```

Aja repositorion juuressa komennot ja avaa [http://localhost:8000](http://localhost:8000).

```sh
node scripts/prepare-site.mjs && python3 -m http.server 8000 --bind localhost --directory site-build
```

Käytä Node 24:ää. Aja valmistelukomento uudelleen, kun muutat asetuksia tai sovelluskoodia. Drivea varten salli selaimen osoite Google Cloudissa. Paikallinen HTTP-palvelin tukee myös osoitetta `/?biisi=<biisikansion-ID>`. Suorat biisipolut tarvitsevat julkaisuympäristön reitityksen.

## Julkaise GitHub Pagesissa

1. Luo GitHub-repositorio ja vie ZIPin sisältö repositorion juureen. Ota mukaan myös piilotettu `.github`-kansio.
2. Valitse repositoriossa **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. Lisää asetukset kohdassa **Settings → Secrets and variables → Actions → Secrets**. Luo **New repository secret** -painikkeella `REENIS_GOOGLE_CLIENT_ID` (OAuth-asiakastunnus), `REENIS_GOOGLE_PICKER_API_KEY` (Picker-selainavain) ja `REENIS_GOOGLE_PROJECT_NUMBER` (Google Cloud -projektinumero). GitHub peittää näin arvot työnkulun lokeissa.
4. Vie tiedostot `main`-haaraan tai aja **Actions → Reenis CI and GitHub Pages → Run workflow** haaralle `main`. Sama työnkulku tarkistaa pull requestit automaattisesti. Julkaisuosoite näkyy työnkulun tuloksessa.
5. Salli uuden osoitteen alkuperä Google Cloudissa. Jos osoite on esimerkiksi `https://kayttaja.github.io/reenis/`, OAuthin **Authorized JavaScript origins** -kenttään tulee `https://kayttaja.github.io`. Lisää myös uuden sivuston viittaaja Picker-selainavaimen verkkosivurajoituksiin. Pidä avain rajattuna Google Picker APIin.
6. Ota Google-projektissa käyttöön **Google Drive API** ja **Google Picker API**. Jos OAuth-sovellus on ulkoinen ja testitilassa, lisää bändikaverien Google-tilit testikäyttäjiksi. Jaa myös bändin pääkansio samoille tileille. Katseluoikeus riittää valmiin biisin treenaamiseen, ja tallentaminen vaatii muokkausoikeuden.

Kolme selainasetusta kirjoitetaan vain rakennettuun `site-build/config.mjs`-tiedostoon. Bändikaverit kirjautuvat omalla Google-tilillään. Selain lataa nämä asetukset tiedostosta, joten rajaa Picker-avain Google Picker APIin ja sallittuihin verkkosivustoihin. OAuthin Client secret kuuluu selainjakelun ulkopuolelle.

GitHub Free vaatii Pages-julkaisulle julkisen repositorion. Jos haluat pitää lähdekoodin yksityisessä repossa, voit julkaista valmistellun `site-build/`-kansion erikseen esimerkiksi Cloudflare Pages Direct Uploadilla.

GitHub Pagesin julkaisu käyttää luotua `404.html`-sivua, jotta suora biisilinkki avaa sovelluksen nykyisellä polulla. GitHub Pages palauttaa tällaisesta suorasta pyynnöstä HTTP 404 -tilakoodin, vaikka sovellus aukeaa normaalisti. Cloudflare Pages käyttää mukana toimitettuja `_redirects`-sääntöjä näille osoitteille.

Tarkistukset voi ajaa paikallisesti komennolla `node --test tests/*.test.mjs`. Katso [AGENTS.md](AGENTS.md) ennen tallennuksen, toiston tai reitityksen muuttamista.
