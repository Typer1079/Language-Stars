// Language Stars: the words of each next-step email (database update 023 decides who gets which).
// Plain text, short, one clear next step, and an unsubscribe link in every one.

export type NextStep = 'welcome' | 'round2' | 'safety' | 'level_close' | 'second_learner' | 'come_back'
export interface NextStepDue { user_id: string; email: string; step: NextStep; learner: string | null; detail: number | null; token: string }

export const NEXT_STEPS: NextStep[] = ['welcome', 'round2', 'safety', 'level_close', 'second_learner', 'come_back']

export function nextStepMessage(d: NextStepDue, appUrl: string): { subject: string; text: string } {
  const app = appUrl.endsWith('/') ? appUrl : `${appUrl}/`
  const who = d.learner?.trim() || 'your learner'
  const Who = who.charAt(0).toUpperCase() + who.slice(1)
  const footer = `\n\n—\nLanguage Stars · ${app}\nYou're getting tips like this because you made a Language Stars account (${d.email}). Stop these tips: ${app}?unsubscribe=${d.token}`
  switch (d.step) {
    case 'welcome':
      return {
        subject: 'Welcome to Language Stars',
        text: `Hi! Thanks for saving your progress.\n\nHow a round works: a word shows up, your learner says it out loud, and Iris listens. Every word said right earns a star, and stars buy stickers. Ten words make a round, about five minutes.\n\nIf a word is hard, tap Ask Iris and she says it first.\n\nPlay a round: ${app}${footer}`,
      }
    case 'round2':
      return {
        subject: `${Who} is ready for round 2`,
        text: `Hi! ${Who} finished a first round. The second round is where it starts to click: new words, and the ones from round 1 come back.\n\nA few minutes a day works better than a long session once a week.\n\nPlay round 2: ${app}${footer}`,
      }
    case 'safety':
      return {
        subject: `Keep ${who}’s stars safe`,
        text: `Hi! Two quick steps protect your family's progress:\n\n1. Add Face ID or a passkey, so signing in is one look (about 20 seconds).\n2. Lock kids' profiles, so only you can change levels or delete them.\n\nBoth are on the "Keep ${who}'s stars safe" card on the Who's learning? page, and in Account › Safety.\n\nOpen Language Stars: ${app}${footer}`,
      }
    case 'level_close': {
      const n = d.detail ?? 1
      return {
        subject: `${Who} is ${n} ${n === 1 ? 'word' : 'words'} from the next level`,
        text: `Hi! ${Who} needs just ${n} more ${n === 1 ? 'word' : 'words'} to move up a level, and a level-up pays bonus stars.\n\nOne short round could do it: ${app}${footer}`,
      }
    }
    case 'second_learner':
      return {
        subject: 'Add a brother or sister?',
        text: `Hi! ${Who} has been practicing. Every learner in the family gets their own levels, stars and stickers, and you can switch between them on the Who's learning? page.\n\nThere's Reading, Spelling, and five languages (Spanish, Tagalog, Japanese, Korean, Mandarin), for kids and grown-ups.\n\nAdd a learner: ${app}${footer}`,
      }
    case 'come_back':
      return {
        subject: `${Who}’s stars are waiting`,
        text: `Hi! It's been a couple of weeks since ${who} practiced. Everything is saved: levels, stars and stickers.\n\nWords learned before come back for a quick review, so picking up again is easy.\n\nPlay a round: ${app}${footer}`,
      }
  }
}
