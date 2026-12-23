$ErrorActionPreference = 'Stop'

# Isolated external DSH. Never uses or writes the desktop DSH_HOME.
$repoRoot = Split-Path -Parent $PSScriptRoot
$externalRoot = Join-Path $repoRoot 'dsh-external'
$dshHome = Join-Path $externalRoot '.dsh'
$profile = Join-Path $dshHome 'profiles\web'
$sourceProfile = Join-Path $env:USERPROFILE '.dsh\profiles\web'
$workspaceFile = Join-Path $dshHome 'storages\workspace.json'
$port = if ($env:YCFS_EXTERNAL_DSH_PORT) { $env:YCFS_EXTERNAL_DSH_PORT } else { '3097' }

New-Item -ItemType Directory -Force -Path $profile, (Join-Path $dshHome 'storages'), (Join-Path $dshHome 'data') | Out-Null

# Share plugin dependencies through a junction; runtime state remains isolated.
$nodeModules = Join-Path $profile 'node_modules'
$sourceNodeModules = Join-Path $sourceProfile 'node_modules'
if (-not (Test-Path $nodeModules) -and (Test-Path $sourceNodeModules)) {
  New-Item -ItemType Junction -Path $nodeModules -Target $sourceNodeModules | Out-Null
}

foreach ($name in @('package.json','pnpm-workspace.yaml','pnpm-lock.yaml','cordis.yml','cordis.patch.yml')) {
  $src = Join-Path $sourceProfile $name
  $dst = Join-Path $profile $name
  if ((Test-Path $src) -and -not (Test-Path $dst)) { Copy-Item $src $dst }
}

# Minimal Magpie provider config. No desktop credentials or desktop sessions are copied.
$settings = Join-Path $dshHome 'settings.yaml'
if (-not (Test-Path $settings)) {
@'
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
'@ | Set-Content -Encoding UTF8 $settings
}

# Register only this workbench in the isolated workspace database.
if (-not (Test-Path $workspaceFile)) {
  $id = [guid]::NewGuid().ToString()
  $now = [DateTime]::UtcNow.ToString('o')
  $obj = [ordered]@{
    unit = [ordered]@{ name = 'workspace'; version = 2 }
    global = [ordered]@{ initialized = $true; workspaceIds = @($id); archivedSessionIds = @() }
    tables = [ordered]@{ workspaces = [ordered]@{ $id = [ordered]@{ path = $repoRoot; title = 'rea-yanchufasui external DSH workbench'; sessionIds = @(); createdAt = $now; updatedAt = $now } } }
  }
  $obj | ConvertTo-Json -Depth 20 | Set-Content -Encoding UTF8 $workspaceFile
}

$env:DSH_HOME = $dshHome
$env:DSH_CUSTOMER_HOME = $dshHome
if (-not $env:MAGPIE_GATEWAY_KEY) { $env:MAGPIE_GATEWAY_KEY = 'magpie' }

Write-Host "External DSH_HOME: $dshHome"
Write-Host "Desktop DSH_HOME is not changed."
Write-Host "Workspace: $repoRoot"
Write-Host "Port: $port"
& dsh web --host 127.0.0.1 --port $port --no-open
