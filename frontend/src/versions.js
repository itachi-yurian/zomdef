/**
 * Every version of the game, the newest first: what the versions log shows (ui/Versions.js).
 *
 * Every update gets a new number in package.json (here and in the root folder) and an entry here; a test makes sure that
 * the number has one. (A small correction right after an update stays under its number.) No dates, just the versions.
 * `news`: [kind, text] for the people who play, about what they see and feel. `maps`: the maps it brought, as pictures.
 * Before 0.5.0 many updates went live under one number; those have got a number of their own here, in their order.
 */
export const KINDS = { new: 'good', better: 'info', fixed: 'warn' }; // and the colour of each (see .pill)

export const VERSIONS = [
  { v: '0.9.2', title: 'It tries again', icon: 'refresh', news: [
    ['fixed', 'When something goes missing while the game opens, it tries again by itself instead of getting stuck'],
    ['fixed', 'When your connection breaks in a match, you get back in, even if the first try fails'],
    ['fixed', 'The Try again button really asks again when the game could not reach your account'],
    ['better', 'The game also works in networks that block fast connections, like some at school or at work'],
    ['better', 'When it takes long or does not work, the game says so, and goes on as soon as it can'],
  ] },
  { v: '0.9.1', title: 'Less data', icon: 'wifi', news: [
    ['better', 'In a match the server only sends what has changed: about ten times less data than before'],
    ['better', 'With slow internet you see what happens at once now, no longer seconds later'],
  ] },
  { v: '0.9.0', title: 'Play fair', icon: 'flag', news: [
    ['new', 'Tap a name to report or block somebody: in the lobby, the results, your clan and the lists'],
    ['new', 'In a match: open the menu and tap Players, or tap the small flag in the chat'],
    ['new', 'Whom you block has no name and no chat for you, and cannot trade with you or invite you'],
    ['new', 'You can unblock them again: Settings, Account, Blocked players'],
    ['new', 'Rules for everybody: be kind, keep private things private, and no cheating'],
  ] },
  { v: '0.8.0', title: 'Stars for your guns', icon: 'star', news: [
    ['new', 'Upgrade your guns at a Crafting Station: every gun can get three stars, and they last the whole match'],
    ['new', 'First star: more damage. Second star: a bigger magazine and faster reloading'],
    ['new', 'Third star: even more damage and a trick, like three more pellets in every shell of the Shotgun'],
    ['new', 'Tap on your Crafting Station to upgrade it, too: the better it is, the more stars it can give'],
    ['new', 'Guns keep their stars when you trade them, and computer players upgrade their guns, too'],
    ['better', 'Tap on a Crafting Station to get to your guns and the shop'],
  ] },
  { v: '0.7.0', title: 'Players you can see', icon: 'survivor', news: [
    ['new', 'Every player is drawn anew: big eyes, clear faces, big hands and boots, and a thick outline'],
    ['new', 'You stand on a bright ring now, and a small arrow on it shows where you aim'],
    ['new', 'Players against you stand on a red ring, friends on a thin one in another colour'],
    ['better', 'Players are bigger in a match, and on most phones the whole picture is sharper'],
    ['better', 'Guns and tools are bigger, so you see at once what somebody has in their hands'],
    ['better', 'All hats, hairstyles, armor and dances are drawn anew to fit'],
  ] },
  { v: '0.6.2', title: 'Paths that stay', icon: 'monitor', news: [
    ['fixed', 'The paths on the ground no longer disappear when the picture quality changes'],
    ['fixed', 'Come back at your base after dying far away, and its paths are there at once'],
    ['fixed', 'The picture no longer stays blurry after you zoom in and out quickly'],
  ] },
  { v: '0.6.1', title: 'Rare guns', icon: 'rocket_launcher', news: [
    ['new', 'Now you can find an Assault Rifle or a Rocket Launcher in houses and car wrecks'],
    ['better', 'Guns on the map: 50% SMG, 30% Shotgun, 15% Assault Rifle, 3% Rocket Launcher, 2% Flamethrower'],
    ['better', 'Find a gun you already have, and you get ammo for it'],
    ['better', 'Machete, Crowbar and Crossbow come from the Crafting Station only'],
  ] },
  { v: '0.6.0', title: 'The helicopter', icon: 'heli', news: [
    ['new', 'Now you can win in Co-op and Homes: after 5 waves a helicopter lands, very far away. Get in!'],
    ['new', 'Whoever is rescued gets 25% more XP, more coins, and extra RP in Ranked'],
    ['new', 'It waits for you. Leave when you want, or stay and fight more waves first'],
    ['new', 'Poison gas lies around the landing place. Only a ride gets you through'],
    ['better', 'The maps of Co-op, Homes and Versus are ten times as big'],
    ['better', 'The Motorcycle costs less: 100 wood, 70 stone, 80 steel and 12 gold'],
    ['fixed', 'Your match no longer stops for a moment when others start theirs'],
  ] },
  { v: '0.5.4', title: 'Easy building, and aimed bombs', icon: 'hammer', news: [
    ['new', 'Demolisher: pull the Bomb button to aim, and you see where the bomb lands'],
    ['new', 'Aim assist on or off, for the Attack button and for the bomb'],
    ['better', 'Hold BUILD and one wall after the other goes up. Or draw a whole row over the map'],
    ['new', 'Build assist shows where walls, gates and turrets belong. You can turn it off'],
    ['new', 'Undo what you have just built, and repair everything around you with one button'],
    ['better', 'The game tells you where to get ammo when your gun is empty'],
  ] },
  { v: '0.5.3', title: 'Versions log', icon: 'news', news: [
    ['new', 'Versions log: read what every version of the game brought'],
    ['new', 'The megaphone in the menu says NEW after every update'],
    ['fixed', 'The game could ask you to reload when there was nothing new'],
  ] },
  { v: '0.5.2', title: 'Gold pocket', icon: 'gold', news: [
    ['new', 'Gold has its own pocket in your bag. It takes no slots and is never full'],
    ['better', 'The Car needs 14 bag slots instead of 18, so the biggest bag can hold its price'],
    ['better', 'The shop tells you when your bag is too small for something'],
  ] },
  { v: '0.5.1', title: 'Account binding', icon: 'lock', news: [
    ['new', 'Account binding: see what your account is bound with'],
    ['better', 'The game tells you when your account was signed out on another device'],
  ] },
  { v: '0.5.0', title: 'Six maps, from easy to hard', icon: 'volcano', maps: ['swamp', 'volcano'], news: [
    ['new', 'Rotten Swamp, from level 15: deep mud, and the Drowned, who get up again'],
    ['new', 'Burning Lands, from level 20: lava, and the Cinders, who set you on fire'],
    ['new', 'Maps open with your level. Each is harder than the one before, and gives more XP and coins'],
    ['new', 'Login screen: log in with your e-mail, or play as a guest'],
    ['better', 'What you earn as a guest moves into your new account'],
  ] },
  { v: '0.4.9', title: 'Classes in every mode', icon: 'swords', news: [
    ['better', 'Classes, special moves and skills count in Versus, Brawl and Ranked too. Only Bomb goes without them'],
    ['fixed', 'Bomb in the desert showed an empty screen'],
  ] },
  { v: '0.4.8', title: 'Dances, trading and level 100', icon: 'dance', news: [
    ['new', '39 emotes and dances, with 14 tunes to dance to'],
    ['new', 'Trade with a teammate in Co-op and Homes'],
    ['new', 'Something new at every level up to 100'],
    ['better', 'The season has 50 steps instead of 20'],
  ] },
  { v: '0.4.7', title: 'Skill tree', icon: 'tree', news: [
    ['new', 'Skill tree: a point for every level up to 30, instead of an ability after every boss'],
    ['new', 'Every class has two paths, and you pick one'],
    ['better', 'A boss pays the whole team. The last hit gets extra, everybody else gets a boss assist'],
  ] },
  { v: '0.4.6', title: 'Smaller match screen', icon: 'crosshair', news: [
    ['new', 'Choose how see-through the match screen is: Settings, Graphics'],
    ['better', 'All buttons and panels in a match are smaller'],
    ['fixed', 'Ranked: leaving cost you points even after you were knocked out, or had cleared many waves'],
  ] },
  { v: '0.4.5', title: 'Every level counts', icon: 'star', news: [
    ['new', 'Every level gives coins, and the levels page shows what else you get'],
    ['better', 'A zombie pays XP to the whole team, not only to the one with the last hit'],
    ['better', 'More XP in Versus, Brawl and Bomb'],
    ['better', 'All classes are about equally strong'],
    ['fixed', 'The extra damage of your level was missing at the start of a match'],
  ] },
  { v: '0.4.4', title: 'Five classes', icon: 'medkit', news: [
    ['new', 'Classes from level 5: Medic, Engineer, Tank, Soldier and Demolisher'],
    ['new', 'Every class has a special move: Healing Circle, Mini Turret, Shield, Rage or Sticky Bomb'],
    ['new', 'Buy pets with your coins, the first ones from level 3'],
  ] },
  { v: '0.4.3', title: 'A minute to breathe', icon: 'clock', news: [
    ['new', 'A minute before every wave to build and to loot'],
    ['new', 'Start now: when everybody has tapped it, the wave comes at once'],
    ['new', 'Choose your gender, skin tone, hairdo and hair colour'],
    ['better', 'Co-op and Homes are a little easier'],
    ['better', 'Messages in a match are small and stay at the right side'],
    ['fixed', 'Friends who were in the menu did not get your invites'],
    ['fixed', 'The last zombies could get lost, and the wave never ended'],
  ] },
  { v: '0.4.2', title: 'New worlds, bots, seasons and pets', icon: 'dog', maps: ['snow', 'desert', 'city'], news: [
    ['new', 'Three new maps, each with a zombie that lives only there'],
    ['new', 'Bots can fill the empty spots, in every mode'],
    ['new', 'Training: learn the game in two minutes and get the Cadet Cap'],
    ['new', 'Seasons: new rewards every month'],
    ['new', 'Pets: a dog or a drone brings you loot and helps you fight'],
    ['new', 'Zombies drop ammo, materials and medkits now and then'],
  ] },
  { v: '0.4.1', title: 'Effects, sounds and music', icon: 'sound', news: [
    ['new', 'New explosions, fire, lightning, frost and weather'],
    ['new', '170 new sounds, and you hear where they come from'],
    ['new', 'New music for the menu, for building, for fights and for bosses'],
    ['fixed', 'Bomb: an explosion that took out a whole team counted as two rounds'],
  ] },
  { v: '0.4.0', title: 'A whole new look', icon: 'survivor', news: [
    ['new', 'Survivors, zombies, bosses, buildings and the world are all drawn new'],
    ['new', 'New menu, lobby and match screen'],
    ['new', 'See your survivor up close while you dress them up'],
    ['better', 'Trees leave a stump behind, and rocks leave rubble'],
  ] },
  { v: '0.3.9', title: 'Punchier fights', icon: 'dash', news: [
    ['new', 'Dash: get out of the way in a flash'],
    ['new', 'Critical hits with gold numbers, and combos that give bonus XP'],
    ['new', 'While you build, you see where the next horde and the raiders come from'],
    ['better', 'Your shots go off the moment you press'],
    ['better', 'Hits push zombies back'],
  ] },
  { v: '0.3.8', title: 'Shop, events and traps', icon: 'coin', news: [
    ['new', 'Shop: buy hats, colours and weapon skins with your coins'],
    ['new', 'Weekly events: Boss Rush, Night Hunt and Double XP Weekend'],
    ['new', 'Landmine and Frost Tower'],
    ['new', 'Clans: more XP when you play together, a clan chat and a weekly race'],
    ['new', 'Invite friends who are online into your lobby'],
    ['new', 'Guests have a profile too'],
  ] },
  { v: '0.3.7', title: 'Big bosses and clans', icon: 'boss4', news: [
    ['new', 'Every 10th wave brings a big boss: Gravedigger, Inferno Titan, Bone Colossus or Storm Howler'],
    ['new', 'Daily and weekly challenges'],
    ['new', 'Clans: start your own, or join one with its tag'],
    ['new', 'Special looks for clearing waves 10 to 50'],
    ['new', 'Watch your teammates when you are out'],
  ] },
  { v: '0.3.6', title: 'Homes, Brawl and Bomb', icon: 'home', news: [
    ['new', 'Homes: everybody guards their own house and crystal'],
    ['new', 'Brawl: fight everybody and the zombies. Most points wins'],
    ['new', 'Bomb: attackers against defenders, without zombies'],
    ['new', 'Start at any wave you have already cleared'],
    ['new', 'Zombie bites can infect you. Take an antidote, or you turn into a zombie'],
    ['new', 'Cars have 4 seats and motorcycles 2, and passengers can shoot'],
    ['new', 'Car wrecks to search, and a leaderboard for cleared waves'],
  ] },
  { v: '0.3.5', title: 'Ranked', icon: 'trophy', news: [
    ['new', 'Ranked: climb from Bronze to Master. Classic stays just for fun'],
    ['better', 'One level for everything: the menu and every match'],
    ['fixed', 'The last zombies got stuck far away. Now they come to you, and the map shows them'],
  ] },
  { v: '0.3.4', title: 'The big survival update', icon: 'bag', news: [
    ['new', 'A bag of your own with slots, and loot that is only yours'],
    ['new', 'Houses you can walk into, with crates to search'],
    ['new', 'A boss every 5 waves, and hordes that come from one side'],
    ['new', 'Spitter, Screamer and Leaper, and raiders with guns'],
    ['new', 'SMG, flamethrower, rocket launcher and machete'],
    ['new', 'Cars and motorcycles'],
    ['new', 'Stranded survivors join you and fight with you'],
    ['new', 'Write to the others in the chat'],
  ] },
  { v: '0.3.3', title: 'Accounts', icon: 'user', news: [
    ['new', 'Make an account with your e-mail, and your level and coins come with you to every device'],
    ['new', 'Friends, your stats and a leaderboard'],
  ] },
  { v: '0.3.2', title: 'Quick chat and new zombies', icon: 'chat', news: [
    ['new', 'Quick chat: phrases and emojis above your head'],
    ['new', 'Crawler, Shielder and Splitter'],
    ['new', 'Crossbow and grenades'],
    ['new', 'Pick one of three perks after every wave you clear'],
    ['new', 'Hats, colours and weapon skins that open with your level'],
  ] },
  { v: '0.3.1', title: 'Night falls', icon: 'moon', news: [
    ['new', 'It gets dark when a wave attacks, with light around you, your turrets and every fire'],
    ['new', 'New graphics for zombies, buildings, trees and the ground'],
    ['new', 'Music: calm while you build, wild in a fight'],
    ['better', 'When the server is asleep, the game wakes it up and joins by itself'],
  ] },
  { v: '0.3.0', title: 'Ready for phones', icon: 'axe', news: [
    ['new', 'New controls for phones: a joystick, and an Attack button to aim with'],
    ['new', 'Everybody starts with an axe and a pickaxe'],
    ['new', 'A countdown before every wave'],
    ['new', 'Put the game on your home screen like an app'],
    ['better', 'Runs smoother on phones'],
  ] },
  { v: '0.2.0', title: 'The first version', icon: 'zombie', news: [
    ['new', 'Co-op: up to 6 players defend one base together'],
    ['new', 'Versus: the last base standing wins'],
    ['new', 'Walls, gates, traps and turrets to build and upgrade'],
    ['new', 'Private rooms with a code for your friends'],
  ] },
];
