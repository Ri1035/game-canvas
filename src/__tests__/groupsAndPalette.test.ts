import { describe, expect, it } from 'vitest';
import {
  assignNodeToGroup,
  findContainingGroup,
  getNodeAbsolutePosition,
  isGroupNode,
  sortNodesParentsFirst,
  ungroupAndRemoveGroup
} from '../utils/groupUtils';
import { getLayoutedNodes } from '../utils/autoLayout';
import { buildAgentExportPackage } from '../utils/markdownExporter';
import { buildTaskPromptPackage, lintProject } from '../services/projectLinter';
import {
  filterCommandPaletteItems,
  type PaletteCommandItem,
  type PaletteNodeItem
} from '../components/CommandPaletteModal';
import { useProjectStore } from '../store/useProjectStore';
import { createStarterProject } from '../templates/starterTemplates';
import type { GameNode } from '../types/schema';

function makeNode(id: string, shortId: string, x: number, y: number, extra?: Partial<GameNode>): GameNode {
  return {
    id,
    type: 'gameNode',
    position: { x, y },
    data: {
      shortId,
      title: `节点 ${shortId}`,
      category: 'mechanic',
      status: 'draft',
      blocks: [{ id: `b_${id}`, kind: 'markdown', content: '测试内容' }],
      ports: [],
      updatedAt: '2026-12-23T00:00:00.000Z'
    },
    ...extra
  };
}

function makeGroup(id: string, shortId: string, x: number, y: number, w = 500, h = 340): GameNode {
  return {
    id,
    type: 'groupNode',
    position: { x, y },
    style: { width: w, height: h },
    width: w,
    height: h,
    zIndex: -1,
    data: {
      shortId,
      title: `分组 ${shortId}`,
      category: 'note',
      status: 'draft',
      blocks: [],
      ports: [],
      isGroup: true,
      groupColor: '#6366f1',
      updatedAt: '2026-12-23T00:00:00.000Z'
    }
  };
}

