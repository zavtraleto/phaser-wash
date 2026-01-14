import Phaser from "phaser";

const CELL_SIZE = 4;
const CARD_WIDTH = 300;
const CARD_HEIGHT = 400;
const CONTROL_ZONE_HEIGHT = 150;
const DETACH_THRESHOLD = 0.5;

// Pressure mapping
const MIN_PRESSURE = 0.1;
const MAX_PRESSURE = 1.0;
const MIN_JET_WIDTH = 8;
const MAX_JET_WIDTH = 60;
const MIN_STRENGTH = 1;
const MAX_STRENGTH = 2;

interface DirtPiece {
  id: number;
  polygon: Phaser.Geom.Polygon;
  gridOffsetX: number;
  gridOffsetY: number;
  gridWidth: number;
  gridHeight: number;
  cells: boolean[][];
  initialCellCount: number;
  graphics: Phaser.GameObjects.Graphics;
  active: boolean;
}

export class WashScene extends Phaser.Scene {
  private cardX!: number;
  private cardY!: number;
  private controlZoneY!: number;

  private dirtPieces: DirtPiece[] = [];
  private selectedPieceIndex: number = -1;

  private isSpraying: boolean = false;
  private pressure: number = 0.5;
  private jetX: number = 0;
  private jetWidth: number = 20;
  private strength: number = 2;

  private jetGraphics!: Phaser.GameObjects.Graphics;
  private cardGraphics!: Phaser.GameObjects.Graphics;
  private controlZoneGraphics!: Phaser.GameObjects.Graphics;
  private debugText!: Phaser.GameObjects.Text;
  private highlightGraphics!: Phaser.GameObjects.Graphics;

  private cleanOverlay!: Phaser.GameObjects.Rectangle;
  private cleanText!: Phaser.GameObjects.Text;
  private isClean: boolean = false;

  constructor() {
    super({ key: "WashScene" });
  }

