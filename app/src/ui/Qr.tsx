import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** QR code as inline SVG (no network, no canvas). */
export function Qr({ text, label }: { text: string; label: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { n, d };
  }, [text]);
  return (
    <div className="qr" role="img" aria-label={label}>
      <svg viewBox={`0 0 ${svg.n} ${svg.n}`} shapeRendering="crispEdges">
        <path d={svg.d} fill="#050505" />
      </svg>
    </div>
  );
}
