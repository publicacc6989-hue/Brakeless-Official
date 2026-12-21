export interface GameArtwork {
  id: string;
  name: string;
  subtitle: string;
  path: string;
}

export const GAME_ARTWORKS: GameArtwork[] = [
  {
    id: 'art-1',
    name: 'Red Track Street',
    subtitle: 'Brakeless Fixed-Gear Speed & Street Tech',
    path: '/assets/aistudio/1796954238375_8ca20da9.jpg',
  },
  {
    id: 'art-2',
    name: 'Alleycat Harbor Ride',
    subtitle: 'Coastal Pursuit & Fixed Gear Trickster',
    path: '/assets/aistudio/1796954249786_25182263.jpg',
  },
  {
    id: 'art-3',
    name: 'Zipp Urban Track Spec',
    subtitle: 'Carbon Disc Wheel & Bullhorn Pursuit',
    path: '/assets/aistudio/1796954262700_e8112db8.jpg',
  },
  {
    id: 'art-4',
    name: 'Orange Street Crit',
    subtitle: 'High-Speed Cornering & Drivetrain CAD',
    path: '/assets/aistudio/1796954086484_d861cf82.jpg',
  },
  {
    id: 'art-5',
    name: 'Yellow Hill Bomb Division',
    subtitle: 'Mountain Hill Bomb & Track Specs',
    path: '/assets/aistudio/1796954068772_9f13f6e3.jpg',
  },
  {
    id: 'art-6',
    name: 'Red Gridlock Pursuit',
    subtitle: 'Night Alleycat & Traffic Dodging',
    path: '/assets/aistudio/1796954039211_28964678.jpg',
  },
  {
    id: 'classic',
    name: 'Classic BRAKELESS Cover',
    subtitle: 'Original Game Key Art',
    path: '/assets/aistudio/Picsart_26-12-09_23-18-26-282_9a450bfd.jpg',
  },
];

export function getAllArtworks(customArtworks?: GameArtwork[]): GameArtwork[] {
  if (customArtworks && customArtworks.length > 0) {
    return [...GAME_ARTWORKS, ...customArtworks];
  }
  return GAME_ARTWORKS;
}

export function getArtworkById(id: string | undefined, customArtworks?: GameArtwork[]): GameArtwork {
  const all = getAllArtworks(customArtworks);
  const found = all.find((a) => a.id === id);
  if (found) return found;
  return all[0];
}

export function getRandomArtwork(customArtworks?: GameArtwork[]): GameArtwork {
  const all = getAllArtworks(customArtworks);
  const index = Math.floor(Math.random() * all.length);
  return all[index];
}

export function getRandomArtworkExcept(excludeId?: string, customArtworks?: GameArtwork[]): GameArtwork {
  const all = getAllArtworks(customArtworks);
  const filtered = excludeId ? all.filter((a) => a.id !== excludeId) : all;
  if (filtered.length === 0) return all[0];
  const index = Math.floor(Math.random() * filtered.length);
  return filtered[index];
}
