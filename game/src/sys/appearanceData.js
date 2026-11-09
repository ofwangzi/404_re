// 外观组件数据（设计/外观组件系统.md V0.2 + 美术/参考图/界面/界面参考说明.md §4，用户已通过）。全部是配置：
// · SLOTS：10 个槽位 = hair / top / bottom / shoe_L / shoe_R + 5 个配饰挂点 acc_head / acc_face / acc_neck / acc_back / acc_side。
//   每个挂点同时只能戴 1 件，不同挂点可以叠戴。槽位表本身就是配置，界面 / 存档 / 角色拼装都按它走。
// · PARTS：07_外观组件设定 第一批 28 件 + 07c 世界获得 4 件 + 序章 2 件（策划提案，编号待美术确认）。
//   id 按美术 4.3 命名；color = 主色（材质参数）；colors = 颜色页可选的主色列表；pattern = mask 贴图（R 第二色 / G 图案 / B AO）。
//   excludes = 互斥组件 id（穿上它会自动脱掉这些；双向检查，写一边也生效）。
//   shape 对应 room/hero.js 里的程序化占位模型；正式模型到了以后加 model: 'char/parts/{id}.glb'，接口不变。
// · 颜色：肤色 skin_01–06、发色 hc_01–06（07 色板）；每个组件还有自己的主色。所有颜色在 3D 里过一次 restore 去饱和（RESTORE）。
// · PRESETS：07b 的 5 套，每套 = 「槽位 → 组件 ID + 颜色」，左右鞋都不配套。

export const SLOTS = [
  { id: 'hair', name: '发型', catalog: 'hair', tab: 'hair', nullable: false },
  { id: 'top', name: '上衣', catalog: 'top', tab: 'top', nullable: false },
  { id: 'bottom', name: '下装', catalog: 'bottom', tab: 'bottom', nullable: false },
  { id: 'shoe_L', name: '左脚', catalog: 'shoe', tab: 'shoe', nullable: false },
  { id: 'shoe_R', name: '右脚', catalog: 'shoe', tab: 'shoe', nullable: false },
  { id: 'acc_head', name: '头顶', catalog: 'acc', point: 'head', tab: 'acc', nullable: true },
  { id: 'acc_face', name: '脸', catalog: 'acc', point: 'face', tab: 'acc', nullable: true },
  { id: 'acc_neck', name: '颈', catalog: 'acc', point: 'neck', tab: 'acc', nullable: true },
  { id: 'acc_back', name: '背', catalog: 'acc', point: 'back', tab: 'acc', nullable: true },
  { id: 'acc_side', name: '身侧', catalog: 'acc', point: 'side', tab: 'acc', nullable: true },
];
// 标签页（07：发型 / 上衣 / 下装 / 鞋子 / 配饰 + 颜色页）。保存路径「外观 › 上衣」也用这里的名字。
export const TABS = [
  { id: 'hair', name: '发型' }, { id: 'top', name: '上衣' }, { id: 'bottom', name: '下装' },
  { id: 'shoe', name: '鞋子' }, { id: 'acc', name: '配饰' }, { id: 'color', name: '颜色' },
];
// 全局色板（07）
export const SKIN_COLORS = [
  { id: 'skin_01', hex: '#F2DCCB' }, { id: 'skin_02', hex: '#E8C9AE' }, { id: 'skin_03', hex: '#D6AE8E' },
  { id: 'skin_04', hex: '#B98B6A' }, { id: 'skin_05', hex: '#8E6A52' }, { id: 'skin_06', hex: '#6A4E3E' },
];
export const HAIR_COLORS = [
  { id: 'hc_01', name: '墨黑', hex: '#2E2A33' }, { id: 'hc_02', name: '深棕', hex: '#5A3A2E' }, { id: 'hc_03', name: '浅棕', hex: '#8A6A52' },
  { id: 'hc_04', name: '亚麻', hex: '#B9A27A' }, { id: 'hc_05', name: '灰', hex: '#8E8C88' }, { id: 'hc_06', name: '雾紫', hex: '#7E6F96' },
];
export const RESTORE = 0.2; // 序章的 restore 去饱和量（美术 4.4：0.15–0.25）。之后章节恢复颜色时调小
export const LOCKED_TEXT = '在世界中获得'; // 上锁格统一文案，不给线索

// 组件主色可选列表：默认主色 + 预设里用到的色 + 几档低饱和通用色
const NEUTRAL = ['#E8E3D6', '#8E8C88', '#3A3644'];
const C = (main, ...more) => [...new Set([main, ...more, ...NEUTRAL])];
const P = (id, catalog, name, shape, color, extra = {}) => ({ id, catalog, name, shape, color, colors: extra.colors || C(color), source: 'starter', ...extra });

