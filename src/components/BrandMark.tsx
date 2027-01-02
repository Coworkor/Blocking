import {
  SIGNAL_GATE_KEYSTONE,
  SIGNAL_GATE_MONOLITH_PATH,
  SIGNAL_GATE_VIEWBOX,
} from '../lib/brand';

interface BrandMarkProps {
  size?: number;
  ink?: string;
  accent?: string;
  className?: string;
}

export default function BrandMark({
  size = 16,
  ink = 'currentColor',
  accent = '#38bdf8',
  className = 'shrink-0',
}: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={SIGNAL_GATE_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d={SIGNAL_GATE_MONOLITH_PATH}
        fill={ink}
      />
      <rect
        x={SIGNAL_GATE_KEYSTONE.x}
        y={SIGNAL_GATE_KEYSTONE.y}
        width={SIGNAL_GATE_KEYSTONE.width}
        height={SIGNAL_GATE_KEYSTONE.height}
        fill={accent}
      />
    </svg>
  );
}
