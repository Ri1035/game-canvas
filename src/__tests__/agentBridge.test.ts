import { describe, expect, it } from 'vitest';
import { AGENT_BRIDGE_PROTOCOL_MD, buildAgentConnectPrompt } from '../services/agentBridge';
import { DEFAULT_AI_SETTINGS } from '../services/aiClient';

describe('agentBridge & unconfigured AI defaults', () => {
  it('builds a connect prompt with normalized bound project path', () => {
    const prompt = buildAgentConnectPrompt('C:\\Games\\MyProject\\');
    expect(prompt).toContain('C:\\Games\\MyProject\\.agent_bridge');
    expect(prompt).not.toContain('MyProject\\\\.agent_bridge');
    expect(prompt).toContain('PROTOCOL.md');
    expect(prompt).toContain('state.json');
    expect(prompt).toContain('inbox\\001_任务名.json');
    expect(prompt).toContain('processed\\');
    expect(prompt).toContain('*__<同名>.result.json');
    expect(AGENT_BRIDGE_PROTOCOL_MD).toContain('lintCount');
    expect(prompt).toContain('locked: true');
    expect(prompt).toContain('Ctrl+Z');
  });

  it('builds a reusable placeholder prompt when no project directory is bound', () => {
    const prompt = buildAgentConnectPrompt(null);
    expect(prompt).toContain('<你的项目目录>\\.agent_bridge');
    expect(prompt).toContain('顶栏「目录」绑定项目文件夹');
    expect(AGENT_BRIDGE_PROTOCOL_MD).toContain('inbox/');
  });

  it('leaves default built-in AI model empty so no unconfigured model appears pre-installed', () => {
    expect(DEFAULT_AI_SETTINGS.model).toBe('');
  });
});