// 正式角色身体（美术/角色模型/说明.md）。?hero=proc 强制用程序化占位
export const BODY_MODEL = 'char/base_body.glb';

export const PARTS = [
  // 发型（颜色用发色色板；戴头顶配饰 / 兜帽时自动换「压帽版」_capfit）
  P('hair_01', 'hair', '短碎发', 'hair_01', '#5A3A2E', { model: 'char/parts/hair_01.glb', modelCapfit: 'char/parts/hair_01_capfit.glb' }),
  P('hair_02', 'hair', '长直发', 'hair_02', '#4E3B33'),
  P('hair_03', 'hair', '波波头', 'hair_03', '#5A3A2E'),
  P('hair_04', 'hair', '丸子头', 'hair_04', '#5A3A2E'),
  P('hair_05', 'hair', '自然卷', 'hair_05', '#5A3A2E'),
  // 上衣
  P('top_01', 'top', '连帽卫衣', 'top_01', '#6E7FA0', { second: '#E8E3D6' }),
  P('top_02', 'top', '兜帽卫衣', 'top_02', '#9A8AB8', { second: '#E8E3D6', hoodUp: false, model: 'char/parts/top_02.glb' }), // 第 02 套定稿（V0.3）：默认兜帽放下 + 完整 hair_01；没有 model 的组件继续用程序化占位
  P('top_03', 'top', '长外套', 'top_03', '#8C9A78', { second: '#5E5A52', long: true }),
  P('top_04', 'top', '短袖T恤', 'top_04', '#E8E3D6'),
  P('top_05', 'top', '宽松毛衣', 'top_05', '#7D9996', { pattern: 'rib' }),
  P('top_06', 'top', '格子衬衫', 'top_06', '#C99A68', { pattern: 'plaid', second: '#E8E3D6' }),
  // 下装
  P('bottom_01', 'bottom', '长裤', 'bottom_01', '#2E2E3A', { colors: C('#2E2E3A', '#4A4458') }),
  P('bottom_02', 'bottom', '短裤', 'bottom_02', '#6B6878', { model: 'char/parts/bottom_02.glb' }),
  P('bottom_03', 'bottom', '打底裤', 'bottom_03', '#3A3644'),
  P('bottom_04', 'bottom', '工装裤', 'bottom_04', '#7A7A84'),
  P('bottom_05', 'bottom', '百褶裙', 'bottom_05', '#D3AEB3'),
  // 鞋子（左右脚各占一个槽位；同一件鞋左右可以不同色）
  P('shoe_01', 'shoe', '低帮球鞋', 'shoe_01', '#E8E3D6', { colors: C('#E8E3D6', '#C9C2DA', '#C79AB8', '#E4E4E0', '#CFC7B5'), second: '#F3F0E7', model: 'char/parts/shoe_01_{side}.glb' }),
  P('shoe_02', 'shoe', '短靴', 'shoe_02', '#7F6A58', { second: '#4A3A30' }),
  P('shoe_03', 'shoe', '乐福鞋', 'shoe_03', '#6B4E3E', { second: '#3A2E28' }),
  P('shoe_04', 'shoe', '高帮鞋', 'shoe_04', '#A8645A', { second: '#F3F0E7' }),
  P('shoe_05', 'shoe', '雨靴', 'shoe_05', '#5A5A60', { second: '#3A3A40' }),
  P('shoe_06', 'shoe', '一脚蹬', 'shoe_06', '#6F8F92', { second: '#F3F0E7', model: 'char/parts/shoe_06_{side}.glb' }),
  // 配饰（point = 挂点）
  P('acc_01', 'acc', '鸭舌帽', 'acc_01', '#C9A869', { point: 'head' }),
  P('acc_02', 'acc', '毛线帽', 'acc_02', '#D3AEB3', { point: 'head', pattern: 'rib' }),
  P('acc_03', 'acc', '双肩包', 'acc_03', '#6F9690', { point: 'back', second: '#4E6A66' }),
  P('acc_04', 'acc', '围巾', 'acc_04', '#C99A68', { point: 'neck' }),
  P('acc_05', 'acc', '圆框眼镜', 'acc_05', '#2E2E33', { point: 'face', colors: ['#2E2E33', '#8A6A52', '#B9A27A', '#8E8C88'] }),
  P('acc_06', 'acc', '斜挎包', 'acc_06', '#9A8AB8', { point: 'side' }),
  // 世界获得（07c，主色 = 所在区 zone 色）。获得前是上锁格
  P('top_07', 'top', '号码背心', 'top_07', '#7A93AD', { source: 'world', zone: '运动场', pattern: 'number7', second: '#E8E3D6', under: '#B9B4AE' }),
  P('acc_07', 'acc', '外卖头盔', 'acc_07', '#A8924F', { point: 'head', source: 'world', zone: '断桥工地' }),
  P('acc_08', 'acc', '答卷披肩', 'acc_08', '#C8D2DB', { point: 'neck', source: 'world', zone: '自习室', pattern: 'answer', excludes: ['acc_09'] }), // 和星纹斗篷互斥（斗篷领口穿插）
  P('acc_09', 'acc', '星纹斗篷', 'acc_09', '#D3AEB3', { point: 'back', source: 'world', zone: '占卜小屋', pattern: 'stars', hoodUp: true, excludes: ['acc_08'] }),
  // 序章可获得（策划 §4 提案：售货机空瓶挂件、地图柱修好后的像素电路卫衣；编号接在美术编号后面，待美术确认）
  P('top_08', 'top', '像素电路卫衣', 'top_08', '#5E6A86', { source: 'prologue_map_fixed', pending: true, second: '#9FD8FF' }),
  P('acc_10', 'acc', '空瓶挂件', 'acc_10', '#9FD8FF', { point: 'side', source: 'prologue_vending', pending: true }),
];

