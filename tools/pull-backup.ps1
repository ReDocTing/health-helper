# 电脑开着时，把云端（私有仓库）里的健康数据下载到本地 backup 文件夹，做一份本地备份。
# 用法（在项目文件夹里运行）：  powershell -ExecutionPolicy Bypass -File tools\pull-backup.ps1
# 需要已安装并登录 GitHub CLI（gh auth login）。
param(
  [string]$Repo = "ReDocTing/health-helper-data"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format "yyyy-MM-dd_HHmm"
$dir = Join-Path $root "backup\$stamp"
New-Item -ItemType Directory -Force $dir | Out-Null

foreach ($f in @("health-data.json", "chat-history.json")) {
  $out = Join-Path $dir $f
  gh api "repos/$Repo/contents/$f" -H "Accept: application/vnd.github.raw+json" | Out-File -Encoding utf8 $out
  Write-Host "已下载 $f -> $out"
}
Write-Host "备份完成：$dir"
