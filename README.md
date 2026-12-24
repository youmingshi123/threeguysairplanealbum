# 三溅客的飞机图库

三个飞机拍摄爱好者的团队相册。部署在 Cloudflare Pages，数据存在 D1，照片走 imgbed（储存在 Hugging Face）。

## 功能
- 账号登录；登录页是空客 A350 的 1L 舱门
- 团队图库、我的图库、拍摄统计、更新日志
- 切换页面时关舱门、沿机身滑到目标舱门再开门（1L–4L），点击或按 Esc 跳过
- 首页照片每 10 秒轮播，点飞机进入团队图库并打开照片
- 搜索支持注册号（含后几位）、机型及简称（如 a359、77w）、航司中英文与代码、彩绘、拍摄者、日期

## 文件
| 路径 | 作用 |
|---|---|
| `index.html`、`script.js`、`style.css` | 页面与主要逻辑 |
| `theme.css`、`unlock.js` | 主题、舱门动画、页内更新日志 |
| `a350-*.webp` | 四扇舱门的图片 |
| `functions/api/` | 接口（登录、飞机数据、上传、日志等） |
| `lib/gallery-session.js` | 登录会话 |

## 部署配置
在 Cloudflare Pages 的设置里绑定或填写，**不要把密钥写进仓库**。

| 名称 | 说明 |
|---|---|
| `DB` | D1 数据库绑定 |
| `IMGBED_TOKEN` | 图床令牌（机密） |
| `IMG_ORIGIN` | 图床地址 |
| `APP_ORIGIN` | 本站地址 |

推送到 GitHub 后 Pages 自动部署。数据表：`aircrafts`、`users`、`sessions`、`gallery`、`gallery_updates`。

## 最近更新
### 2026-12-24
- A350 舱门登录与换页动画、滑行道指示牌按钮、深色主题
- 首页自动轮播，点飞机直达相册
- 搜索增强；新增“查看源代码”入口
- 名字牌改为 PILOT 四道杠
