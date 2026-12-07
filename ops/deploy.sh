#!/usr/bin/env bash
# Run on the existing production host. Files in the same directory come from one release.
set -Eeuo pipefail
umask 077
root=/opt/aptimate
state="$root/releases"
bundle=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$state"
exec 9>"$state/deploy.lock"
flock -w 300 9 || { echo "Another deployment holds the lock" >&2; exit 1; }

dc() {
  local dir=$1
  shift
  (set -a; source "$dir/images.env"; set +a
   docker compose --project-name aptimate-prod --project-directory "$root" --env-file "$root/.env" \
     -f "$dir/compose.prod.yaml" -f "$dir/compose.release.yaml" "$@")
}

remember() {
  ln -sfn "$2" "$state/$1.new"
  mv -Tf "$state/$1.new" "$state/$1"
}

check() {
  local dir=$1 service id desired actual path status
  local BACKEND_IMAGE FRONTEND_IMAGE
  source "$dir/images.env"
  for service in backend frontend; do
    id=$(dc "$dir" ps -q "$service") || return 1
    case "$service" in
      backend) desired=$BACKEND_IMAGE ;;
      frontend) desired=$FRONTEND_IMAGE ;;
    esac
    actual=$(docker inspect --format '{{.Image}}' "$id") || return 1
    [[ "$actual" == "$(docker image inspect --format '{{.Id}}' "$desired")" ]] || return 1
  done
  for path in /healthz /api/v1/health/ready; do
    status=$(curl -fsS --retry 6 --retry-all-errors --max-time 8 -o /dev/null -w '%{http_code}' "https://aptimate.online$path") || return 1
    [[ "$status" == 200 ]] || return 1
  done
}

activate() {
  dc "$1" up -d --no-build --wait --wait-timeout 180 && check "$1"
}

if [[ ! -L "$state/current" ]]; then
  # Record actual running image IDs, even if local latest tags were moved by another build.
  base=$(mktemp -d "$state/baseline.XXXXXX")
  cp "$root/compose.prod.yaml" "$base/"
  cp "$bundle/compose.release.yaml" "$base/"
  for service in backend frontend; do
    id=$(docker compose -p aptimate-prod -f "$root/compose.prod.yaml" ps -q "$service")
    image=$(docker inspect --format '{{.Image}}' "$id")
    tag="aptimate-baseline-$service:${image#sha256:}"
    docker image tag "$image" "$tag"
    printf '%s_IMAGE=%s\n' "${service^^}" "$tag" >> "$base/images.env"
  done
  remember current "$base"
fi
current=$(readlink -e "$state/current")
if [[ -e "$state/migration-in-progress" ]]; then
  echo "Inspect the interrupted migration and backup before another deployment: $state/migration-in-progress" >&2
  exit 1
fi
if [[ ${1:-} == rollback ]]; then
  prior=$(readlink -e "$state/previous")
  [[ -d "$prior" && ! -e "$current/migrated" ]] || { echo "Inspect schema compatibility before rollback" >&2; exit 1; }
  activate "$prior"
  remember current "$prior"
  # A second click must not accidentally redeploy the withdrawn version.
  rm -f "$state/previous"
  exit 0
fi

sha=${1:?release commit required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
for ref in "${2:?backend digest required}" "${3:?frontend digest required}"; do
  [[ "$ref" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[0-9a-f]{64}$ ]] || exit 2
done
candidate=$(mktemp -d "$state/$sha.XXXXXX")
cp "$bundle"/{compose.prod.yaml,compose.release.yaml,deploy.sh} "$candidate/"
printf 'BACKEND_IMAGE=%s\nFRONTEND_IMAGE=%s\n' "$2" "$3" > "$candidate/images.env"
dc "$candidate" config --quiet
dc "$candidate" pull backend frontend pgadmin

orm=(node node_modules/typeorm/cli.js)
migrations=$(dc "$candidate" run --rm -T --no-deps backend "${orm[@]}" migration:show -d dist/database/data-source.js)
if grep -Fq '[ ]' <<< "$migrations"; then
  printf '%s\n' "$migrations" | grep -F '[ ]'
  if [[ ${4:-} != "$sha" ]]; then
    echo "Review pending migrations and approve this exact SHA before retrying." >&2
    exit 1
  fi
  dump="$candidate/before-migration.dump"
  dc "$current" exec -T postgres pg_dump -Fc -U aptimate -d aptimate > "$dump"
  dc "$current" exec -T postgres pg_restore -l < "$dump" >/dev/null
  touch "$candidate/migrated"
  printf '%s\n' "$candidate" > "$state/migration-in-progress"
  dc "$candidate" run --rm -T --no-deps backend "${orm[@]}" migration:run -d dist/database/data-source.js
fi

# Seed this catalog batch once per production installation. The database
# transaction is idempotent if deployment stops before the marker is written.
seed_marker="$state/seed-additional-full-tests-v1.done"
if [[ ! -e "$seed_marker" ]]; then
  dc "$candidate" run --rm -T --no-deps backend npm run db:seed:full-tests:additional
  touch "$seed_marker"
fi

aptis_marker="$state/seed-aptis4success-v1.done"
if [[ ! -e "$aptis_marker" ]]; then
  dc "$candidate" run --rm -T --no-deps backend npm run db:seed:aptis4success
  touch "$aptis_marker"
fi

# Apply to the existing production volume as well as newly migrated databases.
dc "$candidate" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U aptimate -d aptimate <<'SQL'
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aptimate_team_reader') THEN
    CREATE ROLE aptimate_team_reader NOLOGIN;
  END IF;
END $$;
GRANT CONNECT ON DATABASE aptimate TO aptimate_team_reader;
GRANT USAGE ON SCHEMA public TO aptimate_team_reader;
GRANT SELECT ON public.tests, public.questions, public.learning_topics, public.question_topics TO aptimate_team_reader;
COMMIT;
SQL

if ! activate "$candidate"; then
  dc "$candidate" ps -a >&2 || true
  if [[ ! -e "$candidate/migrated" ]]; then
    echo "Restoring previous application images" >&2
    activate "$current" || echo "Recovery requires operator attention" >&2
  else
    echo "Schema changed; inspect database and release before recovery" >&2
  fi
  exit 1
fi
remember previous "$current"
remember current "$candidate"
rm -f "$state/migration-in-progress"
printf 'Active release: %s\n' "$sha"
