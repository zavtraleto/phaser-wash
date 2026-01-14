import Phaser from "phaser";
import { GameScene } from "./scenes/GameScene";
import { WashScene } from "./scenes/WashScene";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 390,
  height: 700,
  parent: "game",
  backgroundColor: "#002455",
  scene: [WashScene, GameScene],
};

new Phaser.Game(config);
