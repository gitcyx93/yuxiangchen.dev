// Nominal adult heights and card half-lengths in metres; wood lengths are fractions of height.
// Cues describe cultivated village trees, not a forestry growth table. Palette keys resolve in look.js.
const keyaki = { height: 13, fullAt: 6, shape: 'fan', palette: 'keyaki', tile: 'lance', leaf: .17,
  leader: .81, girth: .030, bend: .019, limbs: [4, 5], join: [.30, .53], levels: 3,
  tilt: 32, fork: 39, lift: 8, length: .34, shorten: .60, thin: .61, crown: .19 };
export const treeForms = {
  broad: { height: 8, leader: .75, girth: .038, bend: .033, limbs: [3, 5], join: [.34, .66],
    levels: 3, tilt: 52, fork: 38, lift: 9, length: .24, shorten: .61, thin: .58, crown: .34 },
  // A slender keyaki for the old upright slot. Long ascending forks form a continuous, narrow column.
  upright: { ...keyaki, height: 8, fullAt: 8, shape: 'column', spread: .12, bend: .009, crown: .094 },
  kaki: { height: 6, shape: 'round', palette: 'kaki', tile: 'oval', leaf: .21, fruit: true,
    leader: .73, girth: .039, bend: .047, limbs: [4, 5], join: [.32, .64], levels: 3,
    tilt: 49, fork: 43, lift: 8, length: .27, shorten: .64, thin: .58, crown: .21 },
  momiji: { height: 6.5, shape: 'shelf', palette: 'momiji', tile: 'palm', leaf: .17,
    leader: .71, girth: .031, bend: .060, limbs: [4, 5], join: [.24, .65], levels: 3,
    tilt: 60, fork: 48, lift: 5, length: .33, shorten: .63, thin: .55, crown: .245 },
  sakura: { height: 8, shape: 'parasol', palette: 'sakura', tile: 'oval', leaf: .20, bloom: 'blossom',
    leader: .73, girth: .042, bend: .054, limbs: [4, 5], join: [.26, .49], levels: 3,
    tilt: 49, fork: 54, lift: 12, length: .34, shorten: .65, thin: .62, crown: .25 },
  keyaki,
};

// Stable stage slider IDs, also used in the hamlet plan. upright=1 is the legacy narrow keyaki.
export const broadleafSpecies = ['broad', 'kaki', 'momiji', 'sakura', 'keyaki'];
