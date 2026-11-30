import { seeded, TAU, type Random } from './sceneMath';

type Subject = 'cabin' | 'lake' | 'village' | 'tree' | 'woods' | 'snowman' | 'aurora' | 'lamp' | 'home';
type PrintScene = {
  title: string;
  description: string;
  subject: Subject;
  sky: [string, string, string];
  ridges: [string, string, string];
  drifts: [string, string, string];
  glow: string;
  timber: string;
};

export const photos: readonly PrintScene[] = [
  {
    title: 'Sweet Memory', description: '月光下的雪林小屋，暖黄色窗灯照亮雪地。',
    subject: 'cabin', sky: ['#101e32', '#315455', '#d6ac78'],
    ridges: ['#668789', '#456a6b', '#25494b'], drifts: ['#49676a', '#79979a', '#203e46'],
    glow: '#ffe4ad', timber: '#102c30',
  },
  {
    title: 'Blue Hour', description: '微蓝的雪山环绕着冰湖，新月映在冰面上。',
    subject: 'lake', sky: ['#101b3d', '#465e8e', '#b5c3d5'],
    ridges: ['#889db6', '#586f95', '#374b6f'], drifts: ['#445d85', '#9db8d5', '#273e67'],
    glow: '#d8efff', timber: '#1a2e47',
  },
  {
    title: 'First Snow', description: '暮色中飘起初雪，山脚村庄的屋顶与路边松树覆上一层白。',
    subject: 'village', sky: ['#2a2444', '#785b78', '#edbd93'],
    ridges: ['#a48da7', '#84758f', '#5d526e'], drifts: ['#6e6179', '#bb9faa', '#4b415b'],
    glow: '#ffdbb6', timber: '#302d45',
  },
  {
    title: 'A Quiet Wish', description: '雪地中央的圣诞树挂着红色与金色灯饰。',
    subject: 'tree', sky: ['#211a2d', '#654053', '#c87b71'],
    ridges: ['#8b6377', '#684b62', '#42384e'], drifts: ['#765868', '#c18884', '#3c364f'],
    glow: '#ffcb91', timber: '#273145',
  },
  {
    title: 'Midnight Pines', description: '深绿色的高松围绕一盏雪地灯笼。',
    subject: 'woods', sky: ['#102424', '#38524a', '#b99969'],
    ridges: ['#647e6d', '#46655e', '#2c4d47'], drifts: ['#586b61', '#a4a48a', '#223d3b'],
    glow: '#ffd698', timber: '#122f2a',
  },
  {
    title: 'After the Flurry', description: '风雪过后，戴红围巾的雪人在松树之间站着。',
    subject: 'snowman', sky: ['#20354e', '#638fa6', '#cbdad9'],
    ridges: ['#92b2be', '#6f95a7', '#446e83'], drifts: ['#7598a7', '#c7dfe0', '#4d768f'],
    glow: '#e4f8f0', timber: '#284e62',
  },
  {
    title: 'Northern Lights', description: '青绿色极光在紫蓝夜空与雪山山脊之间流动。',
    subject: 'aurora', sky: ['#151b3c', '#33486f', '#8ea9b2'],
    ridges: ['#7188aa', '#4d6891', '#384a76'], drifts: ['#4f668c', '#91b4c4', '#27385f'],
    glow: '#a7f9d9', timber: '#1b2b4c',
  },
  {
    title: 'A Light Left On', description: '积雪小路旁，一盏路灯在玫瑰色的晚霞中亮着。',
    subject: 'lamp', sky: ['#2d2133', '#774758', '#de946d'],
    ridges: ['#a17786', '#80546d', '#583c57'], drifts: ['#7b576a', '#c08c87', '#412e49'],
    glow: '#ffd1a0', timber: '#34263c',
  },
  {
    title: 'Home for Christmas', description: '星光下的山间木屋门口点着灯，门前松树上挂有星星。',
    subject: 'home', sky: ['#172338', '#4a5968', '#e5a371'],
    ridges: ['#8d8793', '#656d83', '#3c5065'], drifts: ['#5c6d7d', '#c4a58e', '#303f59'],
    glow: '#ffe2a7', timber: '#26384f',
  },
];

