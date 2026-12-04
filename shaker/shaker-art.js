// Draws one shaker in its supplied coordinate space. The stage owns the canvas.
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function shellPath(ctx, width, height, shape) {
  const x = width / 2;
  const y = height / 2;
  ctx.beginPath();

  if (shape === 'oval' || shape === 'ellipse' || shape === 'apple') {
    ctx.ellipse(0, 0, x, y, 0, 0, 2 * Math.PI);
  } else if (shape === 'star' || shape === 'sunflower') {
    const points = shape === 'star' ? 10 : 24;
    const notch = shape === 'star' ? 0.53 : 0.77;
    for (let i = 0; i < points; i += 1) {
      const angle = -Math.PI / 2 + i * 2 * Math.PI / points;
      const radius = i % 2 === 0 ? 1 : notch;
      const method = i === 0 ? 'moveTo' : 'lineTo';
      ctx[method](Math.cos(angle) * x * radius, Math.sin(angle) * y * radius);
    }
  } else if (shape === 'banana') {
    ctx.moveTo(-x, -0.42 * y);
    ctx.bezierCurveTo(-0.25 * x, -0.04 * y, 0.44 * x, -0.18 * y, 0.8 * x, -y);
    ctx.bezierCurveTo(1.24 * x, -0.5 * y, 0.85 * x, 0.88 * y, 0.2 * x, y);
    ctx.bezierCurveTo(-0.6 * x, 1.17 * y, -1.07 * x, 0.53 * y, -x, -0.42 * y);
  } else if (shape === 'cat') {
    ctx.moveTo(-x, -y);
    ctx.lineTo(-0.35 * x, -0.60 * y);
    ctx.quadraticCurveTo(0, -0.77 * y, 0.35 * x, -0.60 * y);
    ctx.lineTo(x, -y);
    ctx.lineTo(0.9 * x, 0.32 * y);
    ctx.quadraticCurveTo(0.88 * x, y, 0, y);
    ctx.quadraticCurveTo(-0.88 * x, y, -0.9 * x, 0.32 * y);
  } else if (shape === 'rounded') {
    const radius = Math.min(width, height) * 0.2;
    ctx.moveTo(-x + radius, -y);
    ctx.arcTo(x, -y, x, y, radius);
    ctx.arcTo(x, y, -x, y, radius);
    ctx.arcTo(-x, y, -x, -y, radius);
    ctx.arcTo(-x, -y, x, -y, radius);
  } else {
    ctx.rect(-x, -y, width, height);
  }

  ctx.closePath();
}

const grainSeeds = Array.from({ length: 180 }, (_, index) => ({
  x: ((index * 31 + 19) % 47) / 46,
  y: ((index * 23 + 13) % 53) / 52,
  drift: ((index * 13 + 11) % 37) / 36,
  phase: index * 2.399963
}));

function capStroke(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
}

export function drawShaker(ctx, width, height, {
  x = 0, y = 0, energy = 0, phase = 0, color = '#252833', grains = 180,
  shape = 'rectangle', joints = 1, trails = 0, boxWidth: widthCM = 4.5,
  boxHeight: heightCM = 3, diameter = 4, gravity = 1, bounce = 1,
  swing = 1, reverse = false, rotation = 0
} = {}) {
  if (width <= 0 || height <= 0) return;

  const spin = clamp(x, -1, 1);
  const lift = clamp(y, -1, 1);
  const excitation = clamp(energy, 0, 1);
  const outline = String(shape).toLowerCase();
  const pivotX = width / 2;
  const pivotY = height - Math.min(14, height * 0.075);
  const length = Math.min(width * 0.62, height * 0.59);
  const geometryScale = Math.min(width * .32, height * .36) / 4.5;
  const boxWidth = clamp(widthCM * geometryScale, 3, Math.max(3,width * .72));
  const boxHeight = clamp(heightCM * geometryScale, 3, Math.max(3,height * .44));
  const jointCount = clamp(Math.round(joints), 0, 4);
  const sections = jointCount + 1;
  const angle = spin * (0.54 + 0.4 * spin * spin) * swing;
  const tilt = angle * (.73 + rotation*.77) + Math.sin(phase * 19) * excitation * (.075 + rotation*.23);
  const extension = lift * length * 0.22;
  const lineWidth = clamp(width / 125, 1, 1.65);

  let armX = pivotX;
  let armY = pivotY;
  const arm = [[armX, armY]];
  for (let i = 0; i < sections; i += 1) {
    const bend = jointCount ? i / jointCount - 0.5 : 0;
    const linkLength = (length + extension) / sections * (1 - bend * 0.26);
    const linkAngle = angle * (1 + bend * (reverse ? -.65 : .48));
    armX += Math.sin(linkAngle) * linkLength;
    armY -= Math.cos(linkAngle) * linkLength;
    arm.push([armX, armY]);
  }

  // Keep the bottom of the shell on the last joint as the arm tilts.
  const centerX = armX + Math.sin(tilt) * boxHeight / 2;
  const centerY = armY - Math.cos(tilt) * boxHeight / 2;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  if (trails && excitation > 0.18 && Math.abs(spin) > 0.08) {
    for (let i = clamp(Math.round(trails),1,8); i >= 1; i -= 1) {
      ctx.save();
      ctx.globalAlpha = 0.15 * excitation / i;
      ctx.lineWidth = 1;
      ctx.translate(centerX - spin * boxWidth * 0.28 * i, centerY + Math.abs(spin) * 2 * i);
      ctx.rotate(tilt - spin * 0.11 * i);
      shellPath(ctx, boxWidth, boxHeight, outline);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.lineWidth = lineWidth;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(...arm[0]);
  for (const point of arm.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  for (const [jointX, jointY] of arm.slice(0, -1)) {
    capStroke(ctx, jointX, jointY, clamp(width * 0.015, 2, 3.5));
  }

  ctx.globalAlpha = 1;
  ctx.translate(centerX, centerY);
  ctx.rotate(tilt);
  ctx.fillStyle = color;
  shellPath(ctx, boxWidth, boxHeight, outline);
  ctx.globalAlpha = 0.035;
  ctx.fill();
  ctx.globalAlpha = 0.84;
  ctx.stroke();

  ctx.clip();
  const count = clamp(Math.round(grains), 1, grainSeeds.length);
  const radius = clamp(diameter / 20 * geometryScale, .5, Math.max(.5,Math.min(boxWidth,boxHeight)*.27));
  ctx.globalAlpha = 0.88;
  for (const seed of grainSeeds.slice(0, count)) {
    const pulse = Math.sin(phase * (9.5 + seed.drift * 7) + seed.phase);
    const hop = Math.abs(pulse) * (0.12 + seed.drift * 0.73) * excitation * (.35+bounce*.65);
    const drift = (-spin * 0.14 + Math.cos(phase * 12 + seed.phase) * 0.14) * excitation;
    const px = clamp((seed.x - 0.5) * 0.9 + drift, -0.46, 0.46) * boxWidth;
    const pool = Math.sign(gravity) * (.20 + .24 * seed.y) * Math.min(Math.abs(gravity),1);
    const float = (seed.y-.5) * .82 * (1-Math.min(Math.abs(gravity),1));
    const py = clamp(pool + float - (gravity < 0 ? -1 : 1)*hop,-.46,.46)*boxHeight;
    ctx.beginPath();
    ctx.arc(px, py, radius * (0.76 + seed.drift * 0.45), 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}
