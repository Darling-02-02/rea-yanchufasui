#!/usr/bin/env bash
set -euo pipefail

# Isolated external DSH. Never reuses the desktop DSH_HOME.
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EXTERNAL_ROOT="$REPO_ROOT/dsh-external"
DSH_HOME="$EXTERNAL_ROOT/.dsh"
PROFILE="$DSH_HOME/profiles/web"
SOURCE_PROFILE="${USERPROFILE:-$HOME}/.dsh/profiles/web"
PORT="${YCFS_EXTERNAL_DSH_PORT:-3097}"

mkdir -p "$PROFILE" "$DSH_HOME/storages" "$DSH_HOME/data"
if [ ! -e "$PROFILE/node_modules" ] && [ -d "$SOURCE_PROFILE/node_modules" ]; then
  ln -s "$SOURCE_PROFILE/node_modules" "$PROFILE/node_modules"
fi
for name in package.json pnpm-workspace.yaml pnpm-lock.yaml cordis.yml cordis.patch.yml; do
  [ -f "$SOURCE_PROFILE/$name" ] && [ -e "$PROFILE/$name" ] || cp "$SOURCE_PROFILE/$name" "$PROFILE/$name"
done

if [ ! -f "$DSH_HOME/settings.yaml" ]; then
cat > "$DSH_HOME/settings.yaml" <<'YAML'
llm-pi-ai:
  providers:
    magpie:
      displayName: Magpie
      apiKeyEnv: MAGPIE_GATEWAY_KEY
      api: openai-completions
      baseURL: http://127.0.0.1:3425/v1
      models:
        - id: group/smart-split
          name: Magpie routing group
          contextWindow: 4194304
          input: [text, image]
          reasoningEfforts:
            high: high
YAML
fi

if [ ! -f "$DSH_HOME/storages/workspace.json" ]; then
  python3 - "$DSH_HOME/storages/workspace.json" "$REPO_ROOT" <<'PY'
import json, sys, uuid
from datetime import datetime, timezone
path, repo = sys.argv[1:]
now = datetime.now(timezone.utc).isoformat()
wid = str(uuid.uuid4())
data = {
  "unit": {"name": "workspace", "version": 2},
  "global": {"initialized": True, "workspaceIds": [wid], "archivedSessionIds": []},
  "tables": {"workspaces": {wid: {"path": repo, "title": "rea-yanchufasui · 外部 DSH 工作台", "sessionIds": [], "createdAt": now, "updatedAt": now}}}
}
with open(path, "w", encoding="utf-8") as f: json.dump(data, f, ensure_ascii=False, indent=2)
PY
fi

export DSH_HOME DSH_CUSTOMER_HOME="$DSH_HOME"
export MAGPIE_GATEWAY_KEY="${MAGPIE_GATEWAY_KEY:-magpie}"
echo "External DSH_HOME: $DSH_HOME"
echo "Desktop DSH_HOME is not changed."
exec dsh web --host 127.0.0.1 --port "$PORT" --no-open
