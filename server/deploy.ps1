param(
  [string]$StackName = "personal-site-backend",
  [string]$Region = "us-east-1",
  [string]$Profile = "dev",
  [string]$PythonVersion = "3.14"
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$ServerDir = $PSScriptRoot
$BuildDir = Join-Path $ServerDir ".build"
$PkgDir = Join-Path $BuildDir "pkg"
$ZipPath = Join-Path $BuildDir "lambda.zip"
$SensitivePath = Join-Path $ServerDir "sensitive_info.yml"

if (-not (Test-Path $SensitivePath)) {
  throw "Missing $SensitivePath"
}

Write-Host "==> Cleaning build directory..."
if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Path $PkgDir | Out-Null

Write-Host "==> Installing Linux arm64 Python $PythonVersion dependencies via uv..."
uv pip install `
  --target $PkgDir `
  --python-version $PythonVersion `
  --python-platform aarch64-unknown-linux-gnu `
  --only-binary=:all: `
  -r (Join-Path $ServerDir "requirements-lambda.txt")
if ($LASTEXITCODE -ne 0) {
  throw "uv pip install failed for Python $PythonVersion aarch64"
}

Write-Host "==> Copying backend Python modules..."
$TopModules = @("app.py", "lambda_handler.py")
foreach ($mod in $TopModules) {
  Copy-Item -Path (Join-Path $ServerDir $mod) -Destination (Join-Path $PkgDir $mod) -Force
}
foreach ($pkg in @("api", "util")) {
  $srcDir = Join-Path $ServerDir $pkg
  $dstDir = Join-Path $PkgDir $pkg
  New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
  Get-ChildItem -Path $srcDir -Filter "*.py" -File | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $dstDir $_.Name) -Force
  }
}

Write-Host "==> Building POSIX-compatible zip archive..."
$ZipScript = @'
import os, sys, zipfile
from pathlib import Path

pkg_dir = Path(sys.argv[1])
zip_path = Path(sys.argv[2])

with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, dirs, files in os.walk(pkg_dir):
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for fname in sorted(files):
            if fname.endswith((".pyc", ".pyo")):
                continue
            full_path = Path(root) / fname
            arcname = full_path.relative_to(pkg_dir).as_posix()
            data = full_path.read_bytes()
            zi = zipfile.ZipInfo(arcname)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.create_system = 3  # Unix
            zi.external_attr = (0o100644) << 16
            zf.writestr(zi, data)

print(f"Created {zip_path} ({zip_path.stat().st_size / (1024*1024):.2f} MB)")
'@
$ZipScript | uv run --no-project --python 3.11 python - $PkgDir $ZipPath
if ($LASTEXITCODE -ne 0) {
  throw "Zip packaging failed"
}

Write-Host "==> Reading parameter secrets from sensitive_info.yml (values will NOT be printed)..."
$LoadSecretsScript = @'
import json, re, sys
from pathlib import Path

text = Path(sys.argv[1]).read_text(encoding="utf-8")
data = {}
for raw_line in text.splitlines():
    line = raw_line.strip()
    if not line or line.startswith("#"):
        continue
    m = re.match(r"^([A-Za-z0-9_]+)\s*:\s*(.*)$", line)
    if not m:
        continue
    k, v = m.group(1), m.group(2).strip()
    if (v.startswith("'") and v.endswith("'")) or (v.startswith('"') and v.endswith('"')):
        v = v[1:-1]
    data[k] = v

required = ["password", "strava_client_id", "strava_client_secret", "github_actions_token"]
missing = [k for k in required if not data.get(k)]
if missing:
    raise SystemExit(f"Missing required keys in sensitive_info.yml: {missing}")

print(json.dumps({
    "AdminPassword": str(data["password"]),
    "StravaClientId": str(data["strava_client_id"]),
    "StravaClientSecret": str(data["strava_client_secret"]),
    "GitHubActionsToken": str(data["github_actions_token"]),
}))
'@
$SecretsJson = ($LoadSecretsScript | uv run --no-project --python 3.11 python - $SensitivePath)
if ($LASTEXITCODE -ne 0) {
  throw "Failed reading sensitive_info.yml"
}
$Secrets = $SecretsJson | ConvertFrom-Json

Write-Host "==> Deploying CloudFormation stack '$StackName'..."
$RuntimeTag = "python$PythonVersion"
aws cloudformation deploy `
  --template-file (Join-Path $ServerDir "template.yaml") `
  --stack-name $StackName `
  --capabilities CAPABILITY_NAMED_IAM `
  --region $Region `
  --profile $Profile `
  --no-fail-on-empty-changeset `
  --parameter-overrides `
    "AdminPassword=$($Secrets.AdminPassword)" `
    "StravaClientId=$($Secrets.StravaClientId)" `
    "StravaClientSecret=$($Secrets.StravaClientSecret)" `
    "GitHubActionsToken=$($Secrets.GitHubActionsToken)" `
    "LambdaRuntime=$RuntimeTag"
if ($LASTEXITCODE -ne 0) {
  throw "CloudFormation deploy failed"
}

Write-Host "==> Updating Lambda function code..."
aws lambda update-function-code `
  --function-name personal-site-backend `
  --zip-file "fileb://$ZipPath" `
  --region $Region `
  --profile $Profile | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw "Lambda update-function-code failed"
}

Write-Host "==> Waiting for Lambda function update to complete..."
aws lambda wait function-updated `
  --function-name personal-site-backend `
  --region $Region `
  --profile $Profile
if ($LASTEXITCODE -ne 0) {
  throw "Lambda wait function-updated failed"
}

Write-Host "==> Stack outputs:"
aws cloudformation describe-stacks `
  --stack-name $StackName `
  --region $Region `
  --profile $Profile `
  --query "Stacks[0].Outputs" `
  --output table
