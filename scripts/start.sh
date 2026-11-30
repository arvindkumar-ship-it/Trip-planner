#!/bin/sh
set -e
mkdir -p "$(dirname "$RAAHGIR_DB")"

# Restore the database from B2 when the disk is fresh (Render wipes it on every restart).
# A failed restore is retried: starting with an empty database instead would put a new, empty
# copy in front of the real one. If B2 still refuses (its daily transaction cap, an outage),
# the server does not start, so Render restarts it and nothing is overwritten.
attempt=1
until ./bin/litestream restore -config litestream.yml -if-db-not-exists -if-replica-exists "$RAAHGIR_DB"; do
  if [ "$attempt" -ge 5 ]; then
    echo "Could not restore the database from B2 after $attempt tries. Check the B2 Caps & Alerts page and the keys." >&2
    exit 1
  fi
  echo "Restore failed (try $attempt of 5). Trying again in $((attempt * 10)) s." >&2
  sleep $((attempt * 10))
  attempt=$((attempt + 1))
done

exec ./bin/litestream replicate -config litestream.yml -exec "npm start"
