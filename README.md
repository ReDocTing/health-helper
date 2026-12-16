# 健康小助手 💪

给家里老人用的饮食 + 运动记录网页。老人发饭菜照片、体脂秤截图、微信运动截图，或者直接打字/语音说"今天吃了什么"，
DeepSeek 会帮忙识别、记账，并用大白话回复：今天蛋白质吃够没有、运动够不够、这周力量训练做了几次，
目标是**维持住肌肉，最好能增肌**（预防肌少症）。

- **💬 问答**：记录饮食运动，也能问日常问题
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

## 第一次设置（家人做）

1. 打开网址，用账号密码登录。
2. 在 ⚙️ 设置里填 **DeepSeek API Key**（在 https://platform.deepseek.com 创建）。建议只充少量余额。
3. 填老人资料：称呼、年龄、身高、体重、慢病情况（有肾病请按医生要求改蛋白质系数）。
4. （推荐）开启云端同步：
   1. 打开 https://github.com/settings/personal-access-tokens/new 创建 **Fine-grained token**
   2. Repository access 选 **Only select repositories** → 只选 `health-helper-data`
   3. Permissions → Repository permissions → **Contents: Read and write**
   4. 有效期按需设置（到期后要重新生成）
   5. 把令牌和仓库名 `ReDocTing/health-helper-data` 填进设置，点"立即同步"，右上角出现 ☁️✓ 就好了

## 改账号密码 / 让登录后自动填好 Key

```powershell
node tools/make-auth.mjs --user 新账号 --pass 新密码
git add auth.json; git commit -m "更新登录"; git push
```

改完后所有设备需要重新登录。

如果想让任何设备登录后**自动填好** DeepSeek Key 和同步令牌，先在 `tools/secrets.local.json` 写：

```json
{ "apiKey": "sk-...", "ghToken": "github_pat_...", "ghRepo": "ReDocTing/health-helper-data" }
```

再运行上面的命令。⚠️ 这样 Key 会以加密形式放在公开的 `auth.json` 里，**只靠密码保护**，
密码太简单的话有被破解的风险。用这个功能请换一个更长的密码。`secrets.local.json` 已被 `.gitignore` 忽略，不会上传。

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
| `tools/make-auth.mjs` | 生成 / 修改登录配置 |
| `tools/pull-backup.ps1` | 把云端数据下载到本地 `backup/` |

## 说明

- 网页给出的营养和运动建议仅供参考，不能代替医生。
- 这是一个静态网页，登录只是"门锁"，用来挡住随便点进来的人；真正的数据保存在私有仓库里，靠令牌保护。
