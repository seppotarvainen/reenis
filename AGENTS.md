# Reeniksen tekninen kuvaus

## Rakenne ja kehitys

Reenis on staattinen selainohjelma. `dist/` on käsin ylläpidetty lähdekoodi. Ohjelmassa on natiivit ES-moduulit, Web Audio, Canvas ja SVG. Google Identity Services ja Google Picker ladataan tarvittaessa. Nodea käytetään tarkistuksiin ja julkaistavan kansion valmisteluun. Pakettiasennusta ja käännösvaihetta ei tarvita.

| Tiedostot | Vastuu |
| --- | --- |
| `index.html`, `style.css`, `app.mjs` | Käyttöliittymä, tapahtumat, sovelluksen tila, näkymien päivitys ja URL-reititys |
| `drive.mjs`, `config.mjs`, `song-files.mjs` | Google OAuth, Picker, Drive API, tiedostomuodot ja biisikansioiden tulkinta |
| `chart.mjs`, `chart-edit.mjs`, `chart-quick.mjs`, `lyric-layout.mjs`, `section-links.mjs` | Sointusivun jäsennys, koko sivun editori, pikamuokkaus, sanojen asettelu ja osioiden synkronointi |
| `audio.mjs`, `stretch.mjs`, `practice.mjs` | Raidat, toisto, miksaus, tempon hidastus, playhead, silmukka ja sisäänlasku |
| `midi.mjs`, `score.mjs` | MIDI:n luku ja SVG-nuottinäkymä |
| `ensemble.mjs` | Yhteissoiton Drive-viestit, ajastettu aloitus ja osallistujien näkymän synkronointi |

Käynnistä paikallinen HTTP-palvelin README:n mukaan. Aja `node --test tests/*.test.mjs` ja `node --check` muuttuneille moduuleille. Kokeile selaimessa demoa sekä toiminnon normaalia käyttöreittiä. Drive- ja MIDI-muutoksissa tarkista myös sivun päivitys ja saman kappaleen avaaminen uudelleen. Pidä sovellus lähtökohtaisesti staattisena.

Julkaisupatchin ZIP sisältää ainoastaan muuttuneet tiedostot alkuperäisillä suhteellisilla poluilla. Käyttäjä kopioi tiedostot käsin. Jätä asennusskriptit, `.env`, `.env.*` ja `site-build/` pois paketista.

## Drive ja tallennus

- Bändin pääkansion suorissa alikansioissa ovat biisit. Kansion nimestä muodostuu biisin nimi korvaamalla alaviivat välilyönneillä. Äänitiedostot ovat erillisiä raitoja. Saman tiedostonimivarren `.mid` tai `.midi` liittyy raitaan automaattisesti. `config.json` voi ohittaa MIDI-kytkennän.
- `config.json` sisältää valinnaiset `bpm`, `meter`, `unit`, `offset` ja `barsPerRow` sekä `tracks`-olion. Puuttuva tai `null`-arvoinen `barsPerRow` käyttää näytössä sointusivun alkuperäisiä rivejä ja Docs-viennissä kahta tahtia rivillä. Arvot 1, 2 ja 4 ryhmittelevät tahdit osioittain. Rivitys tallennetaan asetuksiin. `tracks` käyttää äänitiedoston nimeä avaimena ja tukee kenttiä `name`, `icon`, `color` ja `midi`. MIDI-arvo `null` estää automaattisen kytkennän.
- Uusi biisikansio saa `appProperties`-arvot `published: 'false'` ja `reenisDraftOwner` ennen tiedostojen tuontia. Tekijä tunnistetaan Drive API:n `about.user.permissionId`-arvolla. Puuttuva `published` tarkoittaa julkaistua biisiä. Suodata luonnokset myös suoria linkkejä ja Pickeristä valittuja kansioita avattaessa. Julkaisu päivittää kansion arvoksi `published: 'true'` ja poistaa tekijämerkinnän. Driven jako-oikeudet säilyvät ennallaan.
- Valinnainen `trackOrder` on äänitiedostojen Drive-tunnisteiden taulukko. Listalta puuttuvat raidat näkyvät lopussa. Raidan poisto siirtää äänitiedoston roskakoriin ja poistaa sen järjestys- ja raita-asetukset. MIDI-tiedosto säilyy erillisenä tiedostona.
- Sointusivun lukujärjestys on `sheet.reenis.json`, `sanat.md`, `sanat.txt`. Varsinainen tallennus käyttää JSON-muotoa `{ "version": 1, "chart": "..." }`. Tekstitiedostot toimivat lähtöaineistona ensimmäiseen tallennukseen asti. Säilytä tallennuksessa tiedostotunnisteen ja version tarkistus. Jos sheetin versionumero poikkeaa, tarkista tallennettu sisältö ennen kirjoitusta.
- OAuth pyytää samalla kertaa sekä `drive.file`- että `drive.readonly`-luvat. Jälkimmäinen kattaa koko Driven lukemisen. Valittu kansio säilyy localStoragessa. Lyhytikäinen käyttöoikeustunnus säilyy sessionStoragessa tai käyttäjän erikseen valitessa omalla laitteella localStoragessa. Kaikki saman originin sivut jakavat localStoragen. Älä tallenna refresh tokenia tai liitä tunnuksia offline-kopioihin. Uusinta tapahtuu käyttäjän toiminnolla. Julkaisuun valmistellut Google-asetukset luetaan `config.mjs`:stä.
- `offline.mjs` tallentaa julkaistun biisin ja luettelotiedon samaan IndexedDB-transaktioon. Laitteen kopiot ovat kaikkien saman selainprofiilin käyttäjien avattavissa ilman kirjautumista. Kopion voi päivittää tai poistaa käsin. `scripts/prepare-site.mjs` lisää `sw.js`:ään julkaisun tiedostolistan. Service worker säilyttää vain sovelluksen staattiset tiedostot. Testaa julkaisu HTTPS-osoitteesta tai localhostissa avaamalla aiemmin tallennettu biisi uudessa ikkunassa lentotilassa.

