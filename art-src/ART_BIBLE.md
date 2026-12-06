# Polyforge 美术圣经 — v1（Mini Golf「Willow Meadow」道具套件）

本文是 Polyforge Arcade 资产生产线的第一份《美术圣经》，随 Mini Golf「Willow Meadow」
道具套件一起诞生。后续每款游戏复制本文并只改「主题变体」一节；共性规则（材质、面数、
流水线、命名）改这里，一次生效。

- 适用范围：`art-src/` 生产的全部 3D 道具资产。
- 生成服务：Hyper3D `polygen`（Smart Low Poly），经 ZCode Coding Plan 计费。
- 上位计划：`docs/UPGRADE_PLAN.md` §6（资产生产线、原则、额度与许可）。

## 1. 美术方向

**风格化微缩景观道具**（“Polyforge 世界”基调，见计划 §11 第 2 项）：

- 高级桌游 token / 收藏级微缩模型的质感：精致、干净、克制。
- 明确**不幼稚**：没有大眼睛、夸张卡通表情、荧光色；比例厚实但形态真实。
- 玩具般厚实的比例：部件粗壮、倒角明显、轮廓在一眼距离内可读。
- 手绘感：颜色分区清晰，微弱做旧，无照片级纹理，无强反光。
- 哑光 PBR：metallic ≈ 0，roughness ≥ 0.6；金属只用于极小的点缀（桶箍、灯座）。

## 2. 色板（Willow Meadow 主题）

| 名称   | 色值      | 用途                       |
| ------ | --------- | -------------------------- |
| 草绿 1 | `#5FB86A` | 草地、树冠主色             |
| 草绿 2 | `#8CD48A` | 树冠亮部、草尖             |
| 草绿 3 | `#3F8F55` | 树冠暗部、树篱侧面         |
| 土棕   | `#8A6A4B` | 泥土、树干、根部           |
| 木亮   | `#A9774B` | 建筑木料、桶、箱           |
| 木暗   | `#7A5233` | 深色木梁、栏杆阴影         |
| 奶油漆 | `#F3E9D2` | 建筑墙面、栅栏、漆面       |
| 陶土   | `#C96B4A` | 屋顶、烟囱、花盆           |
| 石亮   | `#B9B2A6` | 石桥、石塔主色             |
| 石暗   | `#8F8A80` | 石块暗面、基座             |
| 水     | `#4FB3D9` | 水面（一律代码生成）       |
| 沙     | `#EAD9A6` | 沙坑、沙障                 |
| 点缀黄 | `#E8B84B` | 旗子、灯光、花朵点缀       |
| 点缀蓝 | `#7FB6D9` | 小面积点缀（窗、门牌背板） |
| 点缀橙 | `#E8896B` | 花朵、蘑菇帽点缀           |
| 白     | `#FAFAF7` | 栅栏、最高光部位           |

规则：一件道具的主色不超过 3 个色相；点缀色面积 < 10%。

## 3. 材质规则

- PBR：baseColor + metallic-roughness，可有法线贴图；**禁止**烘焙光照、AO 贴图、
  自发光贴图（灯光效果用 emissive 材质色实现，如灯塔灯室）。
- 贴图 ≤ 512²，WebP；能不用贴图就不用——单色区直接用顶点色/材质色表达。
- 无文字、无水印、无 logo；招牌类（signpost）牌面必须留空。
- 单件物体：**无地面、无底座、无场景**（石头底 ring 属于物体本身，允许）。

## 4. 尺寸与坐标约定（游戏代码依赖，优化脚本强制保证）

- GLB 格式，Y 轴向上，单位米。
- **原点在物体底部中心**（放到 y=0 地面上即贴合地面）；
  例外：`windmill-sail`、`watermill-wheel` 原点在转轴处。
- 正面朝 +Z。
- 实际包围盒与清单尺寸误差 ≤ ±10%。
- 面数预算：

| 类别     | 面数      | 例                                       |
| -------- | --------- | ---------------------------------------- |
| 小件     | 300–800   | bush、flowers、barrel、crate             |
| 中件     | 800–1500  | 树、lamp-post、kiosk、watermill-wheel    |
| 大型地标 | 1500–3500 | windmill-tower、lighthouse、stone-bridge |

- 体积：单件 ≤ 150 KB，全套 ≤ 2.5 MB。

## 5. 生成方式分工

**AI 生成（Hyper3D polygen）**：只有承担视觉识别度的道具——本套 25 件清单全部属
于这一类（见 §7 清单）。

**代码生成（three.js，绝不走 AI）**：地形、球道、水面、沙坑、粒子、UI、光照风格、
天空。理由见计划 §6.2——保住体积、避免风格散架。

**部件约定**：`windmill-tower` 不带叶片（叶片由代码装配并旋转）；`watermill` 不带
轮子（`watermill-wheel` 单独一件，代码装配旋转）。旋转件的原点必须在轴上。

## 6. 提示词模板（Hyper3D polygen，text → low-poly）

固定开头（每件复用，保证整套一致）+ 物体描述 + 收尾约定。生成参数：
`material: PBR`、`format: glb`、`mesh_mode: Quad`、`face_count` 按类别
（地标 2800–3000 / 中件 900–1500 / 小件 450–800）。

