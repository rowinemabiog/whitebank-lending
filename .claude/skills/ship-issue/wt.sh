#!/usr/bin/env bash
# Per-issue worktree with its own database and ports, on the shared Postgres container.
#   wt.sh new     <issue#> <branch>   create database, worktree, .env files; install deps; migrate and seed
#   wt.sh resetdb <issue#>            drop and recreate the issue's database, then migrate and seed it
#   wt.sh rm      <issue#>            remove worktree, drop database, delete merged branch
#   wt.sh ls                          list issue worktrees
# Ports: staff 3000+10n, api 3001+10n (main checkout is n=0).
set -euo pipefail

MAIN=$(cd "$(git rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
ROOT="$(dirname "$MAIN")/$(basename "$MAIN").worktrees"
PG=(docker compose -f "$MAIN/docker-compose.yml" exec -T -e PGOPTIONS=-cclient_min_messages=warning postgres psql -U whitebank -d postgres -v ON_ERROR_STOP=1 -tAc)

die() { echo "$*" >&2; exit 1; }
issue() { [[ ${1:-} =~ ^[1-9][0-9]*$ ]] || die "issue number must be a positive integer"; }
pg_up() { "${PG[@]}" 'select 1' >/dev/null 2>&1 || die "Postgres is not reachable: run 'docker compose up -d' in $MAIN"; }
# Parallel sessions share refs, so a concurrent fetch can fail to lock one; retry once.
fetch() { git -C "$MAIN" fetch -q origin main || { sleep 2; git -C "$MAIN" fetch -q origin main; }; }
wt_path() { git -C "$MAIN" worktree list --porcelain | sed -n 's/^worktree //p' | grep -F "$ROOT/$1-" || true; }
recreate_db() {
  "${PG[@]}" "drop database if exists whitebank_lending_$1 with (force)" >/dev/null
  "${PG[@]}" "create database whitebank_lending_$1" >/dev/null
}
migrate_seed() {
  (cd "$1" && pnpm --filter @whitebank-lending/api migration:run >/dev/null && pnpm --filter @whitebank-lending/api db:seed >/dev/null)
}

case "${1:-}" in
new)
  n=${2:-} branch=${3:-}
  issue "$n"
  [[ $branch =~ ^[a-z]+/$n-[a-z0-9-]+$ ]] || die "branch must be <type>/$n-<slug>"
  [[ -z $(wt_path "$n") ]] || die "already exists: $(wt_path "$n")"
  pg_up
  db=whitebank_lending_$n staff=$((3000 + 10 * n)) api=$((3001 + 10 * n))
  wt="$ROOT/$n-${branch#*/$n-}"

  recreate_db "$n" # a leftover from a failed rm may hold another branch's schema
  fetch
  git -C "$MAIN" worktree add -q -b "$branch" "$wt" origin/main

  url="postgres://whitebank:whitebank@localhost:5432/$db"
  sed -e "s#^DATABASE_URL=.*#DATABASE_URL=$url#" -e "s#^PORT=.*#PORT=$api#" \
    "$wt/apps/api/.env.example" >"$wt/apps/api/.env"
  sed -e "s#^API_URL=.*#API_URL=http://localhost:$api#" "$wt/apps/staff/.env.example" >"$wt/apps/staff/.env"
  printf 'ISSUE=%s\nBRANCH=%s\nDATABASE=%s\nAPI_PORT=%s\nSTAFF_PORT=%s\n' "$n" "$branch" "$db" "$api" "$staff" >"$wt/.env.wt"

  (cd "$wt" && pnpm install --frozen-lockfile --prefer-offline >/dev/null)
  migrate_seed "$wt"
  echo "worktree: $wt"
  echo "api:      PORT=$api, database $db (apps/api/.env)"
  echo "staff:    PORT=$staff pnpm --filter @whitebank-lending/staff dev"
  echo "start:    cd $wt && claude \"/ship-issue $n\""
  ;;
resetdb)
  issue "${2:-}"
  pg_up
  recreate_db "$2"
  wt=$(wt_path "$2")
  if [[ -n $wt ]]; then
    migrate_seed "$wt"
    echo "recreated, migrated and seeded database whitebank_lending_$2"
  else
    echo "recreated empty database whitebank_lending_$2 (no worktree to migrate from)"
  fi
  ;;
rm)
  n=${2:-}
  issue "$n"
  wt=$(wt_path "$n")
  [[ -n $wt ]] || die "no worktree for issue $n"
  pg_up
  branch=$(git -C "$wt" branch --show-current)
  git -C "$MAIN" worktree remove "$wt" # refuses a dirty tree; never --force here
  "${PG[@]}" "drop database if exists whitebank_lending_$n with (force)" >/dev/null
  fetch
  if git -C "$MAIN" merge-base --is-ancestor "$branch" origin/main; then
    git -C "$MAIN" branch -D "$branch" >/dev/null
  else
    echo "kept branch $branch (not merged into origin/main)"
  fi
  echo "removed $wt and database whitebank_lending_$n"
  ;;
ls) git -C "$MAIN" worktree list | grep -F "$ROOT/" || echo "no issue worktrees" ;;
*) sed -n '2,7p' "$0" >&2; exit 1 ;;
esac
