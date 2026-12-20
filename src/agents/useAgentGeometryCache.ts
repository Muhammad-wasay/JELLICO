import { useEffect, useMemo } from 'react';
import type { AgentGeometryBundle } from '../geometry/jellyGeometries';
import { AGENT_REGISTRY, type AgentId } from './agentRegistry';

export type AgentGeometryCache = Readonly<Record<AgentId, AgentGeometryBundle>>;

/**
 * Builds and caches all 7 procedural agent geometry bundles once per Canvas mount
 * so role morphing and pull-to-split swaps occur in 0ms with zero frame hitches.
 */
export function useAgentGeometryCache(): AgentGeometryCache {
  const cache = useMemo(() => {
    const entries = AGENT_REGISTRY.map((def) => [def.id, def.createGeometry()] as const);
    return Object.fromEntries(entries) as Record<AgentId, AgentGeometryBundle>;
  }, []);

  useEffect(() => {
    return () => {
      for (const def of AGENT_REGISTRY) {
        cache[def.id].dispose();
      }
    };
  }, [cache]);

  return cache;
}
