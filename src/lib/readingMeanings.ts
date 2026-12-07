/**
 * What a Reading word means, shown only AFTER the child has read it: a picture (where the word
 * has one) and a short sentence using it. Shown afterwards on purpose: a picture shown first
 * turns reading into guessing from the picture, instead of looking at the letters.
 */
export interface Meaning {
  picture?: string
  sentence: string
}

// [picture, sentence]. An empty picture means the word has none (am, of, to).
const M: Record<string, [string, string]> = {
  // Level 1
  am: ['', 'I am happy.'], an: ['🥚', 'I see an egg.'], at: ['🏠', 'I am at home.'], by: ['🚌', 'Sit by me on the bus.'],
  go: ['🚦', 'Green means go!'], he: ['👦', 'He can run fast.'], hi: ['👋', 'Hi! How are you?'], in: ['📦', 'The cat is in the box.'],
  is: ['', 'It is hot.'], it: ['', 'Look at it!'], me: ['🙋', 'Look at me!'], my: ['🎒', 'This is my bag.'],
  no: ['🙅', 'No, thank you.'], of: ['🍰', 'Can I have a bit of cake?'], on: ['🎩', 'The hat is on my head.'], or: ['🍎', 'Do you want an apple or a pear?'],
  so: ['😊', 'I am so glad.'], to: ['🏫', 'We go to school.'], up: ['⬆️', 'Look up at the sky.'], us: ['👨‍👩‍👧', 'Come with us.'], we: ['👫', 'We can play.'],
  // Level 2
  bat: ['🦇', 'A bat can fly at night.'], cat: ['🐱', 'The cat sat on the mat.'], dog: ['🐶', 'The dog can run.'], sun: ['☀️', 'The sun is hot.'],
  pig: ['🐷', 'The pig is in the mud.'], hop: ['🐰', 'Can you hop like a bunny?'], map: ['🗺️', 'Look at the map.'], pen: ['🖊️', 'I can write with a pen.'],
  cup: ['🥤', 'I have a cup of milk.'], red: ['🔴', 'The ball is red.'], box: ['📦', 'The cat is in the box.'], fan: ['🪭', 'The fan keeps me cool.'],
  jet: ['✈️', 'The jet is fast.'], mug: ['☕', 'Dad has a big mug.'], van: ['🚐', 'We ride in the van.'], fox: ['🦊', 'The fox is red.'],
  hen: ['🐔', 'The hen sat on an egg.'], jam: ['🍓', 'I like jam on bread.'], bed: ['🛏️', 'I go to bed at night.'], top: ['🔝', 'Go to the top!'],
  // Level 3
  star: ['⭐', 'I see a star.'], frog: ['🐸', 'The frog can hop.'], ship: ['🚢', 'The ship is on the sea.'], duck: ['🦆', 'The duck can swim.'],
  swim: ['🏊', 'I like to swim.'], drum: ['🥁', 'Bang the drum!'], crab: ['🦀', 'The crab is on the sand.'], tree: ['🌳', 'The tree is big.'],
  bird: ['🐦', 'The bird can sing.'], fish: ['🐟', 'The fish can swim.'], lamp: ['💡', 'Turn on the lamp.'], bear: ['🐻', 'The bear is big.'],
  lion: ['🦁', 'The lion can roar.'], seed: ['🌱', 'A seed can grow.'], wind: ['🌬️', 'The wind is cold.'], flag: ['🚩', 'The flag is red.'],
  snow: ['❄️', 'The snow is white.'], milk: ['🥛', 'I drink milk.'],
  // Level 4
  train: ['🚂', 'The train is fast.'], smile: ['😊', 'I like your smile.'], plant: ['🪴', 'The plant needs water.'], cloud: ['☁️', 'A cloud is in the sky.'],
  shark: ['🦈', 'A shark can swim fast.'], tiger: ['🐯', 'The tiger has stripes.'], grape: ['🍇', 'I like a green grape.'], stone: ['🪨', 'I found a stone.'],
  bread: ['🍞', 'I like bread and jam.'], chair: ['🪑', 'Sit on the chair.'], heart: ['❤️', 'I made a heart for Mom.'], house: ['🏠', 'This is my house.'],
  river: ['🏞️', 'The river is long.'], horse: ['🐴', 'The horse can run.'], light: ['💡', 'Turn on the light.'], sweet: ['🍬', 'The candy is sweet.'],
  // Level 5
  rocket: ['🚀', 'The rocket goes up!'], planet: ['🪐', 'We live on a planet.'], dragon: ['🐉', 'The dragon can fly.'], castle: ['🏰', 'The king has a castle.'],
  dolphin: ['🐬', 'The dolphin can jump.'], rainbow: ['🌈', 'I see a rainbow.'], monster: ['👾', 'The monster is silly.'], pirate: ['🏴‍☠️', 'The pirate has a ship.'],
  garden: ['🌻', 'We grow food in the garden.'], butter: ['🧈', 'I put butter on my bread.'], adventure: ['🧭', 'Let’s go on an adventure!'], treasure: ['💰', 'The pirate found treasure.'],
  // Level 6
  shop: ['🏪', 'We went to the shop.'], shed: ['🛖', 'The bike is in the shed.'], dish: ['🍽️', 'Put the dish in the sink.'], wish: ['🌠', 'Make a wish!'],
  chin: ['🙂', 'I have jam on my chin.'], chip: ['🍟', 'Can I have a chip?'], chop: ['🪓', 'Chop the wood.'], much: ['', 'Thank you so much!'],
  thin: ['📏', 'The stick is thin.'], that: ['👉', 'I want that one.'], this: ['👇', 'This is my cat.'], bath: ['🛁', 'I had a bath.'],
  // Level 7
  rock: ['🪨', 'I sat on a rock.'], sock: ['🧦', 'I lost a sock.'], back: ['🔙', 'Come back soon!'], kick: ['⚽', 'Kick the ball.'],
  ring: ['💍', 'Mom has a ring.'], sing: ['🎤', 'I like to sing.'], king: ['🤴', 'The king has a crown.'], long: ['🐍', 'The snake is long.'],
  song: ['🎵', 'Sing a song with me.'], wing: ['🪽', 'The bird has a wing.'], neck: ['🦒', 'A giraffe has a long neck.'], lock: ['🔒', 'Lock the door.'],
  // Level 8
  cake: ['🎂', 'I like cake.'], game: ['🎲', 'Let’s play a game.'], name: ['📛', 'What is your name?'], lake: ['🏞️', 'We swam in the lake.'],
  gate: ['🚧', 'Shut the gate.'], plane: ['✈️', 'The plane is up high.'], snake: ['🐍', 'The snake is long.'], shape: ['🔷', 'What shape is it?'],
  wave: ['🌊', 'A big wave hit the sand.'], cave: ['🕳️', 'The bear is in a cave.'], tape: ['📼', 'Fix it with tape.'], flame: ['🔥', 'The flame is hot.'],
  // Level 9
  bike: ['🚲', 'I ride my bike.'], kite: ['🪁', 'My kite is up high.'], time: ['⏰', 'It is time for bed.'], five: ['5️⃣', 'I am five.'],
  line: ['📏', 'Stand in a line.'], ride: ['🎢', 'Let’s go on a ride!'], home: ['🏡', 'It is time to go home.'], bone: ['🦴', 'The dog has a bone.'],
  rope: ['🪢', 'Hold the rope.'], nose: ['👃', 'I smell with my nose.'], hole: ['🕳️', 'The dog dug a hole.'], smoke: ['💨', 'I see smoke.'],
  // Level 10
  feet: ['🦶', 'I have two feet.'], week: ['📅', 'A week has seven days.'], green: ['🟢', 'The grass is green.'], sheep: ['🐑', 'The sheep is white.'],
  sleep: ['😴', 'I sleep in my bed.'], read: ['📖', 'I like to read.'], team: ['👥', 'We are a team.'], beach: ['🏖️', 'We play at the beach.'],
  leaf: ['🍃', 'A leaf fell from the tree.'], dream: ['💭', 'I had a good dream.'], clean: ['🧼', 'My hands are clean.'], queen: ['👸', 'The queen has a crown.'],
  // Level 11
  boat: ['⛵', 'The boat is on the lake.'], coat: ['🧥', 'Put on your coat.'], road: ['🛣️', 'The road is long.'], soap: ['🧼', 'Wash with soap.'],
  rain: ['🌧️', 'I like the rain.'], tail: ['🐕', 'The dog wags its tail.'], mail: ['📬', 'We got mail.'], paint: ['🎨', 'Let’s paint a picture.'],
  day: ['🌞', 'It is a sunny day.'], play: ['🧸', 'Let’s play!'], stay: ['🏠', 'Can you stay and play?'], gray: ['🐘', 'The elephant is gray.'],
  // Level 12
  car: ['🚗', 'We ride in the car.'], farm: ['🚜', 'A cow lives on a farm.'], park: ['🛝', 'Let’s go to the park.'], corn: ['🌽', 'I like corn.'],
  fork: ['🍴', 'Eat with a fork.'], storm: ['⛈️', 'The storm was loud.'], her: ['👧', 'That is her bike.'], girl: ['👧', 'The girl can jump.'],
  turn: ['🔄', 'It is your turn.'], nurse: ['🧑‍⚕️', 'The nurse is kind.'], shirt: ['👕', 'I have a red shirt.'], horn: ['📯', 'Toot the horn!'],
  // Level 13
  rabbit: ['🐇', 'The rabbit can hop.'], kitten: ['🐈', 'The kitten is soft.'], basket: ['🧺', 'Put it in the basket.'], sunset: ['🌅', 'The sunset is pink.'],
  picnic: ['🧺', 'We had a picnic.'], napkin: ['🧻', 'Use a napkin.'], muffin: ['🧁', 'I ate a muffin.'], puppet: ['🧸', 'The puppet can talk.'],
  pencil: ['✏️', 'I write with a pencil.'], window: ['🪟', 'Look out the window.'], yellow: ['💛', 'The sun is yellow.'], happy: ['😀', 'I am happy.'],
  // Level 14
  monkey: ['🐒', 'The monkey can climb.'], turtle: ['🐢', 'The turtle is slow.'], button: ['🔘', 'Push the button.'], number: ['🔢', 'Pick a number.'],
  winter: ['⛄', 'It is cold in winter.'], summer: ['🏖️', 'It is hot in summer.'], doctor: ['🩺', 'The doctor is kind.'], flower: ['🌸', 'The flower is pink.'],
  pillow: ['🛏️', 'My pillow is soft.'], water: ['💧', 'I drink water.'], paper: ['📄', 'Draw on the paper.'], zipper: ['🧥', 'Pull up the zipper.'],
  // Level 15
  banana: ['🍌', 'A banana is yellow.'], elephant: ['🐘', 'The elephant is big.'], computer: ['💻', 'I play on the computer.'], umbrella: ['☂️', 'Take an umbrella.'],
  dinosaur: ['🦕', 'The dinosaur is huge.'], butterfly: ['🦋', 'A butterfly can fly.'], kangaroo: ['🦘', 'A kangaroo can jump.'], tomato: ['🍅', 'The tomato is red.'],
  potato: ['🥔', 'I like potato.'], family: ['👨‍👩‍👧‍👦', 'I love my family.'], animal: ['🐾', 'What animal is it?'], octopus: ['🐙', 'An octopus has eight arms.'],
}

/** The picture and sentence for a Reading word (null for words without one, and phrases). */
export function meaningOf(word: string): Meaning | null {
  const m = M[word.toLowerCase().trim()]
  if (!m) return null
  return m[0] ? { picture: m[0], sentence: m[1] } : { sentence: m[1] }
}
