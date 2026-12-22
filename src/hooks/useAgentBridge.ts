import { useEffect, useRef, useState } from 'react';
import { fsAdapter } from '../adapters/fsAdapter';
import { AGENT_BRIDGE_PROTOCOL_MD } from '../services/agentBridge';
import { applyCanvasPatch, extractJsonPatch, hasPatchMutations, lintProject } from '../services/canvasAgent';
import { useProjectStore } from '../store/useProjectStore';
import { formatClockNow } from './useAutoSave';

interface UseAgentBridgeOptions {
  enabled: boolean;
  projectDir: string | null;
  projectUpdatedAt: string;
  showToast: (msg: string) => void;
}

/**
 * Watches <projectDir>/.agent_bridge/inbox/*.json (zero-port, zero-token local mailbox).
 * Takes a safety snapshot before applying each external patch and writes a result receipt.
 */
export function useAgentBridge({
  enabled,
  projectDir,
  projectUpdatedAt,
  showToast
}: UseAgentBridgeOptions) {
  const [lastAgentSyncAt, setLastAgentSyncAt] = useState<string | null>(null);
  const [bridgeActive, setBridgeActive] = useState(false);
  const busyRef = useRef(false);
  // 本次会话已处理过的信箱文件：归档失败时也不会重复应用同一补丁
  const handledRef = useRef<Set<string>>(new Set());

  // Initialize mailbox folder + PROTOCOL.md + state.json whenever enabled & bound
  useEffect(() => {
    // 切换项目目录或开关桥接时清空去重集合，防止不同目录同名指令文件被误跳过
    handledRef.current.clear();
    if (!enabled || !projectDir || !fsAdapter.isDesktop()) {
      setBridgeActive(false);
      return;
    }
    let cancelled = false;
    fsAdapter
      .initAgentBridge(projectDir, useProjectStore.getState().project, AGENT_BRIDGE_PROTOCOL_MD)
      .then(() => {
        if (!cancelled) setBridgeActive(true);
      })
      .catch(err => {
        if (!cancelled) {
          setBridgeActive(false);
          showToast(`初始化 Agent 信箱失败：${String(err)}`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, projectDir, showToast]);

  // Keep state.json in sync after project edits (debounced 1.2s)
  useEffect(() => {
    if (!enabled || !projectDir || !fsAdapter.isDesktop() || !bridgeActive) return;
    const t = window.setTimeout(() => {
      void fsAdapter.writeAgentBridgeState(projectDir, useProjectStore.getState().project);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [bridgeActive, enabled, projectDir, projectUpdatedAt]);

  // Poll inbox for external Agent JSON patch files
  useEffect(() => {
    if (!enabled || !projectDir || !fsAdapter.isDesktop() || !bridgeActive) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (busyRef.current || cancelled) return;
      busyRef.current = true;
      try {
        const commands = await fsAdapter.pollAgentBridgeInbox(projectDir);
        if (cancelled) return;
        for (const cmd of commands) {
          if (cancelled) break;
          if (handledRef.current.has(cmd.fileName)) continue;
          handledRef.current.add(cmd.fileName);
          try {
            const envelope = extractJsonPatch(cmd.content);
            if (!hasPatchMutations(envelope.patch)) {
              await fsAdapter.completeAgentBridgeCommand(projectDir, cmd.fileName, {
                ok: false,
                error: '未检测到有效画布补丁字段 (create_nodes / update_nodes / delete_nodes / create_edges / delete_edges / auto_layout)'
              });
              continue;
            }
            const stamp = formatClockNow().replace(/:/g, '-');
            await fsAdapter.saveSnapshot(projectDir, `agent_before_${stamp}`, useProjectStore.getState().project);
            if (cancelled) break;
            const stats = applyCanvasPatch(envelope.patch);
            const updatedProject = useProjectStore.getState().project;
            const issues = lintProject(updatedProject);
            await fsAdapter.writeAgentBridgeState(projectDir, updatedProject);
            await fsAdapter.completeAgentBridgeCommand(projectDir, cmd.fileName, {
              ok: true,
              fileName: cmd.fileName,
              reply: envelope.reply,
              stats,
              lintCount: issues.length
            });
            if (!cancelled) {
              setLastAgentSyncAt(formatClockNow());
              showToast(
                `Agent 已同步补丁 ${cmd.fileName}（+${stats.createdNodes}/~${stats.updatedNodes}/-${stats.deletedNodes}${stats.skippedLocked ? `，跳过${stats.skippedLocked}红线` : ''} · Ctrl+Z 可撤销）`
              );
            }
          } catch (err) {
            await fsAdapter
              .completeAgentBridgeCommand(projectDir, cmd.fileName, {
                ok: false,
                error: String(err)
              })
              .catch(() => undefined);
            if (!cancelled) showToast(`Agent 指令执行失败：${cmd.fileName}`);
          }
        }
      } catch {
        // Ignore transient read errors while external agent finishes writing
      } finally {
        busyRef.current = false;
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [bridgeActive, enabled, projectDir, showToast]);

  return { bridgeActive, lastAgentSyncAt };
}
