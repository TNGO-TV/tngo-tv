#!/usr/bin/env bash
# Owner decision (9 Oct 2026): www.tngo.tv -> tngo.tv, and www.tngotv.com -> tngotv.com (the test site).
# Idempotent. Touches only the www records and the www redirect rule on each zone; refuses to
# replace redirect rules it did not create. Env: CLOUDFLARE_API_TOKEN
set -euo pipefail
api() { curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" "$@"; }
base=https://api.cloudflare.com/client/v4
www_redirect() { # zone apex
  local zone=$1 apex=$2 id
  id=$(api "$base/zones?name=$zone" | jq -r '.result[0].id')
  # www: remove a plain CNAME to the apex, then a proxied placeholder so the redirect rule can answer.
  api "$base/zones/$id/dns_records?name=www.$zone" | jq -c '.result[]' | while read -r r; do
    t=$(jq -r .type <<<"$r"); c=$(jq -r .content <<<"$r"); rid=$(jq -r .id <<<"$r")
    if [ "$t" = CNAME ] && [ "$c" = "$zone" ]; then api -X DELETE "$base/zones/$id/dns_records/$rid" >/dev/null; echo "removed www CNAME on $zone"; fi
  done
  if [ "$(api "$base/zones/$id/dns_records?name=www.$zone&type=AAAA" | jq '.result | length')" = 0 ]; then
    api -X POST "$base/zones/$id/dns_records" -d "{\"type\":\"AAAA\",\"name\":\"www.$zone\",\"content\":\"100::\",\"proxied\":true,\"comment\":\"redirects to $apex\"}" | jq -c '{ok:.success,err:.errors}'
  fi
  # Redirect rule (permanent, keeps path and query).
  local current; current=$(api "$base/zones/$id/rulesets/phases/http_request_dynamic_redirect/entrypoint")
  local others; others=$(jq '[.result.rules[]? | select(.description != "www to apex")] | length' <<<"$current")
  if [ "$others" != 0 ]; then echo "REFUSED: $zone already has other redirect rules; not replacing them"; return 1; fi
  api -X PUT "$base/zones/$id/rulesets/phases/http_request_dynamic_redirect/entrypoint" -d "{\"rules\":[{\"description\":\"www to apex\",\"expression\":\"(http.host eq \\\"www.$zone\\\")\",\"action\":\"redirect\",\"action_parameters\":{\"from_value\":{\"status_code\":301,\"target_url\":{\"expression\":\"concat(\\\"https://$apex\\\", http.request.uri.path)\"},\"preserve_query_string\":true}}}]}" | jq -c "{zone:\"$zone\",ok:.success,err:.errors}"
}
www_redirect tngo.tv tngo.tv
www_redirect tngotv.com tngotv.com
