/* Start-up: load fonts and the physics engine, then hand over to the game. */
(async function () {
  const BS = globalThis.BS, load = document.getElementById('loading'), say = (t) => { load.querySelector('p').textContent = t; };
  try {
    /* Canvas textures use the display font, so it has to be ready first. */
    await Promise.race([Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('16px Rubik')]).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
    say('Oiling the lane');
    await BS.PhysicsManager.init();
    say('Setting the pins');
    await new Promise((r) => setTimeout(r, 30));
    BS.game = new BS.GameEngine(document.getElementById('game'));
    BS.game.run();
    load.classList.add('gone'); setTimeout(() => load.remove(), 600);
  } catch (e) {
    console.error(e);
    load.classList.add('failed');
    say(/webgl/i.test(String(e && e.message)) ? 'This browser could not start 3D graphics. Turn on hardware acceleration, or try another browser.' : 'The game could not start. Reload the page to try again.');
  }
})();
