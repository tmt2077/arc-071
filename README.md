# 雪阙 · ARC 071

在雪地里与守卫交手，沿石阶登殿。本项目使用独立的 WebGL 2 渲染器、原生键鼠输入和实时战斗模拟。画面由当前电脑生成，游玩时无需本地引擎、客户端或远程视频。

## 试玩

用桌面版 Chrome 或 Edge 打开完整审阅链接，开启硬件加速。出现「入殿」即可操作。按 H 查看招式。要审阅材质与发丝，等页面显示「高清细节已就绪」再按 V 近观，滚轮可以调整距离。

第一批数据包含完整角色网格、动作、法术、音轨与场景基础层。浏览器在下载时预编译着色器，并在独立线程解包。进入后会继续加载高分辨率贴图，额外的几何细节按可见区域和显存预算调入。

| 浏览器支持的纹理 | 入殿所需资源 | 计入后台补载 |
| --- | ---: | ---: |
| BC1、BC3、BC5 与 sRGB | 162 MiB | 535 MiB |
| 兼容格式 | 177 MiB | 272 MiB |

表中未计入页面和按视野调入的几何数据。浏览器允许本地缓存时会复用校验通过的加密分块，重新打开只需下载缺失或更新的分块。无痕窗口关闭、浏览器清理缓存或可用空间不足时可能需要重新下载。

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

守卫初始气血为 1,920。重试时双方恢复全部气血，技能计时重置。默认选择精细画质。切出页面会自动暂停。首次到达新位置时，高精度物件会逐步载入。浏览器性能取决于 GPU、分辨率、内存与网络。

## 技术说明

角色载入 44 张带原始多级纹理的压缩贴图，最大边长 4096 像素。兼容模式使用浏览器解码的贴图。场景按视锥、距离与屏幕上的几何误差调度。近景优先调入完整几何，常规物体和大物体的近景范围分别约为 14 米和 20 米。纹理以 16 米和 92 米为分界，中景保留可辨细节，远景优先使用常驻的基础网格。大型地标、树枝遮罩和贴近镜头的部件单独判断。物体按包围盒离相机最近的位置归类。缓存会为待传输的数据预留空间，先回收视野外的远景。几何缓冲使用 16 位位置与纹理坐标，法线使用八面体编码，集中到绘制时解码。站点文件大小、缓存预算与浏览器实际占用分别统计。离线预计算的光照数据与动态角色深度阴影、脚底接触和雪层形变结合。远处山体由预先烘焙的多层遮罩构成。飞剑沿预计算轨迹飞行，眉心光束、散射火星和战斗时的光晕采用独立的深度遮挡与角色避让。网页运行时没有调用 DLSS、DXR 或 Nanite。

战斗配乐《倚雪鸣金》为本演示创作。立体声混音包含风声、踩雪、石阶脚步、格挡、四种法术和命中反馈，声像随方位变化。首次光束施法会用到所提供录音中的一句人声。法术音效重新设计，乐器与环境采样包括 [VSCO 2 Community](https://versilian-studios.com/vsco-community/)、[VCSL](https://github.com/sgossner/VCSL)、[xkeril](https://freesound.org/people/xkeril/sounds/611277/)、[SketchMan3](https://opengameart.org/content/wind-whoosh-loop) 和 [Vrymaa](https://freesound.org/people/Vrymaa/sounds/773736/) 的 CC0 素材。

安装 Node.js 22 或更高版本。执行 `npm ci`、`npm run build`、`npm test`。将 `docs` 作为静态站点根目录，通过 HTTPS 或 localhost 访问。GitHub Pages 的发布源为 main 分支的 /docs 目录。构建和文件完整性检查不需要访问码。

轨迹计算、混音、布料和发束模拟的 WebAssembly 模块已随项目提供。如需重编译，在仓库根目录中用带 wasm-ld 的 Clang 执行以下命令。

```sh
clang --target=wasm32 -O3 -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=closest -Wl,--export=__heap_base -Wl,--initial-memory=262144 -Wl,--strip-all -o src/probes.wasm src/probes.c
clang --target=wasm32 -O3 -ffp-contract=off -mbulk-memory -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=begin -Wl,--export=cue -Wl,--export=render -Wl,--export=bind -Wl,--export=__heap_base -Wl,--export=battle -Wl,--export=silence -Wl,--initial-memory=262144 -Wl,--strip-all -o src/acoustic.wasm src/acoustic.c
clang --target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=advance -Wl,--export=couple -Wl,-z,stack-size=131072 -Wl,--export=__heap_base -Wl,--initial-memory=4194304 -Wl,--max-memory=4194304 -Wl,--strip-all -o src/fabric.wasm src/fabric.c
clang --target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=stage -Wl,--export=command -Wl,--export=beam -Wl,--export=scatterAt -Wl,--export=flight -Wl,--export=readMarks -Wl,--export=capacity -Wl,--export=dropped -Wl,--export=colorTable -Wl,--export=postGrades -Wl,--export=survey -Wl,--export=sampleSpace -Wl,--export=filterBody -Wl,--export=orderView -Wl,--export=orderRows -Wl,--export=orderCount -Wl,--export=orderCheck -Wl,--export=orders -Wl,--export=__heap_base -Wl,--initial-memory=8388608 -Wl,--max-memory=8388608 -Wl,--strip-all -o src/arcs.wasm src/arcs.c
clang --target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=sweep -Wl,--export=__heap_base -Wl,--initial-memory=4194304 -Wl,--max-memory=4194304 -Wl,--strip-all -o src/tresses.wasm src/tresses.c
```

## 访问范围

本仓库用于单独的技术审阅。链接片段内的访问码由浏览器在本地读取，未随站点源代码发布。收到完整链接的人可以读取试玩数据，请仅在获准的审阅范围内分享。项目素材及第三方依赖的权利归各自权利人。依赖许可见 `docs/THREE-LICENSE.txt` 和 `docs/MESH-LICENSE.txt`。