describe('groupUtils & Sub-Flows invariants', () => {
  it('always sorts parent group nodes ahead of their child nodes', () => {
    const grp = makeGroup('g1', 'GRP-01', 100, 100);
    const child = makeNode('n1', 'MECH-01', 40, 60, { parentId: 'g1' });
    const standalone = makeNode('n2', 'FLOW-01', 700, 100);

    const sorted = sortNodesParentsFirst([child, standalone, grp]);
    const grpIdx = sorted.findIndex(n => n.id === 'g1');
    const childIdx = sorted.findIndex(n => n.id === 'n1');
    expect(grpIdx).toBeLessThan(childIdx);
    expect(isGroupNode(sorted[grpIdx])).toBe(true);
  });

  it('losslessly converts coordinates when attaching to and detaching from a group', () => {
    const grp = makeGroup('g1', 'GRP-01', 200, 150, 520, 360);
    const child = makeNode('n1', 'MECH-01', 300, 260);
    const attached = assignNodeToGroup([child, grp], 'n1', 'g1');

    // Parent must precede child
    expect(attached[0].id).toBe('g1');
    const attachedChild = attached.find(n => n.id === 'n1')!;
    expect(attachedChild.parentId).toBe('g1');
    expect(attachedChild.expandParent).toBe(true);

    const mapAfterAttach = new Map(attached.map(n => [n.id, n]));
    expect(getNodeAbsolutePosition(attachedChild, mapAfterAttach)).toEqual({ x: 300, y: 260 });
    expect(attachedChild.position).toEqual({ x: 100, y: 110 });

    // Detach back to canvas space
    const detached = assignNodeToGroup(attached, 'n1', null);
    const detachedChild = detached.find(n => n.id === 'n1')!;
    expect(detachedChild.parentId).toBeUndefined();
    expect(detachedChild.position).toEqual({ x: 300, y: 260 });
  });

  it('detects containing group by center point and preserves children on ungroup', () => {
    const grp = makeGroup('g1', 'GRP-01', 100, 100, 520, 360);
    const insideNode = makeNode('n1', 'MECH-01', 180, 180);
    const outsideNode = makeNode('n2', 'MECH-02', 900, 900);

    expect(findContainingGroup([grp, insideNode, outsideNode], 'n1')?.id).toBe('g1');
    expect(findContainingGroup([grp, insideNode, outsideNode], 'n2')).toBeNull();

    const attached = assignNodeToGroup([grp, insideNode], 'n1', 'g1');
    const ungrouped = ungroupAndRemoveGroup(attached, 'g1');
    expect(ungrouped.length).toBe(1);
    expect(ungrouped[0].id).toBe('n1');
    expect(ungrouped[0].parentId).toBeUndefined();
    expect(ungrouped[0].position).toEqual({ x: 180, y: 180 });
  });

  it('supports store wrapNodesInGroup, ungroupNode, single-step undo, autoLayout, lint and export subgraph', () => {
    const base = createStarterProject('showcase');
    useProjectStore.getState().loadProjectData(base, null);

    const active0 = useProjectStore.getState().project.canvases.find(
      c => c.id === useProjectStore.getState().project.activeCanvasId
    )!;
    const targetIds = active0.nodes.slice(0, 2).map(n => n.id);

    const grp = useProjectStore.getState().wrapNodesInGroup(targetIds, '核心循环模块');
    expect(grp).not.toBeNull();

    const afterWrap = useProjectStore.getState().project;
    const activeAfterWrap = afterWrap.canvases.find(c => c.id === afterWrap.activeCanvasId)!;
    expect(activeAfterWrap.nodes[0].id).toBe(grp!.id);
    expect(activeAfterWrap.nodes.filter(n => n.parentId === grp!.id).length).toBe(2);

    // Group containers must not trigger lint false positives
    expect(lintProject(afterWrap)).toEqual([]);

    // Export generates Mermaid subgraph and Group metadata without emitting container as a spec node
    const exported = buildAgentExportPackage(afterWrap);
    const canvasFile = Object.entries(exported.files).find(([k]) => k !== 'INDEX.md' && k !== 'CHANGES.md')!;
    expect(canvasFile[1]).toContain('subgraph');
    expect(canvasFile[1]).toContain('核心循环模块');
    expect(canvasFile[1]).toContain('- **Group**: 核心循环模块');
    expect(canvasFile[1]).not.toContain(`<!-- node:${grp!.data.shortId} -->`);

    // Selecting group node exports its member nodes in TASK_PROMPT
    const taskPkg = buildTaskPromptPackage(afterWrap, grp!.id);
    expect(taskPkg.scopeLabel).toContain('核心循环模块');
    expect(taskPkg.markdown).toContain(active0.nodes[0].data.shortId);

    // Dagre auto-layout preserves parent-first order and wraps children
    const laidOut = getLayoutedNodes(activeAfterWrap.nodes, activeAfterWrap.edges, 'LR');
    const laidGrpIdx = laidOut.findIndex(n => n.id === grp!.id);
    const laidChildIdx = laidOut.findIndex(n => n.id === targetIds[0]);
    expect(laidGrpIdx).toBeLessThan(laidChildIdx);

    // Deleting group preserves children safely, and single-step Ctrl+Z restores the group
    useProjectStore.getState().deleteNode(grp!.id);
    const afterDelete = useProjectStore.getState().project.canvases.find(c => c.id === afterWrap.activeCanvasId)!;
    expect(afterDelete.nodes.some(n => n.id === grp!.id)).toBe(false);
    expect(afterDelete.nodes.some(n => n.id === targetIds[0])).toBe(true);

    useProjectStore.getState().undo();
    const afterUndo = useProjectStore.getState().project.canvases.find(c => c.id === afterWrap.activeCanvasId)!;
    expect(afterUndo.nodes.some(n => n.id === grp!.id)).toBe(true);
    expect(afterUndo.nodes.filter(n => n.parentId === grp!.id).length).toBe(2);
  });
});

describe('CommandPaletteModal filtering', () => {
  const sampleCommands: PaletteCommandItem[] = [
    { id: 'c1', label: '新建画布分组框', category: '画布', keywords: ['group', '分组'], run: () => {} },
    { id: 'c2', label: '隐藏右下角小地图', category: '视图', keywords: ['minimap', '小地图'], run: () => {} },
    { id: 'c3', label: '导出 Markdown 规格包', category: '同步', keywords: ['export', 'md'], run: () => {} }
  ];
  const sampleNodes: PaletteNodeItem[] = [
    {
      canvasId: 'c_main',
      canvasName: '主流程',
      nodeId: 'n1',
      shortId: 'FLOW-01',
      title: '战斗主循环',
      searchHaystack: 'flow-01 战斗主循环 主流程 小地图'
    }
  ];

  it('matches both commands and nodes in default mixed mode', () => {
    const res = filterCommandPaletteItems('小地图', sampleCommands, sampleNodes, 'all');
    expect(res.effectiveScope).toBe('all');
    expect(res.matchedCommands.map(c => c.id)).toEqual(['c2']);
    expect(res.matchedNodes.map(n => n.nodeId)).toEqual(['n1']);
  });

  it('switches to command-only mode when query starts with >', () => {
    const res = filterCommandPaletteItems('> 分组', sampleCommands, sampleNodes, 'all');
    expect(res.effectiveScope).toBe('commands');
    expect(res.matchedCommands.map(c => c.id)).toEqual(['c1']);
    expect(res.matchedNodes).toEqual([]);
  });
});
