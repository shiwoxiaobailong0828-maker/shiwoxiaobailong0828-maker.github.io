// ============================================================================
// 是我小白龙 · 浮空微缩群岛 (shiwoxiaobailong.me) 数据配置中心
// 延续「只改一处数组即自动归岛」规范：
// 1. 新增作品：往 WORKS 追加一项（若指定 island 则落入该专岛；未指定时 AI/工具自动入驻 workshop 工坊岛，
//    3D 作品自动在群岛外环生成悬浮画框微缩子岛）。
// 2. 新增科普短片：往 VIDEOS 追加一项，自动登上 cinema 露天影院岛与全局总览抽屉。
// ============================================================================

const SITE_META = {
  brandEn: "XIAOBAILONG",
  brandZh: "是我小白龙",
  domain: "shiwoxiaobailong.me",
  tagline: "代码、微缩世界与智能体造物集",
  bio: "专注于用纯代码构建可交互的 3D 微缩景观、领域 AI 智能体与科普短片。这里没有静态陈列，每一座浮岛背后都是一件点开即玩的真实作品。",
  email: "shiwoxiaobailong0828@gmail.com",
  githubUser: "shiwoxiaobailong0828-maker",
  githubUrl: "https://github.com/shiwoxiaobailong0828-maker"
};

const ISLANDS = [
  {
    id: "origin",
    no: "01",
    name: "云端序厅",
    en: "ORIGIN PAVILION",
    kind: "hub",
    pos: [0, 1.35, -0.2],
    baseScale: 1.42,
    rockDepth: 1.15,
    seed: 101,
    palette: { deck: 0xf9f4eb, trim: 0xe3c796, soil: 0xc2a385, rock: 0x9e8874 },
    camOffset: [1.2, 6.8, 14.8],
    lookOffset: [0, 1.25, 0],
    summary: "群岛中枢与静谧观景台。由此环视八座浮岛，或任选一处微缩地标推镜登岛。",
    accent: "#e2b86b"
  },
  {
    id: "sakura",
    no: "02",
    name: "樱花树下",
    en: "SAKURA ISLE",
    kind: "flagship",
    workSlug: "sakura-isle",
    pos: [-13.8, 0.95, -4.6],
    baseScale: 1.1,
    rockDepth: 1.02,
    seed: 209,
    palette: { deck: 0x88c982, trim: 0x74b56e, soil: 0xa87654, rock: 0x876e5e },
    camOffset: [5.6, 4.6, 9.4],
    lookOffset: [0, 1.35, 0],
    summary: "垂枝巨樱、暖光石灯笼与花瓣海微缩圆岛，内置五时段天光与程序化日式筝曲。",
    accent: "#f48fb1"
  },
  {
    id: "glass",
    no: "03",
    name: "玻璃微景观",
    en: "GLASS TERRARIUM",
    kind: "flagship",
    workSlug: "glass-diorama",
    pos: [13.8, 1.2, -3.2],
    baseScale: 1.02,
    rockDepth: 0.98,
    seed: 317,
    palette: { deck: 0xdce6ee, trim: 0xb0c2d2, soil: 0x8c97a6, rock: 0x6f7b8a },
    camOffset: [-5.8, 4.6, 9.4],
    lookOffset: [0, 1.3, 0],
    summary: "封存于光学玻璃方盒内的浮空低多边形雪山、岩壁飞瀑与镜面荷塘。",
    accent: "#73b9e6"
  },
  {
    id: "konbini",
    no: "04",
    name: "雨夜便利店",
    en: "MIDNIGHT KONBINI",
    kind: "flagship",
    workSlug: "konbini",
    pos: [-12.6, -0.15, 6.8],
    baseScale: 1.12,
    rockDepth: 1.04,
    seed: 431,
    palette: { deck: 0x455060, trim: 0x6e7b8c, soil: 0x7a685c, rock: 0x5d5a60 },
    camOffset: [6.0, 4.4, 9.2],
    lookOffset: [0, 1.15, 0],
    summary: "三渲二日式雨夜街角微缩模型，入夜亮起暖光橱窗与招牌灯带，自带电影级自动运镜。",
    accent: "#ffb347"
  },
  {
    id: "linxun",
    no: "05",
    name: "临汛沙盘",
    en: "HYDROLOGY SANDBOX",
    kind: "flagship",
    workSlug: "linxun",
    pos: [11.8, 0.05, 7.6],
    baseScale: 1.14,
    rockDepth: 1.08,
    seed: 547,
    palette: { deck: 0xe3be96, trim: 0xcf9f74, soil: 0xb37754, rock: 0x8f664d },
    camOffset: [-6.0, 4.7, 9.6],
    lookOffset: [0, 1.05, 0],
    summary: "水库拱坝与流域地形微缩沙盘，结合自然语言 AI 调度员与本地水文结算引擎。",
    accent: "#55b6d9"
  },
  {
    id: "workshop",
    no: "06",
    name: "小智工坊",
    en: "AI ATELIER",
    kind: "cluster-works",
    pos: [-6.8, 1.75, -12.6],
    baseScale: 1.06,
    rockDepth: 1.0,
    seed: 653,
    palette: { deck: 0xf4ece0, trim: 0xc98a55, soil: 0xb0937a, rock: 0x8e7b6b },
    camOffset: [3.6, 4.8, 9.8],
    lookOffset: [0, 1.2, 0],
    summary: "领域 AI 智能体与效率工具实验室，收录 6 款「小智」专业助手与《一页秋招》工作台。",
    accent: "#f07840"
  },
  {
    id: "cinema",
    no: "07",
    name: "星光影院",
    en: "OPEN-AIR CINEMA",
    kind: "cinema",
    pos: [7.6, 1.6, -12.2],
    baseScale: 1.08,
    rockDepth: 1.02,
    seed: 769,
    palette: { deck: 0x8c5e42, trim: 0x704932, soil: 0x87624d, rock: 0x695754 },
    camOffset: [-3.4, 4.7, 9.8],
    lookOffset: [0, 1.25, 0],
    summary: "悬浮于云海北岸的露天微缩剧场，展映全部由代码与 AI 协同制作的科普短片。",
    accent: "#e8a45c"
  },
  {
    id: "lighthouse",
    no: "08",
    name: "开源灯塔",
    en: "OPEN-SOURCE BEACON",
    kind: "github",
    pos: [-2.8, -0.45, 12.2],
    baseScale: 1.08,
    rockDepth: 1.06,
    seed: 887,
    palette: { deck: 0x7dc4d8, trim: 0xe8dec8, soil: 0x9b7e66, rock: 0x786b62 },
    camOffset: [2.2, 4.9, 10.6],
    lookOffset: [0, 1.45, 0],
    summary: "实时同步 GitHub 公开代码仓库，按 3D 场景、AI 智能体与实用工具自动归档。",
    accent: "#d94e41"
  }
];