type Point = readonly [number, number];
type Ink = string | CanvasGradient;
type Brush = CanvasRenderingContext2D;

function polygon(ctx: Brush, points: readonly Point[], ink: Ink) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fill();
}

function disk(ctx: Brush, x: number, y: number, r: number, ink: Ink) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function gradient(ctx: Brush, x: number, y: number, x1: number, y1: number, stops: readonly string[]) {
  const color = ctx.createLinearGradient(x, y, x1, y1);
  stops.forEach((value, index) => color.addColorStop(index / (stops.length - 1), value));
  return color;
}

function halo(ctx: Brush, x: number, y: number, radius: number, color: string, intensity = 0.5) {
  const spread = ctx.createRadialGradient(x, y, 0, x, y, radius);
  spread.addColorStop(0, color);
  spread.addColorStop(1, color + '00');
  ctx.globalAlpha = intensity;
  disk(ctx, x, y, radius, spread);
  ctx.globalAlpha = 1;
}

function spark(ctx: Brush, x: number, y: number, r: number, ink: string, points = 4) {
  const coords: Point[] = [];
  for (let i = 0; i < points * 2; i++) {
    const angle = i * Math.PI / points - Math.PI / 2;
    const radius = i % 2 === 0 ? r : r * 0.23;
    coords.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]);
  }
  polygon(ctx, coords, ink);
}

function mountain(ctx: Brush, random: Random, base: number, scale: number, color: string, snow: string) {
  const ridge: Point[] = [];
  for (let i = 0; i <= 35; i++) {
    const x = -30 + i * 31;
    const peaks = Math.pow(Math.abs(Math.sin(i * 0.27 + base)), 0.61);
    const y = base - scale * (0.23 + peaks * 0.69 + random() * 0.21);
    ridge.push([x, y]);
  }
  polygon(ctx, [...ridge, [1100, 755], [-30, 755]], gradient(ctx, 0, base - scale, 0, base + 82, [snow, color]));
  for (let i = 2; i < ridge.length - 1; i += 2) {
    const [x, y] = ridge[i];
    const [left, ly] = ridge[i - 1];
    const [right, ry] = ridge[i + 1];
    polygon(ctx, [[left, ly], [x, y], [x + 12, y + 29], [right + 34, Math.max(y, ry) + 68], [x - 12, y + 28]], color + '80');
    if (y < ly && y < ry) {
      polygon(ctx, [[left, ly + 2], [x, y], [right, ry], [right - 7, ry + 12], [x + 1, y + 14]], snow + '90');
    }
  }
}

function pine(ctx: Brush, random: Random, x: number, y: number, height: number, color: string, snow?: string, slim = 1) {
  const crown = y - height;
  const w = (0.18 + 0.04 * random()) * height * slim;
  const lean = (random() - 0.5) * w * 0.21;
  ctx.fillStyle = color;
  ctx.fillRect(x - w * 0.054, y - height * 0.34, w * 0.11, height * 0.34);
  for (let i = 0; i < 8; i++) {
    const t = (i + 1) / 8;
    const spread = w * t * (0.91 + random() * 0.16);
    const top = crown + height * Math.max(0, t - 0.23);
    const ledge = crown + height * t * 0.91;
    const tip = x + lean * (1 - t);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tip, top);
    ctx.quadraticCurveTo(x + spread * 0.42, ledge - height * 0.085, x + spread, ledge - height * 0.022);
    ctx.lineTo(x + spread * 0.72, ledge - height * 0.012);
    ctx.lineTo(x + spread * 0.80, ledge + height * 0.023);
    ctx.quadraticCurveTo(x, ledge + height * 0.061, x - spread * 0.83, ledge + height * 0.019);
    ctx.lineTo(x - spread * 0.69, ledge - height * 0.015);
    ctx.lineTo(x - spread, ledge);
    ctx.quadraticCurveTo(x - spread * 0.28, ledge - height * 0.085, tip, top);
    ctx.fill();
    if (snow) {
      polygon(ctx, [
        [tip, top], [x + spread * 0.36, ledge - height * 0.10],
        [x + spread * 0.80, ledge - height * 0.033], [x + spread * 0.29, ledge - height * 0.063],
        [x + spread * 0.17, ledge - height * 0.086], [x - spread * 0.64, ledge - height * 0.018],
        [x - spread * 0.36, ledge - height * 0.064],
      ], snow);
    }
  }
}

