# 雪阙 · ARC 071

扮演二郎神杨戬，在小雷音寺的正殿广场或冰湖与守卫交手。两个场景都可使用四种法术和蓄力斧击。浏览器优先使用 WebGPU，在设备不支持时使用 WebGL 2。两条渲染路径共用同一套模型、动作、音轨和战斗逻辑。画面由当前电脑生成，游玩时无需本地引擎、客户端或远程视频。

## 试玩

用桌面版 Chrome 或 Edge 打开完整审阅链接，开启硬件加速。标题页默认选中「正殿」。选择「冰湖」，等山门和冰面出现后点「入湖」。游戏中可按 P 选择「前往冰湖」或「返回正殿」，再点「继续」。切换场景会重新开局，保留实战、站桩或空场的选择。按 H 查看招式。要审阅材质与发丝，等页面显示「高清细节已就绪」再按 V 近观，滚轮可以调整距离。

首次选择冰湖会额外载入约 66.5 MiB。如果浏览器还保留上一版冰湖的全部缓存，只需补载约 9.5 MiB 的庙岸岩石和石材细节。可以取消下载或在失败后重试。切换到冰湖后，沿石狮之间的石阶可走到小庙门前。近处的裸冰倒影稍强，远处、霜层和裂纹仍保留漫反射质感，坚冰上不留雪坑。

第一批数据包含完整角色网格、动作、法术、音轨与场景基础层。浏览器在下载时预编译着色器，并在独立线程解包。战斗音效与首批场景并行加载，校验通过后可复用本机缓存。载入页按实际贴图上传数量和音效处理进度显示状态。进入后会继续加载高分辨率贴图，额外的几何细节按可见区域和显存预算调入。

| 浏览器支持的纹理 | 入殿所需资源 | 计入后台补载 |
| --- | ---: | ---: |
| BC1、BC3、BC5 与 sRGB | 232 MiB | 627 MiB |
| 兼容格式 | 226 MiB | 367 MiB |

表中未计入页面、载入预览和按视野调入的几何数据。载入时标有「实机预览」的画面来自同一浏览器版本，入殿时切换到实时渲染。浏览器允许本地缓存时会复用校验通过的加密分块，重新打开只需下载缺失或更新的分块。无痕窗口关闭、浏览器清理缓存或可用空间不足时可能需要重新下载。

| 操作 | 按键 |
| --- | --- |
| 步行、冲刺、缓步 | WASD、Shift、C |
| 转动、调整距离 | 鼠标、滚轮 |
| 切换锁定，进场默认自由视角 | Tab 或鼠标中键 |
| 轻击连招、重击 | 鼠标左键、按住右键蓄力后松开 |
| 闪身、格挡、回元 | 空格、Q、F |
| 四种法术 | 1、2、3、4 |
| 近观、隐藏界面、帧率 | V、U、I |
| 镜头回正、全景 | 退格、Home |
| 招式说明、暂停、全屏 | H、P、G |
| 胜后在殿门或冰湖小庙门前调息 | E |
| 重试、静音 | R、M |

暂停或打开招式菜单可以在实战、站桩和空场之间切换，切换后重新开局。站桩保留受击反馈。空场中杨戬面向镜头，背后是所选场景的正殿或冰湖山门。可用鼠标自由环绕，滚轮调整远近。可单独关闭配乐，保留环境与战斗原声。演示中的法力无限，体力和招式冷却照常计算。

原地起步后，普通前行沿用步行动画的根位移，约为每秒 1.16 米。按住 Shift 冲刺，锁定时每秒 2.78 米，自由移动时每秒 4.16 米。雪坑和边缘隆起使用同一层网格，脚印随左右脚接触写入。

守卫初始气血为 1,920。重试时双方恢复全部气血，技能计时重置。默认选择精细画质。切出页面会自动暂停。首次到达新位置时，高精度物件会逐步载入。浏览器性能取决于 GPU、分辨率、内存与网络。

