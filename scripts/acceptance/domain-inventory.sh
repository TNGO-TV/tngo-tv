#!/usr/bin/env bash
# Task 1: read-only inventory per hostname — DNS, TLS certificate, anonymous HTTP response
# and redirect target. Changes nothing.
set -u
hosts="tngo.tv www.tngo.tv tngotv.com www.tngotv.com tngo-tv-test.zenas-capetown.workers.dev"
for h in $hosts; do
  a=$(dig +short A "$h" | tr '\n' ' '); c=$(dig +short CNAME "$h" | tr '\n' ' '); ns=$(dig +short NS "${h#www.}" | head -2 | tr '\n' ' ')
  cert=$(echo | timeout 10 openssl s_client -servername "$h" -connect "$h:443" 2>/dev/null | openssl x509 -noout -issuer -enddate -ext subjectAltName 2>/dev/null | tr '\n' ' ' | sed 's/  */ /g' | cut -c1-260)
  http=$(curl -s -o /dev/null -m 15 -w '%{http_code} -> %{redirect_url} server=%header{server}' "https://$h/" 2>/dev/null)
  plain=$(curl -s -o /dev/null -m 15 -w '%{http_code} -> %{redirect_url}' "http://$h/" 2>/dev/null)
  echo "HOST $h | A: ${a:-none} | CNAME: ${c:-none} | NS: ${ns:-n/a} | HTTPS: $http | HTTP: $plain | CERT: ${cert:-none}"
done