const WORKS = [
  {
    slug: "fengdu-ghost-city",
    island: "origin",
    name: "丰都鬼城 · 幽都夜游",
    cat: "3D / PERSPECTIVE ILLUSION",
    status: "live",
    badge: "最新代表作",
    vlabel: "80秒 1080P60 完整循环片",
    desc: "80 秒无缝循环的重庆丰都鬼城 3D 视错觉夜游：从超长焦平面画炸开立体山城，含喷火鬼王、自开鬼门关、天子殿审案与九洞十八层地狱。",
    long: "以重庆丰都名山风景区为蓝本制作的 3D 视错觉无缝循环作品：开场 400m 超长焦将奈何桥、鬼国神宫牌坊、阴司街吊脚楼、天子殿与十八层地狱压成一张高密度民俗版画，随后通过平滑 C² 弧线运镜依次游览——孟婆盛汤与鬼新娘迎亲、哼哈祠吹风、石雕鬼王张嘴喷火、牛头马面守关开鬼门、天子殿孽镜高悬审案、望乡台显影故乡，最后顺着山崖滑览九洞十八层地狱并无缝衔接回起点。配乐为纯中国民乐（唢呐、洞箫、二胡、古筝、琵琶与中式打击乐），可在网页内同步播放、拖动时间轴或点击 11 个地标直达。",
    feats: [
      "超长焦平面→立体纵深视错觉 + 9 段 C² 弧线平滑运镜，80 秒首尾无缝循环",
      "11 处丰都地标全配镜头触发专属交互：鬼王喷火、鬼门自开、九洞十八层地狱各层独立机关",
      "纯中国民乐原声配乐（唢呐 / 二胡 / 洞箫 / 古筝 / 琵琶），支持网页内同步播放与地标跳转"
    ]
  },
  {
    slug: "sakura-isle",
    island: "sakura",
    name: "樱花树下",
    cat: "3D / WEBGL DIORAMA",
    status: "live",
    badge: "精选代表作",
    desc: "黄昏火烧云下的垂枝樱花岛：抓地盘根、簇生草坪、倒角木长椅与随浪起伏的花瓣海，五时段三天气可 360° 环视。",
    long: "一座漂在花瓣海上的微缩公园圆岛，岛上盛放着巨型垂枝樱花树：树根自然抓地，树下设倒角木长椅、野餐垫与九盏暖光灯笼，四周环绕振翅凤蝶与随波浪起伏的落樱花海。整座岛零外部模型、零图片贴图，纯代码实时生成几何与日式筝曲声景。",
    feats: [
      "抓地盘根、成簇草坪、倒角长椅与花海波浪几何耦合",
      "清晨 / 正午 / 午后 / 黄昏 / 夜晚五套天光，晴 / 雨 / 雪三态天气",
      "祈愿丝带、点灯笼、摇树落樱，内置程序化日式筝曲与海浪声景"
    ]
  },
  {
    slug: "glass-diorama",
    island: "glass",
    name: "玻璃微景观",
    cat: "3D / WEBGL DIORAMA",
    status: "live",
    badge: "精选代表作",
    desc: "封在透明玻璃方盒里的浮空雪山岛：低多边形山峰、岩壁飞瀑、浮荷池塘，支持一键降雨与电影巡览。",
    long: "悬于空中的圆形微缩岛屿被封装进一只透明光学玻璃方盒：四座低多边形尖峰拼成雪山，水流从岩壁垂落山脚荷塘，坡地林木环绕，上空漂浮三朵柔光云。无任何外部贴图与模型文件，单 HTML 纯代码生成。",
    feats: [
      "一键降雨：雨丝入盒、湖面涟漪、玻璃壁水珠滑落并自动转冷调光影",
      "8 秒电影巡览运镜：自动绕场推拉并在途中经历一场雨过天晴",
      "白昼 / 黄昏 / 深夜三档光色，支持自由旋转缩放与高清 PNG 截图"
    ]
  },
  {
    slug: "konbini",
    island: "konbini",
    name: "雨夜便利店",
    cat: "3D / WEBGL DIORAMA",
    status: "live",
    badge: "精选代表作",
    desc: "三渲二微缩 3D 日式街角：亮着暖光的便利店橱窗，支持逐层生长搭建动画与 25 秒自动电影运镜。",
    long: "能握在掌心把玩的日式雨夜街角微缩模型：从木质底座起步，路面、店内货架、一至三层建筑逐层向上零穿模生长，随后霓虹点亮、细雨落下。透过落地窗可见关东煮、冷饮柜与拉面吧台，环境音效全部由 WebAudio 实时合成。",
    feats: [
      "从底座到三层楼零穿模逐层搭建动画，按 R 键随时重播",
      "按 1–4 切换微雨 / 中雨 / 雷暴 / 星夜，按 L 键触发闪电",
      "按 P 键启动 25 秒电影级自动运镜与实时合成配乐"
    ]
  },
  {
    slug: "linxun",
    island: "linxun",
    name: "临汛",
    cat: "AI SIMULATION · 防汛沙盘",
    status: "live",
    badge: "精选代表作",
    desc: "全 3D 流域防汛指挥模拟：用自然语言下达调闸、转移与抢险指令，由本地水文物理引擎实时演算。",
    long: "涵盖上游水库大坝、中游城区与下游村落的全 3D 微缩流域沙盘。玩家坐镇指挥席，用日常口语下令，AI 调度员解析意图并复述确认，底层由确定性水文模型逐回合演算库容、洪峰与险情。",
    feats: [
      "自然语言指挥：口语下令自动解析为标准化调度动作并复述确认",
      "真实水文引擎结算：库容泄洪、洪峰演进与群众转移精算评分",
      "动态突发险情：管涌、断电、山洪与指令延迟考验临场决策"
    ]
  },
  {
    slug: "qiuzhao",
    island: "workshop",
    name: "一页秋招",
    cat: "WEB TOOL · 求职工作台",
    status: "live",
    badge: "效率工具",
    desc: "极简求职工作台：将投递进度看板、面试日程与多 Offer 维度对比全部收纳进单页空间。",
    long: "针对秋招高频投递场景设计的轻量工作台，告别零散表格与记忆混乱，一页统揽所有岗位状态流转、转化漏斗统计与多 Offer 并排雷达对比。",
    feats: [
      "全流程状态看板：投递、笔试、面试、意向书一页清晰追踪",
      "投递漏斗与周度进度统计自动汇总",
      "多 Offer 薪资、城市、成长性并排量化对比"
    ]
  },
  {
    slug: "shuibao",
    island: "workshop",
    name: "水保小智",
    cat: "AI AGENT · 水土保持",
    status: "live",
    badge: "智能体",
    desc: "土壤侵蚀诊断助手：结合坡度、降雨与地貌因子评估侵蚀风险，生成针对性水土保持治理建议。",
    long: "将专业水土保持评估体系转化为直观的交互诊断工具，通过 17 项核心指标测算低至极高四档风险，并输出结构化治理方案报告。",
    feats: [
      "17 项专业指标量化评分，划分四档侵蚀风险等级",
      "内置 47 条水土保持专业知识库即时问答",
      "一键生成可导出的诊断建议报告"
    ]
  },
  {
    slug: "xinglv",
    island: "workshop",
    name: "行旅小智",
    cat: "AI AGENT · 旅行规划",
    status: "live",
    badge: "智能体",
    desc: "轻量旅行规划参谋：输入目的地与天数，快速排布每日顺路动线、预算拆分与错峰体验建议。",
    long: "面向自由行场景的路线排布助手，兼顾景点地理顺路度、体能节奏与预算控制，提供避开人潮的小众替代方案。",
    feats: [
      "按天生成顺路动线与时间节奏分配",
      "交通、住宿、餐饮预算清晰拆解",
      "精选低拥挤度小众体验路线"
    ]
  },
  {
    slug: "tansuo",
    island: "workshop",
    name: "碳索小智",
    cat: "AI AGENT · 双碳计算",
    status: "live",
    badge: "智能体",
    desc: "个人碳足迹探索助手：把抽象的双碳概念拆解为日常衣食住行的碳排账单与减排行动清单。",
    long: "一本会算账的双碳生活指南，直观量化每日通勤、饮食与用电产生的碳足迹，并用通俗语言科普碳中和核心概念。",
    feats: [
      "日常衣食住行个人碳足迹快速测算",
      "双碳与碳汇核心概念通俗解读",
      "可落地的日常低碳行动建议清单"
    ]
  },
  {
    slug: "nongqing",
    island: "workshop",
    name: "农情小智",
    cat: "AI AGENT · 智慧农情",
    status: "live",
    badge: "智能体",
    desc: "田间农情辅助哨兵：解读土壤墒情、作物长势与气象风险，提供分阶段农时管理参考。",
    long: "围绕农田日常看护需求打造的轻量顾问，联动土壤水分指标与季节气象变化，给出灌溉、追肥与防灾提示。",
    feats: [
      "土壤墒情分级解读与灌溉提示",
      "作物关键生育期长势巡检清单",
      "节气农时与灾害天气应对参考"
    ]
  },
  {
    slug: "tiheng",
    island: "workshop",
    name: "体衡小智",
    cat: "AI AGENT · 运动健康",
    status: "live",
    badge: "智能体",
    desc: "体测与日常训练伙伴：解读各项体测指标短板，制定循序渐进的周期运动改善计划。",
    long: "帮助用户读懂体测数据背后的体能结构，针对耐力、力量或柔韧短板生成低门槛、易坚持的周度锻炼安排。",
    feats: [
      "多项体测指标对标解读与短板定位",
      "循序渐进的个性化训练课表推荐",
      "日常身体状态与恢复节奏记录"
    ]
  },
  {
    slug: "xingye",
    island: "workshop",
    name: "星野小智",
    cat: "AI AGENT · 观星向导",
    status: "live",
    badge: "智能体",
    desc: "夜空观测向导：推荐当晚可见亮星与星座方位，提供光污染规避建议与星空科普故事。",
    long: "出门抬头看星前的随身指南，按季节与时段梳理肉眼易辨认的亮星、行星与深空目标，让观星不再迷茫。",
    feats: [
      "当晚肉眼可见亮星与重点天象推荐",
      "观星时间窗口与低光害地点选择建议",
      "东西方星座渊源与天文科普慢读"
    ]
  }
];

