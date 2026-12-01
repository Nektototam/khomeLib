#!/bin/sh
set -eu

file=${1:-}
case "$file" in
  ""|*/*|*\\*)
    echo "FILE must be the dump file name inside data/runtime/db-backups" >&2
    exit 1
    ;;
esac

if [ ! -f "/backups/$file" ]; then
  echo "Dump not found: data/runtime/db-backups/$file" >&2
  exit 1
fi

pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB" "/backups/$file"