```
<head>
Stylized miniature diorama prop for a premium tabletop board game, hand-painted
collectible miniature, toy-like chunky proportions, clean readable silhouette,
soft subtle bevels, matte finish, refined and elegant, not childish. Muted
natural palette: fresh grass green, warm wood brown, cream, terracotta, soft
stone gray, warm yellow accents.

<per-object description, English, 1–3 sentences, includes target size in meters
and the palette role of each part>

<tail>
Single standalone object, no base, no ground plane, no water, no text, no
watermark, no letters. Y-up, origin at the ground, front facing the viewer.
```

禁止在提示词里出现品牌名、文字内容、具体 IP。要求“留空”的部位必须写
`NO letters, NO text`。每件最多重做 1 次，重做必须改提示词（换措辞、加约束），
不许原样重投。

## 7. 清单（25 件）

| key             | 尺寸 宽×高×深 (m) | 类别 | 面数预算  | 备注                                     |
| --------------- | ----------------- | ---- | --------- | ---------------------------------------- |
| windmill-tower  | 2.4×3.8×2.4       | 地标 | 1500–3500 | 不带叶片，正面 +Z 高处有轴               |
| windmill-sail   | 0.5×2.2×0.08      | 部件 | 300–800   | 原点在转轴端，沿 +Y 伸展（叶片长轴 = Y） |
| lighthouse      | 2.2×5.5×2.2       | 地标 | 1500–3500 |                                          |
| castle-tower    | 2.6×3.4×2.6       | 地标 | 1500–3500 | 圆柱塔 + 锥顶 + 小旗                     |
| stone-bridge    | 4.0×1.0×2.2       | 地标 | 1500–3500 | 桥面平整可走球，低矮桥栏                 |
| wooden-ramp     | 2.0×0.7×3.0       | 部件 | 300–1000  |                                          |
| watermill       | 2.4×3.0×1.6       | 地标 | 1500–3000 | 不带轮子                                 |
| watermill-wheel | 1.8×1.8×0.3       | 部件 | 500–1000  | 原点在轴心                               |
| kiosk           | 2.0×2.6×1.6       | 建筑 | 800–1500  | 条纹遮阳篷                               |
| pine-tree       | 1.8×3.4×1.8       | 植物 | 800–1500  | 2–3 层锥形树冠                           |
| round-tree      | 2.6×3.0×2.6       | 植物 | 800–1500  | 团状树冠                                 |
| bush            | 1.0×0.8×1.0       | 植物 | 300–800   |                                          |
| hedge           | 2.0×0.9×0.7       | 植物 | 300–900   |                                          |
| flowers         | 0.8×0.45×0.8      | 植物 | 300–800   |                                          |
| mushrooms       | 0.5×0.35×0.5      | 植物 | 300–800   |                                          |
| reeds           | 0.6×1.2×0.6       | 植物 | 300–800   |                                          |
| boulder-s       | 0.6×0.5×0.6       | 石木 | 300–800   |                                          |
| boulder-l       | 2.0×1.6×2.0       | 石木 | 500–1200  | 可带苔藓                                 |
| barrel          | 0.6×0.9×0.6       | 石木 | 300–800   |                                          |
| crate           | 0.7×0.7×0.7       | 石木 | 300–800   |                                          |
| fence           | 1.6×0.9×0.12      | 石木 | 300–800   |                                          |
| lamp-post       | 0.4×2.8×0.4       | 装饰 | 500–1200  |                                          |
| bench           | 1.4×0.85×0.55     | 装饰 | 300–800   |                                          |
| signpost        | 0.9×1.7×0.15      | 装饰 | 300–800   | 牌面留空，无文字                         |
| rowboat         | 1.8×0.7×0.8       | 装饰 | 300–800   | 船长沿 X                                 |

## 8. 命名与交付

- key 全小写 kebab-case，文件名 `<key>.glb`，投递到 `games/<slug>/assets/props/`。
- 原始生成物只落 `generated-3d/`（gitignore；选中的放 `generated-3d/<game>/selected/`），
  **不入库**——原始件每件约 0.6 MB，是成品的十倍，入库会让仓库随资产量线性膨胀。
  处理后的成品才进 `games/`。
- 每件资产在 `art-src/<game>/manifest.json` 登记：提示词、任务 id、日期、credits、
  面数、字节数、贴图尺寸、朝向修正、状态（approved / pending / rejected）。

## 9. 流水线（可复用）

```
polygen(prompt, face_count, PBR, glb)
  → generated-3d/<game>/<key>/        # 原始产物（链接 7 天过期，立刻下载）
  → generated-3d/<game>/selected/<key>.glb   # 选中的原件（本机留存，不入库）
  → tools/optimize-glb.mjs            # prune/weld/simplify/贴图 WebP ≤512/归一化尺寸/原点归位
  → games/<slug>/assets/props/<key>.glb
  → tools/prop-gallery.mjs            # viewer + 无头 Chrome 截图 → CONTACT_SHEET + thumbs
  → 人工（Agent）看图评审，manifest 标状态
```

详见 `art-src/README.md`。

## 10. 许可

全部模型由 ZCode 的 Hyper3D 插件（Coding Plan 计费）生成，**商用许可条款尚未确认**
（计划 §6.3 的空白项）。上线商用前需用户向服务方确认；记录见
`art-src/golf-kit/LICENSE-NOTES.md` 与 manifest。不在仓库根添加 LICENSE 文件。