const VIDEOS = [
  { title: "春枝", file: "film-spring-branch", dur: "0:18", line: "一管微光轻挤，满枝繁花顺势绽开——将整季春色凝作掌心盛放的十八秒。" },
  { title: "丰都", file: "film-fengdu", dur: "0:32", line: "江雾起时渡船向北，从红伞鬼门关到忘川名山——三十二秒水墨长卷，一窥东方志怪美学。" },
  { title: "闪电为什么是锯齿形", file: "film-lightning", dur: "1:02", line: "闪电为什么不走直线？一分钟看懂空气介质击穿的「分叉之路」。" },
  { title: "十二生肖为什么没有猫", file: "film-zodiac", dur: "2:01", line: "猫究竟错过了什么才没进入十二生肖？从历史传播溯源一个流传已久的问题。" },
  { title: "一滴雨搬走一座山", file: "film-rain", dur: "1:25", line: "单滴雨的动能微乎其微，但时间尺度拉长后，亿万滴雨如何雕刻山脉地貌。" },
  { title: "雨后土香从哪来", file: "film-petrichor", dur: "1:20", line: "雨后空气里独特的泥土清香（Petrichor），背后是放线菌与雨滴气溶胶的精密配合。" },
  { title: "记忆重写", file: "film-memory", dur: "2:32", line: "每一次提取回忆，大脑都在悄然重塑记忆痕迹——你怀念的其实是最后一次改写的版本。" },
  { title: "37% 法则", file: "film-37rule", dur: "2:54", line: "前 37% 用来建立基准，后 63% 果断出手——看房、求职与人生决策中的最优停止理论。" },
  { title: "三门问题", file: "film-monty", dur: "0:56", line: "换门换的不是运气，而是条件概率浓缩后的信息量——直觉为何总在这里失灵？" }
];

