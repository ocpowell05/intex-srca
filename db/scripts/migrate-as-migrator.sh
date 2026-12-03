#!/usr/bin/env bash
# Runs Knex migrations as the Postgres role srca_migrator, which owns the app's tables.
#
# Why: least privilege. The running website logs in as srca_app, which can only read and write
# rows (SELECT/INSERT/UPDATE/DELETE). Only migrations may create, alter or drop tables, so they
# use a separate login whose password lives in Secrets Manager (srca/migrator-db) and is read
# here at deploy time, never stored in the app's environment.
#
# Called by .ebextensions/01-migrate.config on the leader instance during each deploy.
set -euo pipefail

SECRET=$(aws secretsmanager get-secret-value \
  --region "${AWS_REGION:-ap-southeast-2}" \
  --secret-id srca/migrator-db \
  --query SecretString --output text)

field() {
  printf '%s' "$SECRET" | node -e '
    let d = ""; process.stdin.on("data", c => d += c).on("end", () => process.stdout.write(JSON.parse(d)[process.argv[1]]));
  ' "$1"
}

DB_USER=$(field username)
DB_PASSWORD=$(field password)
export DB_USER DB_PASSWORD
unset SECRET

exec npx knex migrate:latest --env production