function snowBank(ctx: Brush, p: PrintScene, horizon: number, lake: boolean) {
  const land = gradient(ctx, 0, horizon, 0, 1000, [p.drifts[1], p.drifts[0], p.drifts[2]]);
  ctx.fillStyle = land;
  ctx.beginPath();
  ctx.moveTo(-20, horizon + 8);
  ctx.bezierCurveTo(210, horizon - 90, 388, horizon - 30, 543, horizon + 3);
  ctx.quadraticCurveTo(802, horizon - 54, 1020, horizon + 21);
  ctx.lineTo(1020, 1020);
  ctx.lineTo(-20, 1020);
  ctx.fill();

  if (lake) {
    ctx.fillStyle = gradient(ctx, 0, 639, 0, 1000, [p.drifts[1], p.ridges[1], p.sky[0]]);
    ctx.beginPath();
    ctx.moveTo(396, 634);
    ctx.bezierCurveTo(743, 622, 756, 671, 721, 732);
    ctx.bezierCurveTo(690, 798, 901, 864, 1000, 894);
    ctx.lineTo(1000, 1000);
    ctx.lineTo(130, 1000);
    ctx.bezierCurveTo(57, 897, 193, 817, 286, 754);
    ctx.bezierCurveTo(421, 665, 341, 658, 396, 634);
    ctx.fill();
  } else {
    ctx.fillStyle = gradient(ctx, 0, 679, 0, 1000, [p.glow + '3b', p.drifts[1] + '82', p.drifts[0] + '16']);
    ctx.beginPath();
    ctx.moveTo(569, 674);
    ctx.bezierCurveTo(405, 770, 716, 771, 351, 1000);
    ctx.lineTo(664, 1000);
    ctx.bezierCurveTo(813, 771, 472, 759, 612, 674);
    ctx.fill();
  }
}

function windowLight(ctx: Brush, x: number, y: number, w: number, h: number) {
  halo(ctx, x + w / 2, y + h / 2, w * 1.54, '#ffbc64', 0.32);
  ctx.fillStyle = '#2c2529';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = gradient(ctx, x, y, x, y + h, ['#fff0b6', '#f4aa58', '#b76742']);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#543126';
  ctx.fillRect(x + w * 0.47, y, w * 0.075, h);
  ctx.fillRect(x, y + h * 0.48, w, h * 0.077);
}

function cabin(ctx: Brush, random: Random, p: PrintScene, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.scale(1, 0.36);
  halo(ctx, -25, 26, 210, '#f9ac68', 0.42);
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  polygon(ctx, [[-124, -100], [103, -100], [103, -2], [-124, 0]], gradient(ctx, -110, -98, 106, -11, ['#5e4843', '#392d32']));
  polygon(ctx, [[103, -100], [168, -123], [168, -30], [103, -2]], '#2e2b34');
  for (let i = 0; i < 9; i++) {
    const row = i * 9 - 92;
    polygon(ctx, [[-121, row], [103, row - 3], [165, row - 24], [165, row - 21], [102, row], [-121, row + 2]], '#181e294d');
  }
  polygon(ctx, [[71, -166], [91, -174], [91, -111], [71, -109]], '#524647');
  polygon(ctx, [[-147, -95], [-46, -190], [43, -183], [185, -120], [109, -92]], '#2b3038');
  polygon(ctx, [[-154, -102], [-48, -196], [40, -184], [188, -124], [110, -101]], gradient(ctx, 0, -195, 0, -98, [p.drifts[1], p.ridges[1]]));
  polygon(ctx, [[-155, -102], [-48, -196], [-31, -187], [116, -102], [97, -93], [-48, -175], [-139, -93]], '#e6e6db');
  polygon(ctx, [[-131, -101], [-44, -176], [92, -99]], '#5c4c46');
  windowLight(ctx, -51, -149, 24, 26);
  windowLight(ctx, -100, -77, 35, 39);
  windowLight(ctx, 35, -80, 37, 42);
  windowLight(ctx, 129, -84, 20, 35);
  ctx.fillStyle = '#2b272b';
  ctx.fillRect(-43, -73, 34, 73);
  windowLight(ctx, -36, -66, 19, 27);
  disk(ctx, -18, -29, 2.7, '#e7a860');
  for (let i = 0; i < 12; i++) {
    const bulbX = -124 + i * 20;
    const bulbY = -91 - Math.sin(i * 0.54) * 5;
    disk(ctx, bulbX, bulbY, 1.5 + random() * 0.5, i % 3 === 1 ? '#ed7c65' : '#ffe5a6');
  }
  ctx.restore();
}