## 比较两台电脑

从标题画面选择「性能对照」。保持窗口在前台，等高清数据载入，再比较窗口原尺寸与 1920 × 1080 的固定机位。两者相同时只测一轮。点击「复制结果」可获取浏览器、图形适配器、帧时间与慢帧次数，不含访问码。对照过程只在本机执行。

- 标题画面右下角可切换渲染方式并重载。链接的查询参数 `renderer=webgl2` 可固定兼容模式，`renderer=webgpu` 可重新尝试 WebGPU。参数 `bench=1` 将在载入后自动对照。参数 `cap=1080` 可从打开网页起限制渲染像素数。
- 战斗中按 I 查看近六秒的帧时间、画面尺寸和资源补载情况。复制的对照结果还会列出提交时间、首批缓存命中率和高清就绪时间。提交时间从帧回调开始算到渲染命令发出，包含等待动画线程的时间，与 GPU 执行时间可能重叠。GPU 耗时基于设备提供的时间戳采样，未提供时显示横线。图形资源统计覆盖程序管理的缓冲与贴图，不含浏览器及驱动的全部开销。
- 如果只在大窗口卡顿，按 P 把渲染像素上限设为 1080p。这个选项保留窗口比例和精细材质。需要降低像素开销时也可单独切换光照。调整后按「继续」即可。
- 画质和渲染器不同会改变结果。固定镜头不包含战斗、特效与移动中的几何调入成本。

## 技术说明

冰湖由独立的加密资源包提供。线上从同一仓库的固定提交加载 `ice/`，本地调试时需把 `/ice/` 映射到仓库根目录的 `ice/`，其余静态内容从 `docs/` 提供。冰湖的地面碰撞、台阶高度、建筑投影和渲染网格分开打包。角色和武器继续使用同一套骨骼、输入与受击逻辑。两个渲染后端共用 `src/ice-shaders.js` 中的冰面、山石、积雪与薄雾材质表达式。山体根据原始岩面朝向和遮蔽分布积雪。庙旁的岩块和石构件使用单独的几何与材质增量，按原始槽位替换，保留场景实例和碰撞。山门使用离线光线步进生成的三维光照和距离数据，见 `src/ice-optics.js`。技能光在局部按距离场计算遮挡。冰面在独立图层中渲染镜像视图，再根据距离、视角和粗糙度过滤。动态阴影和足底接触沿用角色骨骼。

WebGPU 使用独立的 WGSL 着色器、顶点和索引缓冲、图形与计算管线。资源下载时异步预编译常见组合。大尺寸压缩贴图按行分帧提交，完整写入后再更换绑定。补载时在独立线程中解码大面积不透明的场景贴图，每帧提交最多 4 MiB 的这类像素数据，完成后生成各级纹理。透明贴图仍沿用原有的解码与采样流程。精细画质下的增强光照在高动态范围画面里采样深度，计算近距离方向性接触阴影和局部漫反射，再进入肤色扩散、发丝过滤和曝光处理。屏幕外的遮挡仍依赖阴影贴图和烘焙数据。

`src/pipeline.json` 保存预生成的压缩 WGSL 程序与材质接口，`src/warm.json` 保存管线布局。两者均随代码提供。常规构建不需要本地着色器转换器。修改着色器接口时要同步两份数据并测试两种贴图格式。

角色载入 44 张带原始多级纹理的压缩贴图，最大边长 4096 像素。兼容模式先显示小尺寸贴图，再加载浏览器解码的完整贴图。场景按视锥、距离与屏幕上的几何误差调度。近景优先调入完整几何，常规物体和大物体的近景范围分别约为 14 米和 20 米。纹理以 16 米和 92 米为分界，中景保留可辨细节，远景优先使用常驻的基础网格。大型地标、树枝遮罩和贴近镜头的部件单独判断。物体按包围盒离相机最近的位置归类。缓存会为待传输的数据预留空间，先回收视野外的远景。几何缓冲使用 16 位位置与纹理坐标，法线使用八面体编码，集中到绘制时解码。站点文件大小、缓存预算与浏览器实际占用分别统计。离线预计算的光照数据与动态角色深度阴影、脚底接触和雪层形变结合。远处山体由预先烘焙的多层遮罩构成。飞剑沿预计算轨迹飞行，眉心光束、散射火星和战斗时的光晕采用独立的深度遮挡与角色避让。网页运行时没有调用 DLSS、DXR 或 Nanite。