// 预设（07b）。parts 只写有东西的槽位，没写的配饰挂点 = 空；colors 写每个槽位的主色
const preset = (no, key, desc, parts, colors, skin = 'skin_02') => ({ id: `preset_${no}_${key}`, key, no, name: key, desc, tag: '彩色', parts, colors, skin });
const COMPONENT_PRESETS = [
  preset('01', 'default_visitor', '短发 · 连帽卫衣 · 长裤',
    { hair: 'hair_01', top: 'top_01', bottom: 'bottom_01', shoe_R: 'shoe_01', shoe_L: 'shoe_02' },
    { hair: '#5A3A2E', top: '#6E7FA0', bottom: '#2E2E3A', shoe_R: '#E8E3D6', shoe_L: '#7F6A58' }),
  preset('02', 'hoodie_up', '兜帽卫衣 · 短裤',
    { hair: 'hair_01', top: 'top_02', bottom: 'bottom_02', shoe_R: 'shoe_01', shoe_L: 'shoe_06' },
    { hair: '#4A3A36', top: '#9A8AB8', bottom: '#6B6878', shoe_R: '#C9C2DA', shoe_L: '#6F8F92' }),
  preset('03', 'long_hair', '长直发 · 长外套',
    { hair: 'hair_02', top: 'top_03', bottom: 'bottom_03', shoe_R: 'shoe_03', shoe_L: 'shoe_01' },
    { hair: '#4E3B33', top: '#8C9A78', bottom: '#3A3644', shoe_R: '#6B4E3E', shoe_L: '#C79AB8' }),
  preset('04', 'cap_backpack', '鸭舌帽 · 双肩包',
    { hair: 'hair_01', top: 'top_04', bottom: 'bottom_04', shoe_R: 'shoe_04', shoe_L: 'shoe_01', acc_head: 'acc_01', acc_back: 'acc_03' },
    { hair: '#2E2A33', top: '#E8E3D6', bottom: '#7A7A84', shoe_R: '#A8645A', shoe_L: '#E4E4E0', acc_head: '#C9A869', acc_back: '#6F9690' }),
  preset('05', 'beanie_scarf', '毛线帽 · 围巾 · 毛衣',
    { hair: 'hair_01', top: 'top_05', bottom: 'bottom_01', shoe_R: 'shoe_01', shoe_L: 'shoe_05', acc_head: 'acc_02', acc_neck: 'acc_04' },
    { hair: '#2E2A33', top: '#7D9996', bottom: '#4A4458', shoe_R: '#CFC7B5', shoe_L: '#5A5A60', acc_head: '#D3AEB3', acc_neck: '#C99A68' }),
];
export const MESHY_TEST_MODE = new URLSearchParams(globalThis.location?.search).get('meshy') === '1';

