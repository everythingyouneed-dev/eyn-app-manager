#!/usr/bin/env bash
# Eenmalig, bv. in een Codespace: maakt de sleutel voor onze apps en zet de geheimen op GitHub.
# Overschrijft nooit een sleutel die er al is. Uitleg: docs/publiceren.md.
set -euo pipefail
cd "$(dirname "$0")/.."
HUB=everythingyouneed-dev/eyn-app-manager SITE=everythingyouneed-dev/everythingyouneed KEY=eyn-sleutel.p12

echo "1/3  Inloggen bij GitHub. Volg de link en vul de code in die hieronder komt."
unset GITHUB_TOKEN GH_TOKEN # het token van een Codespace mag geen geheimen instellen
gh auth status >/dev/null 2>&1 || gh auth login --hostname github.com --git-protocol https --web --scopes repo
names=$(gh secret list -R "$HUB" --json name -q '.[].name')

echo "2/3  Sleutel"
if grep -qx SIGNING_KEY <<<"$names" && [ ! -f "$KEY" ]; then
  echo "     SIGNING_KEY bestaat al en blijft staan."
else
  if [ ! -f "$KEY" ]; then
    tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; umask 077
    openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -nodes -subj "/CN=EverythingYouNeed" -keyout "$tmp/k" -out "$tmp/c" 2>/dev/null
    openssl pkcs12 -export -inkey "$tmp/k" -in "$tmp/c" -name androiddebugkey -passout pass:android -out "$KEY"
  fi
  for repo in "$HUB" "$SITE"; do base64 -w0 "$KEY" | gh secret set SIGNING_KEY -R "$repo"; done
fi

echo "3/3  Token om de privé-repo's te lezen"
if grep -qx SOURCE_TOKEN <<<"$names"; then
  echo "     SOURCE_TOKEN bestaat al en blijft staan."
else
  echo "     Maak het hier, met alleen phone-flows en discipline bij Repository access:"
  echo "     https://github.com/settings/personal-access-tokens/new?name=EYN+App+Manager&target_name=everythingyouneed-dev&expires_in=365&contents=read"
  gh secret set SOURCE_TOKEN -R "$HUB"
fi

echo
echo "Klaar."
[ -f "$KEY" ] && echo "BELANGRIJK: download $KEY (links in de lijst met bestanden) en bewaar het veilig, bv. in Vaultwarden. Wachtwoord: android"
exit 0