function decoratedFir(ctx: Brush, random: Random, p: PrintScene, x: number, y: number, h: number) {
  pine(ctx, random, x, y, h, '#18433d', p.drifts[1] + 'a0', 1.3);
  halo(ctx, x, y - h * 1.01, h * 0.21, p.glow, 0.41);
  spark(ctx, x, y - h * 1.013, h * 0.062, '#fff0c2', 5);
  const lights = ['#ffe8ad', '#ffbe73', '#e56d62', '#f3e8ce'];
  for (let i = 0; i < 65; i++) {
    const step = 0.15 + random() * 0.73;
    const posX = x + step * (random() - 0.5) * h * 0.47;
    const posY = y - h * (1 - step);
    const color = lights[i % lights.length];
    halo(ctx, posX, posY, 5.7 + random() * 8, color, 0.43);
    disk(ctx, posX, posY, 1.3 + random() * 2.8, color);
  }
}

function lantern(ctx: Brush, x: number, y: number, h: number, color: string) {
  const lightY = y - h;
  ctx.fillStyle = '#21242d';
  ctx.fillRect(x - 3, lightY, 6, h);
  halo(ctx, x, lightY - 7, h * 0.91, color, 0.44);
  polygon(ctx, [[x - 13, lightY - 18], [x + 13, lightY - 18], [x + 7, lightY + 10], [x - 7, lightY + 10]], '#ffce83');
  polygon(ctx, [[x - 18, lightY - 17], [x, lightY - 33], [x + 18, lightY - 17]], '#23242c');
  ctx.fillStyle = '#3e2d31';
  ctx.fillRect(x - 1.5, lightY - 18, 3, 27);
  ctx.fillRect(x - 9, lightY + 9, 18, 4);
  spark(ctx, x, lightY - 6, h * 0.093, '#fff6cb');
}

function snowman(ctx: Brush, x: number, y: number) {
  for (const [cy, radius] of [[y - 58, 73], [y - 151, 60], [y - 227, 48]]) {
    const volume = ctx.createRadialGradient(x - radius * 0.24, cy - radius * 0.28, 4, x, cy, radius * 1.07);
    volume.addColorStop(0, '#fffcdf');
    volume.addColorStop(0.6, '#d9e6e5');
    volume.addColorStop(1, '#6a8c9f');
    disk(ctx, x, cy, radius, volume);
  }
  polygon(ctx, [[x - 43, y - 265], [x - 38, y - 312], [x + 22, y - 319], [x + 36, y - 274], [x + 59, y - 279], [x + 61, y - 267], [x - 52, y - 252]], '#26374b');
  polygon(ctx, [[x - 46, y - 193], [x + 44, y - 203], [x + 47, y - 177], [x + 28, y - 172], [x + 31, y - 103], [x + 7, y - 101], [x + 7, y - 172], [x - 43, y - 171]], '#ac3d4c');
  disk(ctx, x - 17, y - 234, 4.4, '#283a48');
  disk(ctx, x + 12, y - 237, 4.3, '#283a48');
  polygon(ctx, [[x + 2, y - 225], [x + 45, y - 227], [x + 4, y - 211]], '#d9804c');
  for (const offset of [142, 108, 69]) disk(ctx, x - 3, y - offset, 4.8, '#496074');
  ctx.strokeStyle = '#654c49';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - 52, y - 137);
  ctx.lineTo(x - 110, y - 180);
  ctx.lineTo(x - 132, y - 177);
  ctx.moveTo(x - 110, y - 180);
  ctx.lineTo(x - 116, y - 200);
  ctx.moveTo(x + 49, y - 133);
  ctx.lineTo(x + 107, y - 188);
  ctx.lineTo(x + 123, y - 191);
  ctx.stroke();
}

