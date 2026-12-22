# EYN App Manager

Eén app om alle Android-apps van [EverythingYouNeed](https://everythingyouneed.dev/app/) te installeren en bij te houden: Phone Flows, Discipline, Listen Together en wat er nog komt. Zonder account, zonder advertenties, zonder tracking.

De broncode van de apps staat in hun eigen repo's. Hier staan de App Manager zelf, de lijst met apps en de APK's (onder [Releases](../../releases)).

| Map | Wat |
| --- | --- |
| `catalog/catalog.json` | De lijst: alle apps met hun versies, bestanden en checksums. De app en de website lezen dit bestand. |
| `apps/app` | De schermen (Svelte 5), enkel in het Engels. |
| `apps/android` | De Android-app (Capacitor): apps bekijken, downloaden, controleren en installeren. |
| `scripts/publish.mjs` | Zet een versie online. Loopt in de workflow *Publish*. |

```sh
npm install
npm run dev    # in de browser, met een nagemaakte gsm (?have=dev.everythingyouneed.app:1.0.2:4004)
npm test
npm run check
```

Een versie online zetten, plannen of intrekken: [docs/publiceren.md](docs/publiceren.md).

## Veiligheid

- De app installeert alleen bestanden uit de releases van deze repo, en alleen als de SHA-256 en de pakketnaam kloppen met de catalogus.
- Android weigert een update die met een andere sleutel ondertekend is. *Publish* controleert dat ook al vooraf.
- `eyn-apps://phone-flows` opent de pagina van een app in de App Manager.
