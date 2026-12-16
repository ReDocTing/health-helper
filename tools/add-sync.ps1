# 开启云同步：把 GitHub 同步令牌加进登录配置并发布。
# 用法（在项目文件夹里）：powershell -ExecutionPolicy Bypass -File tools\add-sync.ps1
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location (Split-Path -Parent $PSScriptRoot)
$Repo = "ReDocTing/health-helper-data"

function Read-Secret([string]$prompt) {
  $s = Read-Host -Prompt $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

Write-Host ""
Write-Host "=== 大肥鱼健康站：开启云同步 ===" -ForegroundColor Green
Write-Host "（输入时屏幕上不会显示字符，这是正常的）"
Write-Host ""

git pull -q
$user = Read-Host "登录账号"
$pass = Read-Secret "登录密码"
$token = (Read-Secret "GitHub 同步令牌（github_pat_ 开头）").Trim()

Write-Host "正在检查令牌能不能读写 $Repo ..."
$h = @{ Authorization = "Bearer $token"; "X-GitHub-Api-Version" = "2022-11-28"; Accept = "application/vnd.github+json" }
try {
  $r = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo" -Headers $h
  if (-not $r.permissions.push) { throw "这个令牌对仓库没有写入权限（Contents 要选 Read and write）" }
  Write-Host "令牌有效，可以读写 $Repo" -ForegroundColor Green
} catch {
  Write-Host "令牌不能用：$($_.Exception.Message)" -ForegroundColor Red
  Write-Host "请检查：只选了 $Repo 这个仓库，权限 Contents = Read and write。"
  exit 1
}

$env:HZ_USER = $user; $env:HZ_PASS = $pass; $env:HZ_GH_TOKEN = $token; $env:HZ_GH_REPO = $Repo
try {
  node tools/add-sync.mjs
  if ($LASTEXITCODE -ne 0) { throw "更新登录配置失败" }
} finally {
  foreach ($n in "HZ_USER", "HZ_PASS", "HZ_GH_TOKEN", "HZ_GH_REPO") { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }
}

git add auth.json
git commit -m "开启云同步" | Out-Null
git push
if ($LASTEXITCODE -ne 0) { Write-Host "推送失败，请检查网络后运行 git push" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "完成！约 1-2 分钟后生效。" -ForegroundColor Green
Write-Host "已经登录的手机会自动开始同步（不用重新输入密码）；新手机登录后就能看到之前的记录。"