function aurora(ctx: Brush) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 15; i++) {
    const glow = gradient(ctx, 0, 240 + i * 5, 950, 480, ['#49948f00', '#66ddb261', '#72efbe37', '#93aee800']);
    ctx.strokeStyle = glow;
    ctx.lineWidth = 2.0 + i * 1.1;
    ctx.beginPath();
    ctx.moveTo(-30, 508 - i * 2);
    ctx.bezierCurveTo(232, 473 - i * 9, 192, 182 - i * 6, 525, 257 + i * 5);
    ctx.bezierCurveTo(741, 313 + i * 10, 831, 200 - i * 4, 1030, 102 - i * 6);
    ctx.stroke();
  }
  ctx.restore();
}

let grain: HTMLCanvasElement | undefined;

function finish(ctx: Brush, number: string) {
  const vignette = ctx.createRadialGradient(520, 490, 270, 520, 490, 751);
  vignette.addColorStop(0, '#07141c00');
  vignette.addColorStop(1, '#040c17a8');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, 1000, 1000);

  if (!grain) {
    const random = seeded(2425);
    grain = document.createElement('canvas');
    grain.width = grain.height = 151;
    const texture = grain.getContext('2d')!;
    const pixels = texture.createImageData(151, 151);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const brightness = 45 + random() * 180;
      pixels.data.set([brightness, brightness, brightness, 255], i);
    }
    texture.putImageData(pixels, 0, 0);
  }
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.23;
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')!;
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.75;
  ctx.font = '500 17px "DM Sans", sans-serif';
  ctx.letterSpacing = '3px';
  ctx.fillStyle = '#f7e5bb';
  ctx.fillText('N° ' + number, 45, 64);
  ctx.globalAlpha = 1;
}

export const printNumber = (index: number) => String(index + 1).padStart(2, '0');

