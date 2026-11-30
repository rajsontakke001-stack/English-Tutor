// Role-play scenarios for the tutor. Used for the AI prompt and for the offline fallback replies.
export const SCENARIOS = {
  free: {
    label: 'Free chat',
    role: 'a friendly English speaking partner having a relaxed everyday conversation',
    opener: "Hi! I'm glad you're here. What's something interesting that happened to you this week?",
    follow: ["That's interesting — why do you think that happened?", 'How did that make you feel?', 'What would you do differently next time?', 'Tell me more about that.', 'What do you usually do in your free time?'],
  },
  interview: {
    label: 'Job interview',
    role: 'a polite interviewer running a job interview for the learner',
    opener: 'Thanks for coming in today. Can you tell me a little about yourself?',
    follow: ['What would you say is your biggest strength?', 'Why do you want to work with us?', 'Tell me about a challenge you faced at work.', 'Where do you see yourself in five years?', 'Do you have any questions for me?'],
  },
  smalltalk: {
    label: 'Small talk',
    role: 'a friendly stranger making small talk at a social event',
    opener: "Hey, I don't think we've met — what brings you here today?",
    follow: ['So what do you do for work?', 'Have you been here before?', 'What do you like to do on weekends?', "How's your day going so far?"],
  },
  restaurant: {
    label: 'Ordering food',
    role: 'a waiter taking the learner\'s order in a restaurant',
    opener: 'Welcome in! Can I start you off with something to drink?',
    follow: ['Great choice. Are you ready to order, or do you need a few more minutes?', 'Would you like any sides with that?', 'Any allergies I should know about?', 'Can I get you anything else?'],
  },
  travel: {
    label: 'At the airport',
    role: 'an airline check-in agent at the airport',
    opener: 'Good morning! Can I see your passport and booking confirmation, please?',
    follow: ['Do you have any bags to check in?', 'Would you prefer a window or an aisle seat?', 'Your gate closes in forty minutes — do you have any other questions?'],
  },
};
export const getScenario = (key) => SCENARIOS[key] || SCENARIOS.free;
