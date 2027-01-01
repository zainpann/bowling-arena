# Bowling Strike 3D

Open `index.html` in Chrome, Edge or Firefox. There is nothing to install or build, and it works offline.

## Controls

- Drag up or down for power, sideways to aim, release to throw. Touch works the same way.
- Side buttons or left and right arrow keys move you along the foul line.
- Right mouse drag, or two fingers, looks around. Escape pauses.

## Rules this game sets for itself

- You **win** a match by reaching the lane's target score: Classic 100, Neon 115, Galaxy 130, Tropical 145, Royal 160.
- Score bonuses stack, so a 210 earns both the "above 150" and the "above 200" bonus.
- Match coins are paid when the match ends. A match you leave pays nothing.
- Lanes unlock free at levels 4, 8, 12 and 16, or earlier with coins.
- Missing a day restarts the login calendar at day 1.

## Code

| File | Contents |
|---|---|
| `js/scoring.js` | BowlingScoring, FrameManager |
| `js/physics.js` | PhysicsManager: Rapier world at 240 steps a second, real lane measurements |
| `js/actors.js` | BowlingPin, BowlingBall, Pinsetter |
| `js/environment.js` | BowlingLane, EnvironmentManager (five venues) |
| `js/textures.js` | All surface patterns, baked once on the graphics card at start-up |
| `js/renderer.js` | Lane wood and reflection shader, bloom, quality levels |
| `js/camera.js` | CameraController, InputManager |
| `js/economy.js` | CoinWallet, CoinShop, DailyRewards, DailyChallenges, MatchRewards |
| `js/progression.js` | PlayerProgression, AchievementManager |
| `js/save.js` | SaveManager, versioning, repair, storage adapter |
| `js/catalog.js` | Prices, rewards, unlock levels, targets |
| `js/game.js` | GameEngine, GameStateManager |
| `js/clips.js` | Recorded clips for the hall speakers (Play pressed on the main menu: aster; 2 or 3 pins left: MashAllah; 1 pin left: haha; all pins down: well; gutter ball: kahan gir gaya; 15 seconds without a throw: jaldi) |
| `js/ui.js`, `js/audio.js`, `js/effects.js` | Screens and HUD, sound, particles and previews |

Open `tests/index.html` to run the scoring, economy and save tests.

Saves live in this browser's localStorage. A cloud save can replace `LocalAdapter` in `js/save.js`. Balances stored in a browser can be edited by the player, so a server must own them before any multiplayer or real-money use.

Libraries: three.js r159 (MIT), Rapier 0.14 (Apache-2.0). Fonts: Bungee and Rubik (OFL).
