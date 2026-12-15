# EriiPet · 上杉绘梨衣桌宠（Linux + Windows）

<p align="center">
  <img src="web/sprites/idle.webp" width="240" alt="上杉绘梨衣 Q 版桌宠" />
</p>

一只独立运行的**上杉绘梨衣（《龙族》）** Q 版桌面宠物，支持 **Linux** 与 **Windows 10/11**。**不绑定任何网站、软件或 AI 模型**，纯粹在桌面上陪伴与互动。

## 特色与互动
- **10 套高清透明 Q 版立绘**：红白华丽改良巫女服、金色扇形流苏与小金铃铛、红白条纹蝴蝶结、头顶标志性小黄鸭，默认手拿红蓝 Switch 游戏机，包含自然眨眼、打 Switch、摸摸头开心、举黄色螺旋小本子、抱小黄鸭、吃章鱼烧、委屈 `>_<`、抱小黄鸭睡觉、**黄金瞳（言灵·审判）彩蛋**。
- **丰富的桌面互动**：
  - **单击**：摸摸头，飘爱心并提升亲密度
  - **双击**：举起黄色小本子写下经典台词（*“Sakura最好了。”*、*“04.24，和Sakura去东京天空树…”* 等）
  - **左键拖动**：自由换位并记住位置；拖到屏幕左右边缘自动**贴边**，鼠标靠近时**探头偷看**
  - **快速左右甩**：甩晕并委屈抗议，摸摸头哄好
  - **按住 `Ctrl` 或 `Alt`**：变半透明并临时点击穿透
  - **右键菜单 / 托盘图标**：投喂零食（章鱼烧 / 草莓大福 / 热牛奶 / 樱花棉花糖）、陪她玩、黄金瞳彩蛋（或连戳 5 下触发）、**绘梨衣的小本子**互动日记、60fps 樱花飘落特效、大小调节（70%–140%）、始终置顶、不睡觉开关等。

## 快速开始

### Windows 10 / 11
1. 前往本仓库 **Releases** 页面下载 `EriiPet-Windows.zip`。
2. 解压后直接双击 `EriiPet.exe` 运行（基于系统自带 .NET Framework 4.8 + WebView2，无需安装额外运行库，同时支持 x64 与 ARM64）。

或自行从源码编译（需 .NET SDK）：
```powershell
./windows/build_win.ps1
```

### Linux（Ubuntu / Debian / Arch / Fedora）
直接下载本仓库 `dist/EriiPet-Linux.run` 或 **Releases** 中的 `EriiPet-Linux.run`：
```bash
chmod +x EriiPet-Linux.run
./EriiPet-Linux.run
```
常用控制命令：
```bash
./EriiPet-Linux.run --toggle          # 隐藏 / 显示
./EriiPet-Linux.run --bring-to-front  # 重置到右下角
./EriiPet-Linux.run --quit            # 挥手道别并退出
```
Linux 依赖（Ubuntu/Debian）：
```bash
sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1 gir1.2-gtklayershell-0.1 gir1.2-ayatanaappindicator3-0.1
```

## 目录结构
- `web/`：跨平台共享前端舞台、60fps 粒子引擎、黄色小本子气泡、互动日记与 10 张透明 WebP 立绘
- `linux/`：Linux GTK3 + WebKit2GTK 宿主与单文件打包脚本
- `windows/`：Windows 原生 WPF + WebView2 宿主与编译脚本
- `.github/workflows/release.yml`：自动构建并发布 Linux + Windows 双平台安装包

## License
MIT License（同人二次创作仅供个人桌面学习与娱乐使用）。
