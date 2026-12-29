import { useMemo } from 'react';

import { marbleImages } from '../lib/learning-action-marbles';
import { marbleArtFor } from '../lib/marble-art';
import {
  GALAXY_RADIUS,
  GalaxyLayout,
  galaxyNeighbors,
  type GalaxyNode,
  type MemoryGalaxy,
} from '../lib/memory-galaxy';
import './glass-marbles.css';

/** 设备不支持 3D 时的平面星图：同样的排布，玻璃丝是 SVG 线，珠子是图片。 */
export function MemoryGalaxyFlat({
  galaxy,
  size = 'lg',
  activeId = null,
  filterIds = null,
  label,
  onTap,
  onNodeTap,
}: {
  galaxy: MemoryGalaxy;
  size?: 'lg' | 'sm';
  activeId?: string | null;
  filterIds?: Set<string> | null;
  label: string;
  /** 点哪里都算（小号用）。 */
  onTap?: () => void;
  onNodeTap?: (node: GalaxyNode) => void;
}) {
  const placed = useMemo(() => {
    const layout = new GalaxyLayout();
    layout.setGalaxy(galaxy);
    layout.settle(420);
    return { points: layout.points, box: layout.bounds() };
  }, [galaxy]);
  const highlight = useMemo(() => galaxyNeighbors(galaxy, activeId), [activeId, galaxy]);
  const lit = (node: GalaxyNode) =>
    (!highlight || highlight.has(node.id)) &&
    (!filterIds || filterIds.has(node.id) || (node.kind !== 'memory' && !highlight));
  const { box } = placed;
  const pad = 0.3;
  const viewBox = `${box.minX - pad} ${box.minY - pad} ${box.maxX - box.minX + pad * 2} ${box.maxY - box.minY + pad * 2}`;
  const byId = new Map(galaxy.nodes.map((node) => [node.id, node]));
  const backgroundStyle = galaxy.backgroundUrl
    ? { backgroundImage: `url(${JSON.stringify(galaxy.backgroundUrl)})` }
    : undefined;
  const content = (
    <svg viewBox={viewBox} className="galaxy-flat-svg" aria-hidden>
      {galaxy.links.map((link) => {
        const a = placed.points.get(link.source);
        const b = placed.points.get(link.target);
        const source = byId.get(link.source);
        const target = byId.get(link.target);
        if (!a || !b || !source || !target) return null;
        const color = target.color ?? source.color;
        return (
          <line
            key={`${link.source}-${link.target}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            className={`galaxy-flat-link${color ? ` is-${color}` : ''}${lit(source) && lit(target) ? '' : ' is-dim'}`}
          />
        );
      })}
      {galaxy.nodes.map((node) => {
        const point = placed.points.get(node.id);
        if (!point) return null;
        const r = GALAXY_RADIUS[node.kind];
        const dim = !lit(node);
        const art = marbleArtFor(node);
        if (node.kind === 'memory' || art) {
          const imageRadius = r / 0.9;
          return (
            <image
              key={node.id}
              href={art ?? marbleImages[node.color ?? 'purple']}
              x={point.x - imageRadius}
              y={point.y - imageRadius}
              width={imageRadius * 2}
              height={imageRadius * 2}
              className={`galaxy-flat-marble${dim ? ' is-dim' : ''}${node.id === activeId ? ' is-active' : ''}`}
              style={{ opacity: dim ? 0.2 : 0.45 + node.freshness * 0.55 }}
              onClick={
                onNodeTap
                  ? (event) => {
                      event.stopPropagation();
                      onNodeTap(node);
                    }
                  : undefined
              }
            />
          );
        }
        return (
          <circle
            key={node.id}
            cx={point.x}
            cy={point.y}
            r={r}
            className={`galaxy-flat-orb is-${node.kind}${node.color ? ` is-${node.color}` : ''}`}
            onClick={
              onNodeTap
                ? (event) => {
                    event.stopPropagation();
                    onNodeTap(node);
                  }
                : undefined
            }
          />
        );
      })}
    </svg>
  );
  if (onTap) {
    return (
      <button
        type="button"
        className={`galaxy-flat galaxy-flat-${size}`}
        style={backgroundStyle}
        onClick={onTap}
        aria-label={label}
      >
        {content}
      </button>
    );
  }
  return (
    <div
      className={`galaxy-flat galaxy-flat-${size}`}
      style={backgroundStyle}
      role="img"
      aria-label={label}
    >
      {content}
    </div>
  );
}

/** 三颗小弹珠轮流弹起来，代替转圈。 */
export function MarbleThinking() {
  return (
    <span className="marble-thinking" aria-hidden>
      <img src={marbleImages.blue} alt="" />
      <img src={marbleImages.purple} alt="" />
      <img src={marbleImages.pink} alt="" />
    </span>
  );
}
