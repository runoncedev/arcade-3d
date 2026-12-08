// JELLY POP! — juego original del arcade: caen pares de gelatinas; 4 o más del mismo color
// que se tocan revientan, y lo que queda arriba cae y puede encadenar más reventones.
// Se dibuja en un <canvas> que main.js usa como textura de la pantalla del arcade.

const COLS = 6, FILAS = 13; // la fila 0 está oculta, arriba del tablero
// Cada color tiene además su forma, para que se distingan sin depender del color (daltonismo)
const COLORES = [
  { base: '#ff5a6e', luz: '#ffc8cf', sombra: '#b8243d', forma: 'circulo' },   // frutilla
  { base: '#5bd46c', luz: '#cbf6d1', sombra: '#26923a', forma: 'cuadrado' },  // lima
  { base: '#4fa3ff', luz: '#c7e2ff', sombra: '#2161bd', forma: 'triangulo' }, // arándano
  { base: '#ffd23f', luz: '#fff3bf', sombra: '#c4930a', forma: 'rombo' },     // limón
];
// dónde queda la segunda gelatina respecto de la del eje: arriba, derecha, abajo, izquierda
const GIROS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const BONUS_CADENA = [0, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256];
const fuente = px => `bold ${px}px "Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif`;

export class JellyPop {
  constructor(canvas) {
    this.g = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height;
    this.s = 54;                                   // tamaño de celda en px
    this.bx = Math.round((this.W - COLS * this.s) / 2);
    this.by = 70;                                  // borde de arriba de la fila 1 (la primera visible)
    this.estado = 'titulo';                        // titulo | jugando | fin
    this.tiempo = 0;
    this.record = 0;
    this.bajando = false;
    this.reiniciar();
  }

  reiniciar() {
    this.grilla = Array.from({ length: FILAS }, () => Array(COLS).fill(-1));
    this.caida = Array.from({ length: FILAS }, () => Array(COLS).fill(0)); // filas que le faltan caer (animación)
    this.puntos = 0;
    this.cadena = 0;
    this.maxCadena = 0;
    this.siguientes = [this.parAzar(), this.parAzar()];
    this.par = null;
    this.reventando = null;
    this.resolviendo = false;
    this.textos = [];
    this.intervalo = 0.7;
  }

