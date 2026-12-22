#!/usr/bin/env bash
set -euo pipefail
test "$(git branch --show-current)" = "date-recovery-20261223"
test "$(git rev-parse HEAD^)" = "3c3dcb600ebde32f2a7c5ce66d7f6ffb2bc8b074"
test -z "$(git status --porcelain)"
test "$(git hash-object ops/date-recovery-20261223.patch)" = "abd1cfd9109c0bc16dfe362381e219ec07ae4e2a"
test "$(git rev-parse HEAD:date/index.html)" = "028555f567fb40a7364f462bd41afee6ad1e566a"
test "$(git rev-parse HEAD:features/date-guide/exclusions.json)" = "35280af70b1f143055fff12832c18d9653dcfa58"
test "$(git rev-parse HEAD:features/date-guide/places.json)" = "439c8b39435b7042b4172a5a46a42ad629064276"
test "$(git rev-parse HEAD:features/date-guide/registrations.js)" = "0e952895574c228004a9455eb9d4d8a58d6d287c"
test "$(git rev-parse HEAD:features/doori/walks.json)" = "5a56a26041fccf25fe62b6a5a2abb448bf2645af"
test "$(git rev-parse HEAD:ops/date-guide-audit.json)" = "cfa36c0e8a91231297f7de7c46adcff5791a8fbe"
git apply --index --check ops/date-recovery-20261223.patch
git apply --index ops/date-recovery-20261223.patch
test "$(git rev-parse :date/index.html)" = "e71ec389c79e1b67c1f44aa6c63e678b5761e705"
test "$(git rev-parse :features/date-guide/exclusions.json)" = "6772837640e1a93afe9d94f4b0292155a295e055"
test "$(git rev-parse :features/date-guide/places.json)" = "d8431c5c1d476002cc25baaf2d9d2cdd19f14824"
test "$(git rev-parse :features/date-guide/registrations.js)" = "39d678788ee94a267c2a2992441217a8c5666664"
test "$(git rev-parse :features/doori/walks.json)" = "00899e9234c158a22b29abb2d127d59f38dbb2df"
test "$(git rev-parse :ops/date-guide-audit.json)" = "320550d2f0ade49050bd6e5e78d5c71b46a9093e"
test "$(git diff --cached --name-only | wc -l | tr -d ' ')" = "6"
node features/date-guide/validate.mjs
git diff --cached --check
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -m "Reproduce hash-verified date data update on recovery branch" 
git push origin HEAD:refs/heads/date-recovery-20261223
git rev-parse HEAD
git rev-parse HEAD:date/index.html
git rev-parse HEAD:features/date-guide/exclusions.json
git rev-parse HEAD:features/date-guide/places.json
git rev-parse HEAD:features/date-guide/registrations.js
git rev-parse HEAD:features/doori/walks.json
git rev-parse HEAD:ops/date-guide-audit.json
