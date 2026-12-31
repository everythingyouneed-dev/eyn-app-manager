# Een versie online zetten

```
privé-repo van de app ──(release v2.0.1)──▶ workflow Publish ──▶ release hier + catalog.json ──▶ App Manager, website en updates in de apps
                                              ▲
                          EYN App Manager Admin (of met de hand onder Actions)
```

De workflow haalt de APK op, controleert de pakketnaam, de versie en de versionCode, ondertekent hem met de vaste sleutel, maakt een release `<app>-v<versie>` en vult de catalogus aan.

| Actie | Wat |
| --- | --- |
| `publish` | Online zetten, nu of vanaf een tijdstip (`from`). |
| `reschedule` | Een ander tijdstip voor een versie. |
| `withdraw` | Een versie intrekken. De release wordt een concept op GitHub. Wie ze al heeft, houdt ze. |
| `force`, `unforce` | Een versie verplicht maken, of niet meer. Bij `publish` kan het meteen, met het vinkje `forced`. |
| `private`, `unprivate` | Een app alleen met een downloadcode geven, of weer aan iedereen. |
| `hide`, `show` | Een hele app verbergen of tonen. |

Een geplande versie toont de App Manager pas vanaf haar tijdstip. De release staat wel meteen op GitHub, dus wie daar kijkt ziet ze eerder.

## Updates en verplichte versies

De apps werken zichzelf niet bij. Ze lezen `catalog.json`, melden dat er een nieuwe versie is en openen de App Manager (`eyn-apps://<app>`), die downloadt en installeert. Staat de App Manager niet op de gsm, dan openen ze https://everythingyouneed.dev/app/.

Is een versie verplicht (`"forced": true`), dan blokkeert de app haar schermen voor wie een oudere versie heeft, tot die bijgewerkt is. Dat geldt ook als er daarna nog een gewone versie komt. Zet het weer uit met `unforce` of trek de versie in, en de app gaat weer open.

## Privé-apps

Een privé-app staat in niemands lijst. Onderaan *Instellingen* in de App Manager staat klein **Ik heb een code**; met een juiste code verschijnt de app.

- Het bestand staat versleuteld in een release `p-…`. De gewone release wordt een concept.
- De sleutel en de codes staan in de Cloudflare-worker van everythingyouneed.dev (`/api/apps/` in `cloudflare/workers/multi-language.js`). De workflow meldt zich daar met een OIDC-token van GitHub, dus zonder geheim.
- Een code telt één keer per gsm. Updates tellen niet mee. Verwijder je een code, dan krijgt wie hem gebruikte geen nieuwe versies meer; wat al geïnstalleerd is, blijft werken.
- De naam van een privé-app is wel te vinden voor wie deze repo doorzoekt (catalogus, geschiedenis, workflows). Het bestand niet.

Codes maken en bekijken doe je in EYN Admin.

## Eenmalig instellen

Open een Codespace van deze repo (kan op je gsm) en voer dit uit:

```sh
bash scripts/geheimen.sh
```

Het script maakt de sleutel, vraagt het token en zet de geheimen op GitHub. **Bewaar `eyn-sleutel.p12` daarna op een veilige plek**: raakt die kwijt, dan kan niemand onze apps nog bijwerken.

| Geheim | Wat |
| --- | --- |
| `SIGNING_KEY` | De sleutel van de App Manager, EYN Pass, Phone Flows, Discipline, File Drop en EYN Admin, als base64. Staat ook in `website`. |
| `SOURCE_TOKEN` | Fine-grained token met **Contents: read** op `phone-flows`, `discipline`, `eyn-pass`, `file-drop`, `trip-planner` en `study`. Zo mag deze repo hun releases lezen. |
| `KEY_PASSWORD`, `KEY_ALIAS` | Alleen als je het wachtwoord of de alias van `SIGNING_KEY` verandert. |

Listen Together houdt zijn eigen sleutel (`"sign": "keep"`) en staat in een openbare repo: daarvoor is niets hiervan nodig.

Phone Flows 1.0 (nog met Flutter) had een andere sleutel. Wie die versie heeft, moet ze eerst verwijderen; de App Manager toont dan *Vervangen*.

## Een app toevoegen

1. Zet hem in `catalog/catalog.json` met een icoon in `catalog/icons/`, teksten in vijf talen (voor de website; de app toont het Engels) en `"releases": []`.
2. Zet zijn id bij `options` in `.github/workflows/publish.yml`.
3. Geef `SOURCE_TOKEN` leesrechten op de repo.

De repo van de app moet releases maken met een tag `v1.2.3` en een APK erin.