const FALLBACK_REPOS = [
  {
    name: "sakura-isle",
    cat: "3d",
    label: "3D 微缩景观",
    language: "HTML",
    homepage: "https://shiwoxiaobailong.me/works/sakura-isle/",
    html_url: "https://github.com/shiwoxiaobailong0828-maker/sakura-isle",
    desc: "樱花树下 · 3D 微缩垂枝樱花岛（抓地盘根、花海波浪与程序化日式筝曲声景）"
  },
  {
    name: "rainy-night-konbini-diorama",
    cat: "3d",
    label: "3D 微缩景观",
    language: "JavaScript",
    homepage: "https://shiwoxiaobailong.me/works/konbini/",
    html_url: "https://github.com/shiwoxiaobailong0828-maker/rainy-night-konbini-diorama",
    desc: "雨夜便利店街角 · 三渲二微缩三维场景（逐层搭建动画、动态天气与实时合成音效）"
  },
  {
    name: "editorial-felt-portfolio-template",
    cat: "3d",
    label: "作品集模板",
    language: "HTML",
    homepage: "",
    html_url: "https://github.com/shiwoxiaobailong0828-maker/editorial-felt-portfolio-template",
    desc: "开源个人作品集网站模板（含 Three.js 互动组件与自动化实机封面截图脚本）"
  },
  {
    name: "yiyeqiuzhao-",
    cat: "tool",
    label: "效率工作台",
    language: "HTML",
    homepage: "https://shiwoxiaobailong.me/works/qiuzhao/",
    html_url: "https://github.com/shiwoxiaobailong0828-maker/yiyeqiuzhao-",
    desc: "一页秋招 · 秋招投递进度看板、面试日程与多 Offer 量化对比工作台"
  }
];

