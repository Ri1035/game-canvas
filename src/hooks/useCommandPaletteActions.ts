import { useMemo } from 'react';
import type { PaletteCommandItem, PaletteNodeItem } from '../components/CommandPaletteModal';
import type { SettingsTab } from '../components/SettingsModal';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectData } from '../types/schema';
import type { PerspectiveFilter } from '../utils/graphAnalysis';
import { isGroupNode } from '../utils/groupUtils';

interface UseCommandPaletteActionsOptions {
  project: ProjectData;
  projectDir: string | null;
  theme: 'dark' | 'light';
  viewMode: 'canvas' | 'table';
  setViewMode: React.Dispatch<React.SetStateAction<'canvas' | 'table'>>;
  boxSelectMode: boolean;
  onToggleBoxSelectMode: () => void;
  miniMapVisible: boolean;
  isCanvasNarrowForMiniMap: boolean;
  sidebarLeftOpen: boolean;
  sidebarRightOpen: boolean;
  walkthroughActive: boolean;
  splitOpen: boolean;
  setSplitOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPerspective: (p: PerspectiveFilter) => void;
  onAddGroup: () => void;
  onAddCanvas: () => void;
  onAutoLayout: () => void;
  onFitView: () => void;
  onSelectAll: () => void;
  onDuplicateSelection: () => void;
  onToggleMiniMap: () => void;
  onExpandRightDrawer: () => void;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onExportMarkdown: () => void;
  onOpenImportModal: () => void;
  onSaveProject: () => void;
  onSelectFolder: () => void;
  onOpenExplorer: (subDir?: string) => void;
  onOpenSnapshots: () => void;
  onToggleWalkthrough: () => void;
  onOpenSettings: (tab: SettingsTab) => void;
  onOpenAiSettings: () => void;
  showToast: (msg: string) => void;
}

