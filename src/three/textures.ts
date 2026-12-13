import * as THREE from 'three';

export function createPitchTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // High-definition mowed grass stripes (alternating vibrant turf)
  const stripeCount = 14;
  const stripeH = canvas.height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1b6735' : '#227a40';
    ctx.fillRect(0, i * stripeH, canvas.width, stripeH);
  }

  // Subtle vertical mow cross-band & organic turf grain
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let x = 0; x < canvas.width; x += 128) {
    ctx.fillRect(x, 0, 64, canvas.height);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 4800; i++) {
    ctx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }

  // Crisp white pitch lines
  const mx = 42;
  const my = 42;
  const pw = canvas.width - mx * 2;
  const ph = canvas.height - my * 2;

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = 5;

  // Outer boundary
  ctx.strokeRect(mx, my, pw, ph);

  // Corner arcs
  const cr = 22;
  ctx.beginPath();
  ctx.arc(mx, my, cr, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx + pw, my, cr, Math.PI * 0.5, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx + pw, my + ph, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx, my + ph, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(mx, canvas.height / 2);
  ctx.lineTo(mx + pw, canvas.height / 2);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height / 2, 7, 0, Math.PI * 2);
  ctx.fill();

  // Top & Bottom Penalty Areas + Penalty Spots + D-Arcs
  const boxW = pw * 0.52;
  const boxH = ph * 0.16;
  const goalBoxW = pw * 0.26;
  const goalBoxH = ph * 0.06;

  // Top
  ctx.strokeRect(canvas.width / 2 - boxW / 2, my, boxW, boxH);
  ctx.strokeRect(canvas.width / 2 - goalBoxW / 2, my, goalBoxW, goalBoxH);
  ctx.beginPath();
  ctx.arc(canvas.width / 2, my + boxH * 0.72, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(canvas.width / 2, my + boxH * 0.72, 62, 0.22 * Math.PI, 0.78 * Math.PI);
  ctx.stroke();

  // Bottom
  ctx.strokeRect(canvas.width / 2 - boxW / 2, my + ph - boxH, boxW, boxH);
  ctx.strokeRect(canvas.width / 2 - goalBoxW / 2, my + ph - goalBoxH, goalBoxW, goalBoxH);
  ctx.beginPath();
  ctx.arc(canvas.width / 2, my + ph - boxH * 0.72, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(canvas.width / 2, my + ph - boxH * 0.72, 62, 1.22 * Math.PI, 1.78 * Math.PI);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAniso;
  return texture;
}

export function createJerseyFrontTexture(
  primaryColor: string,
  secondaryColor: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, 256, 256);

  // Center subtle chest sash / vertical stripe
  ctx.fillStyle = secondaryColor;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(92, 0, 72, 256);
  ctx.globalAlpha = 1;

  // Shoulder trim lines
  ctx.fillStyle = secondaryColor;
  ctx.fillRect(0, 0, 256, 12);

  // Club crest shield on left chest
  ctx.fillStyle = secondaryColor;
  ctx.beginPath();
  ctx.moveTo(168, 46);
  ctx.lineTo(198, 46);
  ctx.lineTo(198, 72);
  ctx.lineTo(183, 86);
  ctx.lineTo(168, 72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Subtle horizontal sponsor band
  const isLight = isLightHex(primaryColor);
  ctx.fillStyle = isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.16)';
  ctx.fillRect(36, 114, 184, 34);
  ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
  ctx.font = 'bold 18px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PRO LEAGUE', 128, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createJerseyBackTexture(
  primaryColor: string,
  secondaryColor: string,
  jerseyNumber: number,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle vertical sash/stripe
  ctx.fillStyle = secondaryColor;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(92, 0, 72, 256);
  ctx.globalAlpha = 1;

  // Top shoulder piping
  ctx.fillStyle = secondaryColor;
  ctx.fillRect(0, 0, 256, 12);

  // Number on back with crisp outline
  const isLight = isLightHex(primaryColor);
  ctx.font = 'bold 124px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 7;
  ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.55)';
  ctx.strokeText(String(jerseyNumber), 128, 138);
  ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
  ctx.fillText(String(jerseyNumber), 128, 138);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createSoccerBallTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#0f172a';
  const spots = [
    [64, 64],
    [192, 64],
    [320, 64],
    [448, 64],
    [128, 175],
    [256, 175],
    [384, 175],
  ];
  spots.forEach(([x, y]) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = x + Math.cos(a) * 28;
      const py = y + Math.sin(a) * 28;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  });

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  for (let i = 0; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createAdBoardTexture(text: string, bg: string, fg: string, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createTvBroadcastTexture(
  headline: string,
  subline: string,
  accentColor: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 288);
  grad.addColorStop(0, '#091526');
  grad.addColorStop(1, '#11223b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 288);

  // Studio pitch graphic
  ctx.strokeStyle = 'rgba(16,185,129,0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 32, 432, 175);
  ctx.beginPath();
  ctx.arc(256, 120, 42, 0, Math.PI * 2);
  ctx.stroke();

  // Channel badge
  ctx.fillStyle = accentColor;
  ctx.fillRect(24, 22, 136, 30);
  ctx.fillStyle = '#080d14';
  ctx.font = 'bold 16px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('القناة الرياضية المباشرة', 92, 42);

  // News ticker bar at bottom
  ctx.fillStyle = '#04080f';
  ctx.fillRect(0, 214, 512, 74);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 214, 512, 4);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px Cairo, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(headline.slice(0, 42), 492, 245);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px Tajawal, sans-serif';
  ctx.fillText(subline.slice(0, 56), 492, 272);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAsphaltTexture(
  maxAniso: number,
  repeatX = 1,
  repeatY = 12
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4500; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const shade = 24 + ((i * 29) % 28);
    ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 14})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, 4, 256);
  ctx.fillRect(252, 0, 4, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGrassTexture(
  maxAniso: number,
  repeatX = 36,
  repeatY = 36
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b5a30';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 3800; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    const g = 75 + ((i * 19) % 45);
    ctx.fillStyle = `rgb(22, ${g}, 42)`;
    ctx.fillRect(x, y, 2, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createSidewalkTexture(
  maxAniso: number,
  repeatX = 4,
  repeatY = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createFacadeTexture(
  baseHex: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = 2;
  for (let y = 0; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 175;
}
