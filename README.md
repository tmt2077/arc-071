# 雪阙 · ARC 071

在雪地里与守卫交手，沿石阶登殿。本项目使用独立的 WebGL 2 渲染器、原生键鼠输入和实时战斗模拟。画面由当前电脑生成，游玩时无需本地引擎、客户端或远程视频。

## 试玩

用桌面版 Chrome 或 Edge 打开收到的完整审阅链接。支持 BC1、BC3、BC5 和对应 sRGB 采样的电脑会优先加载原始材质，基础下载约 464 MiB。缺少所需格式时自动使用约 166 MiB 的兼容数据。初始视野还会加载约 57 MiB 的几何细节，其余区域按需读取。请保持标签页在前台，并开启浏览器硬件加速。点击「入殿」后可按 H 查看操作。选择「近观角色」可以直接检查发丝和面部。

| 操作 | 按键 |
| --- | --- |
| 移动、疾行、缓步 | WASD、Shift、C |
| 转动、调整距离 | 鼠标、滚轮 |
| 锁定 | Tab 或鼠标中键 |
| 轻击连招、重击 | 鼠标左键、右键 |
| 闪身、格挡、回元 | 空格、Q、F |
| 四种法术 | 1、2、3、4 |
| 近观、隐藏界面、帧率 | V、U、I |
| 镜头回正、全景 | 退格、Home |
| 招式说明、暂停、全屏 | H、P、G |
| 胜后在殿门调息 | E |
| 重试、静音 | R、M |

默认选择精细画质。切出页面会自动暂停。首次到达新位置时，高精度物件会逐步载入。浏览器性能取决于 GPU、分辨率、内存与网络。

## 技术说明

角色载入 44 张带原始多级纹理的压缩贴图，最大边长 4096 像素。兼容模式使用浏览器解码的贴图。场景采用分级几何体、视锥裁剪和实例化绘制。离线预计算的光照数据与动态角色深度阴影、脚底接触和雪层形变结合。网页运行时没有调用 DLSS、DXR 或 Nanite。风声、脚步和命中声由程序合成。

安装 Node.js 22 或更高版本。执行 `npm ci`、`npm run build`、`npm test`。将 `docs` 作为静态站点根目录，通过 HTTPS 或 localhost 访问。GitHub Pages 的发布源为 main 分支的 /docs 目录。构建和文件完整性检查不需要访问码。

布料和发束模拟的 WebAssembly 模块已随项目提供。如需重编译，在仓库根目录中用带 wasm-ld 的 Clang 执行以下命令。

```sh
clang --target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=advance -Wl,--export=__heap_base -Wl,--initial-memory=4194304 -Wl,--max-memory=4194304 -Wl,--strip-all -o src/fabric.wasm src/fabric.c
clang --target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=sweep -Wl,--export=__heap_base -Wl,--initial-memory=4194304 -Wl,--max-memory=4194304 -Wl,--strip-all -o src/tresses.wasm src/tresses.c
```

## 访问范围

本仓库用于单独的技术审阅。链接片段内的访问码由浏览器在本地读取，未随站点源代码发布。收到完整链接的人可以读取试玩数据，请仅在获准的审阅范围内分享。项目素材及第三方依赖的权利归各自权利人。依赖许可见 `docs/THREE-LICENSE.txt` 和 `docs/MESH-LICENSE.txt`。
