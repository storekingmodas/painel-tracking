import { useEffect, useMemo, useRef, useState } from 'react';
import type { HeatDevice, HeatmapData } from '@/hooks/useHeatmap';

/** both: calor (tempo na tela) de fundo e cliques por cima. */
export type HeatMode = 'both' | 'attention' | 'clicks';

/** Largura em que a página é desenhada em cada aparelho, antes da escala. */
const FRAME_WIDTH: Record<HeatDevice, number> = { mobile: 390, desktop: 1366 };

/**
 * Páginas com uma foto inteira já tirada (em public/heatmap), mostradas no
 * lugar do iframe. Página feita em JavaScript aparece em branco no iframe sem
 * scripts, e a que usa altura de tela (vh) estica quando o iframe tem a altura
 * da página inteira; a foto, tirada numa tela de celular/computador de
 * verdade, fica igual ao que o visitante viu.
 */
const SNAPSHOTS: Record<string, Record<HeatDevice, { src: string; w: number; h: number }>> = {
  'lt.allantracker.com/': {
    mobile: { src: '/heatmap/lt-allantracker-mobile.jpg', w: 390, h: 13518 },
    desktop: { src: '/heatmap/lt-allantracker-desktop.jpg', w: 1366, h: 9809 },
  },
};

function snapshotFor(url: string, device: HeatDevice) {
  try {
    const u = new URL(url);
    return SNAPSHOTS[`${u.hostname.replace(/^www./, '')}${u.pathname}`]?.[device] ?? null;
  } catch {
    return null;
  }
}
const BANDS = 20;
const X_CELLS = 50;
const Y_CELLS = 400;

/**
 * Escala de calor: amarelo-claro (pouco) → laranja → vermelho → vinho (muito).
 * Uma sequência só, do claro ao escuro, que se lê como "frio → quente" e
 * continua distinguível para quem não enxerga vermelho/verde.
 */
const RAMP: [number, number, number, number][] = [
  [0, 255, 237, 160],
  [0.3, 254, 178, 76],
  [0.6, 240, 59, 32],
  [1, 128, 0, 38],
];
function rampRgb(t: number): [number, number, number] {
  const v = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) {
    const [p1, r1, g1, b1] = RAMP[i];
    const [p0, r0, g0, b0] = RAMP[i - 1];
    if (v <= p1) {
      const k = (v - p0) / (p1 - p0);
      return [Math.round(r0 + (r1 - r0) * k), Math.round(g0 + (g1 - g0) * k), Math.round(b0 + (b1 - b0) * k)];
    }
  }
  return [128, 0, 38];
}
function heatColor(t: number, alpha: number) {
  const [r, g, b] = rampRgb(t);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}
/** Cor de cada nível de intensidade (0–255), para pintar o canvas pixel a pixel. */
const LUT = Array.from({ length: 256 }, (_, i) => rampRgb(i / 255));

function seconds(v: number) {
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`;
}

/** Largura disponível do contêiner, acompanhando a janela. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** Raio das manchas de clique: largas, para os cliques próximos se fundirem num calor só. */
function clickRadius(width: number) {
  return Math.max(18, Math.min(56, width * 0.06));
}

/**
 * Cliques: cada quadro de cliques vira uma mancha; as manchas somam
 * intensidade num canvas cinza e depois cada pixel recebe a cor pela
 * intensidade (o jeito clássico de desenhar mapa de calor).
 */
function ClickLayer({ clicks, width, height }: { clicks: HeatmapData['clicks']; width: number; height: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const max = useMemo(() => clicks.reduce((m, c) => Math.max(m, c[2]), 1), [clicks]);
  const radius = clickRadius(width);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    // Um canvas muito alto estoura o limite do navegador; acima disso, perde nitidez.
    const scale = Math.min(dpr, 16_000 / height);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const [xb, yb, n] of clicks) {
      const cx = ((xb + 0.5) / X_CELLS) * width;
      const cy = ((yb + 0.5) / Y_CELLS) * height;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      g.addColorStop(0, `rgba(0,0,0,${0.2 + 0.8 * Math.sqrt(n / max)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const level = px[i + 3];
      if (level === 0) continue;
      const [r, g, b] = LUT[level];
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = Math.round(Math.min(0.9, 0.3 + (level / 255) * 0.9) * 255);
    }
    ctx.putImageData(img, 0, 0);
  }, [clicks, width, height, max, radius]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0"
      style={{ width, height, filter: 'drop-shadow(0 0 1px rgb(255 255 255 / 0.9))' }}
      aria-label="Mapa de cliques"
    />
  );
}

/**
 * Atenção: a página pintada pelo tempo médio em que cada faixa de 5% ficou na
 * tela; linhas marcam onde 75%, 50% e 25% das pessoas ainda estavam. Com os
 * cliques por cima (soft), o fundo fica mais leve para as manchas aparecerem.
 */
