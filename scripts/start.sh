#!/bin/sh
set -e
mkdir -p "$(dirname "$RAAHGIR_DB")"
./bin/litestream restore -config litestream.yml -if-db-not-exists -if-replica-exists "$RAAHGIR_DB"
exec ./bin/litestream replicate -config litestream.yml -exec "npm start"