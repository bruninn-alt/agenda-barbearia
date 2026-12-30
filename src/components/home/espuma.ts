/** Uma bolha de espuma desenhada uma vez e carimbada em todo lugar. A borda fria separa o branco do papel claro. */
let carimbo: HTMLCanvasElement | null = null;
export function espuma() {
  if (carimbo) return carimbo; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const bola = (x: number, y: number, r: number) => { const f = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); f.addColorStop(0, '#fff'); f.addColorStop(0.58, '#FBFAF7'); f.addColorStop(0.88, '#CDD4DA'); f.addColorStop(0.97, '#A6B1BB'); f.addColorStop(1, 'rgb(166 177 187 / 0)'); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  bola(64, 64, 58); bola(42, 46, 26); bola(84, 52, 22); bola(58, 86, 24); bola(88, 84, 15); return (carimbo = c);
}