function AttentionLayer({
  data,
  width,
  height,
  soft,
  hoverBand,
}: {
  data: HeatmapData;
  width: number;
  height: number;
  soft: boolean;
  hoverBand: number | null;
}) {
  const max = Math.max(0.1, ...data.attention);
  const bandH = height / BANDS;
  const marks = [75, 50, 25]
    .map((p) => ({ p, i: data.reach.findIndex((r) => r < p) }))
    .filter((m) => m.i > 0);

  // Um degradê contínuo, com a cor de cada faixa no meio dela; abaixo de onde
  // ninguém chegou, fica sem cor.
  const stops = Array.from({ length: BANDS }, (_, i) => {
    const v = data.attention[i] ?? 0;
    const t = v / max;
    // Vai só até o vermelho: o vinho transparente vira roxo sobre a página.
    const color = v > 0 ? heatColor(t * 0.72, soft ? 0.15 + 0.35 * t : 0.25 + 0.45 * t) : 'rgb(0 0 0 / 0)';
    return `${color} ${((i + 0.5) / BANDS) * 100}%`;
  });

  return (
    <div className="pointer-events-none absolute inset-0" style={{ width, height }}>
      <div
        className="absolute inset-0"
        style={{ background: `linear-gradient(to bottom, ${stops.join(', ')})` }}
      />
      {hoverBand !== null && (
        <div
          className="absolute inset-x-0 outline outline-2 -outline-offset-2 outline-foreground/60"
          style={{ top: hoverBand * bandH, height: bandH }}
        />
      )}
      {marks.map(({ p, i }) => (
        <div key={p} className="absolute inset-x-0" style={{ top: i * bandH }}>
          <div className="border-t-2 border-dashed border-foreground/70" />
          <span className="absolute right-2 top-1 rounded bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-sm">
            {p}% chegaram até aqui
          </span>
        </div>
      ))}
    </div>
  );
}

export function HeatmapLegend({ mode }: { mode: HeatMode }) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span>{mode === 'clicks' ? 'Menos cliques' : mode === 'attention' ? 'Menos tempo' : 'Menos tempo e cliques'}</span>
      <span
        className="h-2 w-24 rounded-full"
        style={{ background: `linear-gradient(to right, ${[0, 0.3, 0.6, 1].map((t) => heatColor(t, 1)).join(', ')})` }}
        aria-hidden
      />
      <span>{mode === 'clicks' ? 'Mais cliques' : mode === 'attention' ? 'Mais tempo' : 'Mais tempo e cliques'}</span>
    </div>
  );
}

/**
 * A página do cliente (a foto dela, quando existe; senão um iframe sem
 * scripts: o tracker não roda e a visita não conta), na largura do aparelho e
 * reduzida para caber, com o calor e os cliques por cima. Sites que proíbem ser abertos dentro de
 * outro aparecem em branco; aí o mapa fica sobre um fundo neutro.
 */
export function HeatmapView({
  url,
  device,
  data,
  mode,
  showPage,
}: {
  url: string;
  device: HeatDevice;
  data: HeatmapData;
  mode: HeatMode;
  showPage: boolean;
}) {
  const { ref, width: available } = useWidth();
  const snapshot = snapshotFor(url, device);
  const frameW = snapshot?.w ?? FRAME_WIDTH[device];
  const width = Math.min(available, frameW);
  const scale = width / frameW;
  // Os cliques e as faixas são frações da altura; sobre a foto, valem pela altura dela.
  const docH = snapshot?.h ?? Math.max(600, data.docHeight || 0);
  const height = Math.round(docH * scale);
  const showHeat = mode !== 'clicks';
  const showClicks = mode !== 'attention';
  const bandH = height / BANDS;

  // Um só ponto de leitura do mouse: a faixa (calor) e os cliques em volta.
  const [hover, setHover] = useState<{ x: number; y: number; band: number; clicks: number } | null>(null);
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const band = Math.max(0, Math.min(BANDS - 1, Math.floor(y / bandH)));
    let n = 0;
    if (showClicks) {
      const radius = clickRadius(width);
      for (const [xb, yb, count] of data.clicks) {
        const cx = ((xb + 0.5) / X_CELLS) * width;
        const cy = ((yb + 0.5) / Y_CELLS) * height;
        if (Math.hypot(cx - x, cy - y) <= radius) n += count;
      }
    }
    setHover(showHeat || n > 0 ? { x, y, band, clicks: n } : null);
  };

  return (
    <div ref={ref} className="w-full">
      {width > 0 && (
        <div className="max-h-[75vh] overflow-y-auto rounded-lg border border-foreground/10 bg-muted/30">
          <div
            className="relative mx-auto overflow-hidden bg-background"
            style={{ width, height }}
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
          >
            {showPage && snapshot ? (
              <img
                src={snapshot.src}
                alt="Página analisada"
                loading="lazy"
                decoding="async"
                draggable={false}
                className="pointer-events-none absolute left-0 top-0 select-none"
                style={{ width, height }}
              />
            ) : showPage ? (
              <iframe
                key={`${url}-${device}`}
                src={url}
                title="Página analisada"
                sandbox=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute left-0 top-0 border-0"
                style={{ width: frameW, height: docH, transform: `scale(${scale})`, transformOrigin: '0 0' }}
              />
            ) : (
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(to bottom, transparent 0, transparent 99px, hsl(var(--foreground) / 0.06) 99px, hsl(var(--foreground) / 0.06) 100px)',
                }}
              />
            )}
            {showHeat && (
              <AttentionLayer data={data} width={width} height={height} soft={showClicks} hoverBand={hover?.band ?? null} />
            )}
            {showClicks && <ClickLayer clicks={data.clicks} width={width} height={height} />}
            {hover && (
              <div
                className="pointer-events-none absolute z-10 rounded-md border border-foreground/10 bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
                style={{ left: Math.max(4, Math.min(hover.x + 12, width - 190)), top: hover.y + 14 }}
              >
                {showClicks && hover.clicks > 0 && (
                  <p className="font-medium">
                    {hover.clicks.toLocaleString('pt-BR')} {hover.clicks === 1 ? 'clique' : 'cliques'} aqui
                  </p>
                )}
                {showHeat && (
                  <>
                    <p className={showClicks && hover.clicks > 0 ? '' : 'font-medium'}>
                      {hover.band * 5}% a {(hover.band + 1) * 5}% da página
                    </p>
                    <p>{seconds(data.attention[hover.band] ?? 0)} na tela, em média</p>
                    <p>{(data.reach[hover.band] ?? 0).toLocaleString('pt-BR')}% das pessoas chegaram</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