战斗配乐《倚雪鸣金》为本演示创作。立体声混音包含风声、踩雪、石阶脚步、格挡、四种法术和命中反馈，声像随方位变化。首次光束施法会用到所提供录音中的一句人声。法术音效重新设计，乐器与环境采样包括 [VSCO 2 Community](https://versilian-studios.com/vsco-community/)、[VCSL](https://github.com/sgossner/VCSL)、[xkeril](https://freesound.org/people/xkeril/sounds/611277/)、[SketchMan3](https://opengameart.org/content/wind-whoosh-loop) 和 [Vrymaa](https://freesound.org/people/Vrymaa/sounds/773736/) 的 CC0 素材。

安装 Node.js 22 或更高版本。执行 `npm ci`、`npm run build`、`npm test`。将 `docs` 作为静态站点根目录，通过 HTTPS 或 localhost 访问。GitHub Pages 的发布源为 main 分支的 /docs 目录。构建和文件完整性检查不需要访问码。

轨迹计算、混音、布料和发束模拟的 WebAssembly 模块已随项目提供。如需重编译，在仓库根目录中用带 wasm-ld 的 Clang 执行以下命令。

```sh
clang --target=wasm32 -O3 -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=closest -Wl,--export=__heap_base -Wl,--initial-memory=262144 -Wl,--strip-all -o src/probes.wasm src/probes.c
clang --target=wasm32 -O3 -ffp-contract=off -mbulk-memory -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=begin -Wl,--export=cue -Wl,--export=render -Wl,--export=bind -Wl,--export=__heap_base -Wl,--export=battle -Wl,--export=silence -Wl,--initial-memory=262144 -Wl,--strip-all -o src/acoustic.wasm src/acoustic.c
clang --target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=advance -Wl,--export=couple -Wl,-z,stack-size=131072 -Wl,--export=__heap_base -Wl,--initial-memory=4194304 -Wl,--max-memory=4194304 -Wl,--strip-all -o src/fabric.wasm src/fabric.c
clang --target=wasm32 -std=c23 -fno-math-errno -ffp-contract=off -fno-builtin -nostdlib -O3 -fvisibility=hidden -Wl,--no-entry -Wl,--export-all -Wl,--initial-memory=50331648 -Wl,--strip-all -Wl,--stack-first -Wl,-z,stack-size=524288 src/arcs.c -o src/arcs.wasm
clang --target=wasm32 -std=c23 -nostdlib -O3 -fno-builtin -fno-math-errno -ffp-contract=off -Wl,--no-entry -Wl,--export=sweep -Wl,--export=__heap_base -Wl,--initial-memory=4194304 -Wl,--strip-all -Wl,--stack-first -Wl,-z,stack-size=65536 -o src/tresses.wasm src/tresses.c
```

## 访问范围

本仓库用于单独的技术审阅。链接片段内的访问码由浏览器在本地读取，未随站点源代码发布。收到完整链接的人可以读取试玩数据，请仅在获准的审阅范围内分享。项目素材及第三方依赖的权利归各自权利人。依赖许可见 `docs/THREE-LICENSE.txt` 和 `docs/MESH-LICENSE.txt`。

雪沿使用 [Christoph Peters 的 Blue Noise](https://github.com/Calinou/free-blue-noise-textures/blob/master/128_128/LDR_RG01_0.png) 做采样位置扰动。该素材采用 CC0 许可。
