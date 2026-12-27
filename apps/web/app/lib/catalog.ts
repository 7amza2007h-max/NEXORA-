// name: [platforms (c=PC, p=PlayStation, m=phone), cover motif]. Order is the display order.
export const CATALOG: Record<string, [string, string]> = {
 "PUBG Mobile": [
  "m",
  "royale"
 ],
 "Fortnite": [
  "cpm",
  "royale"
 ],
 "Valorant": [
  "cp",
  "shooter"
 ],
 "Counter-Strike 2": [
  "c",
  "shooter"
 ],
 "EA SPORTS FC 27": [
  "cp",
  "sport"
 ],
 "EA SPORTS FC 26": [
  "cp",
  "sport"
 ],
 "EA SPORTS FC Mobile": [
  "m",
  "sport"
 ],
 "eFootball": [
  "cpm",
  "sport"
 ],
 "Grand Theft Auto V": [
  "cp",
  "drive"
 ],
 "Call of Duty": [
  "cpm",
  "shooter"
 ],
 "Call of Duty: Mobile": [
  "m",
  "shooter"
 ],
 "Minecraft": [
  "cpm",
  "block"
 ],
 "Roblox": [
  "cpm",
  "block"
 ],
 "Free Fire": [
  "m",
  "royale"
 ],
 "League of Legends": [
  "c",
  "arena"
 ],
 "Mobile Legends: Bang Bang": [
  "m",
  "arena"
 ],
 "Dota 2": [
  "c",
  "arena"
 ],
 "Apex Legends": [
  "cp",
  "royale"
 ],
 "Rocket League": [
  "cp",
  "drive"
 ],
 "Overwatch 2": [
  "cp",
  "shooter"
 ],
 "Rainbow Six Siege": [
  "cp",
  "shooter"
 ],
 "Marvel Rivals": [
  "cp",
  "shooter"
 ],
 "PUBG: Battlegrounds": [
  "cp",
  "royale"
 ],
 "Call of Duty: Warzone": [
  "cpm",
  "royale"
 ],
 "Clash Royale": [
  "m",
  "arena"
 ],
 "Clash of Clans": [
  "m",
  "block"
 ],
 "Brawl Stars": [
  "m",
  "arena"
 ],
 "Honor of Kings": [
  "m",
  "arena"
 ],
 "Genshin Impact": [
  "cpm",
  "quest"
 ],
 "Elden Ring": [
  "cp",
  "quest"
 ],
 "Red Dead Redemption 2": [
  "cp",
  "quest"
 ],
 "The Witcher 3": [
  "cp",
  "quest"
 ],
 "Cyberpunk 2077": [
  "cp",
  "drive"
 ],
 "God of War Ragnarok": [
  "cp",
  "quest"
 ],
 "Marvel's Spider-Man 2": [
  "cp",
  "quest"
 ],
 "The Last of Us Part I": [
  "cp",
  "survive"
 ],
 "Ghost of Tsushima": [
  "cp",
  "quest"
 ],
 "Hogwarts Legacy": [
  "cp",
  "quest"
 ],
 "Black Myth: Wukong": [
  "cp",
  "fight"
 ],
 "Tekken 8": [
  "cp",
  "fight"
 ],
 "Street Fighter 6": [
  "cp",
  "fight"
 ],
 "Mortal Kombat 1": [
  "cp",
  "fight"
 ],
 "NBA 2K25": [
  "cpm",
  "sport"
 ],
 "Gran Turismo 7": [
  "p",
  "drive"
 ],
 "Forza Horizon 5": [
  "cp",
  "drive"
 ],
 "Among Us": [
  "cpm",
  "survive"
 ],
 "Fall Guys": [
  "cp",
  "block"
 ],
 "Rust": [
  "cp",
  "survive"
 ],
 "ARK: Survival Ascended": [
  "cp",
  "survive"
 ],
 "Dead by Daylight": [
  "cpm",
  "survive"
 ],
 "Phasmophobia": [
  "cp",
  "survive"
 ],
 "Escape from Tarkov": [
  "c",
  "shooter"
 ],
 "Helldivers 2": [
  "cp",
  "shooter"
 ],
 "Path of Exile 2": [
  "cp",
  "quest"
 ],
 "Diablo IV": [
  "cp",
  "quest"
 ],
 "World of Warcraft": [
  "c",
  "quest"
 ],
 "Destiny 2": [
  "cp",
  "shooter"
 ],
 "Stumble Guys": [
  "cpm",
  "block"
 ],
 "Subway Surfers": [
  "m",
  "drive"
 ],
 "Candy Crush Saga": [
  "m",
  "block"
 ],
 "Ludo King": [
  "cm",
  "block"
 ]
};
const ORDER = Object.keys(CATALOG);
const rank = (name: string) => (ORDER.indexOf(name) + 1) || ORDER.length + 1;
export const byPopularity = (a: { name: string }, b: { name: string }) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name);
