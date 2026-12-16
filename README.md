# 大肥鱼健康站 🐳

“大肥鱼”是网友给 DeepSeek 起的外号（它曾把自己的鲸鱼标志认成“蓝色大肥鱼”）。网页里的 AI 以大肥鱼自称，陪妈妈记录饮食运动、回答问题。


给家里老人用的饮食 + 运动记录网页。老人发饭菜照片、体脂秤截图、微信运动截图，或者直接打字/语音说"今天吃了什么"，
DeepSeek 会帮忙识别、记账，并用大白话回复：今天蛋白质吃够没有、运动够不够、这周力量训练做了几次，
目标是**维持住肌肉，最好能增肌**（预防肌少症）。

- **🫧 日常问题**：做菜、手机怎么用、看病流程、聊天解闷，什么都能问
- **💪 健康问题**：记录饮食运动、解答身体方面的问题
- **📊 统计**：近 7 天 / 30 天 / 3 个月 / 全部的蛋白质、运动、步数，以及体重、肌肉量、骨骼肌率、体脂率的变化曲线
- 大字号、大按钮，回复可以"🔊 读给我听"
- 可"添加到主屏幕"，像 App 一样打开

## 它是怎么运行的

```
老人手机浏览器 ──► GitHub Pages 上的网页（一直在线，跟你的电脑开不开没关系）
      │
      ├──► DeepSeek API（识别图片、回复）
      └──► 你的私有 GitHub 仓库 health-helper-data（长期保存记录，可选）
```

- 网页是纯静态的，托管在 GitHub Pages，**电脑关机也能正常用**。
- 所有记录先存在手机浏览器里；开启"云端同步"后，同时存到你的**私有**仓库，换手机、清缓存都不会丢，
  电脑上打开同一个网址登录后也能看到同样的数据。
- 电脑开着的时候：可以改代码维护网页（`git push` 后一两分钟自动更新），或运行 `tools/pull-backup.ps1` 把数据下载到本地备份。

## 第一次设置（家人在电脑上做，老人只管登录）

在项目文件夹里运行：

```powershell
powershell -ExecutionPolicy Bypass -File tools\set-key.ps1
```

按提示输入：老人的账号、密码、DeepSeek API Key（脚本会先检查 Key 是否有效），以及可选的 GitHub 同步令牌。
脚本会把这些和 `tools/profile.local.json`（老人资料 + 首次体测基线）一起加密进 `auth.json` 并推送。
1–2 分钟后网页更新，老人手机上用账号密码登录一次就能直接用，什么都不用填。

- 换 Key、改密码、更新资料：改完后重新运行同一个脚本即可（老人需要重新登录一次）。
- `tools/*.local.json` 已被 `.gitignore` 忽略，不会上传；上传的只有加密后的 `auth.json`，靠账号密码保护。
- DeepSeek 后台建议只充少量余额。

### 云端同步令牌（可选）

1. 打开 https://github.com/settings/personal-access-tokens/new 创建 **Fine-grained token**
2. Repository access 选 **Only select repositories** → 只选 `health-helper-data`
3. Permissions → Repository permissions → **Contents: Read and write**
4. 运行 `set-key.ps1` 时填进去

## 本地预览

```powershell
python -m http.server 8765
```

然后打开 http://localhost:8765

## 文件说明

| 文件 | 作用 |
|---|---|
| `index.html` / `style.css` | 页面和样式 |
| `app.js` | 主要逻辑：聊天、调用 DeepSeek、统计图表、云端同步 |
| `auth.js` / `auth.json` | 登录（账号密码不明文保存） |
| `tools/set-key.ps1` | 输入 Key、密码，加密并发布（推荐用这个） |
| `tools/make-auth.mjs` | 生成登录配置（被 set-key.ps1 调用） |
| `tools/profile.local.json` | 老人资料和首次体测基线（只在本机） |
| `tools/pull-backup.ps1` | 把云端数据下载到本地 `backup/` |

## 说明

- 网页给出的营养和运动建议仅供参考，不能代替医生。
- 这是一个静态网页，登录只是"门锁"，用来挡住随便点进来的人；真正的数据保存在私有仓库里，靠令牌保护。
- 部分大肥鱼表情包来自 B站 [可以叫我云大人/雾雪](https://space.bilibili.com/103739)（[kiriyuki.com](https://kiriyuki.com)，经 [dsh-nekowhale-stickers](https://github.com/Loping151/dsh-nekowhale-stickers) 整理），仅非商业使用；大肥鱼形象设计源自 ZipZipPipe、上善无形。
