#!/bin/sh
set -eu

file=/backups/khomelib-$(date -u +%Y%m%d-%H%M%S).dump
pg_dump --format=custom --no-owner --no-acl --file="$file" -U "$POSTGRES_USER" -d "$POSTGRES_DB"
echo "data/runtime/db-backups/$(basename "$file")"
