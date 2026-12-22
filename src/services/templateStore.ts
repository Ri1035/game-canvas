import { deepClone } from '../utils/clone';
import type { CustomNodeTemplate, GameNode } from '../types/schema';

const uid = () => Math.random().toString(36).slice(2, 9);

/**
 * Creates a reusable custom node template from an existing node.
 * Image blocks are excluded so templates stay portable and lightweight.
 */
export function buildCustomTemplateFromNode(node: GameNode, name: string): CustomNodeTemplate {
  const cleanName = name.trim() || node.data.title;
  const portableBlocks = node.data.blocks
    .filter(b => b.kind !== 'image')
    .map(b => deepClone(b));

  return {
    id: `ctpl_${uid()}`,
    name: cleanName,
    category: node.data.category,
    title: node.data.title,
    blocks: portableBlocks,
    ports: node.data.ports.map(p => ({ side: p.side, label: p.label })),
    createdAt: new Date().toISOString()
  };
}
