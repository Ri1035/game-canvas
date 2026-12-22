import { SCHEMA_VERSION, type ContentBlock, type NodeCategory, type ProjectData } from '../types/schema';
import { createShowcaseProject } from './showcaseProject';

export type ProjectTemplateId = 'showcase' | 'indie_std' | 'rpg' | 'blank';

export interface NodeTemplateDef {
  id: string;
  name: string;
  category: NodeCategory;
  title: string;
  blocks: () => ContentBlock[];
  ports?: { side: 'in' | 'out'; label: string }[];
}

const uid = () => Math.random().toString(36).slice(2, 9);

export const NODE_TEMPLATES: NodeTemplateDef[] = [
  {
    id: 'tpl_flow',
    name: '流程 / 状态节点',
    category: 'flow',
    title: '新游戏流程阶段',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '进入条件与核心事件', content: '- 进入条件：\n- 阶段目标：\n- 异常/中断处理：' },
      {
        id: uid(),
        kind: 'table',
        title: '退出分支表',
        columns: ['触发条件', '目标状态', '附带状态变更'],
        rows: [
          ['通关/胜利', '结算界面', '发放奖励并存档'],
          ['失败/死亡', '重试或回营地', '保留局外资源']
        ]
      }
    ],
    ports: [
      { side: 'out', label: '胜利分支' },
      { side: 'out', label: '失败分支' }
    ]
  },
  {
    id: 'tpl_ui',
    name: 'UI 界面与按钮跳转',
    category: 'ui',
    title: '新 UI 界面',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '界面职责与依赖数据', content: '展示玩家当前状态，依赖数据源：`PlayerProfile`、`Inventory`。' },
      {
        id: uid(),
        kind: 'table',
        title: '交互控件与跳转映射表',
        columns: ['控件名称', '触发事件', '目标界面/机制', '禁用条件'],
        rows: [
          ['开始按钮', 'onClick', '进入选关界面', '未选择角色时禁用'],
          ['返回按钮', 'onClick', '返回上一级', '无']
        ]
      }
    ],
    ports: [
      { side: 'out', label: '确认/主按钮' },
      { side: 'out', label: '返回/关闭' }
    ]
  },
  {
    id: 'tpl_mechanic',
    name: '玩法机制卡',
    category: 'mechanic',
    title: '新核心玩法机制',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '规则说明', content: '输入条件 → 规则运算 → 产出结果。' },
      {
        id: uid(),
        kind: 'table',
        title: '核心参数表',
        columns: ['参数名', '类型', '默认值', '说明'],
        rows: [
          ['baseDamage', 'number', '10', '基础伤害值'],
          ['critRate', 'float', '0.15', '基础暴击率']
        ]
      }
    ]
  },
  {
    id: 'tpl_char',
    name: '角色设定与属性卡',
    category: 'character',
    title: '新角色设定',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '角色定位与性格', content: '阵营、背景简述、视觉特征与战斗定位。' },
      {
        id: uid(),
        kind: 'table',
        title: '基础属性表',
        columns: ['属性', '初始值', '每级成长', '备注'],
        rows: [
          ['HP', '100', '+15', '生命上限'],
          ['ATK', '18', '+3', '基础攻击'],
          ['SPD', '10', '+0.5', '行动速度']
        ]
      }
    ]
  },
  {
    id: 'tpl_table',
    name: '数值 / 道具 / 技能总表',
    category: 'data_table',
    title: '新数值配置表',
    blocks: () => [
      {
        id: uid(),
        kind: 'table',
        title: '实体配置表',
        columns: ['ID', '名称', '稀有度', '效果数值', '获取途径'],
        rows: [
          ['ITEM_01', '生命药水', '普通', '回复 30 HP', '商店 / 掉落'],
          ['ITEM_02', '暴击护符', '稀有', '暴击率 +10%', 'Boss 掉落']
        ]
      }
    ]
  },
  {
    id: 'tpl_quest',
    name: '剧情 / 任务分支',
    category: 'quest',
    title: '新任务节点',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '触发与目标', content: '- 接取条件：\n- 核心演出/对话要点：\n- 完成奖励：' }
    ]
  },
  {
    id: 'tpl_lore',
    name: '世界观 / 核心设定',
    category: 'lore',
    title: '世界观核心规则',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '设定正文', content: '写下不可违背的世界观底线、核心体验支柱与专有名词定义。' }
    ]
  },
  {
    id: 'tpl_note',
    name: '批注 / 待办便利贴',
    category: 'note',
    title: '待办与风险记录',
    blocks: () => [
      { id: uid(), kind: 'markdown', title: '记录内容', content: '- [ ] 待验证数值平衡\n- [ ] 补齐美术参考图' }
    ]
  }
];