// 自动计算每个作品归属的岛屿，并为未来未定制专属模型的 3D 新作自动分配卫星子岛
function resolveArchipelagoData() {
  const knownIds = new Set(ISLANDS.map((i) => i.id));
  const dynamicSatellites = [];

  const resolvedWorks = WORKS.map((w, index) => {
    let targetIsland = w.island;
    if (!targetIsland || !knownIds.has(targetIsland)) {
      const is3D = /3D|WEBGL|DIORAMA/i.test(w.cat || "");
      if (is3D) {
        const satId = `sat-${w.slug}`;
        targetIsland = satId;
        const angle = -Math.PI * 0.72 + dynamicSatellites.length * 0.52;
        const radius = 17.5;
        dynamicSatellites.push({
          id: satId,
          no: String(ISLANDS.length + dynamicSatellites.length + 1).padStart(2, "0"),
          name: w.name,
          en: w.slug.replace(/-/g, " ").toUpperCase(),
          kind: "satellite",
          workSlug: w.slug,
          pos: [Math.cos(angle) * radius, 0.9, Math.sin(angle) * radius],
          camOffset: [0, 3.8, 8.2],
          lookOffset: [0, 1.0, 0],
          summary: w.desc,
          accent: "#8aa2c2"
        });
      } else {
        targetIsland = "workshop";
      }
    }
    return { ...w, island: targetIsland, order: index + 1 };
  });

  return {
    islands: [...ISLANDS, ...dynamicSatellites],
    works: resolvedWorks,
    videos: VIDEOS
  };
}

window.ARCHIPELAGO_DATA = {
  SITE_META,
  ISLANDS,
  WORKS,
  VIDEOS,
  FALLBACK_REPOS,
  resolveArchipelagoData
};