  create(): void {
    const { width, height } = this.scale;

    // Layout
    this.cardX = (width - CARD_WIDTH) / 2;
    this.cardY = 60;
    this.controlZoneY = height - CONTROL_ZONE_HEIGHT - 20;

    // Draw card background
    this.cardGraphics = this.add.graphics();
    this.cardGraphics.fillStyle(0xeeeeee, 1);
    this.cardGraphics.fillRect(this.cardX, this.cardY, CARD_WIDTH, CARD_HEIGHT);
    this.cardGraphics.lineStyle(2, 0x333333, 1);
    this.cardGraphics.strokeRect(
      this.cardX,
      this.cardY,
      CARD_WIDTH,
      CARD_HEIGHT
    );

    // Draw control zone
    this.controlZoneGraphics = this.add.graphics();
    this.controlZoneGraphics.fillStyle(0x3366aa, 0.3);
    this.controlZoneGraphics.fillRect(
      this.cardX,
      this.controlZoneY,
      CARD_WIDTH,
      CONTROL_ZONE_HEIGHT
    );
    this.controlZoneGraphics.lineStyle(2, 0x3366aa, 1);
    this.controlZoneGraphics.strokeRect(
      this.cardX,
      this.controlZoneY,
      CARD_WIDTH,
      CONTROL_ZONE_HEIGHT
    );

    // Highlight graphics for selected piece
    this.highlightGraphics = this.add.graphics();

    // Jet graphics (drawn on top)
    this.jetGraphics = this.add.graphics();

    // Generate dirt pieces
    this.generateDirtPieces();

    // Debug text
    this.debugText = this.add.text(10, 10, "", {
      fontSize: "12px",
      color: "#ffffff",
      backgroundColor: "#000000aa",
    });
    this.debugText.setDepth(100);

    // Clean overlay (hidden initially)
    this.cleanOverlay = this.add.rectangle(
      width / 2,
      height / 2,
      width,
      height,
      0x00aa00,
      0.8
    );
    this.cleanOverlay.setVisible(false);
    this.cleanOverlay.setDepth(200);
    this.cleanOverlay.setInteractive();
    this.cleanOverlay.on("pointerdown", () => this.restartScene());

    this.cleanText = this.add.text(
      width / 2,
      height / 2,
      "CLEAN!\nTap to restart",
      {
        fontSize: "32px",
        color: "#ffffff",
        align: "center",
      }
    );
    this.cleanText.setOrigin(0.5);
    this.cleanText.setVisible(false);
    this.cleanText.setDepth(201);

    // Input handling
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.isClean) return;
      if (this.isInControlZone(pointer.x, pointer.y)) {
        this.isSpraying = true;
        this.updateJetFromPointer(pointer);
      }
    });

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (this.isClean) return;
      if (this.isSpraying && pointer.isDown) {
        this.updateJetFromPointer(pointer);
      }
    });

    this.input.on("pointerup", () => {
      this.isSpraying = false;
      this.selectedPieceIndex = -1;
    });

    this.input.on("pointerupoutside", () => {
      this.isSpraying = false;
      this.selectedPieceIndex = -1;
    });
  }

  private isInControlZone(x: number, y: number): boolean {
    return (
      x >= this.cardX &&
      x <= this.cardX + CARD_WIDTH &&
      y >= this.controlZoneY &&
      y <= this.controlZoneY + CONTROL_ZONE_HEIGHT
    );
  }

  private updateJetFromPointer(pointer: Phaser.Input.Pointer): void {
    // Clamp X to card bounds
    this.jetX = Phaser.Math.Clamp(
      pointer.x,
      this.cardX,
      this.cardX + CARD_WIDTH
    );

    // Pressure from Y position in control zone (top = max, bottom = min)
    const relY = (pointer.y - this.controlZoneY) / CONTROL_ZONE_HEIGHT;
    const clampedRelY = Phaser.Math.Clamp(relY, 0, 1);
    this.pressure = Phaser.Math.Linear(MAX_PRESSURE, MIN_PRESSURE, clampedRelY);

    // Jet width: high pressure = narrow, low pressure = wide
    this.jetWidth = Phaser.Math.Linear(
      MIN_JET_WIDTH,
      MAX_JET_WIDTH,
      1 - this.pressure
    );

    // Strength: high pressure = strong
    this.strength = Math.floor(
      Phaser.Math.Linear(MIN_STRENGTH, MAX_STRENGTH, this.pressure)
    );
  }

  private generateDirtPieces(): void {
    // Grid-based placement to ensure full coverage
    const pieceSize = 120;
    const overlap = 40; // Pieces overlap by this amount
    const step = pieceSize - overlap;

    let id = 0;
    for (let y = this.cardY - 20; y < this.cardY + CARD_HEIGHT; y += step) {
      for (let x = this.cardX - 20; x < this.cardX + CARD_WIDTH; x += step) {
        const piece = this.createDirtPieceAt(id, x, y, pieceSize);
        if (piece) {
          this.dirtPieces.push(piece);
          id++;
        }
      }
    }
  }

  private createDirtPieceAt(
    id: number,
    x: number,
    y: number,
    size: number
  ): DirtPiece | null {
    // Add some random variation to size and position
    const sizeVariation = Phaser.Math.Between(-20, 30);
    const w = size + sizeVariation;
    const h = size + Phaser.Math.Between(-20, 30);
    const offsetX = Phaser.Math.Between(-15, 15);
    const offsetY = Phaser.Math.Between(-15, 15);

    // Create a convex polygon inside this rect
    const polygon = this.createConvexPolygon(x + offsetX, y + offsetY, w, h);
    const piece = this.rasterizeDirtPiece(id, polygon);
    return piece;
  }

  private createRandomDirtPiece(
    id: number,
    _placedRects: Phaser.Geom.Rectangle[]
  ): DirtPiece | null {
    const margin = -20; // Allow pieces to extend slightly beyond card edges
    const minSize = 120;
    const maxSize = 180;

    // No overlap checking - pieces can overlap freely for full coverage
    const w = Phaser.Math.Between(minSize, maxSize);
    const h = Phaser.Math.Between(minSize, maxSize);
    const x = Phaser.Math.Between(
      this.cardX + margin,
      this.cardX + CARD_WIDTH - margin - w
    );
    const y = Phaser.Math.Between(
      this.cardY + margin,
      this.cardY + CARD_HEIGHT - margin - h
    );

    // Create a convex polygon inside this rect
    const polygon = this.createConvexPolygon(x, y, w, h);
    const piece = this.rasterizeDirtPiece(id, polygon);
    return piece;
  }

  private createConvexPolygon(
    x: number,
    y: number,
    w: number,
    h: number
  ): Phaser.Geom.Polygon {
    // Create a simple convex shape (irregular hexagon-ish)
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = w / 2 - 4;
    const ry = h / 2 - 4;

    const numPoints = Phaser.Math.Between(5, 7);
    const points: { x: number; y: number }[] = [];

    for (let i = 0; i < numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2 - Math.PI / 2;
      const jitter = 0.7 + Math.random() * 0.3;
      points.push({
        x: cx + Math.cos(angle) * rx * jitter,
        y: cy + Math.sin(angle) * ry * jitter,
      });
    }

    return new Phaser.Geom.Polygon(points);
  }

  private rasterizeDirtPiece(
    id: number,
    polygon: Phaser.Geom.Polygon
  ): DirtPiece {
    const bounds = Phaser.Geom.Polygon.GetAABB(polygon);

    // Align to cell grid
    const gridOffsetX = Math.floor(bounds.x / CELL_SIZE) * CELL_SIZE;
    const gridOffsetY = Math.floor(bounds.y / CELL_SIZE) * CELL_SIZE;
    const gridWidth = Math.ceil((bounds.right - gridOffsetX) / CELL_SIZE);
    const gridHeight = Math.ceil((bounds.bottom - gridOffsetY) / CELL_SIZE);

    const cells: boolean[][] = [];
    let cellCount = 0;

    for (let gy = 0; gy < gridHeight; gy++) {
      cells[gy] = [];
      for (let gx = 0; gx < gridWidth; gx++) {
        const px = gridOffsetX + gx * CELL_SIZE + CELL_SIZE / 2;
        const py = gridOffsetY + gy * CELL_SIZE + CELL_SIZE / 2;
        const inside = Phaser.Geom.Polygon.Contains(polygon, px, py);
        cells[gy][gx] = inside;
        if (inside) cellCount++;
      }
    }

    const graphics = this.add.graphics();
    const piece: DirtPiece = {
      id,
      polygon,
      gridOffsetX,
      gridOffsetY,
      gridWidth,
      gridHeight,
      cells,
      initialCellCount: cellCount,
      graphics,
      active: true,
    };

    this.drawDirtPiece(piece);
    return piece;
  }

  private drawDirtPiece(piece: DirtPiece): void {
    piece.graphics.clear();
    if (!piece.active) return;

    // Draw remaining cells
    piece.graphics.fillStyle(0x553311, 1);
    for (let gy = 0; gy < piece.gridHeight; gy++) {
      for (let gx = 0; gx < piece.gridWidth; gx++) {
        if (piece.cells[gy][gx]) {
          const px = piece.gridOffsetX + gx * CELL_SIZE;
          const py = piece.gridOffsetY + gy * CELL_SIZE;
          piece.graphics.fillRect(px, py, CELL_SIZE, CELL_SIZE);
        }
      }
    }
  }

  private countRemainingCells(piece: DirtPiece): number {
    let count = 0;
    for (let gy = 0; gy < piece.gridHeight; gy++) {
      for (let gx = 0; gx < piece.gridWidth; gx++) {
        if (piece.cells[gy][gx]) count++;
      }
    }
    return count;
  }

  update(): void {
    this.jetGraphics.clear();
    this.highlightGraphics.clear();

    if (this.isSpraying && !this.isClean) {
      this.drawJet();
      this.processClean();
    }

    this.updateDebugText();
    this.checkWinCondition();
  }

  private drawJet(): void {
    const halfWidth = this.jetWidth / 2;
    const jetLeft = this.jetX - halfWidth;
    const jetRight = this.jetX + halfWidth;

    // Draw stream from control zone to card bottom
    const streamTop = this.cardY + CARD_HEIGHT;
    const streamBottom = this.controlZoneY;

    this.jetGraphics.fillStyle(0x4488ff, 0.6);
    this.jetGraphics.fillRect(
      jetLeft,
      streamTop,
      this.jetWidth,
      streamBottom - streamTop
    );

    // Draw footprint on card bottom edge
    this.jetGraphics.lineStyle(3, 0x00ffff, 1);
    this.jetGraphics.beginPath();
    this.jetGraphics.moveTo(jetLeft, this.cardY + CARD_HEIGHT);
    this.jetGraphics.lineTo(jetRight, this.cardY + CARD_HEIGHT);
    this.jetGraphics.strokePath();

    // Draw jet center line
    this.jetGraphics.lineStyle(1, 0xffffff, 0.5);
    this.jetGraphics.beginPath();
    this.jetGraphics.moveTo(this.jetX, streamTop);
    this.jetGraphics.lineTo(this.jetX, streamBottom);
    this.jetGraphics.strokePath();
  }

  private processClean(): void {
    const halfWidth = this.jetWidth / 2;
    const jetLeft = this.jetX - halfWidth;
    const jetRight = this.jetX + halfWidth;

    // Find the piece with the lowest contact front (closest to water source = highest Y in screen coords)
    let bestPieceIdx = -1;
    let bestFrontY = -1;

    for (let i = 0; i < this.dirtPieces.length; i++) {
      const piece = this.dirtPieces[i];
      if (!piece.active) continue;

      const frontY = this.getContactFrontY(piece, jetLeft, jetRight);
      if (frontY !== null && frontY > bestFrontY) {
        bestFrontY = frontY;
        bestPieceIdx = i;
      }
    }

    this.selectedPieceIndex = bestPieceIdx;

    if (bestPieceIdx >= 0) {
      const piece = this.dirtPieces[bestPieceIdx];
      this.highlightPiece(piece);
      this.erodeContactFront(piece, jetLeft, jetRight, bestFrontY);
      this.drawDirtPiece(piece);

      // Check detach
      const remaining = this.countRemainingCells(piece);
      const ratio = remaining / piece.initialCellCount;
      if (ratio <= 1 - DETACH_THRESHOLD) {
        this.detachPiece(piece);
      }
    }
  }

  private getContactFrontY(
    piece: DirtPiece,
    jetLeft: number,
    jetRight: number
  ): number | null {
    // Find the lowest (highest Y) dirty cell within jet footprint
    let lowestY: number | null = null;

    for (let gy = piece.gridHeight - 1; gy >= 0; gy--) {
      for (let gx = 0; gx < piece.gridWidth; gx++) {
        if (!piece.cells[gy][gx]) continue;

        const cellLeft = piece.gridOffsetX + gx * CELL_SIZE;
        const cellRight = cellLeft + CELL_SIZE;

        // Check if cell overlaps jet footprint horizontally
        if (cellRight > jetLeft && cellLeft < jetRight) {
          const cellY = piece.gridOffsetY + gy * CELL_SIZE + CELL_SIZE;
          if (lowestY === null || cellY > lowestY) {
            lowestY = cellY;
          }
        }
      }
    }

    return lowestY;
  }

  private erodeContactFront(
    piece: DirtPiece,
    jetLeft: number,
    jetRight: number,
    frontY: number
  ): void {
    // Erode cells at the contact front band (within 1 cell height of frontY)
    const bandThickness = CELL_SIZE * 2; // allow some tolerance
    let cellsToRemove = this.strength;

    for (let gy = piece.gridHeight - 1; gy >= 0 && cellsToRemove > 0; gy--) {
      const cellBottom = piece.gridOffsetY + gy * CELL_SIZE + CELL_SIZE;
      const cellTop = piece.gridOffsetY + gy * CELL_SIZE;

      // Only process cells at the contact front band
      if (cellBottom < frontY - bandThickness) continue;

      for (let gx = 0; gx < piece.gridWidth && cellsToRemove > 0; gx++) {
        if (!piece.cells[gy][gx]) continue;

        const cellLeft = piece.gridOffsetX + gx * CELL_SIZE;
        const cellRight = cellLeft + CELL_SIZE;

        if (cellRight > jetLeft && cellLeft < jetRight) {
          // Check if this cell is at the bottom edge (contact front) for its column
          const isAtFront = this.isCellAtContactFront(piece, gx, gy);
          if (isAtFront) {
            piece.cells[gy][gx] = false;
            cellsToRemove--;
          }
        }
      }
    }
  }

  private isCellAtContactFront(
    piece: DirtPiece,
    gx: number,
    gy: number
  ): boolean {
    // A cell is at contact front if there's no dirty cell below it in the same column
    for (let y = gy + 1; y < piece.gridHeight; y++) {
      if (piece.cells[y][gx]) {
        return false;
      }
    }
    return true;
  }

  private highlightPiece(piece: DirtPiece): void {
    this.highlightGraphics.lineStyle(2, 0xff0000, 1);
    const bounds = Phaser.Geom.Polygon.GetAABB(piece.polygon);
    this.highlightGraphics.strokeRect(
      bounds.x - 2,
      bounds.y - 2,
      bounds.width + 4,
      bounds.height + 4
    );
  }

  private detachPiece(piece: DirtPiece): void {
    piece.active = false;

    // Animate fade and slide
    this.tweens.add({
      targets: piece.graphics,
      alpha: 0,
      y: piece.graphics.y + 50,
      duration: 300,
      ease: "Power2",
      onComplete: () => {
        piece.graphics.destroy();
      },
    });
  }

  private checkWinCondition(): void {
    if (this.isClean) return;

    const remaining = this.dirtPieces.filter((p) => p.active).length;
    if (remaining === 0) {
      this.isClean = true;
      this.cleanOverlay.setVisible(true);
      this.cleanText.setVisible(true);
    }
  }

  private restartScene(): void {
    this.scene.restart();
  }

  private updateDebugText(): void {
    const remainingPieces = this.dirtPieces.filter((p) => p.active).length;
    this.debugText.setText(
      `Spray: ${this.isSpraying ? "ON" : "OFF"}\n` +
        `Pressure: ${this.pressure.toFixed(2)}\n` +
        `Jet Width: ${this.jetWidth.toFixed(0)}\n` +
        `Strength: ${this.strength}\n` +
        `Selected: ${this.selectedPieceIndex}\n` +
        `Remaining: ${remainingPieces}`
    );
  }
}
