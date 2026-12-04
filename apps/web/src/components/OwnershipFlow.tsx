import { useEffect } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import type { Edge, Node, NodeProps } from '@xyflow/react';
import type { OwnershipGraphResponse } from '@clearledger/shared';
import styles from './OwnershipFlow.module.css';
import '@xyflow/react/dist/style.css';

interface OwnershipNodeData extends Record<string, unknown> {
  name: string;
  isBusiness: boolean;
  ownershipPct?: number;
  effectiveOwnershipPct?: number;
  depth: number;
}

type OwnershipFlowNode = Node<OwnershipNodeData>;

function OwnershipNode({ data }: NodeProps<OwnershipFlowNode>) {
  return (
    <article className={`${styles.node} ${data.isBusiness ? styles.businessNode : ''}`}>
      {!data.isBusiness && <Handle position={Position.Left} type="target" />}
      <strong>{data.name}</strong>
      {data.isBusiness ? (
        <span>Business</span>
      ) : (
        <>
          <span>{data.ownershipPct?.toFixed(2)}% direct</span>
          <span>{data.effectiveOwnershipPct?.toFixed(2)}% effective</span>
        </>
      )}
      {!data.isBusiness && <span className={styles.depth}>Layer {data.depth}</span>}
      <Handle position={Position.Right} type="source" />
    </article>
  );
}

const nodeTypes = { ownership: OwnershipNode };

function createGraph(ownership: OwnershipGraphResponse): {
  nodes: OwnershipFlowNode[];
  edges: Edge[];
} {
  const rootOwners = ownership.owners.filter((owner) => owner.parentOwnerId === null);
  const nodes: OwnershipFlowNode[] = [
    {
      id: ownership.business.id,
      type: 'ownership',
      position: { x: 0, y: Math.max(0, (rootOwners.length - 1) * 90) },
      data: { name: ownership.business.legalName, isBusiness: true, depth: 0 },
      draggable: true,
    },
  ];
  const edges: Edge[] = [];
  const depthIndices = new Map<number, number>();

  for (const owner of ownership.owners) {
    const index = depthIndices.get(owner.depth) ?? 0;
    depthIndices.set(owner.depth, index + 1);
    nodes.push({
      id: owner.id,
      type: 'ownership',
      position: { x: owner.depth * 310, y: index * 180 },
      data: {
        name: owner.name,
        isBusiness: false,
        ownershipPct: owner.ownershipPct,
        effectiveOwnershipPct: owner.effectiveOwnershipPct,
        depth: owner.depth,
      },
      draggable: true,
    });
    edges.push({
      id: `${owner.parentOwnerId ?? ownership.business.id}-${owner.id}`,
      source: owner.parentOwnerId ?? ownership.business.id,
      target: owner.id,
      type: 'smoothstep',
      label: `${owner.effectiveOwnershipPct.toFixed(2)}% effective`,
      markerEnd: { type: MarkerType.ArrowClosed },
      style: { stroke: '#55d6c2' },
      labelStyle: { fill: '#e9f0ef', fontSize: 11 },
    });
  }

  return { nodes, edges };
}

export function OwnershipFlow({ ownership }: { ownership: OwnershipGraphResponse }) {
  const [nodes, setNodes, onNodesChange] = useNodesState<OwnershipFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    const graph = createGraph(ownership);
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [ownership, setEdges, setNodes]);

  return (
    <div
      className={styles.canvas}
      role="region"
      aria-label="Interactive ownership graph"
      aria-describedby="ownership-graph-help"
    >
      <p className="visuallyHidden" id="ownership-graph-help">
        Use the graph controls to zoom and fit the ownership relationships. A text alternative is
        available below the graph.
      </p>
      <ReactFlow
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.18 }}
        nodeTypes={nodeTypes}
        nodes={nodes}
        onEdgesChange={onEdgesChange}
        onNodesChange={onNodesChange}
      >
        <Background color="#2a3a3e" gap={22} />
        <Controls />
      </ReactFlow>
    </div>
  );
}