  parAzar() { return [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)]; }

  empezar() {
    this.reiniciar();
    this.estado = 'jugando';
    this.nuevoPar();
  }

  nuevoPar() {
    const [a, b] = this.siguientes.shift();
    this.siguientes.push(this.parAzar());
    this.par = { x: 2, y: 1, giro: 0, a, b, reloj: 0 };
    if (this.grilla[1][2] !== -1) {               // se llenó la entrada: fin
      this.estado = 'fin';
      this.par = null;
      this.record = Math.max(this.record, this.puntos);
    }
  }

  celdasPar(p = this.par) {
    const [dx, dy] = GIROS[p.giro];
    return [[p.x, p.y, p.a], [p.x + dx, p.y + dy, p.b]];
  }

  libre(x, y) { return x >= 0 && x < COLS && y < FILAS && (y < 0 || this.grilla[y][x] === -1); }
  cabe(p) { return this.celdasPar(p).every(([x, y]) => this.libre(x, y)); }

  mover(dx, dy) {
    const q = { ...this.par, x: this.par.x + dx, y: this.par.y + dy };
    if (!this.cabe(q)) return false;
    this.par = q;
    return true;
  }

  girar(dir) {
    const giro = (this.par.giro + dir + 4) % 4;
    // si choca con una pared o con el piso, prueba correrse un lugar
    for (const [kx, ky] of [[0, 0], [-1, 0], [1, 0], [0, -1]]) {
      const q = { ...this.par, giro, x: this.par.x + kx, y: this.par.y + ky };
      if (this.cabe(q)) { this.par = q; return; }
    }
    const q = { ...this.par, giro: (this.par.giro + 2) % 4 }; // en un pasillo de una columna: media vuelta
    if (this.cabe(q)) this.par = q;
  }

  // ---------- teclado (main.js le pasa las teclas mientras se juega) ----------
  tecla(code) {
    if (this.estado !== 'jugando') {
      if (code === 'Enter' || code === 'Space') this.empezar();
      return;
    }
    if (!this.par) return;
    switch (code) {
      case 'ArrowLeft': case 'KeyA': this.mover(-1, 0); break;
      case 'ArrowRight': case 'KeyD': this.mover(1, 0); break;
      case 'ArrowUp': case 'KeyW': case 'KeyX': this.girar(1); break;
      case 'KeyZ': this.girar(-1); break;
      case 'Space':
        while (this.mover(0, 1)) this.puntos += 2;
        this.fijar();
        break;
    }
  }

  // ---------- lógica ----------
  update(dt) {
    this.tiempo += dt;
    this.textos = this.textos.filter(t => (t.vida -= dt) > 0);

    let cayendo = false;
    for (const fila of this.caida) {
      for (let x = 0; x < COLS; x++) {
        if (fila[x] > 0) { fila[x] = Math.max(0, fila[x] - dt * 16); cayendo = true; }
      }
    }
    if (this.estado !== 'jugando') return;

    if (this.reventando) {
      this.reventando.t += dt;
      if (this.reventando.t >= 0.45) {
        for (const [x, y] of this.reventando.celdas) this.grilla[y][x] = -1;
        this.reventando = null;
        this.asentar();
      }
      return;
    }
    if (cayendo) return;
    if (this.resolviendo) { this.resolver(); return; }
    if (!this.par) return;

    const intervalo = this.bajando ? 0.045 : this.intervalo;
    this.par.reloj += dt;
    while (this.par && this.par.reloj >= intervalo) {
      this.par.reloj -= intervalo;
      if (this.mover(0, 1)) { if (this.bajando) this.puntos += 1; }
      else this.fijar();
    }
  }

  fijar() {
    for (const [x, y, c] of this.celdasPar()) if (y >= 0) this.grilla[y][x] = c;
    this.par = null;
    this.cadena = 0;
    this.asentar();
  }

  // gravedad: cada gelatina cae hasta apoyarse (con animación de caída)
  asentar() {
    for (let x = 0; x < COLS; x++) {
      let destino = FILAS - 1;
      for (let y = FILAS - 1; y >= 0; y--) {
        const c = this.grilla[y][x];
        if (c === -1) continue;
        if (destino !== y) {
          this.grilla[destino][x] = c;
          this.grilla[y][x] = -1;
          this.caida[destino][x] = destino - y;
        }
        destino--;
      }
    }
    this.resolviendo = true;
  }

  // busca grupos de 4 o más del mismo color (solo en la zona visible)
  resolver() {
    this.resolviendo = false;
    const visto = Array.from({ length: FILAS }, () => Array(COLS).fill(false));
    const reventar = [], colores = new Set();
    let bonusGrupo = 0;
    for (let y = 1; y < FILAS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = this.grilla[y][x];
        if (c === -1 || visto[y][x]) continue;
        const grupo = [], pila = [[x, y]];
        visto[y][x] = true;
        while (pila.length) {
          const [cx, cy] = pila.pop();
          grupo.push([cx, cy]);
          for (const [dx, dy] of GIROS) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || nx >= COLS || ny < 1 || ny >= FILAS || visto[ny][nx] || this.grilla[ny][nx] !== c) continue;
            visto[ny][nx] = true;
            pila.push([nx, ny]);
          }
        }
        if (grupo.length >= 4) {
          reventar.push(...grupo);
          colores.add(c);
          bonusGrupo += Math.min(10, grupo.length - 4);
        }
      }
    }

    if (!reventar.length) {
      this.intervalo = Math.max(0.2, 0.7 - this.puntos / 30000); // se acelera con el puntaje
      this.nuevoPar();
      return;
    }
    this.cadena++;
    this.maxCadena = Math.max(this.maxCadena, this.cadena);
    const mult = Math.max(1, BONUS_CADENA[Math.min(this.cadena - 1, 10)] + (colores.size - 1) * 3 + bonusGrupo);
    const ganados = 10 * reventar.length * mult;
    this.puntos += ganados;
    this.reventando = { celdas: reventar, t: 0 };
    if (this.cadena >= 2) this.textos.push({ txt: `${this.cadena} CHAIN!`, vida: 1.3, total: 1.3, grande: true });
    this.textos.push({ txt: `+${ganados}`, vida: 1, total: 1 });
  }

  // ---------- dibujo ----------
  draw() {
    const g = this.g, W = this.W, H = this.H, T = this.tiempo;

    // fondo con lunares que se deslizan
    const fondo = g.createLinearGradient(0, 0, 0, H);
    fondo.addColorStop(0, '#6a35c9');
    fondo.addColorStop(1, '#e46bb6');
    g.fillStyle = fondo;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.09)';
    const desliz = (T * 14) % 48;
    for (let y = -48; y < H + 48; y += 48) {
      for (let x = -48; x < W + 48; x += 48) {
        g.beginPath();
        g.arc(x + desliz + ((y / 48) % 2 ? 24 : 0), y + desliz, 6, 0, Math.PI * 2);
        g.fill();
      }
    }

    this.dibujarTablero();
    this.dibujarPaneles();

    // líneas de CRT
    g.fillStyle = 'rgba(0,0,0,0.10)';
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  }

  centro(x, y) { return [this.bx + x * this.s + this.s / 2, this.by + (y - 1) * this.s + this.s / 2]; }

  dibujarTablero() {
    const g = this.g, s = this.s, bx = this.bx, by = this.by, bw = COLS * s, bh = (FILAS - 1) * s;
    g.beginPath();
    g.roundRect(bx - 10, by - 10, bw + 20, bh + 20, 18);
    g.fillStyle = 'rgba(22,10,48,0.88)';
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.stroke();

    g.save();
    g.beginPath();
    g.rect(bx, by, bw, bh);
    g.clip();

    // cuadrícula tenue
    g.strokeStyle = 'rgba(255,255,255,0.05)';
    g.lineWidth = 1;
    for (let x = 1; x < COLS; x++) { g.beginPath(); g.moveTo(bx + x * s, by); g.lineTo(bx + x * s, by + bh); g.stroke(); }
    for (let y = 1; y < FILAS - 1; y++) { g.beginPath(); g.moveTo(bx, by + y * s); g.lineTo(bx + bw, by + y * s); g.stroke(); }

    // gelatinas apoyadas: primero los "puentes" entre vecinas del mismo color, después las gelatinas
    const pop = this.reventando ? new Set(this.reventando.celdas.map(([x, y]) => y * COLS + x)) : null;
    for (let y = 0; y < FILAS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = this.grilla[y][x];
        if (c === -1 || this.caida[y][x] > 0) continue;
        const [cx, cy] = this.centro(x, y);
        g.fillStyle = COLORES[c].base;
        if (x + 1 < COLS && this.grilla[y][x + 1] === c && this.caida[y][x + 1] === 0) g.fillRect(cx, cy - s * 0.24, s, s * 0.48);
        if (y + 1 < FILAS && this.grilla[y + 1][x] === c && this.caida[y + 1][x] === 0) g.fillRect(cx - s * 0.24, cy, s * 0.48, s);
      }
    }
    for (let y = 0; y < FILAS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = this.grilla[y][x];
        if (c === -1) continue;
        const [cx, cy] = this.centro(x, y - this.caida[y][x]);
        if (pop && pop.has(y * COLS + x)) {
          const k = this.reventando.t / 0.45;
          const flash = Math.sin(k * Math.PI * 5) > 0;
          this.gelatina(cx, cy, c, 1 + 0.35 * k, 1 - k, flash);
        } else {
          this.gelatina(cx, cy, c);
        }
      }
    }

    // el par que cae, con una sombra de dónde va a caer
    if (this.par) {
      let fantasma = { ...this.par };
      while (this.cabe({ ...fantasma, y: fantasma.y + 1 })) fantasma = { ...fantasma, y: fantasma.y + 1 };
      for (const [x, y, c] of this.celdasPar(fantasma)) {
        const [cx, cy] = this.centro(x, y);
        g.strokeStyle = COLORES[c].base;
        g.lineWidth = 3;
        g.globalAlpha = 0.45;
        this.forma(cx, cy, s * 0.36, c);
        g.stroke();
        g.globalAlpha = 1;
      }
      const latido = 1 + 0.04 * Math.sin(this.tiempo * 10);
      for (const [x, y, c] of this.celdasPar()) {
        const [cx, cy] = this.centro(x, y);
        this.gelatina(cx, cy, c, x === this.par.x && y === this.par.y ? latido : 1);
      }
    }
    g.restore();

    // textos de cadena y puntos
    for (const t of this.textos) {
      const k = 1 - t.vida / t.total;
      g.globalAlpha = Math.min(1, t.vida * 3);
      this.texto(t.txt, bx + bw / 2, by + bh * (t.grande ? 0.38 : 0.5) - k * 50, t.grande ? 54 : 34, t.grande ? '#fff36b' : '#ffffff', '#3a1470');
      g.globalAlpha = 1;
    }

    // carteles de inicio y fin
    if (this.estado !== 'jugando') {
      g.fillStyle = 'rgba(10,4,25,0.72)';
      g.fillRect(bx, by, bw, bh);
      const parpadea = Math.floor(this.tiempo * 2.5) % 2 === 0;
      if (this.estado === 'titulo') {
        this.gelatina(bx + bw / 2 - 40, by + bh * 0.3, 0, 1.3);
        this.gelatina(bx + bw / 2 + 40, by + bh * 0.3 + 6 * Math.sin(this.tiempo * 4), 2, 1.3);
        this.texto('JELLY', bx + bw / 2, by + bh * 0.46, 56, '#ffe14d', '#4b1a8c');
        this.texto('POP!', bx + bw / 2, by + bh * 0.56, 56, '#ff8fc8', '#4b1a8c');
        if (parpadea) this.texto('PRESS START', bx + bw / 2, by + bh * 0.72, 36, '#ffffff', '#4b1a8c');
        this.texto(this.tactil ? 'TOCÁ LA PANTALLA' : 'ENTER', bx + bw / 2, by + bh * 0.8, 24, '#c9b8ff', '#2a0f55');
      } else {
        this.texto('GAME', bx + bw / 2, by + bh * 0.4, 60, '#ff6b81', '#3a0f2a');
        this.texto('OVER', bx + bw / 2, by + bh * 0.5, 60, '#ff6b81', '#3a0f2a');
        this.texto(`${this.puntos}`, bx + bw / 2, by + bh * 0.6, 40, '#ffffff', '#3a0f2a');
        if (parpadea) this.texto(this.tactil ? 'TOCÁ: OTRA' : 'ENTER: OTRA', bx + bw / 2, by + bh * 0.74, 30, '#ffffff', '#3a0f2a');
      }
    }
  }

  dibujarPaneles() {
    const g = this.g, s = this.s;
    // izquierda: título, puntaje y controles
    const ix = this.bx / 2;
    this.texto('JELLY', ix, 95, 58, '#ffe14d', '#4b1a8c');
    this.texto('POP!', ix, 155, 58, '#ff8fc8', '#4b1a8c');
    this.caja(ix - 140, 200, 280, 230);
    this.texto('SCORE', ix, 240, 26, '#c9b8ff', '#2a0f55');
    this.texto(String(this.puntos).padStart(7, '0'), ix, 285, 40, '#ffffff', '#2a0f55');
    this.texto('HI-SCORE', ix, 330, 22, '#c9b8ff', '#2a0f55');
    this.texto(String(Math.max(this.record, this.puntos)).padStart(7, '0'), ix, 365, 30, '#ffe14d', '#2a0f55');
    this.texto(`MAX CHAIN ${this.maxCadena}`, ix, 410, 22, '#ff9fd0', '#2a0f55');

    this.caja(ix - 140, 460, 280, 270);
    const ayuda = this.tactil
      ? [['◀ ▶', 'mover'], ['↻', 'girar'], ['▼', 'bajar rápido'], ['⤓', 'soltar'], ['✕', 'salir']]
      : [['← →', 'mover'], ['↑  X', 'girar'], ['Z', 'girar al revés'], ['↓', 'bajar rápido'], ['ESPACIO', 'soltar'], ['ESC', 'salir']];
    g.font = fuente(21);
    g.textBaseline = 'middle';
    ayuda.forEach(([k, d], i) => {
      const y = 500 + i * 38;
      g.textAlign = 'right';
      g.fillStyle = '#ffe14d';
      g.fillText(k, ix - 20, y);
      g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.fillText(d, ix - 5, y);
    });

    // derecha: las próximas gelatinas
    const dx = this.bx + COLS * s + (this.W - this.bx - COLS * s) / 2;
    this.caja(dx - 90, 60, 180, 230);
    this.texto('NEXT', dx, 98, 32, '#ffffff', '#2a0f55');
    const [a, b] = this.siguientes[0];
    this.gelatina(dx, 210, a, 1.1);
    this.gelatina(dx, 210 - s * 1.1, b, 1.1);
    const [c, d] = this.siguientes[1];
    this.caja(dx - 60, 320, 120, 160);
    this.gelatina(dx, 430, c, 0.8);
    this.gelatina(dx, 430 - s * 0.8, d, 0.8);
    // una gelatina que salta, de adorno
    const salto = Math.abs(Math.sin(this.tiempo * 3)) * 40;
    this.gelatina(dx, 640 - salto, 3, 1.4 - 0.1 * (salto / 40));
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.ellipse(dx, 680, 40 - salto * 0.3, 9, 0, 0, Math.PI * 2);
    g.fill();
  }

  caja(x, y, w, h) {
    const g = this.g;
    g.beginPath();
    g.roundRect(x, y, w, h, 16);
    g.fillStyle = 'rgba(30,12,70,0.6)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.stroke();
  }

  texto(txt, x, y, px, color, borde) {
    const g = this.g;
    g.font = fuente(px);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = px / 5;
    g.strokeStyle = borde;
    g.strokeText(txt, x, y);
    g.fillStyle = color;
    g.fillText(txt, x, y);
  }

  // arma el camino de la silueta de cada color (sin rellenar)
  forma(cx, cy, r, c) {
    const g = this.g;
    g.beginPath();
    switch (COLORES[c].forma) {
      case 'circulo':
        g.ellipse(cx, cy + r * 0.04, r, r * 0.94, 0, 0, Math.PI * 2);
        break;
      case 'cuadrado':
        g.roundRect(cx - r * 0.86, cy - r * 0.84, r * 1.72, r * 1.72, r * 0.32);
        break;
      case 'triangulo': { // apunta para arriba; el trazo grueso redondea las puntas
        const k = 0.84;
        g.moveTo(cx, cy - r * k);
        g.lineTo(cx + r * k, cy + r * k * 0.82);
        g.lineTo(cx - r * k, cy + r * k * 0.82);
        g.closePath();
        break;
      }
      case 'rombo': {
        const k = 0.86;
        g.moveTo(cx, cy - r * k);
        g.lineTo(cx + r * k, cy);
        g.lineTo(cx, cy + r * k);
        g.lineTo(cx - r * k, cy);
        g.closePath();
        break;
      }
    }
  }

  // una gelatina: cuerpo con brillo y dos ojitos
  gelatina(cx, cy, c, escala = 1, alfa = 1, blanca = false) {
    const g = this.g, r = this.s * 0.46 * escala, col = COLORES[c];
    g.globalAlpha = Math.max(0, alfa);
    const gr = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    gr.addColorStop(0, blanca ? '#ffffff' : col.luz);
    gr.addColorStop(0.5, blanca ? '#ffffff' : col.base);
    gr.addColorStop(1, blanca ? '#dddddd' : col.sombra);
    g.fillStyle = gr;
    this.forma(cx, cy, r, c);
    g.fill();
    if (col.forma === 'triangulo' || col.forma === 'rombo') {
      // puntas redondeadas: un trazo grueso del mismo relleno
      g.strokeStyle = gr;
      g.lineWidth = r * 0.32;
      g.lineJoin = 'round';
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath();
    g.ellipse(cx - r * 0.38, cy - r * 0.45, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1d1030';
    for (const lado of [-1, 1]) {
      g.beginPath();
      const ojoY = col.forma === 'triangulo' ? r * 0.28 : r * 0.05;
      g.ellipse(cx + lado * r * (col.forma === 'triangulo' ? 0.24 : 0.3), cy + ojoY, r * 0.1, r * 0.16, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}
