/**
 * Schematic map of south-east Bengaluru, not to scale, redrawn from the
 * design as a single inline SVG (no map library, no network requests).
 */

const ROADS = [
  // Outer Ring Road
  "M30 128 L103 128 C160 127 215 124 255 120 C300 115 330 110 360 98 C400 82 430 70 470 48 C520 22 580 14 633 12",
  // Hosur Road
  "M103 128 C118 175 140 225 175 270 C205 312 240 350 280 388",
  // Sarjapur Road
  "M262 124 C300 150 340 178 380 205 C420 232 460 255 520 280 C560 296 600 312 640 328",
  // Haralur Road
  "M284 188 C296 230 312 275 332 320",
];

const PLACES: { x: number; y: number; t: string; end?: boolean }[] = [
  { x: 96, y: 66, t: "Koramangala" },
  { x: 384, y: 78, t: "Bellandur" },
  { x: 576, y: 36, t: "Marathahalli", end: true },
  { x: 630, y: 94, t: "Whitefield", end: true },
  { x: 31, y: 175, t: "BTM Layout" },
  { x: 120, y: 277, t: "Bommanahalli" },
  { x: 250, y: 362, t: "Electronic City" },
];

const ZONES = [
  { cx: 213, cy: 176, r: 50, t: "HSR Layout" },
  { cx: 415, cy: 198, r: 41, t: "Kasavanahalli" },
  { cx: 317, cy: 256, r: 39, t: "Harlur" },
  { cx: 511, cy: 272, r: 45, t: "Sarjapur Road" },
];

function Pin({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x - 8} ${y - 21})`}>
      <path d="M8 0C3.6 0 0 3.5 0 7.9 0 13.6 8 21 8 21s8-7.4 8-13.1C16 3.5 12.4 0 8 0Z" fill="#D06010" />
      <circle cx="8" cy="7.6" r="2.6" fill="#fff" />
    </g>
  );
}

export default function AreasMap() {
  return (
    <svg
      className="lnd-map"
      viewBox="0 0 648 393"
      role="img"
      aria-label="Schematic map of south-east Bengaluru showing the areas Draep visits: HSR Layout, Kasavanahalli, Harlur and Sarjapur Road"
    >
      <rect x="0.5" y="0.5" width="647" height="392" rx="16" fill="#F3F6FB" stroke="#E2E8F0" />
      {/* lakes */}
      <path d="M340 57 C360 44 420 44 445 56 C455 75 450 86 420 92 C390 96 355 93 340 86 Z" fill="#CFE1F4" />
      <ellipse cx="256" cy="106" rx="29" ry="14" fill="#CFE1F4" />
      <text x="392" y="59" className="lnd-map-lake" textAnchor="middle">Bellandur Lake</text>
      <text x="256" y="109" className="lnd-map-lake" textAnchor="middle">Agara Lake</text>
      {/* roads */}
      {ROADS.map((d) => (
        <g key={d}>
          <path d={d} fill="none" stroke="#E2E8F0" strokeWidth="12" strokeLinecap="round" />
          <path d={d} fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
        </g>
      ))}
      <text className="lnd-map-road" transform="translate(487 82) rotate(-24)">Outer Ring Road</text>
      <text className="lnd-map-road" transform="translate(150 298) rotate(58)">Hosur Road</text>
      <text className="lnd-map-road" x="309" y="318">Haralur Road</text>
      <text className="lnd-map-road" transform="translate(515 306) rotate(16)">Sarjapur Road</text>
      {/* places */}
      {PLACES.map((p) => (
        <text key={p.t} x={p.x} y={p.y} className="lnd-map-place" textAnchor={p.end ? "end" : undefined}>
          {p.t}
        </text>
      ))}
      <circle cx="103" cy="128" r="6" fill="#083068" />
      <text x="78" y="117" className="lnd-map-hub">Silk Board</text>
      {/* served areas */}
      {ZONES.map((z) => (
        <g key={z.t}>
          <circle cx={z.cx} cy={z.cy} r={z.r} fill="rgba(248,144,16,0.16)" stroke="#F89010" strokeWidth="1.6" strokeDasharray="5 4" />
          <Pin x={z.cx} y={z.cy - 4} />
          <text x={z.cx} y={z.cy + 15} textAnchor="middle" className="lnd-map-zone">
            {z.t}
          </text>
        </g>
      ))}
      {/* legend + north */}
      <circle cx="27" cy="364" r="7" fill="rgba(248,144,16,0.16)" stroke="#F89010" strokeWidth="1.2" strokeDasharray="3 2" />
      <text x="41" y="367.5" className="lnd-map-legend">Draep visits here</text>
      <path d="M601 340 L606 354 L601 350 L596 354 Z" fill="#083068" />
      <text x="601" y="366" textAnchor="middle" className="lnd-map-hub">N</text>
    </svg>
  );
}
