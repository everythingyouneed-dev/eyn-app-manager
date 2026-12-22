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
| `hide`, `show` | Een hele app verbergen of tonen. |

Een geplande versie toont de App Manager pas vanaf haar tijdstip. De release staat wel meteen op GitHub, dus wie daar kijkt ziet ze eerder.

## Eenmalig instellen

Onder *Settings, Secrets and variables, Actions*:

| Geheim | Wat |
| --- | --- |
| `SOURCE_TOKEN` | Fine-grained token met **Contents: read** op `phone-flows` en `discipline`. Zo mag deze repo hun releases lezen. |
| `SIGNING_KEY` | De sleutel `~/eyn-release.jks` als base64: `base64 -w0 ~/eyn-release.jks`. Phone Flows 1.0 is ermee ondertekend; met een andere sleutel kunnen gebruikers niet bijwerken, dus *Publish* weigert die. |
| `KEY_PASSWORD`, `KEY_ALIAS` | Alleen als je het wachtwoord of de alias van de sleutel verandert. |

Listen Together houdt zijn eigen sleutel (`"sign": "keep"`) en staat in een openbare repo: daarvoor is geen van beide nodig.

## Een app toevoegen

1. Zet hem in `catalog/catalog.json` met een icoon in `catalog/icons/`, teksten in vijf talen en `"releases": []`.
2. Zet zijn id bij `options` in `.github/workflows/publish.yml`.
3. Geef `SOURCE_TOKEN` leesrechten op de repo.

De repo van de app moet releases maken met een tag `v1.2.3` en een APK erin.
