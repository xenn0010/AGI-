export type OrbState = 'idle' | 'listening' | 'processing' | 'analyzing' | 'success';

type OrbController = {
  setState(state: OrbState): void;
};

const stateColors: Record<OrbState, [string, string, string]> = {
  idle: ['#0f0f0f', '#1a1a1a', '#2a2a2a'],
  listening: ['#0f0f0f', '#0a3b5e', '#0f6af2'],
  processing: ['#0f0f0f', '#12345d', '#3353f5'],
  analyzing: ['#0f0f0f', '#402a63', '#ff6b9c'],
  success: ['#0f0f0f', '#0a3f2e', '#2affb5']
};

export function createOrb(container: HTMLElement): OrbController {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  container.innerHTML = '';
  container.appendChild(canvas);

  let width = 0;
  let height = 0;
  const dpr = window.devicePixelRatio || 1;
  let state: OrbState = 'idle';
  let time = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    width = Math.floor(rect.width * dpr);
    height = Math.floor(rect.height * dpr);
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize);

  function hexToRgba(hex: string, alpha: number) {
    const value = hex.replace('#', '');
    const bigint = parseInt(value, 16);
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function draw() {
    time += 0.008;
    ctx.clearRect(0, 0, width, height);

    const colors = stateColors[state];
    const radius = Math.min(width, height) * 0.34;
    const centerX = width / 2;
    const centerY = height / 2;

    const bgGradient = ctx.createRadialGradient(
      centerX,
      centerY,
      radius * 0.3,
      centerX,
      centerY,
      radius * 1.8
    );
    bgGradient.addColorStop(0, hexToRgba(colors[1], 0.95));
    bgGradient.addColorStop(0.65, hexToRgba(colors[2], 0.6));
    bgGradient.addColorStop(1, hexToRgba(colors[0], 0.05));
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, width, height);

    const pulse = Math.sin(time) * 0.08 + 1;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * pulse, 0, Math.PI * 2);
    const orbGradient = ctx.createRadialGradient(
      centerX,
      centerY,
      radius * 0.2,
      centerX,
      centerY,
      radius * pulse
    );
    orbGradient.addColorStop(0, hexToRgba(colors[2], 0.9));
    orbGradient.addColorStop(1, hexToRgba(colors[1], 0.25));
    ctx.fillStyle = orbGradient;
    ctx.fill();

    ctx.beginPath();
    ctx.strokeStyle = hexToRgba('#ffffff', 0.12 + pulse * 0.05);
    ctx.lineWidth = radius * 0.1;
    ctx.arc(centerX, centerY, radius * pulse, 0, Math.PI * 2);
    ctx.stroke();

    requestAnimationFrame(draw);
  }

  requestAnimationFrame(draw);

  return {
    setState(nextState: OrbState) {
      state = nextState;
    }
  };
}