## Sointusivu ja ajastus

Tuonnissa `# Otsikko` aloittaa osion, `|` erottaa tahdit ja `[Am]` merkitsee soinnun. Rivinvaihto voi myös aloittaa uuden tahtirivin. Vanhojen sheetien välilyöntiajoitus ja `_`-iskuerotin pysyvät luettavina.

Sovelluksen `chart`-tekstissä HTML-kommentit säilyttävät metatiedot. `reenis:timing` sitoo sanoituksen merkkipaikkoja tahdin iskuihin ja tallentaa soinnuille omat iskupaikat. Isku 1 on tahdin alku. Arvo 1,5 on puolikas isku sen jälkeen. Normalisoi sanojen ajoitus samojen sana- ja tavurajojen mukaan molemmissa editoreissa ja näytössä. Tavuviiva sallii tavun siirtämisen erikseen. `reenis:tag` tallentaa osion tunnisteen, ja `reenis:section` pitää kirjaa osiokopioista. Sointujen päivitys tunnisteella koskee vastaavia tahteja ja säilyttää kohteen sanat.

Toiston paikat, silmukat ja kappaleen pituus lasketaan alkuperäisen äänen ajassa. Hidastus muuttaa soittimen puskureita ja ajan etenemisnopeutta. Tahtien kesto lasketaan temposta, tahtilajista ja BPM:n sykearvosta. Biisin `offset` on ensimmäisen tahdin alku sekunteina.

Otsikkoa seuraava `<!-- reenis:repeat 4 -->` kertoo osion toistokerrat yhteensä. Tahdin alkuun kirjoitettu `{3/4}` vaihtaa tahtilajin siihen saakka, kunnes tulee seuraava tahtilajimerkintä. Ennen ensimmäistä merkintää pätee biisin oletustahtilaji. Tahtikohtaiset `@1:`, `@2:` ja `@3:` erottavat ensimmäisen ja myöhempien kierrosten sanat. Soinnut tallennetaan ensimmäisen kierroksen yhteyteen. Puuttuva säkeistöversio käyttää ensimmäisen kierroksen sanoja. `chartTimeline` yhdistää äänitteen sekunnit ja kertauskierrokset kirjoitettuihin tahteihin. Sointusivun pikamuokkaus käyttää kirjoitettujen tahtien indeksejä. MIDI-nuotit, osiosilmukat ja playhead käyttävät äänitteen aikajanaa.

`transpose.mjs` käsittelee sointujen perus- ja bassosävelet. Treeninäkymän siirto tallentuu selaimeen biisikohtaisesti ja treeninäkymän sävelnimet selaimen yhteisenä valintana. Sointusivu ja Google Docs -vienti käyttävät jaettua lähdettä. Muokkausnäkymän transponointi muuttaa luonnosta ja tallentuu jaettuun lähteeseen sointusivun normaalilla tallennuksella.

## Yhteissoitto ja osoitteet

Pääkansiossa on yksi yhteinen `_reenis/sessiot/sessio.json`. Ohjaaja kirjoittaa siihen tilan ja tulevan aloitusajan. Osallistujat pollaavat tiedostoa ja laskevat playheadin ja äänen toistokohdan aloitusajasta laitteen järjestelmäkellon perusteella. Ajan kulkua mitataan monotonisella kellolla. Drive-päivitysten vastaanottoaika kertoo yhteyden tuoreudesta. Osallistujan raidat mykistetään liittyessä, ja oman mikserin muutokset kuuluvat vain omalla laitteella. Erillinen osallistujan `Player` seuraa ohjaajan toistoa, tempoa ja silmukan ajastusta. Sisäänlaskun klikki kuuluu ohjaajan laitteelta. Sessio ja biisi noudattavat Drive-oikeuksia.

Biisilinkki on `/<bändikansion-ID>/<biisin-nimi>`, mahdollisen GitHub Pages -repositorion polun alla. `?biisi=<biisikansion-ID>` toimii myös tunnistehaussa ja erottaa tarvittaessa samannimiset biisit. `#yhteissoitto=...` välittää sessiotiedoston tunnisteen ja `#nuotit` avaa nuottinäkymän. Säilytä julkaisupolun etuliite ja URL:n muut parametrit reittiä muuttaessa. `index.html` laskee suorien polkujen suhteellisten resurssien juuren ennen CSS:n ja moduulin latausta. GitHub Pages -työnkulku ei tarvitse ChatGPT Sites -projektin tunnistetta.

Työnkulku `.github/workflows/pages.yml` tarkistaa syntaksin ja savutestit ennen julkaisua. Pull request -ajo tarkistaa koodin. Julkaisuajo kopioi lähteen `site-build/`-kansioon komennolla `node scripts/prepare-site.mjs` ja julkaisee sen. Komento lukee kolme nimettyä selainasetusta ensin ympäristömuuttujista ja sitten Gitin ohittamasta `.env.local`-tiedostosta. Se kirjoittaa asetukset luotuun `config.mjs`-tiedostoon JSON-muodossa ja lisää `404.html`-aloitussivun.
