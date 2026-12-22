import { SCHEMA_VERSION, type ProjectData } from '../types/schema';

/**
 * Built-in onboarding showcase project modeled after a multi-canvas strategy RPG spec.
 * Users can freely edit, delete nodes/canvases, or switch to a blank canvas at any time.
 */
export function createShowcaseProject(now: string): ProjectData {
  return {
    version: SCHEMA_VERSION,
    name: '引导示例：王国与恶魔（可编辑/删除）',
    updatedAt: now,
    activeCanvasId: 'c_combat',
    canvases: [
      {
        id: 'c_combat',
        name: '01_战斗系统与核心红线',
        nodes: [
          {
            id: 'n_flow_battle',
            type: 'gameNode',
            position: { x: 60, y: 40 },
            data: {
              shortId: 'FLOW-01',
              title: '战斗主循环与战术暂停',
              category: 'flow',
              status: 'done',
              blocks: [
                {
                  id: 'b1',
                  kind: 'markdown',
                  title: '战术暂停红线 (§7)',
                  content:
                    '空格切换 `BattleManager.paused`。\n- 冻结：移动、攻击冷却、仇恨衰减、波次计时、buff 时长\n- **不冻结**：输入与命令入队（恢复后按序执行）\n\n> 提示：本引导项目可自由删改，也可在顶部「项目模版...」切换为「极简空白画布」。'
                },
                {
                  id: 'b2',
                  kind: 'table',
                  title: '指令优先级队列 (6 指令)',
                  columns: ['指令', '优先级', '语义'],
                  columnTypes: ['text', 'number', 'text'],
                  rows: [
                    ['RETREAT', '60', '撤到指定位置（最高）'],
                    ['FOCUS', '50', '集火目标/治疗队友'],
                    ['SKILL', '40', '施放白名单技能'],
                    ['ATTACK', '30', '攻击目标敌人'],
                    ['HOLD', '20', '原地驻守（sticky）'],
                    ['MOVE', '10', '普通移动']
                  ]
                }
              ],
              ports: [{ id: 'p_pause', side: 'out', label: '下达指令' }],
              updatedAt: now,
              locked: true
            }
          },
          {
            id: 'n_mech_fsm',
            type: 'gameNode',
            position: { x: 520, y: 40 },
            data: {
              shortId: 'MECH-01',
              title: '单位 7 态状态机',
              category: 'mechanic',
              status: 'done',
              blocks: [
                {
                  id: 'b3',
                  kind: 'markdown',
                  title: '状态守卫 (§3)',
                  content:
                    '必须经 `EnumStateMachine.change_state` 切换，**禁止隐式跳转**。\n枚举：`IDLE / MOVE / ATTACK / SKILL_CAST / STUNNED / FEARED / DEAD`'
                }
              ],
              ports: [],
              updatedAt: now,
              locked: true
            }
          },
          {
            id: 'n_mech_dmg',
            type: 'gameNode',
            position: { x: 520, y: 340 },
            data: {
              shortId: 'MECH-02',
              title: '伤害公式与护甲后置步',
              category: 'mechanic',
              status: 'done',
              blocks: [
                {
                  id: 'b4',
                  kind: 'markdown',
                  title: '严格乘法序 (§1.1–1.2)',
                  content:
                    '`final = base × skill_mult × terrain_mod × enhance_coef × crit_mod`\n`mitigated = final × 100 / (100 + max(0, armor))`\n校验必须使用 `is_equal_approx()`。\n引用技能表 @DATA-03 与地形表 @DATA-05（点击可跨画布跳转）。'
                }
              ],
              ports: [],
              updatedAt: now,
              locked: true
            }
          },
          {
            id: 'n_mech_aggro',
            type: 'gameNode',
            position: { x: 960, y: 120 },
            data: {
              shortId: 'MECH-03',
              title: '确定性仇恨系统（禁随机）',
              category: 'mechanic',
              status: 'done',
              blocks: [
                {
                  id: 'b5',
                  kind: 'markdown',
                  title: '威胁与目标选择 (§2)',
                  content:
                    '`threat += amount × kind_weight × distance_factor × taunt_modifier`\n- `KIND_DAMAGE=1.0` / `KIND_HEAL=0.5`（全敌加仇）\n- 平局取最小 `unit_id`，**绝对禁止随机数**'
                }
              ],
              ports: [],
              updatedAt: now,
              locked: true
            }
          },
          {
            id: 'n_mech_elem',
            type: 'gameNode',
            position: { x: 960, y: 400 },
            data: {
              shortId: 'MECH-04',
              title: '元素亲和与三轴平衡 (草案)',
              category: 'mechanic',
              status: 'draft',
              blocks: [
                {
                  id: 'b6',
                  kind: 'markdown',
                  title: '待签字红线变更 (§12.1)',
                  content:
                    '六环 `水→火→木→风→雷→土→水`（1.25 / 0.80 / 1.00），光↔暗互克 1.25，纯虚空强制 1.00。\n**注意**：`heroes.json` 仍为实值，待模拟器标定。'
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_ui_hud',
            type: 'gameNode',
            position: { x: 60, y: 600 },
            data: {
              shortId: 'UI-01',
              title: '战斗 HUD 与小队战术',
              category: 'ui',
              status: 'in_progress',
              blocks: [
                {
                  id: 'b7',
                  kind: 'markdown',
                  title: '已迁回纯代码模块',
                  content: '英雄卡 / 结算 / `R` 重开 / 自动施法开关 / `M` 静音 / 牧师优先治疗与远程风筝。'
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_ptr_skills',
            type: 'gameNode',
            position: { x: 1420, y: 260 },
            data: {
              shortId: 'PTR-DATA-03',
              title: '技能白名单总表（代理）',
              category: 'data_table',
              status: 'finalized',
              blocks: [],
              ports: [],
              portalTarget: {
                canvasId: 'c_data',
                nodeId: 'n_data_skills'
              },
              updatedAt: now
            }
          }
        ],
        edges: [
          {
            id: 'e1',
            source: 'n_flow_battle',
            target: 'n_mech_fsm',
            sourceHandle: 'p_pause',
            label: '驱动状态切换',
            style: { stroke: '#818cf8' },
            data: { templateId: 'flow_jump', dashed: false, color: '#818cf8' }
          },
          {
            id: 'e2',
            source: 'n_flow_battle',
            target: 'n_mech_dmg',
            label: '结算伤害',
            style: { stroke: '#10b981' },
            data: { templateId: 'flow_jump', dashed: false, color: '#10b981' }
          },
          {
            id: 'e3',
            source: 'n_mech_dmg',
            target: 'n_mech_aggro',
            label: '按伤害加仇',
            style: { stroke: '#f59e0b' },
            data: { templateId: 'flow_jump', dashed: false, color: '#f59e0b' }
          },
          {
            id: 'e4',
            source: 'n_mech_fsm',
            target: 'n_mech_aggro',
            label: '死亡清理仇恨',
            style: { stroke: '#94a3b8', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#94a3b8' }
          },
          {
            id: 'e5',
            source: 'n_ui_hud',
            target: 'n_flow_battle',
            label: '玩家指令入队',
            style: { stroke: '#f97316' },
            data: { templateId: 'flow_jump', dashed: false, color: '#f97316' }
          },
          {
            id: 'e6',
            source: 'n_mech_dmg',
            target: 'n_ptr_skills',
            label: '读取技能倍率',
            style: { stroke: '#06b6d4', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#06b6d4' }
          },
          {
            id: 'e7',
            source: 'n_mech_elem',
            target: 'n_mech_dmg',
            label: '待插入 affinity 乘区',
            style: { stroke: '#ef4444', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#ef4444' }
          }
        ]
      },
      {
        id: 'c_data',
        name: '02_数值与资产数据表',
        nodes: [
          {
            id: 'n_data_heroes',
            type: 'gameNode',
            position: { x: 60, y: 60 },
            data: {
              shortId: 'DATA-01',
              title: '我方 4 英雄数据表 (heroes.json)',
              category: 'data_table',
              status: 'finalized',
              blocks: [
                {
                  id: 'bd1',
                  kind: 'table',
                  title: 'heroes.json',
                  columns: ['id', '名称', '定位', 'HP', 'ATK', '护甲', '射程', '技能引用'],
                  columnTypes: ['text', 'text', 'tag', 'number', 'number', 'number', 'number', 'text'],
                  rows: [
                    ['warrior', '骑士', 'tank', '640', '44', '24', '76', '@DATA-03 taunt_shout, shield_wall, iron_skin'],
                    ['priest', '牧师', 'healer', '380', '20', '8', '150', '@DATA-03 heal_wave, fear_ward'],
                    ['mage', '魔法师', 'dps', '340', '72', '6', '200', '@DATA-03 fireball, arcane_bolt'],
                    ['hunter', '射手', 'ranged', '390', '52', '10', '240', '@DATA-03 concussive_shot, rapid_fire']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_data_enemies',
            type: 'gameNode',
            position: { x: 520, y: 60 },
            data: {
              shortId: 'DATA-02',
              title: '敌方 5 单位数据表 (enemies.json)',
              category: 'data_table',
              status: 'finalized',
              blocks: [
                {
                  id: 'bd2',
                  kind: 'table',
                  title: 'enemies.json',
                  columns: ['id', '名称', 'AI', 'HP', 'ATK', '护甲', '仇恨衰减', '阶段技能'],
                  columnTypes: ['text', 'text', 'tag', 'number', 'number', 'number', 'number', 'text'],
                  rows: [
                    ['grunt', '骷髅兵', 'aggressive', '140', '16', '4', '3', '-'],
                    ['brute', '重锤魔', 'aggressive', '340', '32', '12', '2', '-'],
                    ['guard', '黑铁魔卫', 'defensive', '300', '24', '16', '2.5', '-'],
                    ['cultist', '暗术士', 'support', '220', '14', '6', '2.5', '-'],
                    ['boss', '角冠魔王', 'boss_phase', '1700', '52', '18', '1.5', '80%:boss_slam / 60%:boss_fear / 40%:boss_slam / 20%:boss_fear']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_data_skills',
            type: 'gameNode',
            position: { x: 60, y: 380 },
            data: {
              shortId: 'DATA-03',
              title: '技能白名单总表 (skills.json)',
              category: 'data_table',
              status: 'finalized',
              blocks: [
                {
                  id: 'bd3',
                  kind: 'table',
                  title: 'skills.json',
                  columns: ['id', '技能名', '效果白名单', '倍率/值', '射程', 'CD', '目标', 'AOE'],
                  columnTypes: ['text', 'text', 'tag', 'number', 'number', 'number', 'tag', 'number'],
                  rows: [
                    ['taunt_shout', '嘲讽怒吼', 'TAUNT', '1', '0', '8', 'self', '0'],
                    ['shield_wall', '盾墙', 'SHIELD', '250', '0', '12', 'self', '0'],
                    ['iron_skin', '铁肤', 'BUFF_ARMOR', '30', '0', '14', 'self', '0'],
                    ['heal_wave', '治疗波', 'HEAL', '3', '230', '6', 'ally', '0'],
                    ['fear_ward', '恐惧结界', 'FEAR', '1', '200', '10', 'enemy', '0'],
                    ['fireball', '火球术', 'AOE_DAMAGE', '2', '260', '6', 'point', '80'],
                    ['arcane_bolt', '奥术弹', 'DAMAGE', '1.8', '240', '3', 'enemy', '0'],
                    ['concussive_shot', '震荡射击', 'STUN', '1', '240', '8', 'enemy', '0'],
                    ['rapid_fire', '急速射击', 'BUFF_ATK', '1.4', '0', '12', 'self', '0'],
                    ['boss_slam', 'Boss 震地', 'AOE_DAMAGE', '1.5', '0', '0', 'point', '120'],
                    ['boss_fear', 'Boss 威压', 'FEAR', '1', '300', '0', 'enemy', '0']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_data_waves',
            type: 'gameNode',
            position: { x: 520, y: 380 },
            data: {
              shortId: 'DATA-04',
              title: '关卡与波次配置 (levels + waves.json)',
              category: 'level',
              status: 'finalized',
              blocks: [
                {
                  id: 'bd4',
                  kind: 'table',
                  title: 'levels.json',
                  columns: ['id', '关卡名', '出怪边', '背景贴图'],
                  rows: [['level_01', '王国边境 · 裂隙战场', 'right', 'res://assets/bg/border_arena.png']]
                },
                {
                  id: 'bd5',
                  kind: 'table',
                  title: 'waves.json',
                  columns: ['波次', '敌人构成'],
                  rows: [
                    ['第 1 波', 'grunt×4 (@DATA-02)'],
                    ['第 2 波', 'grunt×6 (@DATA-02), brute×2 (@DATA-02), guard×1 (@DATA-02)'],
                    ['第 3 波', 'boss×1 (@DATA-02), grunt×4 (@DATA-02), guard×1 (@DATA-02), cultist×1 (@DATA-02)']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_data_terrain',
            type: 'gameNode',
            position: { x: 980, y: 200 },
            data: {
              shortId: 'DATA-05',
              title: '5 类地形修正表 (terrain.json)',
              category: 'data_table',
              status: 'finalized',
              blocks: [
                {
                  id: 'bd6',
                  kind: 'table',
                  title: 'terrain.json',
                  columns: ['id', '名称', '伤害修正', '移速修正', 'DoT', '区域'],
                  columnTypes: ['text', 'text', 'number', 'number', 'number', 'text'],
                  rows: [
                    ['high_ground', '高地', '1.15', '1', '0', '320,474,160,102'],
                    ['cover', '掩体', '0.85', '1', '0', '500,474,150,102'],
                    ['hazard', '毒沼', '1', '1', '12', '670,474,150,102'],
                    ['slow', '泥沼', '1', '0.6', '0', '840,474,150,102'],
                    ['normal', '平地', '1', '1', '0', '40,468,1200,118']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_data_visuals',
            type: 'gameNode',
            position: { x: 980, y: 500 },
            data: {
              shortId: 'VFX-01',
              title: '视觉工厂注册摘要 (visuals.json)',
              category: 'vfx_audio',
              status: 'in_progress',
              blocks: [
                {
                  id: 'bd7',
                  kind: 'markdown',
                  title: '美术与逻辑解耦',
                  content: '`visuals.json` 共 4 项配置（version, _doc, defaults, units）。\n默认全灰盒，缺图自动回落；视觉层禁止参与伤害/仇恨判定。'
                }
              ],
              ports: [],
              updatedAt: now
            }
          }
        ],
        edges: [
          {
            id: 'ed1',
            source: 'n_data_heroes',
            target: 'n_data_skills',
            label: '技能引用',
            style: { stroke: '#06b6d4' },
            data: { templateId: 'flow_jump', dashed: false, color: '#06b6d4' }
          },
          {
            id: 'ed2',
            source: 'n_data_enemies',
            target: 'n_data_skills',
            label: 'Boss 阶段技能',
            style: { stroke: '#ec4899' },
            data: { templateId: 'flow_jump', dashed: false, color: '#ec4899' }
          },
          {
            id: 'ed3',
            source: 'n_data_waves',
            target: 'n_data_enemies',
            label: '出怪引用',
            style: { stroke: '#84cc16' },
            data: { templateId: 'flow_jump', dashed: false, color: '#84cc16' }
          },
          {
            id: 'ed4',
            source: 'n_data_waves',
            target: 'n_data_terrain',
            label: '战场地形',
            style: { stroke: '#84cc16', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#84cc16' }
          },
          {
            id: 'ed5',
            source: 'n_data_waves',
            target: 'n_data_visuals',
            label: '视觉注册',
            style: { stroke: '#a855f7', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#a855f7' }
          }
        ]
      },
      {
        id: 'c_lore',
        name: '03_世界观与美术草案',
        nodes: [
          {
            id: 'n_lore_main',
            type: 'gameNode',
            position: { x: 60, y: 120 },
            data: {
              shortId: 'LORE-01',
              title: '王国 vs 恶魔核心设定',
              category: 'lore',
              status: 'draft',
              blocks: [
                {
                  id: 'bl1',
                  kind: 'markdown',
                  title: '主线与色板',
                  content:
                    '圣骑士团讨伐魔王。\n- **王国侧**：暖金 / 奶白 / 圣光蓝\n- **恶魔侧**：暗紫 / 余烬红 / 暗夜黑\n- 剧情层与战斗模拟严格隔离，支持全跳过。\n\n> 提示：可在节点内直接 `Ctrl+V` 粘贴参考图，桌面端自动归档至 `assets/` 且不随 Markdown 导出。'
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_note_open',
            type: 'gameNode',
            position: { x: 520, y: 120 },
            data: {
              shortId: 'NOTE-01',
              title: '待拍板清单与上手提示',
              category: 'note',
              status: 'draft',
              blocks: [
                {
                  id: 'bl3',
                  kind: 'table',
                  title: '开放决策项',
                  columns: ['编号', '议题', '状态'],
                  rows: [
                    ['O-1', '巨型 Boss 多体节部位破坏', '待讨论'],
                    ['O-2', '元素亲和倍率签字 (1.25/0.80)', '待签字'],
                    ['O-3', '星级 kit / 无尽计分 / 家园想法', '草案中']
                  ]
                },
                {
                  id: 'bl_tip',
                  kind: 'markdown',
                  title: '如何清空或删除此示例',
                  content:
                    '- 顶部 **「项目模版...」→「极简空白画布」** 一键切换为空项目（支持 `Ctrl+Z` 撤回）\n- 也可在左侧目录树删除任意画布，或选中节点直接删除\n- 试试在 `01_战斗系统与核心红线` 选中 `MECH-02` 开启 **「流程推演」**，可体验跨画布代理跳转'
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_vfx_art',
            type: 'gameNode',
            position: { x: 520, y: 460 },
            data: {
              shortId: 'VFX-02',
              title: '像素规格与特效预算',
              category: 'vfx_audio',
              status: 'draft',
              blocks: [
                {
                  id: 'bl4',
                  kind: 'markdown',
                  title: '尺寸与帧数草案',
                  content: '逻辑格 `640×360`（待确认 vs `960×540`）。\n英雄 64×64、魔王 96×96、小怪 32×32；每技能 1 AOE 环 + 1 弹道拖尾 + 1 命中爆发。'
                }
              ],
              ports: [],
              updatedAt: now
            }
          },
          {
            id: 'n_ptr_heroes',
            type: 'gameNode',
            position: { x: 980, y: 120 },
            data: {
              shortId: 'PTR-DATA-01',
              title: '4 英雄表（代理）',
              category: 'data_table',
              status: 'finalized',
              blocks: [],
              ports: [],
              portalTarget: {
                canvasId: 'c_data',
                nodeId: 'n_data_heroes'
              },
              updatedAt: now
            }
          }
        ],
        edges: [
          {
            id: 'el1',
            source: 'n_lore_main',
            target: 'n_vfx_art',
            label: '风格与色板锚定',
            style: { stroke: '#a855f7' },
            data: { templateId: 'flow_jump', dashed: false, color: '#a855f7' }
          },
          {
            id: 'el2',
            source: 'n_lore_main',
            target: 'n_note_open',
            label: '待确认项',
            style: { stroke: '#64748b', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#64748b' }
          },
          {
            id: 'el3',
            source: 'n_lore_main',
            target: 'n_ptr_heroes',
            label: '阵营角色映射',
            style: { stroke: '#a855f7', strokeDasharray: '5 5' },
            data: { templateId: 'ref_link', dashed: true, color: '#a855f7' }
          }
        ]
      }
    ]
  };
}