export function createStarterProject(template: ProjectTemplateId): ProjectData {
  const now = new Date().toISOString();

  if (template === 'showcase') {
    return createShowcaseProject(now);
  }

  if (template === 'blank') {
    return {
      version: SCHEMA_VERSION,
      name: '未命名游戏项目',
      updatedAt: now,
      activeCanvasId: 'canvas_main',
      canvases: [
        {
          id: 'canvas_main',
          name: '01_主画布',
          nodes: [],
          edges: []
        }
      ]
    };
  }

  if (template === 'rpg') {
    return {
      version: SCHEMA_VERSION,
      name: 'RPG 剧情冒险项目（示例）',
      updatedAt: now,
      activeCanvasId: 'canvas_world',
      canvases: [
        {
          id: 'canvas_world',
          name: '01_世界观与主线流',
          nodes: [
            {
              id: 'n_lore_1',
              type: 'gameNode',
              position: { x: 80, y: 120 },
              data: {
                shortId: 'LORE-01',
                title: '核心世界观与设计支柱',
                category: 'lore',
                status: 'finalized',
                blocks: [
                  { id: uid(), kind: 'markdown', title: '核心支柱', content: '1. 高抉择感叙事\n2. 角色羁绊影响战斗合击\n3. 轻量箱庭探索' }
                ],
                ports: [],
                updatedAt: now
              }
            },
            {
              id: 'n_qst_1',
              type: 'gameNode',
              position: { x: 540, y: 120 },
              data: {
                shortId: 'QST-01',
                title: '序章：雨夜车站',
                category: 'quest',
                status: 'draft',
                blocks: [
                  { id: uid(), kind: 'markdown', title: '剧情推进', content: '主角在车站遇到同伴，触发第一场教学战斗。' },
                  {
                    id: uid(),
                    kind: 'table',
                    title: '分支抉择表',
                    columns: ['选项', '好感度变化', '后续跳转'],
                    rows: [
                      ['主动掩护同伴', '同伴 +10', '进入协作战斗'],
                      ['独自侦查四周', '情报 +1', '解锁隐藏路线']
                    ]
                  }
                ],
                ports: [
                  { id: 'p_out_a', side: 'out', label: '协作路线' },
                  { id: 'p_out_b', side: 'out', label: '隐藏路线' }
                ],
                updatedAt: now
              }
            }
          ],
          edges: [
            {
              id: 'e_rpg_1',
              source: 'n_lore_1',
              target: 'n_qst_1',
              label: '设定约束',
              animated: false,
              style: { stroke: '#94a3b8', strokeDasharray: '5 5' },
              data: { templateId: 'ref_link', dashed: true, color: '#94a3b8' }
            }
          ]
        },
        {
          id: 'canvas_chars',
          name: '02_角色与技能库',
          nodes: [
            {
              id: 'n_char_1',
              type: 'gameNode',
              position: { x: 140, y: 120 },
              data: {
                shortId: 'CHAR-01',
                title: '主角 · 设定卡',
                category: 'character',
                status: 'finalized',
                blocks: [
                  {
                    id: uid(),
                    kind: 'table',
                    title: '基础属性',
                    columns: ['属性', '1级初始', '成长'],
                    rows: [
                      ['HP', '120', '+18'],
                      ['ATK', '22', '+4']
                    ]
                  }
                ],
                ports: [],
                updatedAt: now
              }
            }
          ],
          edges: []
        }
      ]
    };
  }

  // Default: indie_std
  return {
    version: SCHEMA_VERSION,
    name: '独立游戏标准骨架（示例）',
    updatedAt: now,
    activeCanvasId: 'canvas_flow',
    canvases: [
      {
        id: 'canvas_flow',
        name: '01_主流程与核心循环',
        nodes: [
          {
            id: 'n_ui_menu',
            type: 'gameNode',
            position: { x: 60, y: 140 },
            data: {
              shortId: 'UI-01',
              title: '主菜单界面',
              category: 'ui',
              status: 'finalized',
              blocks: [
                {
                  id: uid(),
                  kind: 'table',
                  title: '界面按钮映射',
                  columns: ['按钮', '动作', '目标节点'],
                  rows: [
                    ['开始新游戏', '初始化存档', 'FLOW-01'],
                    ['继续游戏', '读取本地存档', 'FLOW-01'],
                    ['设置', '打开弹窗', 'UI-02']
                  ]
                }
              ],
              ports: [{ id: 'p_start', side: 'out', label: '点击开始' }],
              updatedAt: now
            }
          },
          {
            id: 'n_flow_loop',
            type: 'gameNode',
            position: { x: 510, y: 120 },
            data: {
              shortId: 'FLOW-01',
              title: '局内核心循环',
              category: 'flow',
              status: 'in_progress',
              blocks: [
                { id: uid(), kind: 'markdown', title: '循环步骤', content: '1. 进入房间/选路\n2. 触发战斗或事件\n3. 获得战利品与构筑强化\n4. 挑战区域 Boss' }
              ],
              ports: [
                { id: 'p_win', side: 'out', label: '结算奖励' },
                { id: 'p_lose', side: 'out', label: '失败重开' }
              ],
              updatedAt: now
            }
          },
          {
            id: 'n_mech_combat',
            type: 'gameNode',
            position: { x: 960, y: 120 },
            data: {
              shortId: 'MECH-01',
              title: '战斗伤害计算机制',
              category: 'mechanic',
              status: 'draft',
              blocks: [
                { id: uid(), kind: 'markdown', title: '公式定义', content: '`FinalDamage = max(1, (ATK - DEF * 0.5) * SkillMult * CritMult)`' },
                {
                  id: uid(),
                  kind: 'table',
                  title: '关键乘区参数',
                  columns: ['参数', '默认值', '说明'],
                  rows: [
                    ['CritMult', '1.5', '暴击伤害倍率'],
                    ['MinDamage', '1', '保底伤害下限']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          }
        ],
        edges: [
          {
            id: 'e_std_1',
            source: 'n_ui_menu',
            sourceHandle: 'p_start',
            target: 'n_flow_loop',
            label: '流程跳转',
            style: { stroke: '#818cf8' },
            data: { templateId: 'flow_jump', dashed: false, color: '#818cf8' }
          },
          {
            id: 'e_std_2',
            source: 'n_flow_loop',
            target: 'n_mech_combat',
            label: '触发战斗机制',
            style: { stroke: '#c084fc' },
            data: { templateId: 'trigger_event', dashed: false, color: '#c084fc' }
          }
        ]
      },
      {
        id: 'canvas_data',
        name: '02_角色与数值资产库',
        nodes: [
          {
            id: 'n_data_items',
            type: 'gameNode',
            position: { x: 100, y: 120 },
            data: {
              shortId: 'DATA-01',
              title: '基础道具与消耗品表',
              category: 'data_table',
              status: 'finalized',
              blocks: [
                {
                  id: uid(),
                  kind: 'table',
                  title: '道具表',
                  columns: ['ID', '名称', '类型', '效果', '价格'],
                  rows: [
                    ['POT_01', '治疗药剂', '消耗品', '恢复 40 HP', '25'],
                    ['REL_01', '锋利磨刀石', '遗物', 'ATK +5', '80']
                  ]
                }
              ],
              ports: [],
              updatedAt: now
            }
          }
        ],
        edges: []
      }
    ]
  };
}
