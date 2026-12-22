/* Everything a player can own or unlock, and every number in the economy. */
(function () {
  const BS = globalThis.BS;

  BS.CATALOG = [
    { id: 'ocean',  kind: 'ball', name: 'Ocean Blue',    price: 0,    note: 'Glossy blue marble. Yours from the start.' },
    { id: 'fire',   kind: 'ball', name: 'Fire Red',      price: 500,  note: 'Solid gloss red.' },
    { id: 'toxic',  kind: 'ball', name: 'Toxic Green',   price: 1000, note: 'Green marble veined with black.' },
    { id: 'shadow', kind: 'ball', name: 'Shadow Black',  price: 1500, note: 'Black finish with a silver star.' },
    { id: 'lava',   kind: 'ball', name: 'Lava Orange',   price: 2000, note: 'Cracked rock with fire underneath.' },
    { id: 'galaxy', kind: 'ball', name: 'Galaxy Purple', price: 3000, note: 'Nebula clouds and scattered stars.' },
    { id: 'gold',   kind: 'ball', name: 'Golden Ball',   price: 5000, note: 'Polished gold, engraved bands.' },

    { id: 'sparkle', kind: 'effect', name: 'Silver Sparkle',   price: 1000, note: 'Glints that scatter behind the ball.' },
    { id: 'neon',    kind: 'effect', name: 'Neon Trail',       price: 1500, note: 'A ribbon of blue light down the lane.' },
    { id: 'flame',   kind: 'effect', name: 'Fire Effect',      price: 2500, note: 'The ball burns all the way to the pins.' },
    { id: 'cosmos',  kind: 'effect', name: 'Galaxy Effect',    price: 3500, note: 'Stardust swirling around the ball.' },

    { id: 'f-neon',  kind: 'frame', name: 'Neon Frame',  price: 500,  note: 'Blue tube light around your badge.' },
    { id: 'f-pin',   kind: 'frame', name: 'Pin Stripe Frame', price: 800, note: 'Red and white, like the pins.' },
    { id: 'f-royal', kind: 'frame', name: 'Royal Frame', price: 2000, note: 'Heavy gold with a double rim.' },

    { id: 'classic',  kind: 'env', name: 'Classic Bowling Alley', price: 0,     level: 1,  target: 100, note: 'Warm lamps and old maple.' },
    { id: 'neonlane', kind: 'env', name: 'Neon Bowling',          price: 5000,  level: 4,  target: 115, note: 'Blue and magenta tubes in the dark.' },
    { id: 'space',    kind: 'env', name: 'Galaxy Bowling',        price: 10000, level: 8,  target: 130, note: 'Lanes adrift between planets.' },
    { id: 'tropical', kind: 'env', name: 'Tropical Bowling',      price: 12000, level: 12, target: 145, note: 'Sunset, palms and tiki torches.' },
    { id: 'royal',    kind: 'env', name: 'Royal Bowling',         price: 15000, level: 16, target: 160, note: 'Marble columns and chandeliers.' }
  ];
  BS.item = (id) => BS.CATALOG.find((i) => i.id === id);
  BS.ofKind = (k) => BS.CATALOG.filter((i) => i.kind === k);

  BS.REWARDS = { complete: 50, win: 100, strike: 20, spare: 10, over150: 50, over200: 100, perfect: 500 };
  BS.LOGIN_REWARDS = [50, 75, 100, 150, 200, 250, 500];

  BS.CHALLENGES = [
    { id: 'score150', text: 'Score 150 points in a match', goal: 150, reward: 250, unit: 'points' },
    { id: 'strikes3', text: 'Get three strikes',           goal: 3,   reward: 150, unit: 'strikes' },
    { id: 'matches2', text: 'Complete two bowling matches', goal: 2,  reward: 100, unit: 'matches' }
  ];

  BS.ACHIEVEMENTS = [
    { id: 'firstStrike', name: 'First Strike',   text: 'Get your first strike.',         reward: 50,  goal: 1,   icon: 'burst' },
    { id: 'firstSpare',  name: 'First Spare',    text: 'Get your first spare.',          reward: 50,  goal: 1,   icon: 'pin' },
    { id: 'turkey',      name: 'Turkey',         text: 'Get three consecutive strikes.', reward: 100, goal: 3,   icon: 'triple' },
    { id: 'club200',     name: '200 Score Club', text: 'Score at least 200 points.',     reward: 200, goal: 200, icon: 'medal' },
    { id: 'perfect',     name: 'Perfect Game',   text: 'Score 300 points.',              reward: 500, goal: 300, icon: 'crown' }
  ];

  BS.xpForLevel = (level) => 100 + 100 * level;          /* XP needed to go from level to level+1 */
  BS.levelFromXp = (xp) => {
    let level = 1;
    while (xp >= BS.xpForLevel(level)) { xp -= BS.xpForLevel(level); level++; }
    return { level, into: xp, need: BS.xpForLevel(level) };
  };
  BS.matchXp = (s) => 50 + s.score + s.strikes * 10 + s.spares * 5;
})();