// 10 套 Meshy 成衣。id 是资产编号，和文件名 01_male.glb 对齐，不随界面排序改号。
// row=base 的五套默认开放，并排在前面；其余五套默认未解锁，仍留在原编号。
export const OUTFIT_STYLES = [
  { id: '01', name: '雾紫日常', desc: '兜帽卫衣 · 短裤', row: 'base' },
  { id: '02', name: '旧页学院', desc: '学院制服 · 挎包', row: 'base' },
  { id: '03', name: '苔原远足', desc: '远足夹克 · 双肩包', row: 'base' },
  { id: '04', name: '纸上画室', desc: '画家帽 · 背带裤', row: 'base' },
  { id: '05', name: '雨巷侦探', desc: '短风衣 · 围巾', row: 'locked' },
  { id: '06', name: '维修工位', desc: '护目镜 · 工装', row: 'locked' },
  { id: '07', name: '星屑观测', desc: '星纹披肩 · 望远镜', row: 'locked' },
  { id: '08', name: '暖冬来信', desc: '冬装 · 针织围巾', row: 'base' },
  { id: '09', name: '月白行旅', desc: '短披肩 · 腰带', row: 'locked' },
  { id: '10', name: '未来邮差', desc: '耳机 · 邮差背包', row: 'locked' },
];
export const OUTFIT_BASE_IDS = ['01', '02', '03', '04', '08'];
export const OUTFIT_LOCKED_IDS = ['05', '06', '07', '09', '10'];
export const OUTFIT_LOCKED_TITLE = '未解锁套装';
export const OUTFIT_LOCKED_HINT = '在世界中解锁';
export const DEFAULT_OWNED_STYLES = [...OUTFIT_BASE_IDS];
export const DEFAULT_OUTFIT_ID = 'meshy_01_male';

export const OUTFIT_PRESETS = OUTFIT_STYLES.flatMap((style, index) =>
  ['male', 'female'].map((sex, sexIndex) => {
    const filename = `${style.id}_${sex}`;
    return {
      ...COMPONENT_PRESETS[0],
      id: `meshy_${filename}`,
      key: `meshy_${filename}`,
      no: String(index * 2 + sexIndex + 1).padStart(2, '0'),
      name: `${style.name}·${sexIndex ? '女' : '男'}`,
      desc: style.desc,
      style: style.id,
      sex,
      row: style.row,
      model: `char/meshy/${filename}.glb`,
      thumb: `char/meshy/${filename}.png`,
    };
  }));

const MESHY_PRESETS = OUTFIT_PRESETS;
export const PRESETS = MESHY_TEST_MODE ? MESHY_PRESETS : COMPONENT_PRESETS;
export const DEFAULT_PRESET = PRESETS[0].id;
// 起始拥有：第一批 28 件全部（07 的可选表）。世界 / 序章组件要 unlockPart 才有
export const STARTER_PARTS = PARTS.filter((p) => p.source === 'starter').map((p) => p.id);
// 旧档迁移（v2 → v3）：旧预设 id、旧组件 id → 新编号；对不上的回落到预设值
export const LEGACY_PRESET = {
  default_visitor: 'preset_01_default_visitor', hoodie_up: 'preset_02_hoodie_up', long_hair: 'preset_03_long_hair', cap_backpack: 'preset_04_cap_backpack', unknown: 'preset_05_beanie_scarf',
  preset_default_visitor: 'preset_01_default_visitor', preset_hoodie_up: 'preset_02_hoodie_up', preset_long_hair: 'preset_03_long_hair', preset_cap_backpack: 'preset_04_cap_backpack', preset_unknown: 'preset_05_beanie_scarf',
};
export const LEGACY_PARTS = {
  hair_short: ['hair', 'hair_01'], hair_long: ['hair', 'hair_02'], hair_tuft: ['hair', 'hair_05'],
  head_cap_tan: ['acc_head', 'acc_01'], head_headphones: ['acc_head', null], head_hood_lavender: ['top', 'top_02'],
  face_glasses_round: ['acc_face', 'acc_05'], back_backpack_sage: ['acc_back', 'acc_03'], back_scarf: ['acc_neck', 'acc_04'], back_empty_bottle: ['acc_side', 'acc_10'],
  top_hoodie_bluegrey: ['top', 'top_01'], top_hoodie_lavender: ['top', 'top_02'], top_coat_sage: ['top', 'top_03'], top_tee_cream: ['top', 'top_04'], top_pixel_circuit_hoodie: ['top', 'top_08'],
  bottom_pants_dark: ['bottom', 'bottom_01'], bottom_pants_grey: ['bottom', 'bottom_04'], bottom_shorts_grey: ['bottom', 'bottom_02'],
};
export const LEGACY_SHOES = { canvas: 'shoe_06', boot: 'shoe_02', sneaker: 'shoe_01' }; // shoe_{kind}_{color} → 按款式对应
