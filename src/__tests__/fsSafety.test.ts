import { describe, expect, it } from 'vitest';
import { isUsableProject } from '../adapters/fsAdapter';

describe('isUsableProject 加载保护', () => {
  it('合法结构可载入', () => {
    expect(isUsableProject({ canvases: [{ id: 'c1', nodes: [], edges: [] }] })).toBe(true);
  });

  it('异常结构一律拒绝，避免被默认项目覆盖', () => {
    expect(isUsableProject(null)).toBe(false);
    expect(isUsableProject('text')).toBe(false);
    expect(isUsableProject({})).toBe(false);
    expect(isUsableProject({ canvases: [] })).toBe(false);
    expect(isUsableProject({ canvases: [{ id: 'c1' }] })).toBe(false);
    expect(isUsableProject({ canvases: [{ id: 'c1', nodes: {}, edges: [] }] })).toBe(false);
  });
});
