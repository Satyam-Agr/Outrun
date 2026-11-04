import React from 'react';
import { Player, RoomZone } from '../../types/game';
import { calculateDistanceMeters } from '../../services/geolocation';

interface TacticalRadarProps {
  myPlayer?: Player;
  roster: Player[];
  zone?: RoomZone;
  outOfBoundsAlert?: boolean;
}

export const TacticalRadar: React.FC<TacticalRadarProps> = ({
  myPlayer,
  roster,
  zone,
  outOfBoundsAlert
}) => {
  const myPos = myPlayer?.lastPos;
  const radarRadiusPixels = 140; // 280x280 SVG radar circle
  const maxRangeMeters = zone ? Math.max(zone.radiusMeters, 150) : 300;

  // Converts coordinate displacement into radar SVG (x, y)
  const getRadarCoords = (lat: number, lng: number) => {
    if (!myPos) return { x: 150, y: 150, dist: 0 };

    const dist = calculateDistanceMeters(myPos.lat, myPos.lng, lat, lng);
    const dLat = lat - myPos.lat;
    const dLng = lng - myPos.lng;
    const angle = Math.atan2(dLng, dLat); // angle in radians from North

    const scaledDist = (dist / maxRangeMeters) * radarRadiusPixels;
    const clampedDist = Math.min(scaledDist, radarRadiusPixels);

    const x = 150 + clampedDist * Math.sin(angle);
    const y = 150 - clampedDist * Math.cos(angle);

    return { x, y, dist };
  };

  return (
    <div className="relative w-full max-w-[320px] aspect-square mx-auto flex items-center justify-center">
      {/* Outer Glow Ring */}
      <div
        className={`absolute inset-0 rounded-full border-2 transition-all duration-500 ${
          outOfBoundsAlert
            ? 'border-rose-500/80 shadow-[0_0_40px_rgba(244,63,94,0.6)] animate-pulse'
            : 'border-cyan-500/30 shadow-[0_0_30px_rgba(0,242,254,0.15)]'
        }`}
      />

      <svg viewBox="0 0 300 300" className="w-full h-full">
        <defs>
          <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00f2fe" stopOpacity="0.08" />
            <stop offset="70%" stopColor="#00f2fe" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.6" />
          </radialGradient>
          <linearGradient id="sweepBeam" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00f2fe" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#00f2fe" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Radar Background Circle */}
        <circle cx="150" cy="150" r="140" fill="url(#radarGlow)" stroke="#164e63" strokeWidth="1.5" />

        {/* Concentric Range Rings */}
        <circle cx="150" cy="150" r="105" fill="none" stroke="#0e7490" strokeWidth="0.8" strokeDasharray="3,3" opacity="0.6" />
        <circle cx="150" cy="150" r="70" fill="none" stroke="#0e7490" strokeWidth="0.8" strokeDasharray="3,3" opacity="0.6" />
        <circle cx="150" cy="150" r="35" fill="none" stroke="#0e7490" strokeWidth="0.8" strokeDasharray="3,3" opacity="0.6" />

        {/* Range Labels */}
        <text x="154" y="85" fill="#0891b2" fontSize="8" fontFamily="monospace">
          {Math.round(maxRangeMeters * 0.5)}m
        </text>
        <text x="154" y="48" fill="#0891b2" fontSize="8" fontFamily="monospace">
          {Math.round(maxRangeMeters * 0.75)}m
        </text>

        {/* Crosshairs */}
        <line x1="150" y1="10" x2="150" y2="290" stroke="#155e75" strokeWidth="0.8" opacity="0.5" />
        <line x1="10" y1="150" x2="290" y2="150" stroke="#155e75" strokeWidth="0.8" opacity="0.5" />

        {/* Rotating Radar Sweep Beam */}
        <g className="radar-sweep-beam">
          <path d="M 150 150 L 150 10 A 140 140 0 0 1 249 51 Z" fill="url(#sweepBeam)" opacity="0.5" />
        </g>

        {/* Geofence Perimeter Indicator */}
        {zone && (
          <circle
            cx="150"
            cy="150"
            r={radarRadiusPixels}
            fill="none"
            stroke={outOfBoundsAlert ? '#ff3366' : '#00f2fe'}
            strokeWidth="2"
            opacity="0.8"
          />
        )}

        {/* Other Players Blips */}
        {roster
          .filter((p) => p.playerId !== myPlayer?.playerId && p.lastPos)
          .map((p) => {
            const { x, y, dist } = getRadarCoords(p.lastPos!.lat, p.lastPos!.lng);
            const isHunter = p.role === 'hunter';
            return (
              <g key={p.playerId} className="transition-all duration-300">
                {/* Ping wave */}
                <circle
                  cx={x}
                  cy={y}
                  r="9"
                  fill="none"
                  stroke={isHunter ? '#f43f5e' : '#10b981'}
                  strokeWidth="1"
                  className="animate-ping opacity-60"
                />
                {/* Core Blip */}
                <circle
                  cx={x}
                  cy={y}
                  r="5"
                  fill={isHunter ? '#f43f5e' : '#10b981'}
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
                {/* Callsign and distance */}
                <text
                  x={x}
                  y={y - 8}
                  textAnchor="middle"
                  fill={isHunter ? '#fda4af' : '#6ee7b7'}
                  fontSize="8"
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  {p.callsign} ({Math.round(dist)}m)
                </text>
              </g>
            );
          })}

        {/* Self Indicator (Center) */}
        <circle cx="150" cy="150" r="7" fill="#00f2fe" stroke="#ffffff" strokeWidth="2" />
        <circle cx="150" cy="150" r="14" fill="none" stroke="#00f2fe" strokeWidth="1" opacity="0.4" />
      </svg>
    </div>
  );
};