export function useCommandPaletteActions({
  project,
  projectDir,
  theme,
  viewMode,
  setViewMode,
  boxSelectMode,
  onToggleBoxSelectMode,
  miniMapVisible,
  isCanvasNarrowForMiniMap,
  sidebarLeftOpen,
  sidebarRightOpen,
  walkthroughActive,
  splitOpen,
  setSplitOpen,
  setPerspective,
  onAddGroup,
  onAddCanvas,
  onAutoLayout,
  onFitView,
  onSelectAll,
  onDuplicateSelection,
  onToggleMiniMap,
  onExpandRightDrawer,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onExportMarkdown,
  onOpenImportModal,
  onSaveProject,
  onSelectFolder,
  onOpenExplorer,
  onOpenSnapshots,
  onToggleWalkthrough,
  onOpenSettings,
  onOpenAiSettings,
  showToast
}: UseCommandPaletteActionsOptions) {
  const paletteNodes = useMemo<PaletteNodeItem[]>(() => {
    const list: PaletteNodeItem[] = [];
    project.canvases.forEach(c => {
      c.nodes.forEach(n => {
        const hay = [
          n.data.shortId,
          n.data.title,
          c.name,
          isGroupNode(n) ? '分组 group' : '',
          ...n.data.blocks.map(b =>
            b.kind === 'markdown'
              ? b.content
              : b.kind === 'table'
                ? `${b.title} ${b.fileBinding?.filePath ?? ''} ${b.rows.flat().join(' ')}`
                : b.description
          )
        ]
          .join(' ')
          .toLowerCase();
        list.push({
          canvasId: c.id,
          canvasName: c.name,
          nodeId: n.id,
          shortId: n.data.shortId,
          title: n.data.title,
          isGroup: isGroupNode(n),
          searchHaystack: hay
        });
      });
    });
    return list;
  }, [project.canvases]);

  const paletteCommands = useMemo<PaletteCommandItem[]>(
    () => [
      {
        id: 'cmd_add_group',
        label: '新建画布分组框',
        description: '在当前画布添加分组容器，支持拖入/出组',
        category: '画布',
        keywords: ['group', 'fenzu', '分组', '框'],
        run: onAddGroup
      },
      {
        id: 'cmd_add_canvas',
        label: '新建独立画布',
        description: '在左侧目录树新增一张空白画布',
        category: '画布',
        keywords: ['canvas', 'new', '新建', '画布'],
        run: onAddCanvas
      },
      {
        id: 'cmd_select_all',
        label: '全选当前画布节点',
        description: '全选后可使用顶部对齐、等距分布或批量改状态',
        category: '画布',
        shortcut: 'Ctrl+A',
        keywords: ['select', 'all', '全选', '多选'],
        run: onSelectAll
      },
      {
        id: 'cmd_duplicate_selection',
        label: '原地创建选中节点副本',
        description: '深拷贝当前选中节点或整组并自动分配新短 ID',
        category: '画布',
        shortcut: 'Ctrl+D',
        keywords: ['duplicate', 'copy', '副本', '复制'],
        run: onDuplicateSelection
      },
      {
        id: 'cmd_toggle_box_select',
        label: boxSelectMode ? '切回左键平移模式（按住 Shift 框选）' : '开启左键直接框选模式',
        description: '便于触控板或大批量框选节点进行对齐与等距编排',
        category: '画布',
        keywords: ['box', 'select', '框选', '平移'],
        run: onToggleBoxSelectMode
      },
      {
        id: 'cmd_auto_layout',
        label: '一键自动整理排版 (Dagre)',
        description: '按拓扑层级重新排布当前画布并适配分组框',
        category: '画布',
        keywords: ['layout', 'dagre', '排版', '整理'],
        run: onAutoLayout
      },
      {
        id: 'cmd_fit_view',
        label: '适应画布全览 (Fit View)',
        description: '自动居中缩放展示当前画布全部节点',
        category: '画布',
        keywords: ['fit', 'zoom', '居中', '全览'],
        run: onFitView
      },
      {
        id: 'cmd_toggle_minimap',
        label: miniMapVisible ? '隐藏右下角小地图' : '显示右下角小地图',
        description: isCanvasNarrowForMiniMap ? '当前画布较窄（支持临时展开/隐藏）' : '切换右下角画布缩略图',
        category: '视图',
        keywords: ['minimap', 'map', '小地图', '隐藏'],
        run: onToggleMiniMap
      },
      {
        id: 'cmd_switch_view_mode',
        label: viewMode === 'canvas' ? '切换到全局总表视图' : '切换回节点画布视图',
        description: '跨画布集中筛选、排序与批量改状态',
        category: '视图',
        keywords: ['table', 'canvas', '总表', '画布'],
        run: () => setViewMode(prev => (prev === 'canvas' ? 'table' : 'canvas'))
      },
      {
        id: 'cmd_toggle_right_width',
        label: '切换右侧写作栏宽度（标准 / 宽栏 / 放大）',
        description: '边看画布边舒展写作，不遮挡画布',
        category: '视图',
        keywords: ['width', 'drawer', '拉宽', '放大', '侧栏'],
        run: onExpandRightDrawer
      },
      {
        id: 'cmd_toggle_left_sidebar',
        label: sidebarLeftOpen ? '收起左侧目录栏' : '展开左侧目录栏',
        category: '视图',
        shortcut: 'Ctrl+B',
        keywords: ['sidebar', 'left', '左栏', '目录'],
        run: onToggleLeftSidebar
      },
      {
        id: 'cmd_toggle_right_sidebar',
        label: sidebarRightOpen ? '收起右侧属性栏' : '展开右侧属性栏',
        category: '视图',
        shortcut: 'Ctrl+\\',
        keywords: ['sidebar', 'right', '右栏', '属性'],
        run: onToggleRightSidebar
      },
      {
        id: 'cmd_select_folder',
        label: '打开 / 切换本地项目目录',
        description: projectDir ? `当前目录：${projectDir}` : '绑定本地项目文件夹以启用自动落盘与多项目记忆',
        category: '文件',
        keywords: ['folder', 'open', 'workspace', '目录', '项目'],
        run: onSelectFolder
      },
      {
        id: 'cmd_open_explorer',
        label: '在系统资源管理器中打开项目目录',
        description: '直接查看 project.json、assets/ 与 exports/',
        category: '文件',
        keywords: ['explorer', 'folder', '资源管理器', '文件夹'],
        run: () => onOpenExplorer()
      },
      {
        id: 'cmd_open_exports_dir',
        label: '在系统资源管理器中打开 exports/ 导出目录',
        category: '文件',
        keywords: ['exports', 'explorer', '导出目录'],
        run: () => onOpenExplorer('exports')
      },
      {
        id: 'cmd_save',
        label: '立即保存项目',
        category: '文件',
        shortcut: 'Ctrl+S',
        keywords: ['save', '保存'],
        run: onSaveProject
      },
      {
        id: 'cmd_snapshots',
        label: '打开版本快照管理 (.snapshots)',
        category: '文件',
        keywords: ['snapshot', 'backup', '快照', '回滚'],
        run: onOpenSnapshots
      },
      {
        id: 'cmd_export_md',
        label: '导出 Markdown 规格包 (INDEX / CHANGES)',
        description: '输出拓扑图、锚点文档与增量变更单',
        category: '同步',
        keywords: ['export', 'markdown', '导出', 'md'],
        run: onExportMarkdown
      },
      {
        id: 'cmd_import_md',
        label: '从 Markdown 反向同步导入',
        description: '按锚点更新或按二级标题拆卡导入',
        category: '同步',
        keywords: ['import', 'markdown', '导入', 'md'],
        run: onOpenImportModal
      },
      {
        id: 'cmd_toggle_walkthrough',
        label: walkthroughActive ? '退出流程步进推演' : '启动流程步进推演 (Walkthrough)',
        category: '审阅',
        keywords: ['walkthrough', 'play', '推演', '流程'],
        run: onToggleWalkthrough
      },
      {
        id: 'cmd_toggle_split',
        label: splitOpen ? '关闭双画布对比分屏' : '开启双画布对比分屏',
        category: '审阅',
        keywords: ['split', '分屏', '对比'],
        run: () => {
          if (project.canvases.length <= 1) {
            showToast('至少需要 2 张画布才能开启分屏对照');
            return;
          }
          setViewMode('canvas');
          setSplitOpen(prev => !prev);
        }
      },
      {
        id: 'cmd_perspective_all',
        label: '审阅视角：显示全部节点',
        category: '审阅',
        keywords: ['perspective', 'all', '视角', '全部'],
        run: () => setPerspective('all')
      },
      {
        id: 'cmd_perspective_flow',
        label: '审阅视角：仅突出核心流程',
        category: '审阅',
        keywords: ['perspective', 'flow', '视角', '流程'],
        run: () => setPerspective('flow')
      },
      {
        id: 'cmd_perspective_data',
        label: '审阅视角：仅突出数值表',
        category: '审阅',
        keywords: ['perspective', 'data', '视角', '数值'],
        run: () => setPerspective('data')
      },
      {
        id: 'cmd_toggle_theme',
        label: theme === 'dark' ? '切换为浅色主题' : '切换为暗黑主题',
        category: '外观',
        keywords: ['theme', 'dark', 'light', '主题', '暗黑', '浅色'],
        run: () => useProjectStore.getState().setTheme(theme === 'dark' ? 'light' : 'dark')
      },
      {
        id: 'cmd_open_settings',
        label: '打开全局设置（托盘 / 保护 / Agent 信箱）',
        category: '设置',
        keywords: ['settings', 'tray', '设置', '托盘'],
        run: () => onOpenSettings('general')
      },
      {
        id: 'cmd_open_ai_settings',
        label: '打开模型服务配置',
        category: '设置',
        keywords: ['ai', 'model', '模型', '配置'],
        run: onOpenAiSettings
      }
    ],
    [
      boxSelectMode,
      isCanvasNarrowForMiniMap,
      miniMapVisible,
      onAddCanvas,
      onAddGroup,
      onAutoLayout,
      onDuplicateSelection,
      onExpandRightDrawer,
      onExportMarkdown,
      onFitView,
      onOpenAiSettings,
      onOpenExplorer,
      onOpenImportModal,
      onOpenSettings,
      onOpenSnapshots,
      onSaveProject,
      onSelectAll,
      onSelectFolder,
      onToggleBoxSelectMode,
      onToggleLeftSidebar,
      onToggleMiniMap,
      onToggleRightSidebar,
      onToggleWalkthrough,
      project.canvases.length,
      projectDir,
      setPerspective,
      setSplitOpen,
      setViewMode,
      showToast,
      sidebarLeftOpen,
      sidebarRightOpen,
      splitOpen,
      theme,
      viewMode,
      walkthroughActive
    ]
  );

  return { paletteNodes, paletteCommands };
}