export function drawWinterArt(canvas: HTMLCanvasElement, index: number, resolution: number) {
  const p = photos[index];
  const random = seeded(49817 + index * 1571);
  canvas.width = canvas.height = resolution;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.scale(resolution / 1000, resolution / 1000);
  ctx.fillStyle = gradient(ctx, 0, 0, 0, 675, p.sky);
  ctx.fillRect(0, 0, 1000, 1000);

  const moonX = [662, 684, 240, 765, 398, 705, 624, 301, 728][index];
  const moonY = [260, 228, 287, 214, 257, 225, 205, 286, 236][index];
  halo(ctx, moonX, moonY + 69, 445, p.glow, 0.17);
  for (let i = 0; i < 122; i++) {
    const x = random() * 1000;
    const y = random() * 505;
    const size = 0.6 + Math.pow(random(), 3) * 2.15;
    ctx.globalAlpha = 0.14 + random() * 0.56;
    disk(ctx, x, y, size, p.glow);
  }
  ctx.globalAlpha = 1;
  if (p.subject === 'aurora') {
    aurora(ctx);
  } else {
    const radius = p.subject === 'lake' ? 54 : 60 + (index % 3) * 12;
    halo(ctx, moonX, moonY, radius * 2.5, p.glow, 0.39);
    const moon = gradient(ctx, moonX, moonY - radius, moonX, moonY + radius, ['#fffde2', p.glow]);
    disk(ctx, moonX, moonY, radius, moon);
    if (p.subject === 'lake') disk(ctx, moonX + 20, moonY - 16, radius * 0.91, '#455c7e');
    spark(ctx, moonX - 149, moonY - 48, 11, p.glow);
  }

  mountain(ctx, random, 608, 236 + index % 3 * 27, p.ridges[0], p.sky[2]);
  mountain(ctx, random, 654, 153 + index % 4 * 15, p.ridges[1], p.ridges[0]);
  mountain(ctx, random, 692, 108, p.ridges[2], p.ridges[1]);

  const lake = p.subject === 'lake' || p.subject === 'aurora';
  snowBank(ctx, p, 708, lake);
  for (let i = 0; i < 98; i++) {
    const x = random() * 1080 - 40;
    const y = 649 + (random() - 0.5) * 84 + 48 * Math.abs(x / 500 - 1);
    if (lake && x > 285 && x < 760) continue;
    ctx.globalAlpha = 0.29 + random() * 0.46;
    pine(ctx, random, x, y, 24 + Math.pow(random(), 1.4) * 117, p.ridges[2]);
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 230; i++) {
    const y = 701 + random() * 300;
    const x = random() * 1000;
    const w = 8 + random() * (y - 665) * 0.27;
    polygon(ctx, [[x - w, y], [x, y - 1.2 - random() * 2.8], [x + w, y], [x, y + 0.6]], p.drifts[i % 2] + '39');
  }

  switch (p.subject) {
    case 'cabin':
      pine(ctx, random, 304, 765, 252, p.timber, p.drifts[1] + '9f', 1.02);
      cabin(ctx, random, p, 592, 747, 0.94);
      pine(ctx, random, 792, 752, 171, p.ridges[2], p.drifts[1] + '79');
      break;
    case 'lake':
    case 'aurora':
      for (let i = 0; i < 59; i++) {
        const y = 695 + random() * 245;
        const x = 473 + (random() - 0.5) * (y - 590) * 0.67;
        const w = 12 + random() * 71;
        polygon(ctx, [[x - w, y], [x, y - 2.1], [x + w, y + 0.7], [x, y + 2.8]], p.glow + '48');
      }
      if (p.subject === 'aurora') lantern(ctx, 764, 785, 79, '#a7d4ac');
      break;
    case 'village':
      cabin(ctx, random, p, 271, 709, 0.58);
      cabin(ctx, random, p, 713, 704, 0.63);
      cabin(ctx, random, p, 559, 817, 0.70);
      decoratedFir(ctx, random, p, 333, 813, 214);
      break;
    case 'tree':
      decoratedFir(ctx, random, p, 521, 845, 436);
      break;
    case 'woods':
      for (let i = 0; i < 9; i++) {
        const x = i < 4 ? 36 + 89 * i : 610 + (i - 4) * 90;
        pine(ctx, random, x, 777 + random() * 101, 274 + random() * 244, p.timber, p.drifts[1] + '6a', 0.83);
      }
      lantern(ctx, 516, 868, 137, p.glow);
      break;
    case 'snowman':
      pine(ctx, random, 315, 840, 244, p.timber, p.drifts[1] + 'a0');
      snowman(ctx, 581, 827);
      break;
    case 'lamp':
      pine(ctx, random, 681, 784, 279, p.timber, p.drifts[1] + '7a');
      lantern(ctx, 438, 848, 275, p.glow);
      break;
    case 'home':
      cabin(ctx, random, p, 478, 811, 1.11);
      decoratedFir(ctx, random, p, 710, 821, 267);
      break;
  }

  for (let i = 0; i < 11; i++) {
    const fromLeft = i % 2 === 0;
    const x = (fromLeft ? 0 : 1000) + (fromLeft ? 1 : -1) * (random() * 135 - 37);
    const y = 826 + random() * 196;
    pine(ctx, random, x, y, 109 + Math.pow(random(), 1.6) * 517, p.timber, p.drifts[0] + 'ae');
  }
  for (let i = 0; i < 86; i++) {
    const x = random() * 1000;
    const y = 241 + random() * 759;
    const r = 0.62 + Math.pow(random(), 2.5) * 4.03;
    ctx.globalAlpha = 0.13 + random() * 0.60;
    disk(ctx, x, y, r, '#e2eee7');
  }
  ctx.globalAlpha = 1;
  finish(ctx, printNumber(index));
}
