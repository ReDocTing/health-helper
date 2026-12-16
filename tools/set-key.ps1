# 在你的电脑上运行：把 DeepSeek Key（和可选的 GitHub 同步令牌）加密进 auth.json 并发布。
# 老人只需用账号密码登录，Key 会自动生效，不用在她手机上填。
# 用法（在项目文件夹里）：powershell -ExecutionPolicy Bypass -File tools\set-key.ps1
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location (Split-Path -Parent $PSScriptRoot)

function Read-Secret([string]$prompt) {
  $s = Read-Host -Prompt $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

Write-Host ""
Write-Host "=== 健康小助手：设置 DeepSeek Key ===" -ForegroundColor Green
Write-Host "（输入时屏幕上不会显示字符，这是正常的）"
Write-Host ""

$user = Read-Host "老人登录用的账号"
$pass = Read-Secret "登录密码"
$pass2 = Read-Secret "再输一次密码"
if ($pass -ne $pass2) { Write-Host "两次密码不一样，请重新运行。" -ForegroundColor Red; exit 1 }

$key = (Read-Secret "DeepSeek API Key（sk- 开头）").Trim()
Write-Host "正在检查 Key 是否有效..."
try {
  $null = Invoke-RestMethod -Uri "https://api.deepseek.com/models" -Headers @{ Authorization = "Bearer $key" }
  Write-Host "Key 有效" -ForegroundColor Green
} catch {
  Write-Host "Key 无效或网络不通：$($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

$gh = (Read-Secret "GitHub 同步令牌（还没有就直接按回车跳过）").Trim()

$env:HZ_USER = $user
$env:HZ_PASS = $pass
$env:HZ_API_KEY = $key
if ($gh) { $env:HZ_GH_TOKEN = $gh; $env:HZ_GH_REPO = "ReDocTing/health-helper-data" }
try {
  node tools/make-auth.mjs
  if ($LASTEXITCODE -ne 0) { throw "生成 auth.json 失败" }
} finally {
  foreach ($n in "HZ_USER", "HZ_PASS", "HZ_API_KEY", "HZ_GH_TOKEN", "HZ_GH_REPO") { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }
}

git add auth.json
git commit -m "更新登录配置" | Out-Null
git push
if ($LASTEXITCODE -ne 0) { Write-Host "推送失败，请检查网络后运行 git push" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "完成！大约 1-2 分钟后网页更新。" -ForegroundColor Green
Write-Host "老人手机上会要求重新登录一次，登录后就能直接用了。"
