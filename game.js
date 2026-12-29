(() => {
      "use strict";

      const canvas = document.getElementById("game");
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;

      const TILE_SIZE = 60;
      const WORLD_COLS = 16;
      const WORLD_ROWS = 9;
      const W = WORLD_COLS * TILE_SIZE;
      const H = WORLD_ROWS * TILE_SIZE;
      const GRAVITY = 1450;
      const SPELL_CAST_COOLDOWN = .9;
      const FROST_BIND_DURATION = 3.5;
      const REALM = { moon: 0, ember: 1 };
      const SPELLS = [
        { name: "EARTH PULSE", color: "#ffc06d" },
        { name: "FROST BIND", color: "#72e4f2" },
        { name: "VOID SWAP", color: "#ef6fff" }
      ];

      function worldToTile(x, y) {
        return {
          x: Math.max(0, Math.min(WORLD_COLS - 1, Math.floor(x / TILE_SIZE))),
          y: Math.max(0, Math.min(WORLD_ROWS - 1, Math.floor(y / TILE_SIZE)))
        };
      }

      function tileCenter(tileX, tileY) {
        return { x: tileX * TILE_SIZE + TILE_SIZE / 2, y: tileY * TILE_SIZE + TILE_SIZE / 2 };
      }

      class SoundFX {
        constructor(button) {
          this.button = button;
          this.AudioContext = window.AudioContext || window.webkitAudioContext;
          this.context = null;
          this.muted = false;
          this.unavailable = !this.AudioContext;
          this.resumeFailed = false;
          this.unlocking = null;
          button.addEventListener("click", () => this.toggle());
          this.updateButton();
        }

        updateButton() {
          this.button.disabled = this.unavailable;
          this.button.textContent = this.unavailable ? "SFX N/A" : this.muted ? "SFX OFF" : this.resumeFailed ? "SFX RETRY" : "SFX ON";
          this.button.setAttribute("aria-pressed", String(this.muted));
          this.button.setAttribute("aria-label", this.muted ? "Unmute sound effects" : "Mute sound effects");
          this.button.title = this.unavailable
            ? "Web Audio is not available in this browser"
            : this.resumeFailed ? "Audio could not start; click to retry" : this.muted ? "Unmute sound effects" : "Mute sound effects";
        }

        toggle() {
          if (this.unavailable) return;
          this.muted = !this.muted;
          this.updateButton();
          if (!this.muted) this.unlock();
        }

        unlock() {
          if (this.muted || this.unavailable) return Promise.resolve(false);
          if (!this.context) {
            try {
              this.context = new this.AudioContext();
            } catch (error) {
              this.unavailable = true;
              this.updateButton();
              return Promise.resolve(false);
            }
          }
          if (this.context.state === "running") return Promise.resolve(true);
          if (this.unlocking) return this.unlocking;
          this.unlocking = this.context.resume().then(
            () => {
              this.resumeFailed = false;
              this.updateButton();
              return true;
            },
            () => {
              this.resumeFailed = true;
              this.updateButton();
              return false;
            }
          ).then(result => {
            this.unlocking = null;
            return result;
          });
          return this.unlocking;
        }

        play(name, value = 0) {
          if (this.muted || this.unavailable) return;
          if (!this.context || this.context.state !== "running") {
            this.unlock().then(ready => {
              if (ready && !this.muted) this.playSound(name, value);
            });
            return;
          }
          this.playSound(name, value);
        }

        tone(frequency, duration, type = "sine", volume = .035, endFrequency = frequency, offset = 0) {
          const now = this.context.currentTime + offset;
          const oscillator = this.context.createOscillator();
          const gain = this.context.createGain();
          oscillator.type = type;
          oscillator.frequency.setValueAtTime(frequency, now);
          oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
          gain.gain.setValueAtTime(.0001, now);
          gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(.012, duration / 3));
          gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
          oscillator.connect(gain);
          gain.connect(this.context.destination);
          oscillator.start(now);
          oscillator.stop(now + duration + .01);
        }

        noise(duration, volume, cutoff = 1100, offset = 0) {
          const context = this.context;
          const length = Math.max(1, Math.floor(context.sampleRate * duration));
          const buffer = context.createBuffer(1, length, context.sampleRate);
          const samples = buffer.getChannelData(0);
          for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
          const source = context.createBufferSource();
          const filter = context.createBiquadFilter();
          const gain = context.createGain();
          const now = context.currentTime + offset;
          source.buffer = buffer;
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(cutoff, now);
          gain.gain.setValueAtTime(volume, now);
          gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
          source.connect(filter);
          filter.connect(gain);
          gain.connect(context.destination);
          source.start(now);
          source.stop(now + duration);
        }

        playSound(name, value) {
          if (name === "footstep") {
            this.noise(.045, .012, 500);
            this.tone(88, .055, "triangle", .012, 52);
          } else if (name === "stance") {
            const note = [510, 710, 390][value];
            this.tone(note, .11, "sine", .027, note * 1.35);
            this.tone(note * 1.5, .08, "triangle", .012, note * 1.8, .025);
          } else if (name === "realm") {
            this.tone(value ? 260 : 520, .18, "sine", .025, value ? 680 : 190);
          } else if (name === "castEarth") {
            this.tone(125, .24, "sawtooth", .025, 48);
            this.noise(.09, .012, 700);
          } else if (name === "castFrost") {
            this.tone(760, .2, "sine", .025, 1180);
            this.tone(1040, .14, "triangle", .014, 680, .035);
          } else if (name === "castVoid") {
            this.tone(210, .28, "triangle", .03, 42);
            this.tone(92, .2, "sawtooth", .012, 180, .04);
          } else if (name === "fizzle") {
            this.noise(.09, .018, 900);
            this.tone(190, .12, "square", .012, 65);
          } else if (name === "shatter") {
            this.noise(.24, .035, 1500);
            this.tone(175, .2, "triangle", .022, 58);
          } else if (name === "activate") {
            this.tone(660, .16, "sine", .025, 990);
            this.tone(880, .22, "sine", .02, 1320, .07);
          } else if (name === "win") {
            [523, 659, 784, 1047].forEach((note, index) => this.tone(note, .38, "sine", .025, note * 1.02, index * .14));
          } else if (name === "defeat") {
            this.tone(330, .5, "triangle", .035, 82);
            this.tone(164, .42, "sine", .018, 55, .12);
          }
        }
      }

      const soundFX = new SoundFX(document.getElementById("sound-toggle"));

      function overlaps(a, b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      }

      class Player {
        constructor(x, y, w, h) {
          this.w = w;
          this.h = h;
          this.reset(x, y);
        }

        reset(x, y) {
          this.x = x;
          this.y = y;
          this.vx = 0;
          this.vy = 0;
          this.grounded = false;
          this.facing = 1;
          this.crouching = false;
          this.castTimer = 0;
          this.spellCooldown = 0;
          this.footstepTimer = 0;
          this.tile = { x: 0, y: 0 };
          this.facingTile = { x: 1, y: 0 };
          this.spellTargetTile = { x: 1, y: 0 };
          this.syncTiles();
        }

        syncTiles(mouse) {
          this.tile = worldToTile(this.x + this.w / 2, this.y + this.h / 2);
          this.facingTile = {
            x: Math.max(0, Math.min(WORLD_COLS - 1, this.tile.x + this.facing)),
            y: this.tile.y
          };
          this.spellTargetTile = mouse && mouse.inside
            ? { x: mouse.tileX, y: mouse.tileY }
            : { ...this.facingTile };
        }

        getSpellTargetTile(mouse) {
          this.syncTiles(mouse);
          return { ...this.spellTargetTile };
        }

        faceTowardTile(tile) {
          const target = tileCenter(tile.x, tile.y);
          if (target.x !== this.x + this.w / 2) this.facing = target.x > this.x + this.w / 2 ? 1 : -1;
        }

        jump() {
          if (!this.grounded) return;
          this.vy = -540;
          this.grounded = false;
        }

        update(dt, input, terrain, realm) {
          this.spellCooldown = Math.max(0, this.spellCooldown - dt);
          const left = input.isDown("ArrowLeft") || input.isDown("KeyA");
          const right = input.isDown("ArrowRight") || input.isDown("KeyD");
          const move = (right ? 1 : 0) - (left ? 1 : 0);
          const targetSpeed = move * 230;
          const rate = move ? 1350 : 1800;
          this.vx += Math.max(-rate * dt, Math.min(rate * dt, targetSpeed - this.vx));
          if (move) this.facing = move;
          this.crouching = input.isDown("KeyS") || input.isDown("ArrowDown");

          this.moveHorizontal(this.vx * dt, terrain, realm);
          this.vy = Math.min(720, this.vy + GRAVITY * dt);
          this.moveVertical(this.vy * dt, terrain, realm);

          const hazardCandidates = terrain.getHazardColliders(this, realm);
          this.syncTiles(input.mouse);
          if (this.grounded && Math.abs(this.vx) > 45) {
            this.footstepTimer -= dt;
            if (this.footstepTimer <= 0) {
              soundFX.play("footstep");
              this.footstepTimer = .34;
            }
          } else {
            this.footstepTimer = 0;
          }
          return !hazardCandidates.some(hazard => overlaps(this, hazard));
        }

        moveHorizontal(distance, terrain, realm) {
          const previousX = this.x;
          const swept = {
            x: Math.min(previousX, previousX + distance),
            y: this.y,
            w: this.w + Math.abs(distance),
            h: this.h
          };
          this.x += distance;
          for (const solid of terrain.getSolidColliders(swept, realm)) {
            if (this.y >= solid.y + solid.h || this.y + this.h <= solid.y || !overlaps(this, solid)) continue;
            if (distance > 0 && previousX + this.w <= solid.x + 1) this.x = Math.min(this.x, solid.x - this.w);
            else if (distance < 0 && previousX >= solid.x + solid.w - 1) this.x = Math.max(this.x, solid.x + solid.w);
            this.vx = 0;
          }
          if (this.x < 0) { this.x = 0; this.vx = 0; }
          if (this.x + this.w > W) { this.x = W - this.w; this.vx = 0; }
        }

        moveVertical(distance, terrain, realm) {
          const previousY = this.y;
          const previousBottom = previousY + this.h;
          const swept = {
            x: this.x,
            y: Math.min(previousY, previousY + distance),
            w: this.w,
            h: this.h + Math.abs(distance)
          };
          this.y += distance;
          this.grounded = false;
          for (const solid of terrain.getSolidColliders(swept, realm)) {
            if (this.x >= solid.x + solid.w || this.x + this.w <= solid.x) continue;
            if (distance >= 0 && previousBottom <= solid.y + 1 && this.y + this.h >= solid.y) {
              this.y = solid.y - this.h;
              this.vy = 0;
              this.grounded = true;
            } else if (distance < 0 && previousY >= solid.y + solid.h - 1 && this.y <= solid.y + solid.h) {
              this.y = solid.y + solid.h;
              this.vy = 0;
            }
          }
          if (this.y < 0) { this.y = 0; this.vy = 0; }
          if (this.y + this.h > H) {
            this.y = H - this.h;
            this.vy = 0;
            this.grounded = true;
          }
        }
      }

      class InputManager {
        constructor(target) {
          this.keys = new Set();
          this.pressed = new Set();
          this.mouse = { x: W / 2, y: H / 2, tileX: 8, tileY: 4, inside: false };
          this.mousePressed = false;
          this.target = target;

          window.addEventListener("keydown", event => {
            soundFX.unlock();
            const code = event.code;
            if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code)) event.preventDefault();
            if (!event.repeat && !this.keys.has(code)) this.pressed.add(code);
            this.keys.add(code);
          });
          window.addEventListener("keyup", event => this.keys.delete(event.code));
          window.addEventListener("blur", () => this.clear());
          target.addEventListener("pointermove", event => this.updateMouse(event));
          target.addEventListener("pointerdown", event => {
            soundFX.unlock();
            this.updateMouse(event);
            this.mousePressed = true;
          });
          target.addEventListener("pointerleave", () => { this.mouse.inside = false; });
        }

        updateMouse(event) {
          const bounds = this.target.getBoundingClientRect();
          const x = Math.max(0, Math.min(W - 1, (event.clientX - bounds.left) * W / bounds.width));
          const y = Math.max(0, Math.min(H - 1, (event.clientY - bounds.top) * H / bounds.height));
          const tile = worldToTile(x, y);
          this.mouse = { x, y, tileX: tile.x, tileY: tile.y, inside: true };
        }

        isDown(code) { return this.keys.has(code); }
        wasPressed(code) { return this.pressed.has(code); }

        finishFrame() {
          this.pressed.clear();
          this.mousePressed = false;
        }

        clear() {
          this.keys.clear();
          this.pressed.clear();
          this.mousePressed = false;
        }
      }

      const input = new InputManager(canvas);
      const levels = [
        {
          name: "THE HOLLOW KEEP",
          spawnPoint: { x: 70, y: 430 },
          timeLimit: 90,
          tileMap: {
            platforms: [
              [0, 478, 500, 62, -1], [750, 478, 210, 62, -1],
              [116, 390, 168, 18, 0],
              [738, 300, 150, 18, 1]
            ],
            permanentWalls: [[340, 280, 30, 138]],
            crackedWalls: [[340, 418, 30, 60]]
          },
          targets: [[820, 450]],
          allowedSpells: [0, 2],
          targetBarrier: { hazardIndex: 0, bypassSpell: 2 },
          portal: [874, 416],
          hazards: [[500, 478, 250, 62, -1]]
        },
        {
          name: "THE ASHEN GALLERY",
          spawnPoint: { x: 70, y: 430 },
          timeLimit: 120,
          tileMap: {
            platforms: [
              [0, 478, 420, 62, -1], [540, 478, 420, 62, -1],
              [90, 380, 150, 18, 0], [270, 300, 140, 18, 1],
              [680, 300, 160, 18, 0], [730, 380, 160, 18, 1]
            ]
          },
          targets: [[340, 256], [760, 241]],
          targetSync: { targetIds: [0, 1], window: 8 },
          targetRules: [
            { requiredSpell: 1, requiresFrozenWisp: true },
            { requiredSpell: 2, requiresBridgedHazard: 0 }
          ],
          runeTargetIds: [1],
          allowedSpells: [0, 1, 2],
          portal: [826, 401],
          targetBarrier: { hazardIndex: 0, bypassSpell: 2 },
          hazards: [[420, 478, 120, 62, -1]],
          hazardCycles: [{ hazardIndex: 0, cycle: 5.2, activeFor: 3.4, telegraph: 1.25, offset: 0.6 }],
          earthPillars: { height: 42, duration: 6, maxActive: 2 },
          wisps: [
            { x: 288, y: 426, w: 26, h: 24, minX: 260, maxX: 400, speed: 58 },
            { x: 570, y: 426, w: 26, h: 24, minX: 554, maxX: 674, speed: 64 }
          ]
        },
        {
          name: "THE STARLESS SPIRE",
          spawnPoint: { x: 70, y: 430 },
          timeLimit: 120,
          tileMap: {
            platforms: [
              [0, 478, 960, 62, -1], [100, 370, 150, 18, 1],
              [300, 285, 150, 18, 0], [502, 360, 152, 18, 1],
              [714, 270, 150, 18, 0]
            ],
            crackedWalls: [[430, 438, 30, 40]]
          },
          targets: [[365, 241]],
          allowedSpells: [0, 1, 2],
          portal: [860, 386],
          hazards: [[170, 456, 48, 22, 1], [560, 456, 48, 22, 0]]
        },
        {
          name: "THE EMBER TETHER",
          spawnPoint: { x: 70, y: 430 },
          timeLimit: 120,
          tileMap: {
            platforms: [
              [0, 478, 960, 62, -1],
              [100, 390, 170, 18, 0],
              [390, 320, 180, 18, -1],
              [690, 390, 170, 18, 1]
            ]
          },
          targets: [[185, 352], [775, 352]],
          targetSync: { targetIds: [0, 1], window: 8 },
          allowedSpells: [0, 1, 2],
          portal: [860, 402],
          hazards: [],
          earthPillars: { height: 42, duration: 6, maxActive: 2 },
          wisps: [
            { x: 360, y: 426, w: 26, h: 24, minX: 310, maxX: 640, speed: 62 }
          ],
          geysers: [
            { x: 292, baseY: 478, w: 42, height: 96, cycle: 5.2, activeFor: 1.2, telegraph: 1.4, offset: 1.7 },
            { x: 612, baseY: 478, w: 48, height: 112, cycle: 6, activeFor: 1.3, telegraph: 1.5, offset: 4 }
          ]
        }
      ];

      class TerrainManager {
        constructor(cols, rows) {
          this.cols = cols;
          this.rows = rows;
          this.grid = [];
          this.colliders = [];
          this.hazards = [];
          this.walls = [];
          this.bridges = new Map();
          this.frozenHazards = new Map();
          this.brokenWalls = new Set();
          this.pillars = [];
          this.earthPillarConfig = null;
          this.targets = [];
          this.runePosition = null;
          this.revision = 0;
          this.load(levels[0]);
        }

        makeGrid() {
          return Array.from({ length: this.rows }, () =>
            Array.from({ length: this.cols }, () => ({
              type: "empty",
              solid: false,
              hazard: false,
              alterHistory: [],
              solidColliders: [],
              hazardColliders: [],
              targets: [],
              rune: false,
              bridged: false,
              rubble: false
            }))
          );
        }

        load(stage) {
          this.grid = this.makeGrid();
          this.colliders = [];
          this.hazards = [];
          this.walls = [];
          this.bridges = new Map();
          this.frozenHazards = new Map();
          this.brokenWalls = new Set();
          this.pillars = [];
          this.earthPillarConfig = stage.earthPillars || null;
          this.wisps = [];
          this.geysers = [];
          this.targetSync = null;
          this.revision = 0;
          this.targets = stage.targets.map(([x, y], index) => {
            const rule = (stage.targetRules || [])[index] || {};
            return {
              id: index,
              x,
              y,
              kind: index === 0 || (stage.runeTargetIds || []).includes(index) ? "rune" : "arcane",
              energized: false,
              requiredSpell: rule.requiredSpell,
              requiresFrozenWisp: !!rule.requiresFrozenWisp,
              requiresBridgedHazard: rule.requiresBridgedHazard
            };
          });
          this.targetSync = stage.targetSync
            ? { ...stage.targetSync, targetIds: [...stage.targetSync.targetIds], remaining: 0 }
            : null;
          this.wisps = (stage.wisps || []).map(wisp => ({
            ...wisp,
            direction: 1,
            frozen: false,
            frozenFor: 0,
            everFrozen: false,
            stoneCollider: null
          }));
          this.geysers = (stage.geysers || []).map(geyser => {
            const cycleTime = (geyser.offset || 0) % geyser.cycle;
            return {
              ...geyser,
              cycleTime,
              capped: false,
              active: cycleTime < geyser.activeFor
            };
          });
          this.runePosition = [...stage.targets[0]];
          for (const [x, y, w, h, phase] of stage.tileMap.platforms) {
            this.addCollider({ x, y, w, h, kind: phase === -1 ? "ground" : "stone", phase, solid: true });
          }
          for (const [x, y, w, h] of stage.tileMap.permanentWalls || []) {
            this.addCollider({ x, y, w, h, kind: "stone", phase: -1, solid: true });
          }
          for (const wall of stage.tileMap.crackedWalls || []) {
            this.walls.push(this.addCollider({ x: wall[0], y: wall[1], w: wall[2], h: wall[3], kind: "crackedWall", solid: true }));
          }
          stage.hazards.forEach(([x, y, w, h, phase], index) => {
            this.hazards.push(this.addCollider({ x, y, w, h, kind: "lava", phase, hazard: true, index }));
          });
          for (const cycle of stage.hazardCycles || []) {
            const hazard = this.hazards[cycle.hazardIndex];
            if (!hazard || !Number.isFinite(cycle.cycle) || cycle.cycle <= 0 ||
                !Number.isFinite(cycle.activeFor) || cycle.activeFor <= 0 || cycle.activeFor >= cycle.cycle) {
              throw new Error("Level has an invalid cycling hazard");
            }
            hazard.cycle = cycle.cycle;
            hazard.activeFor = cycle.activeFor;
            hazard.telegraph = cycle.telegraph || .8;
            hazard.cycleTime = (cycle.offset || 0) % cycle.cycle;
            hazard.active = hazard.cycleTime < hazard.activeFor;
            if (!hazard.active) {
              for (const { cell } of hazard.cells) this.refreshCell(cell);
            }
          }
          for (const target of this.targets) this.attachTarget(target, true);
        }

        cellsFor(bounds) {
          const minX = Math.max(0, Math.floor(bounds.x / TILE_SIZE));
          const minY = Math.max(0, Math.floor(bounds.y / TILE_SIZE));
          const maxX = Math.min(this.cols - 1, Math.floor((bounds.x + bounds.w - .001) / TILE_SIZE));
          const maxY = Math.min(this.rows - 1, Math.floor((bounds.y + bounds.h - .001) / TILE_SIZE));
          const result = [];
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              const cellBounds = { x: x * TILE_SIZE, y: y * TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
              if (overlaps(bounds, cellBounds)) result.push({ x, y, cell: this.grid[y][x] });
            }
          }
          return result;
        }

        addCollider(collider) {
          collider.active = true;
          collider.cells = this.cellsFor(collider).map(({ x, y, cell }) => {
            if (collider.solid) cell.solidColliders.push(collider);
            if (collider.hazard) cell.hazardColliders.push(collider);
            this.refreshCell(cell);
            return { x, y, cell };
          });
          this.colliders.push(collider);
          return collider;
        }

        removeCollider(collider) {
          if (!collider || !collider.active) return false;
          collider.active = false;
          for (const { cell } of collider.cells) this.refreshCell(cell);
          return true;
        }

        raiseEarthPillar(tile, duration) {
          if (!this.earthPillarConfig || this.pillars.length >= this.earthPillarConfig.maxActive) return false;
          const x = tile.x * TILE_SIZE;
          const tileTop = tile.y * TILE_SIZE;
          const support = this.colliders
            .filter(collider => collider.active && collider.solid &&
              collider.y >= tileTop && x < collider.x + collider.w && x + TILE_SIZE > collider.x)
            .sort((a, b) => a.y - b.y)[0];
          if (!support) return false;
          const height = this.earthPillarConfig.height;
          const bounds = { x, y: support.y - height, w: TILE_SIZE, h: height };
          if (this.getSolidColliders(bounds, REALM.moon).some(collider => overlaps(bounds, collider)) ||
              this.hazards.some(hazard => hazard.active && overlaps(bounds, hazard)) ||
              this.geysers.some(geyser => geyser.active && overlaps(bounds, this.geyserBounds(geyser)))) return false;
          const collider = this.addCollider({
            ...bounds,
            kind: "earthPillar",
            phase: -1,
            solid: true
          });
          this.pillars.push({ collider, remaining: duration });
          for (const wisp of this.wisps) {
            if (wisp.frozen || !overlaps(wisp, collider)) continue;
            const leftSide = wisp.x + wisp.w / 2 < collider.x + collider.w / 2;
            wisp.direction = leftSide ? -1 : 1;
            wisp.x = leftSide ? collider.x - wisp.w : collider.x + collider.w;
            wisp.x = Math.max(wisp.minX, Math.min(wisp.maxX - wisp.w, wisp.x));
          }
          return true;
        }

        refreshCell(cell) {
          cell.solid = cell.solidColliders.some(collider => collider.active);
          cell.hazard = cell.hazardColliders.some(collider => collider.active);
          const activeSolid = cell.solidColliders.find(collider => collider.active);
          if (cell.bridged) cell.type = "bridge";
          else if (cell.hazardColliders.some(collider => collider.frozen)) cell.type = "frozen";
          else if (cell.targets.some(target => !target.energized)) cell.type = "arcaneTarget";
          else if (cell.targets.length) cell.type = "energizedTarget";
          else if (cell.rune) cell.type = "rune";
          else if (cell.solidColliders.some(collider => collider.kind === "crackedWall" && collider.active)) cell.type = "crackedWall";
          else if (cell.hazard) cell.type = "lava";
          else if (cell.rubble) cell.type = "rubble";
          else cell.type = activeSolid ? activeSolid.kind : "empty";
        }

        mutateTile(x, y, action, change) {
          const tile = this.getTile(x, y);
          if (!tile) return null;
          const from = tile.type;
          change(tile);
          this.refreshCell(tile);
          this.revision++;
          tile.alterHistory.push({ action, from, to: tile.type, revision: this.revision });
          return tile;
        }

        getTile(x, y) {
          return x >= 0 && x < this.cols && y >= 0 && y < this.rows ? this.grid[y][x] : null;
        }

        query(bounds, property, accepts) {
          const found = new Set();
          for (const { cell } of this.cellsFor(bounds)) {
            if (!cell[property]) continue;
            const colliders = property === "solid" ? cell.solidColliders : cell.hazardColliders;
            for (const collider of colliders) {
              if (collider.active && accepts(collider)) found.add(collider);
            }
          }
          return [...found];
        }

        getSolidColliders(bounds, realm) {
          return this.query(bounds, "solid", collider => collider.phase === -1 || collider.phase === undefined || collider.phase === realm);
        }

        getHazardColliders(bounds, realm) {
          const staticHazards = this.query(bounds, "hazard", collider => collider.phase === -1 || collider.phase === realm);
          const movingHazards = this.wisps.filter(wisp => !wisp.frozen && overlaps(bounds, wisp));
          const activeGeysers = this.geysers
            .filter(geyser => geyser.active && overlaps(bounds, this.geyserBounds(geyser)))
            .map(geyser => this.geyserBounds(geyser));
          return [...staticHazards, ...movingHazards, ...activeGeysers];
        }

        geyserBounds(geyser) {
          return { x: geyser.x, y: geyser.baseY - geyser.height, w: geyser.w, h: geyser.height };
        }

        tileBounds(tile) {
          return { x: tile.x * TILE_SIZE, y: tile.y * TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
        }

        findHazardAt(tile) {
          const bounds = this.tileBounds(tile);
          return this.hazards.findIndex(hazard => hazard.active && overlaps(bounds, hazard));
        }

        isSpellBlockedByWall(start, end, targetTile) {
          const targetBounds = this.tileBounds(targetTile);
          const distance = Math.hypot(end.x - start.x, end.y - start.y);
          const steps = Math.ceil(distance / 10);
          for (const wall of this.walls) {
            if (!wall.active || overlaps(targetBounds, wall)) continue;
            for (let step = 1; step < steps; step++) {
              const progress = step / steps;
              const x = start.x + (end.x - start.x) * progress;
              const y = start.y + (end.y - start.y) * progress;
              if (x >= wall.x && x <= wall.x + wall.w && y >= wall.y && y <= wall.y + wall.h) return true;
            }
          }
          return false;
        }

        canOccupy(bounds, realm) {
          if (bounds.x < 0 || bounds.y < 0 || bounds.x + bounds.w > W || bounds.y + bounds.h > H) return false;
          const overlapsSolid = this.getSolidColliders(bounds, realm).some(collider => overlaps(bounds, collider));
          const overlapsHazard = this.getHazardColliders(bounds, realm).some(collider => overlaps(bounds, collider));
          if (overlapsSolid || overlapsHazard) return false;
          const bottom = bounds.y + bounds.h;
          const fallBounds = { x: bounds.x, y: bottom, w: bounds.w, h: H - bottom };
          const landingY = this.getSolidColliders(fallBounds, realm)
            .filter(solid => solid.y >= bottom && bounds.x < solid.x + solid.w && bounds.x + bounds.w > solid.x)
            .reduce((nearest, solid) => Math.min(nearest, solid.y), H);
          const fallPath = { x: bounds.x, y: bottom, w: bounds.w, h: landingY - bottom };
          return !this.getHazardColliders(fallPath, realm).some(hazard => overlaps(fallPath, hazard));
        }

        runeAt(tile) {
          return this.targets.find(target => {
            if (target.kind !== "rune") return false;
            const runeTile = worldToTile(target.x, target.y);
            return runeTile.x === tile.x && runeTile.y === tile.y;
          }) || null;
        }

        findSafeSwapPosition(rune, player, realm) {
          const base = { x: rune.x - player.w / 2, y: rune.y - player.h / 2 };
          const candidates = [];
          for (let offsetY = -TILE_SIZE; offsetY <= TILE_SIZE; offsetY += 8) {
            for (let offsetX = -TILE_SIZE; offsetX <= TILE_SIZE; offsetX += 8) {
              const distance = Math.hypot(offsetX, offsetY);
              if (distance <= TILE_SIZE) candidates.push({ x: base.x + offsetX, y: base.y + offsetY, distance });
            }
          }
          candidates.sort((a, b) => a.distance - b.distance);
          for (const candidate of candidates) {
            const bounds = { x: candidate.x, y: candidate.y, w: player.w, h: player.h };
            if (this.canOccupy(bounds, realm)) return { x: candidate.x, y: candidate.y };
          }
          return null;
        }

        bridgeHazard(index, tile) {
          const hazard = this.hazards[index];
          if (!hazard || !hazard.active) return false;
          hazard.active = false;
          this.mutateTile(tile.x, tile.y, "raise-bridge", cell => { cell.bridged = true; });
          const bridge = this.addCollider({
            x: hazard.x,
            y: hazard.phase === -1 ? hazard.y : hazard.y - 4,
            w: hazard.w,
            h: hazard.phase === -1 ? 12 : 10,
            kind: "bridge",
            solid: true
          });
          this.bridges.set(index, bridge);
          for (const entry of hazard.cells) {
            if (entry.x === tile.x && entry.y === tile.y) continue;
            this.mutateTile(entry.x, entry.y, "bridge-chasm", cell => { cell.hazard = false; });
          }
          return true;
        }

        freezeWisp(wisp, duration) {
          if (!this.wisps.includes(wisp) || wisp.frozen) return false;
          wisp.frozen = true;
          wisp.frozenFor = duration;
          wisp.everFrozen = true;
          wisp.stoneCollider = this.addCollider({
            x: wisp.x - 4,
            y: wisp.y + 4,
            w: wisp.w + 8,
            h: 8,
            kind: "frozenWisp",
            phase: -1,
            solid: true
          });
          return true;
        }

        capGeyser(geyser) {
          if (!this.geysers.includes(geyser) || geyser.capped) return false;
          geyser.capped = true;
          geyser.active = false;
          return true;
        }

        freezeHazard(index, duration) {
          const hazard = this.hazards[index];
          if (!hazard || !hazard.active) return false;
          hazard.active = false;
          hazard.frozen = true;
          this.frozenHazards.set(index, duration);
          for (const entry of hazard.cells) {
            this.mutateTile(entry.x, entry.y, "freeze-hazard", cell => { cell.hazard = false; });
          }
          return true;
        }

        breakWall(index) {
          const wall = this.walls[index];
          if (!wall || !wall.active) return false;
          wall.active = false;
          this.brokenWalls.add(index);
          for (const entry of wall.cells) {
            this.mutateTile(entry.x, entry.y, "break-cracked-wall", cell => { cell.rubble = true; });
          }
          return true;
        }

        get allTargetsEnergized() {
          return this.targets.length > 0 && this.targets.every(target => target.energized);
        }

        get energizedTargetCount() {
          return this.targets.filter(target => target.energized).length;
        }

        canEnergizeTarget(target, stance) {
          return target.energized || (
            (target.requiredSpell === undefined || target.requiredSpell === stance) &&
            (!target.requiresFrozenWisp || this.wisps.some(wisp => wisp.everFrozen)) &&
            (target.requiresBridgedHazard === undefined || this.bridges.has(target.requiresBridgedHazard))
          );
        }

        energizeTarget(target, stance) {
          if (!this.canEnergizeTarget(target, stance)) return false;
          if (target.energized) return false;
          const tile = worldToTile(target.x, target.y);
          this.mutateTile(tile.x, tile.y, "energize-target", () => { target.energized = true; });
          if (this.targetSync && this.targetSync.targetIds.includes(target.id)) {
            const energizedInGroup = this.targetSync.targetIds
              .map(id => this.targets.find(item => item.id === id))
              .filter(item => item && item.energized).length;
            if (energizedInGroup === 1) this.targetSync.remaining = this.targetSync.window;
          }
          return true;
        }

        energizeTargetsAt(tile, stance) {
          return this.targets.filter(target => {
            const targetTile = worldToTile(target.x, target.y);
            return !target.energized && targetTile.x === tile.x && targetTile.y === tile.y && this.energizeTarget(target, stance);
          });
        }

        energizeTargetsNear(x, y, radius) {
          return this.targets.filter(target =>
            !target.energized &&
            Math.hypot(x - target.x, y - target.y) < radius &&
            this.energizeTarget(target)
          );
        }

        update(dt) {
          for (const [index, timeLeft] of this.frozenHazards) {
            if (timeLeft > dt) {
              this.frozenHazards.set(index, timeLeft - dt);
              continue;
            }
            this.frozenHazards.delete(index);
            const hazard = this.hazards[index];
            hazard.active = true;
            hazard.frozen = false;
            for (const entry of hazard.cells) {
              this.mutateTile(entry.x, entry.y, "thaw-hazard", cell => { cell.hazard = true; });
            }
          }
          for (const hazard of this.hazards) {
            if (hazard.cycle === undefined || this.bridges.has(hazard.index) || this.frozenHazards.has(hazard.index)) continue;
            hazard.cycleTime = (hazard.cycleTime + dt) % hazard.cycle;
            const active = hazard.cycleTime < hazard.activeFor;
            if (active === hazard.active) continue;
            hazard.active = active;
            for (const { cell } of hazard.cells) this.refreshCell(cell);
          }
          for (let index = this.pillars.length - 1; index >= 0; index--) {
            const pillar = this.pillars[index];
            pillar.remaining -= dt;
            if (pillar.remaining > 0) continue;
            this.removeCollider(pillar.collider);
            this.pillars.splice(index, 1);
          }
          for (const wisp of this.wisps) {
            if (wisp.frozen) {
              wisp.frozenFor -= dt;
              if (wisp.frozenFor <= 0) {
                wisp.frozen = false;
                wisp.frozenFor = 0;
                this.removeCollider(wisp.stoneCollider);
                wisp.stoneCollider = null;
              }
              continue;
            }
            const nextBounds = {
              x: wisp.x + wisp.direction * wisp.speed * dt,
              y: wisp.y,
              w: wisp.w,
              h: wisp.h
            };
            const pillar = this.pillars.find(item => item.collider.active && overlaps(nextBounds, item.collider));
            if (pillar) {
              const leftSide = wisp.x + wisp.w / 2 < pillar.collider.x + pillar.collider.w / 2;
              wisp.direction = leftSide ? -1 : 1;
            } else {
              wisp.x = nextBounds.x;
            }
            if (wisp.x <= wisp.minX || wisp.x + wisp.w >= wisp.maxX) {
              wisp.x = Math.max(wisp.minX, Math.min(wisp.maxX - wisp.w, wisp.x));
              wisp.direction *= -1;
            }
          }
          for (const geyser of this.geysers) {
            geyser.cycleTime = (geyser.cycleTime + dt) % geyser.cycle;
            geyser.active = !geyser.capped && geyser.cycleTime < geyser.activeFor;
          }
          if (this.targetSync) {
            const synced = this.targetSync.targetIds
              .map(id => this.targets.find(target => target.id === id))
              .filter(target => target && target.energized);
            if (synced.length === 0 || synced.length === this.targetSync.targetIds.length) {
              this.targetSync.remaining = 0;
            } else {
              this.targetSync.remaining = Math.max(0, this.targetSync.remaining - dt);
              if (this.targetSync.remaining === 0) {
                for (const target of synced) {
                  const tile = worldToTile(target.x, target.y);
                  this.mutateTile(tile.x, tile.y, "sync-window-expired", () => { target.energized = false; });
                }
              }
            }
          }
        }

        attachTarget(target, present) {
          const tile = worldToTile(target.x, target.y);
          this.mutateTile(tile.x, tile.y, present ? "place-target" : "move-target", cell => {
            if (present && !cell.targets.includes(target)) cell.targets.push(target);
            if (!present) cell.targets = cell.targets.filter(item => item !== target);
            cell.rune = cell.targets.some(item => item.kind === "rune");
          });
        }

        swapRune(target, newPosition, safePlayerPosition) {
          const rune = this.runeAt(target);
          if (!rune || !safePlayerPosition) return null;
          const oldPosition = [rune.x, rune.y];
          this.attachTarget(rune, false);
          rune.x = newPosition.x;
          rune.y = newPosition.y;
          this.runePosition[0] = rune.x;
          this.runePosition[1] = rune.y;
          this.attachTarget(rune, true);
          return { oldPosition, playerPosition: safePlayerPosition };
        }
      }

      let state = "MENU";
      let level = 0;
      let realm = REALM.moon;
      const TARGET_SCORE = 100;
      const TERRAIN_ALTERATION_SCORE = 10;
      const CLEAR_BONUS_PER_SECOND = 10;
      const FIZZLE_SCORE_PENALTY = 5;
      const FIZZLE_TIME_PENALTY = 3;
      let stageTimeLeft = levels[0].timeLimit;
      let score = 0;
      let lastClearBonus = 0;
      let loseReason = "";
      let levelTimer = 0;
      let elapsed = 0;
      let lastTime = 0;
      let pulse = 0;
      let particles = [];
      let spellEffects = [];
      let spellBolts = [];
      let tileFlashes = [];
      let screenShake = 0;
      let selectedSpell = 0;
      const terrain = new TerrainManager(WORLD_COLS, WORLD_ROWS);
      const player = new Player(70, 430, 25, 38);

      function loadLevel(index) {
        if (!Number.isInteger(index) || index < 0 || index >= levels.length) {
          throw new RangeError(`Unknown level index: ${index}`);
        }
        const config = levels[index];
        if (!config.spawnPoint || !Number.isFinite(config.spawnPoint.x) || !Number.isFinite(config.spawnPoint.y) ||
            !Number.isFinite(config.timeLimit) || config.timeLimit <= 0 ||
            !config.tileMap || !Array.isArray(config.tileMap.platforms) ||
            !Array.isArray(config.targets) || config.targets.length === 0 ||
            !Array.isArray(config.hazards)) {
          throw new Error(`Level ${index} has an incomplete configuration`);
        }
        if (!Array.isArray(config.allowedSpells) || config.allowedSpells.length === 0 ||
            config.allowedSpells.some(spell => !Number.isInteger(spell) || spell < 0 || spell >= SPELLS.length)) {
          throw new Error(`Level ${index} must allow at least one valid spell`);
        }
        if (config.targetSync &&
            (!Array.isArray(config.targetSync.targetIds) || config.targetSync.targetIds.length < 2 ||
             config.targetSync.targetIds.some(id => !Number.isInteger(id) || id < 0 || id >= config.targets.length) ||
             !Number.isFinite(config.targetSync.window) || config.targetSync.window <= 0)) {
          throw new Error(`Level ${index} has an invalid target sync configuration`);
        }
        if (config.runeTargetIds &&
            (!Array.isArray(config.runeTargetIds) ||
             config.runeTargetIds.some(id => !Number.isInteger(id) || id < 0 || id >= config.targets.length))) {
          throw new Error(`Level ${index} has invalid rune targets`);
        }
        if (config.targetRules &&
            (!Array.isArray(config.targetRules) || config.targetRules.length > config.targets.length ||
             config.targetRules.some(rule => !rule ||
               (rule.requiredSpell !== undefined &&
                (!Number.isInteger(rule.requiredSpell) || !config.allowedSpells.includes(rule.requiredSpell))) ||
               (rule.requiresFrozenWisp && (!Array.isArray(config.wisps) || config.wisps.length === 0)) ||
               (rule.requiresBridgedHazard !== undefined &&
                (!Number.isInteger(rule.requiresBridgedHazard) || rule.requiresBridgedHazard < 0 ||
                 rule.requiresBridgedHazard >= config.hazards.length))))) {
          throw new Error(`Level ${index} has invalid target requirements`);
        }
        if (config.earthPillars &&
            (!Number.isFinite(config.earthPillars.height) || config.earthPillars.height <= 0 ||
             !Number.isFinite(config.earthPillars.duration) || config.earthPillars.duration <= 0 ||
             !Number.isInteger(config.earthPillars.maxActive) || config.earthPillars.maxActive <= 0)) {
          throw new Error(`Level ${index} has an invalid Earth Pillar configuration`);
        }
        level = index;
        player.reset(config.spawnPoint.x, config.spawnPoint.y);
        realm = REALM.moon;
        stageTimeLeft = config.timeLimit;
        lastClearBonus = 0;
        levelTimer = 0;
        loseReason = "";
        particles = [];
        spellEffects = [];
        spellBolts = [];
        tileFlashes = [];
        screenShake = 0;
        terrain.load(config);
        selectedSpell = config.allowedSpells[0];
        state = "PLAYING";
        input.clear();
      }

      function resetGame() {
        score = 0;
        loadLevel(0);
      }

      function setState(next) {
        if (next !== state && next === "WIN") soundFX.play("win");
        if (next !== state && next === "LOSE") soundFX.play("defeat");
        state = next;
        if (next !== "PLAYING") spellBolts = [];
        input.clear();
      }

      function applyFizzlePenalty() {
        score = Math.max(0, score - FIZZLE_SCORE_PENALTY);
        stageTimeLeft = Math.max(0, stageTimeLeft - FIZZLE_TIME_PENALTY);
        if (stageTimeLeft === 0) {
          loseReason = "TIMEOUT";
          setState("LOSE");
        }
      }

      function switchRealm() {
        if (state !== "PLAYING") return;
        realm = 1 - realm;
        soundFX.play("realm", realm);
        burst(player.x + player.w / 2, player.y + player.h / 2, realm ? "#ff9b59" : "#b9a2ff", 14);
      }

      function castSpell() {
        if (state !== "PLAYING") return;
        if (player.spellCooldown > 0) {
          soundFX.play("fizzle");
          applyFizzlePenalty();
          return;
        }
        const targetTile = player.getSpellTargetTile(input.mouse);
        player.faceTowardTile(targetTile);
        player.syncTiles(input.mouse);
        const target = tileCenter(player.spellTargetTile.x, player.spellTargetTile.y);
        const spell = SPELLS[selectedSpell];
        player.castTimer = .42;
        player.spellCooldown = SPELL_CAST_COOLDOWN;
        soundFX.play(["castEarth", "castFrost", "castVoid"][selectedSpell]);
        const start = {
          x: player.x + player.w / 2 + player.facing * 12,
          y: player.y + player.h / 2 - 3
        };
        const distance = Math.hypot(target.x - start.x, target.y - start.y);
        spellBolts.push({
          x: start.x,
          y: start.y,
          startX: start.x,
          startY: start.y,
          targetX: target.x,
          targetY: target.y,
          tile: { ...targetTile },
          stance: selectedSpell,
          color: spell.color,
          elapsed: 0,
          duration: Math.max(.1, Math.min(.38, distance / 2300))
        });
      }

      function selectStance(index) {
        if (!levels[level].allowedSpells.includes(index)) return;
        if (selectedSpell === index) return;
        selectedSpell = index;
        soundFX.play("stance", index);
      }

      function cycleStance(direction) {
        const allowed = levels[level].allowedSpells;
        const current = allowed.indexOf(selectedSpell);
        selectStance(allowed[(current + direction + allowed.length) % allowed.length]);
      }

      function impactSpellBolt(bolt) {
        const targetTile = bolt.tile;
        const spell = SPELLS[bolt.stance];
        const targetBounds = {
          x: targetTile.x * TILE_SIZE,
          y: targetTile.y * TILE_SIZE,
          w: TILE_SIZE,
          h: TILE_SIZE
        };
        const stage = levels[level];
        const start = { x: player.x + player.w / 2, y: player.y + player.h / 2 };
        const targetCenter = tileCenter(targetTile.x, targetTile.y);
        const barrier = stage.targetBarrier;
        const barrierHazard = barrier && terrain.hazards[barrier.hazardIndex];
        const blockedByHazard = barrierHazard && barrierHazard.active &&
          start.x < barrierHazard.x && targetCenter.x > barrierHazard.x + barrierHazard.w &&
          bolt.stance !== barrier.bypassSpell;
        const targetAtTile = terrain.targets.find(target => {
          const targetPosition = worldToTile(target.x, target.y);
          return targetPosition.x === targetTile.x && targetPosition.y === targetTile.y;
        });
        const blockedByTargetRule = targetAtTile && !terrain.canEnergizeTarget(targetAtTile, bolt.stance);
        const rune = bolt.stance === 2 ? terrain.runeAt(targetTile) : null;
        const safeSwapPosition = rune ? terrain.findSafeSwapPosition(rune, player, realm) : null;
        const blockedBySwap = !!rune && !safeSwapPosition;
        const blockedByEruptingGeyser = bolt.stance === 2 && terrain.geysers.some(geyser => {
          if (!geyser.active) return false;
          const plume = terrain.geyserBounds(geyser);
          return overlaps(targetBounds, plume) || overlaps(player, plume);
        });
        const blocked = terrain.isSpellBlockedByWall(start, targetCenter, targetTile) ||
          blockedByHazard || blockedBySwap || blockedByTargetRule || blockedByEruptingGeyser;
        const energizedTargets = blocked ? [] : terrain.energizeTargetsAt(targetTile, bolt.stance);
        let activated = energizedTargets.length > 0;
        let terrainAlterations = 0;
        if (activated) {
          for (const target of energizedTargets) burst(target.x, target.y, spell.color, 16);
          soundFX.play("activate");
        }
        if (!blocked && bolt.stance === 0) {
          const hazardIndex = terrain.hazards.findIndex(hazard => hazard.active && overlaps(targetBounds, hazard));
          if (hazardIndex >= 0) {
            const bridged = terrain.bridgeHazard(hazardIndex, targetTile);
            if (bridged) terrainAlterations++;
            activated = bridged || activated;
            if (bridged) soundFX.play("activate");
            const [x, y, w] = stage.hazards[hazardIndex];
            burst(x + w / 2, y, spell.color, 18);
          } else {
            const wallIndex = terrain.walls.findIndex(wall => wall.active && overlaps(targetBounds, wall));
            if (wallIndex >= 0) {
              const broken = terrain.breakWall(wallIndex);
              if (broken) terrainAlterations++;
              activated = broken || activated;
              if (broken) soundFX.play("shatter");
              const [x, y, w, h] = stage.tileMap.crackedWalls[wallIndex];
              burst(x + w / 2, y + h / 2, spell.color, 22);
            } else if (stage.earthPillars && terrain.raiseEarthPillar(targetTile, stage.earthPillars.duration)) {
              terrainAlterations++;
              activated = true;
              soundFX.play("activate");
              burst(targetBounds.x + targetBounds.w / 2, targetBounds.y + targetBounds.h / 2, spell.color, 16);
            }
          }
        } else if (!blocked && bolt.stance === 1) {
          terrain.hazards.forEach((hazard, index) => {
            if (hazard.active && overlaps(targetBounds, hazard) && terrain.freezeHazard(index, FROST_BIND_DURATION)) {
              terrainAlterations++;
              activated = true;
            }
          });
          terrain.wisps.forEach(wisp => {
            if (overlaps(targetBounds, wisp) && terrain.freezeWisp(wisp, FROST_BIND_DURATION)) {
              terrainAlterations++;
              activated = true;
            }
          });
          terrain.geysers.forEach(geyser => {
            if (overlaps(targetBounds, terrain.geyserBounds(geyser)) && terrain.capGeyser(geyser)) {
              terrainAlterations++;
              activated = true;
            }
          });
          if (activated) soundFX.play("activate");
        } else if (!blocked) {
          const swapResult = terrain.swapRune(targetTile, start, safeSwapPosition);
          if (swapResult) {
            terrainAlterations++;
            activated = true;
            player.x = swapResult.playerPosition.x;
            player.y = swapResult.playerPosition.y;
            player.vx = 0;
            player.vy = 0;
            player.grounded = false;
            player.syncTiles(input.mouse);
            burst(start.x, start.y, spell.color, 24);
            burst(swapResult.oldPosition[0], swapResult.oldPosition[1], spell.color, 24);
            soundFX.play("activate");
          }
        }
        score += energizedTargets.length * TARGET_SCORE + terrainAlterations * TERRAIN_ALTERATION_SCORE;
        if (!activated) {
          soundFX.play("fizzle");
          applyFizzlePenalty();
        }
        spellEffects.push({ x: bolt.targetX, y: bolt.targetY, color: bolt.color, stance: bolt.stance, life: .65, maxLife: .65 });
        tileFlashes.push({ tile: { ...targetTile }, color: bolt.color, life: .28, maxLife: .28 });
        burst(bolt.targetX, bolt.targetY, bolt.color, 12);
        screenShake = Math.max(screenShake, 2.1);
      }

      function updateSpellBolts(dt) {
        const active = [];
        for (const bolt of spellBolts) {
          bolt.elapsed += dt;
          const progress = Math.min(1, bolt.elapsed / bolt.duration);
          bolt.x = bolt.startX + (bolt.targetX - bolt.startX) * progress;
          bolt.y = bolt.startY + (bolt.targetY - bolt.startY) * progress - Math.sin(progress * Math.PI) * 10;
          if (progress >= 1) impactSpellBolt(bolt);
          else active.push(bolt);
        }
        spellBolts = active;
      }

      function beginLevelClear() {
        if (state !== "PLAYING" || !terrain.allTargetsEnergized) return;
        lastClearBonus = Math.floor(Math.max(0, stageTimeLeft)) * CLEAR_BONUS_PER_SECOND;
        score += lastClearBonus;
        levelTimer = 1.15;
        setState("LEVEL_CLEAR");
      }

      function handleInput() {
        if (input.wasPressed("KeyR")) {
          resetGame();
          return;
        }
        if (input.wasPressed("Enter")) activate();
        if (input.mousePressed) {
          if (state === "MENU" || state === "LOSE" || state === "WIN") activate();
          else if (state === "PLAYING") castSpell();
        }
        if (state !== "PLAYING") return;

        for (let i = 0; i < SPELLS.length; i++) {
          if (input.wasPressed(`Digit${i + 1}`) || input.wasPressed(`Numpad${i + 1}`)) selectStance(i);
        }
        if (input.wasPressed("KeyQ")) cycleStance(-1);
        if (input.wasPressed("KeyF")) cycleStance(1);
        if (input.wasPressed("KeyE") || input.wasPressed("ShiftLeft") || input.wasPressed("ShiftRight")) switchRealm();
        if (input.wasPressed("Space")) castSpell();
        if (input.wasPressed("KeyW") || input.wasPressed("ArrowUp")) player.jump();
      }

      function burst(x, y, color, count) {
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 35 + Math.random() * 145;
          particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .45, max: .8, color, size: 2 + Math.random() * 3 });
        }
      }

      function update(dt) {
        elapsed += dt;
        pulse += dt;
        handleInput();
        updateSpellBolts(dt);
        if (state === "PLAYING" && terrain.allTargetsEnergized) beginLevelClear();
        screenShake = Math.max(0, screenShake - dt * 24);
        tileFlashes = tileFlashes.filter(flash => flash.life > 0);
        for (const flash of tileFlashes) flash.life -= dt;
        player.castTimer = Math.max(0, player.castTimer - dt);
        terrain.update(dt);
        if (state === "PLAYING") {
          stageTimeLeft -= dt;
          if (stageTimeLeft <= 0) {
            loseReason = "TIMEOUT";
            setState("LOSE");
            return;
          }
        }
        if (state === "LEVEL_CLEAR") {
          levelTimer -= dt;
          if (levelTimer <= 0) {
            if (level === levels.length - 1) setState("WIN");
            else loadLevel(level + 1);
          }
        }
        if (state !== "PLAYING") return;

        if (!player.update(dt, input, terrain, realm)) {
          loseReason = "HAZARD";
          setState("LOSE");
          return;
        }
        const activatedTargets = terrain.energizeTargetsNear(player.x + player.w / 2, player.y + player.h / 2, 30);
        score += activatedTargets.length * TARGET_SCORE;
        for (const target of activatedTargets) {
          burst(target.x, target.y, "#f4d77e", 24);
          soundFX.play("activate");
        }
        if (terrain.allTargetsEnergized) beginLevelClear();
        particles = particles.filter(p => p.life > 0);
        for (const p of particles) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 170 * dt;
          p.life -= dt;
        }
        spellEffects = spellEffects.filter(effect => effect.life > 0);
        for (const effect of spellEffects) effect.life -= dt;
      }

      function rect(x, y, w, h, color) {
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
      }

      function text(value, x, y, size, color, align = "center") {
        ctx.textAlign = align;
        ctx.textBaseline = "middle";
        ctx.font = `bold ${size}px Georgia, serif`;
        ctx.fillStyle = color;
        ctx.fillText(value, x, y);
      }

      class Renderer {
        render() {
          ctx.save();
          if (screenShake > 0) {
            ctx.translate(
              Math.sin(elapsed * 83) * screenShake,
              Math.cos(elapsed * 71) * screenShake * .55
            );
          }
          this.drawBackground();
          const stage = levels[level];
          for (const platform of stage.tileMap.platforms) {
            if (platform[4] === -1) this.drawGround(platform);
            else this.drawStone(platform);
          }
          for (const wall of stage.tileMap.permanentWalls || []) this.drawStone([...wall, -1]);
          this.drawCrackedWalls(stage.tileMap.crackedWalls || []);
          stage.hazards.forEach((hazard, index) => {
            const cycle = (stage.hazardCycles || []).find(item => item.hazardIndex === index);
            if (terrain.bridges.has(index)) this.drawBridge(hazard);
            else if (terrain.frozenHazards.has(index)) this.drawFrozenHazard(hazard);
            else if (cycle) this.drawCyclingTrench(hazard, terrain.hazards[index]);
            else if (hazard[4] === -1 || hazard[4] === realm) this.drawChasm(hazard);
          });
          this.drawEarthPillars();
          this.drawDynamicHazards();
          this.drawBriarVines();
          this.drawPuzzleGuide();
          this.drawPortal(stage.portal);
          this.drawTargetTether();
          for (const target of terrain.targets) this.drawArcaneTarget(target);
          this.drawTileFlashes();
          this.drawSpellBolts();
          this.drawSpellEffects();
          this.drawTargetTile();
          this.drawParticles();
          if (state === "PLAYING" || state === "LEVEL_CLEAR") this.drawWizard();
          ctx.restore();
          if (state === "PLAYING" || state === "LEVEL_CLEAR") this.drawHud();
          if (state === "MENU") this.drawOverlay("WIZARD SWITCH", "Target +100 · terrain +10 · clear +10/s · fizzle −5/−3s", "PRESS ENTER OR CLICK TO BEGIN");
          if (state === "LEVEL_CLEAR") this.drawOverlay("REALM CONQUERED", `Time bonus +${lastClearBonus} points · The veil parts.`, "PREPARING NEXT CHAMBER");
          if (state === "WIN") this.drawOverlay("THE VEIL IS MENDED", `Final score: ${score} · all targets energized.`, "PRESS ENTER TO PLAY AGAIN");
          if (state === "LOSE") {
            const timeout = loseReason === "TIMEOUT";
            this.drawOverlay(timeout ? "TIME EXPIRED" : "LOST TO THE VEIL", `${timeout ? "The chamber's magic has run out." : "An active hazard claims another wandering soul."} Score: ${score}`, "PRESS ENTER TO TRY AGAIN");
          }
        }

        drawBackground() {
          const hot = realm === REALM.ember && state === "PLAYING";
          const sky = ctx.createLinearGradient(0, 0, 0, H);
          sky.addColorStop(0, hot ? "#281820" : "#15182a");
          sky.addColorStop(1, hot ? "#412126" : "#25203a");
          rect(-4, -4, W + 8, H + 8, "#11111c");
          ctx.fillStyle = sky;
          ctx.fillRect(-4, -4, W + 8, H + 8);
          for (let i = 0; i < 54; i++) {
            const sx = (i * 193 + 31) % W;
            const sy = (i * 83 + 21) % 290;
            rect(sx, sy, Math.sin(elapsed * 2 + i) > .25 ? 2 : 1, 2, hot ? "#ef9b7055" : "#ded3ff66");
          }
          ctx.fillStyle = hot ? "#1b1823" : "#1a1b2b";
          ctx.beginPath();
          ctx.moveTo(0, 360);
          for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 300 + Math.sin(x * .018) * 35 + (x % 3) * 7);
          ctx.lineTo(W, H);
          ctx.lineTo(0, H);
          ctx.closePath();
          ctx.fill();
          this.drawCrackedWall(42, 211, 88, 174);
          this.drawCrackedWall(280, 248, 105, 124);
          this.drawCrackedWall(520, 195, 82, 189);
          this.drawCrackedWall(794, 227, 108, 157);
          rect(0, 0, W, 8, "#080912");
        }

        drawCrackedWall(x, y, w, h) {
          rect(x, y, w, h, "#171724");
          rect(x + 5, y + 5, w - 10, h - 5, "#20202d");
          for (let row = y + 23; row < y + h; row += 26) {
            rect(x + 3, row, w - 6, 2, "#11121d");
            const offset = Math.floor((row - y) / 26) % 2 ? 11 : 29;
            for (let col = x + offset; col < x + w; col += 42) rect(col, row - 20, 2, 22, "#11121d");
          }
          ctx.strokeStyle = "#0e1019";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x + w * .62, y + 14);
          ctx.lineTo(x + w * .52, y + 39);
          ctx.lineTo(x + w * .7, y + 58);
          ctx.lineTo(x + w * .43, y + 82);
          ctx.lineTo(x + w * .55, y + 103);
          ctx.lineTo(x + w * .35, y + 127);
          ctx.stroke();
          rect(x + 9, y + h - 8, w - 18, 4, "#11121d");
        }

        drawGround([x, y, w, h]) {
          rect(x, y, w, h, "#33313e");
          rect(x, y, w, 7, "#77707a");
          rect(x, y + 7, w, 4, "#514c5a");
          for (let tile = x; tile < x + w; tile += TILE_SIZE) {
            rect(tile, y + 12, 2, Math.min(h - 12, 27), "#211f2b");
            rect(tile + 5, y + 16, Math.min(20, x + w - tile - 5), 2, "#494552");
            rect(tile + 31, y + 34, 12, 3, "#292733");
            rect(tile + 12, y + h - 9, 24, 3, "#24222d");
          }
        }

        drawStone([x, y, w, h, phase]) {
          const active = phase === -1 || phase === realm;
          const base = phase === REALM.ember ? "#754342" : "#45445f";
          ctx.globalAlpha = active ? 1 : .24;
          rect(x, y, w, h, base);
          rect(x, y, w, 5, phase === REALM.ember ? "#ffad69" : "#c2b1ff");
          rect(x + 4, y + 9, w - 8, 2, "#17172388");
          for (let block = x + 18; block < x + w; block += 42) {
            rect(block, y + 7, 2, h - 7, "#292735");
            rect(block - 11, y + h - 7, 16, 2, "#77707a66");
          }
          ctx.globalAlpha = 1;
        }

        drawBriar(x, y, length, direction) {
          const step = 10;
          ctx.strokeStyle = "#283b31";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (let i = step; i <= length; i += step) {
            ctx.lineTo(x + i, y + Math.sin(i * .15) * 3);
          }
          ctx.stroke();
          ctx.strokeStyle = "#607448";
          ctx.lineWidth = 2;
          for (let i = 8; i < length; i += 16) {
            const px = x + i;
            const py = y + Math.sin(i * .15) * 3;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + direction * 5, py - 8);
            ctx.lineTo(px + direction * 11, py - 12);
            ctx.moveTo(px + 2, py + 1);
            ctx.lineTo(px - direction * 4, py + 7);
            ctx.stroke();
            rect(px + direction * 9, py - 14, 3, 3, "#9a7951");
          }
        }

        drawBriarVines() {
          this.drawBriar(34, 473, 74, 1);
          this.drawBriar(246, 475, 62, -1);
          this.drawBriar(824, 473, 82, -1);
        }

        drawChasm([x, y, w, h]) {
          rect(x - 6, y - 7, w + 12, h + 13, "#11111a");
          rect(x - 3, y - 4, w + 6, 4, "#63504a");
          ctx.fillStyle = "#451e28";
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 5, y + h + 3);
          ctx.lineTo(x + w - 5, y + h + 3);
          ctx.lineTo(x + w, y);
          ctx.closePath();
          ctx.fill();
          rect(x + 5, y + 5 + Math.sin(pulse * 5) * 2, w - 10, Math.max(4, h - 7), "#e85e3e");
          rect(x + 9, y + 7, Math.max(5, w - 20), 3, "#ffc16b");
          for (let ember = x + 7; ember < x + w - 4; ember += 13) {
            rect(ember, y + h - 4 + Math.sin(pulse * 4 + ember) * 2, 3, 3, "#ffd17c");
          }
        }

        drawCyclingTrench([x, y, w, h], hazard) {
          if (hazard.active) {
            this.drawChasm([x, y, w, h]);
            return;
          }
          const warning = hazard.cycleTime > hazard.cycle - hazard.telegraph;
          rect(x - 6, y - 7, w + 12, h + 13, "#11111a");
          rect(x - 3, y - 4, w + 6, 4, "#51434a");
          rect(x, y, w, h, "#211820");
          rect(x + 6, y + h - 12, w - 12, 5, warning ? "#b35d36" : "#46262b");
          if (warning) {
            ctx.globalAlpha = .45 + Math.sin(pulse * 13) * .2;
            rect(x + 7, y + 3, w - 14, 3, "#ffad59");
            ctx.globalAlpha = 1;
          }
        }

        drawBridge([x, y, w, h, phase]) {
          const deckY = phase === -1 ? y : y - 4;
          rect(x - 5, deckY, w + 10, 11, "#322b30");
          rect(x - 4, deckY, w + 8, 4, "#ffc06d");
          for (let plank = x; plank < x + w; plank += 12) {
            rect(plank, deckY + 3, 9, 6, "#765843");
            rect(plank + 1, deckY + 4, 7, 2, "#c18a56");
          }
          rect(x - 2, deckY + 9, w + 4, 3, "#211d27");
        }

        drawFrozenHazard([x, y, w, h]) {
          rect(x - 6, y - 7, w + 12, h + 13, "#17232f");
          rect(x - 3, y - 4, w + 6, 4, "#76dce8");
          rect(x + 2, y + 2, w - 4, h - 2, "#438fa6");
          rect(x + 7, y + 5, w - 14, 4, "#b8f5f4");
          for (let shard = x + 7; shard < x + w - 5; shard += 14) {
            ctx.fillStyle = "#b8f5f4";
            ctx.beginPath();
            ctx.moveTo(shard, y + h);
            ctx.lineTo(shard + 4, y + h - 8);
            ctx.lineTo(shard + 8, y + h);
            ctx.fill();
          }
        }

        drawDynamicHazards() {
          for (const geyser of terrain.geysers) {
            const warning = !geyser.capped && !geyser.active &&
              geyser.cycleTime > geyser.cycle - (geyser.telegraph || 1.4);
            rect(geyser.x - 5, geyser.baseY - 5, geyser.w + 10, 8, "#3b3033");
            rect(geyser.x, geyser.baseY - 7, geyser.w, 5, geyser.capped ? "#8de5f0" : "#b66b4b");
            if (geyser.capped) {
              rect(geyser.x + 3, geyser.baseY - 12, geyser.w - 6, 6, "#79dce8");
              rect(geyser.x + geyser.w / 2 - 3, geyser.baseY - 19, 6, 8, "#c8ffff");
            } else if (geyser.active) {
              const bounds = terrain.geyserBounds(geyser);
              ctx.globalAlpha = .35;
              rect(bounds.x - 5, bounds.y, bounds.w + 10, bounds.h, "#ff6d3d");
              ctx.globalAlpha = 1;
              for (let flame = 0; flame < 3; flame++) {
                const width = geyser.w - flame * 10;
                const x = geyser.x + (geyser.w - width) / 2;
                const height = bounds.h * (1 - flame * .18);
                rect(x, geyser.baseY - height, width, height, ["#e54e32", "#ff9148", "#ffd278"][flame]);
              }
              rect(geyser.x + geyser.w / 2 - 3, bounds.y + 8, 6, Math.max(4, bounds.h - 14), "#fff0a3");
            } else if (warning) {
              const progress = 1 - (geyser.cycle - geyser.cycleTime) / (geyser.telegraph || 1.4);
              ctx.globalAlpha = .5 + Math.sin(pulse * 12) * .2;
              rect(geyser.x + 4, geyser.baseY - 12, geyser.w - 8, 5, "#ffad59");
              rect(geyser.x + geyser.w / 2 - 2, geyser.baseY - 18 - progress * 24, 4, 8, "#ffd27a");
              ctx.globalAlpha = 1;
            }
          }
          for (const wisp of terrain.wisps) {
            const cx = wisp.x + wisp.w / 2;
            const cy = wisp.y + wisp.h / 2;
            const color = wisp.frozen ? "#a5f5ff" : "#ff9c4c";
            if (wisp.frozen) {
              rect(wisp.x - 4, wisp.y + 4, wisp.w + 8, 8, "#3d8496");
              rect(wisp.x - 3, wisp.y + 4, wisp.w + 6, 3, "#bcffff");
            }
            ctx.save();
            ctx.shadowColor = color;
            ctx.shadowBlur = wisp.frozen ? 8 : 13;
            ctx.fillStyle = wisp.frozen ? "#70d7e8" : "#e55736";
            ctx.beginPath();
            ctx.arc(cx, cy, wisp.frozen ? 13 : 11 + Math.sin(pulse * 9) * 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
            rect(cx - 5, cy - 3, 3, 3, "#fff1bd");
            rect(cx + 2, cy - 3, 3, 3, "#fff1bd");
            rect(cx - 3, cy + 3, 6, 2, wisp.frozen ? "#eaffff" : "#ffdc8d");
            if (wisp.frozen) {
              ctx.strokeStyle = "#d4ffff";
              ctx.lineWidth = 2;
              ctx.strokeRect(wisp.x - 2, wisp.y - 2, wisp.w + 4, wisp.h + 4);
            } else {
              rect(wisp.direction > 0 ? wisp.x - 8 : wisp.x + wisp.w, cy - 2, 8, 4, "#ff663f");
            }
            ctx.restore();
          }
        }

        drawEarthPillars() {
          for (const { collider } of terrain.pillars) {
            const { x, y, w, h } = collider;
            rect(x, y, w, h, "#353440");
            rect(x + 4, y + 4, w - 8, h - 4, "#595766");
            rect(x, y, w, 4, "#c2a16b");
            for (let seam = y + 14; seam < y + h; seam += 14) {
              rect(x + 2, seam, w - 4, 2, "#292834");
            }
            rect(x + w / 2 - 1, y + 5, 2, h - 8, "#777484");
          }
        }

        drawTargetTether() {
          if (!terrain.targetSync) return;
          const targets = terrain.targetSync.targetIds
            .map(id => terrain.targets.find(target => target.id === id))
            .filter(Boolean);
          if (targets.length < 2) return;
          const [first, second] = targets;
          const progress = targets.filter(target => target.energized).length / targets.length;
          const endX = first.x + (second.x - first.x) * progress;
          const endY = first.y + (second.y - first.y) * progress;
          ctx.save();
          ctx.lineCap = "round";
          ctx.strokeStyle = "#534866";
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(first.x, first.y);
          ctx.lineTo(second.x, second.y);
          ctx.stroke();
          if (progress > 0) {
            ctx.strokeStyle = "#a7f5ff";
            ctx.shadowColor = "#7deaff";
            ctx.shadowBlur = 13;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(first.x, first.y);
            ctx.lineTo(endX, endY);
            ctx.stroke();
          }
          ctx.restore();
        }

        drawCrackedWalls(walls) {
          walls.forEach(([x, y, w, h], index) => {
            if (terrain.brokenWalls.has(index)) return;
            rect(x - 2, y + h - 5, w + 4, 5, "#211f2b");
            rect(x, y, w, h, "#45414c");
            rect(x + 3, y + 3, w - 6, h - 6, "#625a60");
            rect(x, y, w, 4, "#897a70");
            rect(x + 8, y + 9, w - 16, 2, "#3b3842");
            ctx.strokeStyle = "#28252e";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x + w * .62, y + 3);
            ctx.lineTo(x + w * .43, y + h * .38);
            ctx.lineTo(x + w * .7, y + h * .58);
            ctx.lineTo(x + w * .38, y + h - 4);
            ctx.stroke();
            rect(x + 4, y + h * .68, 6, 3, "#968477");
          });
        }

        drawWizard() {
          const casting = player.castTimer > 0;
          const castProgress = casting ? 1 - player.castTimer / .42 : 0;
          const idleBob = player.grounded && !player.crouching ? Math.sin(elapsed * 3.5) * 1.5 : 0;
          const castBob = casting ? Math.sin(castProgress * Math.PI) * 5 : 0;
          const x = Math.round(player.x);
          const y = Math.round(player.y + idleBob - castBob);
          const robe = realm === REALM.ember ? "#a94343" : "#554b91";
          const trim = realm === REALM.ember ? "#ffb46e" : "#d1c5ff";
          if (player.crouching) {
            rect(x + 2, y + 22, 22, 13, robe);
            rect(x + 7, y + 12, 12, 12, "#e5bd91");
            rect(x + 4, y + 11, 18, 4, trim);
            rect(x + 7, y + 5, 13, 7, "#362c49");
            rect(x + 11, y - 4, 5, 10, trim);
            rect(x + 8, y + 35, 5, 3, "#d5c1a0");
            rect(x + 17, y + 35, 5, 3, "#d5c1a0");
            rect(x + (player.facing > 0 ? 15 : 7), y + 16, 3, 3, "#241a27");
            return;
          }
          rect(x + 5, y + 15, 16, 20, robe);
          rect(x + 2, y + 32, 22, 6, "#252032");
          rect(x + 7, y + 7, 12, 12, "#e5bd91");
          rect(x + (player.facing > 0 ? 15 : 7), y + 11, 3, 3, "#241a27");
          rect(x + 4, y + 6, 18, 4, trim);
          rect(x + 7, y, 13, 7, "#362c49");
          rect(x + 11, y - 9, 5, 10, trim);
          if (casting) {
            const staffX = player.facing > 0 ? x + 25 : x - 5;
            rect(x + (player.facing > 0 ? 20 : 0), y + 18, 7, 4, "#e5bd91");
            rect(staffX + 1, y + 9, 3, 28, "#9c784f");
            rect(staffX - 2, y + 6, 9, 8, trim);
            ctx.globalAlpha = .55 + Math.sin(elapsed * 25) * .25;
            rect(staffX - 1, y + 3, 7, 7, SPELLS[selectedSpell].color);
            ctx.globalAlpha = 1;
          } else {
            rect(x + (player.facing > 0 ? 21 : 0), y + 20, 5, 4, trim);
          }
          rect(x + 8, y + 35, 5, 3, "#d5c1a0");
          rect(x + 17, y + 35, 5, 3, "#d5c1a0");
        }

        drawArcaneTarget(target) {
          const { x, y, energized, id } = target;
          const color = energized ? "#8dffc4" : SPELLS[id % SPELLS.length].color;
          const bob = energized ? 0 : Math.sin(pulse * 3 + id) * 5;
          ctx.save();
          ctx.translate(Math.round(x), Math.round(y + bob));
          ctx.rotate(Math.PI / 4);
          rect(-10, -10, 20, 20, energized ? "#39785a" : "#715a38");
          rect(-7, -7, 14, 14, color);
          rect(-3, -3, 6, 6, "#fff4c4");
          ctx.restore();
          ctx.globalAlpha = energized ? .3 : .22 + Math.sin(pulse * 4 + id) * .08;
          ctx.beginPath();
          ctx.arc(x, y + bob, 25, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.strokeRect(x - 17, y + bob - 17, 34, 34);
        }

        drawPortal([x, y]) {
          const ready = terrain.allTargetsEnergized;
          rect(x, y, 48, 62, ready ? "#e8cb7c" : "#655d67");
          rect(x + 7, y + 8, 34, 54, "#1a1826");
          rect(x + 13, y + 15, 22, 47, ready ? "#b894ff" : "#49424f");
          if (ready) {
            ctx.globalAlpha = .55 + Math.sin(pulse * 5) * .2;
            rect(x + 20, y + 20, 8, 38, "#ffe39b");
            ctx.globalAlpha = 1;
          }
          rect(x - 3, y - 5, 54, 7, ready ? "#f5dda0" : "#898088");
        }

        drawHud() {
          const { facingTile } = player;
          const sync = terrain.targetSync;
          rect(18, 16, 390, sync ? 130 : 100, "#0b0c16cc");
          text(levels[level].name, 34, 35, 14, "#eadab2", "left");
          text(`SCORE ${score}`, 390, 35, 13, "#f4d77e", "right");
          const targetsReady = terrain.energizedTargetCount === terrain.targets.length;
          const timerColor = stageTimeLeft < 15 ? "#ff8c70" : "#aaa1b1";
          text(`TARGETS ${terrain.energizedTargetCount}/${terrain.targets.length}   ·   ${level + 1} / ${levels.length}   ·   ${Math.ceil(stageTimeLeft)}s`, 34, 56, 11, targetsReady ? "#8dffc4" : timerColor, "left");
          const cooldown = player.spellCooldown > 0 ? `${player.spellCooldown.toFixed(1)}s` : "READY";
          text(`${SPELLS[selectedSpell].name} · F${facingTile.x + 1},${facingTile.y + 1} · ${cooldown}`, 34, 78, 10, SPELLS[selectedSpell].color, "left");
          if (sync) {
            const synced = sync.targetIds.filter(id => terrain.targets.some(target => target.id === id && target.energized)).length;
            const progress = synced / sync.targetIds.length;
            const timer = synced === 0 ? `READY · ${sync.window}s` : synced === sync.targetIds.length ? "LINKED" : `${sync.remaining.toFixed(1)}s LEFT`;
            text(`DUAL TARGET SYNC · ${timer}`, 34, 96, 10, "#a7f5ff", "left");
            rect(34, 105, 320, 7, "#343043");
            if (progress > 0) {
              ctx.save();
              ctx.shadowColor = "#7deaff";
              ctx.shadowBlur = 9;
              rect(34, 105, 320 * progress, 7, "#a7f5ff");
              ctx.restore();
            }
            text(`${synced}/${sync.targetIds.length}`, 390, 109, 9, "#d7fbff", "right");
            const guidance = level === 1
              ? "FROST WISP 3.5s · EARTH FLARE · VOID SWAP"
              : "FROST: WISPS 3.5s · CAP GEYSERS";
            text(guidance, 34, 125, 9, "#b8e9ee", "left");
          } else if (level === 0) {
            text("EARTH: BREAK 1-TILE DOOR → BRIDGE OR VOID SWAP", 34, 99, 9, "#d5c6a9", "left");
          }
          rect(778, 16, 164, 52, "#0b0c16cc");
          rect(791, 29, 18, 18, realm === REALM.ember ? "#ff9b59" : "#b9a2ff");
          text(realm === REALM.ember ? "EMBER REALM" : "MOON REALM", 820, 39, 12, "#eee5cf", "left");
        }

        drawPuzzleGuide() {
          if (level !== 0 || state !== "PLAYING") return;
          const wall = levels[0].tileMap.crackedWalls[0];
          const chasm = levels[0].hazards[0];
          const wallCleared = terrain.brokenWalls.has(0);
          const chasmCleared = terrain.bridges.has(0) || terrain.targets.some(target => target.energized);
          const earth = SPELLS[0].color;
          const voidColor = SPELLS[2].color;
          const stepOneAlpha = wallCleared ? .25 : .9;
          const stepTwoAlpha = wallCleared ? .9 : .25;

          [170, 235, 300].forEach((x, index) => {
            this.drawPuzzleArrow(x, 459, earth, index, stepOneAlpha);
          });
          [420, 465, 525, 585, 645, 705, 775].forEach((x, index) => {
            const color = x >= chasm[0] && x <= chasm[0] + chasm[2] ? voidColor : earth;
            this.drawPuzzleArrow(x, 466, color, index + 3, stepTwoAlpha);
          });

          this.drawPuzzleSpellIcon(wall[0] + wall[2] / 2, wall[1] - 25, 0, 1, wallCleared, 1);
          this.drawPuzzleSpellIcon(chasm[0] + chasm[2] / 2 - 18, chasm[1] - 31, 0, 2, chasmCleared, stepTwoAlpha);
          this.drawPuzzleSpellIcon(chasm[0] + chasm[2] / 2 + 18, chasm[1] - 31, 2, 2, chasmCleared, stepTwoAlpha);
        }

        drawPuzzleArrow(x, y, color, phase, alpha) {
          const bob = Math.sin(pulse * 4 + phase) * 2;
          ctx.save();
          ctx.translate(Math.round(x), Math.round(y + bob));
          ctx.globalAlpha = alpha * (.72 + Math.sin(pulse * 5 + phase) * .18);
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.shadowColor = color;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(-8, 0);
          ctx.lineTo(8, 0);
          ctx.lineTo(2, -6);
          ctx.moveTo(8, 0);
          ctx.lineTo(2, 6);
          ctx.stroke();
          ctx.restore();
        }

        drawPuzzleSpellIcon(x, y, spellIndex, step, complete, visibility) {
          const color = complete ? "#8dffc4" : SPELLS[spellIndex].color;
          const bob = Math.sin(pulse * 3 + step + spellIndex) * 2;
          const glow = .75 + Math.sin(pulse * 5 + spellIndex) * .2;
          ctx.save();
          ctx.translate(Math.round(x), Math.round(y + bob));
          ctx.globalAlpha = visibility * glow;
          ctx.shadowColor = color;
          ctx.shadowBlur = 12 + glow * 5;
          ctx.fillStyle = "#111321";
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.fillStyle = color;
          if (spellIndex === 0) {
            ctx.beginPath();
            ctx.moveTo(-8, 6);
            ctx.lineTo(-3, -4);
            ctx.lineTo(0, 1);
            ctx.lineTo(4, -7);
            ctx.lineTo(9, 6);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.rotate(Math.PI / 4);
            rect(-5, -5, 10, 10, color);
            rect(-2, -2, 4, 4, "#fff4c4");
          }
          text(String(step), -16, -14, 9, color);
          if (complete) {
            ctx.strokeStyle = "#d9ffe9";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(5, 7);
            ctx.lineTo(8, 10);
            ctx.lineTo(13, 3);
            ctx.stroke();
          }
          ctx.restore();
        }

        drawTargetTile() {
          if (state !== "PLAYING") return;
          const { x: tileX, y: tileY } = player.spellTargetTile;
          const target = tileCenter(tileX, tileY);
          ctx.strokeStyle = SPELLS[selectedSpell].color;
          ctx.lineWidth = 2;
          ctx.globalAlpha = player.spellCooldown > 0 ? .35 : .9;
          ctx.strokeRect(tileX * TILE_SIZE + 2, tileY * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          rect(target.x - 2, target.y - 2, 4, 4, SPELLS[selectedSpell].color);
          ctx.strokeRect(target.x - 7, target.y - 7, 14, 14);
          ctx.globalAlpha = 1;
        }

        drawTileFlashes() {
          for (const flash of tileFlashes) {
            const alpha = flash.life / flash.maxLife;
            const x = flash.tile.x * TILE_SIZE;
            const y = flash.tile.y * TILE_SIZE;
            ctx.globalAlpha = alpha * .32;
            rect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, flash.color);
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = flash.color;
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
          ctx.globalAlpha = 1;
        }

        drawSpellBolts() {
          for (const bolt of spellBolts) {
            ctx.strokeStyle = bolt.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(bolt.x - (bolt.targetX - bolt.startX) * .035, bolt.y - (bolt.targetY - bolt.startY) * .035);
            ctx.lineTo(bolt.x, bolt.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(bolt.x, bolt.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = bolt.color;
            ctx.fill();
            rect(bolt.x - 1, bolt.y - 1, 2, 2, "#fff5d5");
          }
        }

        drawSpellEffects() {
          for (const effect of spellEffects) {
            const progress = 1 - effect.life / effect.maxLife;
            ctx.globalAlpha = Math.max(0, 1 - progress);
            ctx.strokeStyle = effect.color;
            ctx.lineWidth = 3;
            const radius = 5 + progress * 24;
            if (effect.stance === 0) {
              ctx.strokeRect(effect.x - radius, effect.y - radius, radius * 2, radius * 2);
            } else if (effect.stance === 1) {
              ctx.beginPath();
              ctx.moveTo(effect.x, effect.y - radius);
              ctx.lineTo(effect.x + radius, effect.y);
              ctx.lineTo(effect.x, effect.y + radius);
              ctx.lineTo(effect.x - radius, effect.y);
              ctx.closePath();
              ctx.stroke();
            } else {
              ctx.beginPath();
              ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
              ctx.moveTo(effect.x - radius - 5, effect.y);
              ctx.lineTo(effect.x + radius + 5, effect.y);
              ctx.moveTo(effect.x, effect.y - radius - 5);
              ctx.lineTo(effect.x, effect.y + radius + 5);
              ctx.stroke();
            }
            rect(effect.x - 2, effect.y - 2, 4, 4, effect.color);
          }
          ctx.globalAlpha = 1;
        }

        drawParticles() {
          for (const particle of particles) {
            ctx.globalAlpha = Math.max(0, particle.life / particle.max);
            rect(particle.x, particle.y, particle.size, particle.size, particle.color);
          }
          ctx.globalAlpha = 1;
        }

        drawOverlay(title, subtitle, action) {
          rect(0, 0, W, H, "#080911b8");
          rect(205, 142, 550, 250, "#151321");
          rect(205, 142, 550, 3, "#ad8c5c");
          rect(205, 389, 550, 3, "#ad8c5c");
          text(title, W / 2, 210, 38, "#efdfb9");
          text(subtitle, W / 2, 260, 17, "#c2b7c8");
          rect(366, 306, 228, 48, "#574361");
          rect(366, 306, 228, 3, "#d6b77c");
          text(action, W / 2, 332, 16, "#fff0c8");
        }
      }

      const renderer = new Renderer();
      renderer.render();

      function frame(now) {
        const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
        lastTime = now;
        update(dt);
        input.finishFrame();
        renderer.render();
        requestAnimationFrame(frame);
      }

      function activate() {
        if (state === "MENU" || state === "LOSE") {
          resetGame();
        } else if (state === "WIN") {
          level = 0;
          setState("MENU");
        }
      }

      requestAnimationFrame(frame);
    })();
