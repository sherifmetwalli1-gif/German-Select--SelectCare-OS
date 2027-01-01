#!/bin/bash
# Browser journeys through the whole app, each with its own empty server and database.
#   npm run build:node && npm i --no-save playwright && npx playwright install chromium
#   tests/journeys/run.sh            all        tests/journeys/run.sh care chart    some
# Pictures and logs: $OUT (a temporary folder unless set). CHROME=/path uses an installed Chromium.
cd "$(dirname "$0")/../.." || exit 1
OUT=${OUT:-$(mktemp -d)}; export OUT; port=${PORT_FROM:-3100}; pids=(); names=()
one() {
  local name=$1 port=$2 where='"country":"DE"' dir="$OUT/$1"; mkdir -p "$dir"
  [ "$name" = chart ] && where='"country":"AE","hie":"nabidh"'
  JWT_SECRET=journey-secret-journey-secret-journey-1 DATA_KEY=journey-data-key-journey-data-key-journ EHR_BOOTSTRAP_TOKEN=local-bootstrap-token-123 DATA_DIR="$dir/data$RANDOM" PORT=$port node dist-node/server.js > "$dir/server.log" 2>&1 &
  local server=$!
  for _ in $(seq 40); do curl -s -o /dev/null "localhost:$port/api/health" && break; sleep .25; done
  curl -s -o /dev/null "localhost:$port/api/ehr/auth/bootstrap" -H 'Content-Type: application/json' -d '{"token":"local-bootstrap-token-123","facilityName":"Demo Clinic",'"$where"',"name":"Admin Demo","email":"admin@demo.example","password":"demo-password-123"}'
  OUT="$dir" URL="http://localhost:$port" timeout 120 node "tests/journeys/$name.cjs" > "$dir/log.txt" 2>&1
  kill $server
  if grep -qE '^[A-Z0-9]+ OK$' "$dir/log.txt"; then echo "ok    $name"; else echo "FAIL  $name, see $dir/log.txt"; return 1; fi
}
for n in ${@:-care chart comp enquiries exchange ops practice travel}; do one "$n" "$port" & pids+=($!); port=$((port + 1)); done
bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done; echo "Output: $OUT"; exit $bad
