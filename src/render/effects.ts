import { roundRectPath } from './canvasUtils';
import { FONT, INK, easeOutBack } from './ui/cartoonKit';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'confetti' | 'puff' | 'spark';
  rot: number;
  vRot: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export class EffectsManager {
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];

  clear(): void {
    this.particles = [];
    this.texts = [];
  }

  spawnConfettiBurst(x: number, y: number, count = 26): void {
    const palette = ['#FF7EA8', '#FFC843', '#58A6FF', '#52D17C', '#FF8A47', '#A77BFF'];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 70 + Math.random() * 170;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 5 + Math.random() * 5,
        color: palette[i % palette.length],
        alpha: 1,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.4,
        kind: 'confetti',
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  spawnSparkles(x: number, y: number, color = '#FFD54F', count = 12): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count;
      const speed = 40 + Math.random() * 90;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 4,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        kind: 'spark',
        rot: 0,
        vRot: 4,
      });
    }
  }

  spawnPuff(x: number, y: number): void {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: (Math.random() - 0.5) * 18,
      vy: -12 - Math.random() * 14,
      size: 4 + Math.random() * 4,
      color: 'rgba(255,255,255,0.85)',
      alpha: 0.8,
      life: 0,
      maxLife: 0.35,
      kind: 'puff',
      rot: 0,
      vRot: 0,
    });
  }

  spawnFloatingText(x: number, y: number, text: string, color = '#FF6B4A'): void {
    this.texts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0,
      maxLife: 1.05,
      scale: 1,
    });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') {
        p.vy += 260 * dt;
      }
      p.rot += p.vRot * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.96;
      t.scale = t.life < 0.22 ? 0.55 + 0.5 * easeOutBack(t.life / 0.22) : 1.05;
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.lineJoin = 'round';
      if (p.kind === 'confetti') {
        roundRectPath(ctx, -p.size / 2, -p.size * 0.35, p.size, p.size * 0.7, 2);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = INK;
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.35, -p.size * 0.35);
        ctx.lineTo(p.size, 0);
        ctx.lineTo(p.size * 0.35, p.size * 0.35);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.35, p.size * 0.35);
        ctx.lineTo(-p.size, 0);
        ctx.lineTo(-p.size * 0.35, -p.size * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.8, p.size * 0.2), 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const t of this.texts) {
      const alpha = t.life > t.maxLife * 0.65 ? 1 - (t.life - t.maxLife * 0.65) / (t.maxLife * 0.35) : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(t.x, t.y);
      ctx.scale(t.scale, t.scale);
      ctx.font = `900 18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7.5;
      ctx.strokeText(t.text, 0, 2);
      ctx.strokeText(t.text, 0, 0);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  }
}
