import { addDays, chicagoDateISO } from '../dates.ts'
import type { DisplayData, DisplayPipMessage } from './types.ts'

export function getDemoData(): DisplayData {
  const today = chicagoDateISO()
  return {
    today,
    household: {
      name: 'Hilltop Hearth',
    },
    people: [
      { id: 'p-gage', name: 'Gage', color: '#2f6f62', avatar: 'gage' },
      { id: 'p-alexa', name: 'Alexa', color: '#e07a4c', avatar: 'alexa' },
      { id: 'p-lilah', name: 'Lilah', color: '#f4a3c2', avatar: 'lilah' },
    ],
    events: [
      {
        id: 'ev-piano',
        title: 'Piano lesson',
        person_id: 'p-lilah',
        start_time: '15:30',
        end_time: '16:15',
        all_day: false,
        days_of_week: [],
        event_date: today,
        end_date: today,
        exception_dates: [],
      },
      {
        id: 'ev-soccer',
        title: 'Soccer practice',
        person_id: 'p-gage',
        start_time: '17:00',
        end_time: '18:15',
        all_day: false,
        days_of_week: [],
        event_date: today,
        end_date: today,
        exception_dates: [],
      },
      {
        id: 'ev-dentist',
        title: 'Dentist appointment',
        person_id: 'p-alexa',
        start_time: '09:00',
        end_time: '10:00',
        all_day: false,
        days_of_week: [],
        event_date: addDays(today, 1),
        end_date: addDays(today, 1),
        exception_dates: [],
      },
      {
        id: 'ev-library',
        title: 'Library book return',
        person_id: null,
        start_time: null,
        end_time: null,
        all_day: true,
        days_of_week: [],
        event_date: addDays(today, 2),
        end_date: addDays(today, 2),
        exception_dates: [],
      },
      {
        id: 'ev-movie',
        title: 'Family movie night',
        person_id: null,
        start_time: '19:00',
        end_time: '21:00',
        all_day: false,
        days_of_week: [],
        event_date: addDays(today, 3),
        end_date: addDays(today, 3),
        exception_dates: [],
      },
    ],
    chores: [
      {
        id: 'chore-feed',
        name: 'Feed the chickens & collect eggs',
        assignee_id: 'p-lilah',
        status: 'done',
        duration_minutes: 10,
      },
      {
        id: 'chore-dish',
        name: 'Unload dishwasher',
        assignee_id: 'p-gage',
        status: 'open',
        duration_minutes: 15,
      },
      {
        id: 'chore-counters',
        name: 'Wipe kitchen counters',
        assignee_id: 'p-alexa',
        status: 'open',
        duration_minutes: 10,
      },
      {
        id: 'chore-compost',
        name: 'Take out compost',
        assignee_id: 'p-gage',
        status: 'open',
        duration_minutes: 5,
      },
    ],
    meals: [
      {
        id: 'meal-0',
        meal_date: today,
        title: 'Sheet Pan Honey Mustard Salmon',
        dinner_time: '18:00',
        cook_id: 'p-gage',
        recipe_id: 'rec-salmon',
      },
      {
        id: 'meal-1',
        meal_date: addDays(today, 1),
        title: 'Slow Cooker Pot Roast & Carrots',
        dinner_time: '18:30',
        cook_id: 'p-alexa',
        recipe_id: 'rec-roast',
      },
      {
        id: 'meal-2',
        meal_date: addDays(today, 2),
        title: 'Crispy Lemon Herb Chicken Thighs',
        dinner_time: '17:45',
        cook_id: 'p-gage',
        recipe_id: 'rec-chicken',
      },
      {
        id: 'meal-3',
        meal_date: addDays(today, 3),
        title: 'Homemade Margherita Pizza',
        dinner_time: '18:00',
        cook_id: 'p-alexa',
        recipe_id: null,
      },
      {
        id: 'meal-4',
        meal_date: addDays(today, 4),
        title: 'Taco Night with Fresh Salsa',
        dinner_time: '18:00',
        cook_id: 'p-gage',
        recipe_id: null,
      },
      {
        id: 'meal-5',
        meal_date: addDays(today, 5),
        title: 'Baked Ziti with Ricotta',
        dinner_time: '17:30',
        cook_id: 'p-alexa',
        recipe_id: null,
      },
      {
        id: 'meal-6',
        meal_date: addDays(today, 6),
        title: 'Leftovers & Kitchen Sink Soup',
        dinner_time: '18:00',
        cook_id: null,
        recipe_id: null,
      },
    ],
    recipes: [
      {
        id: 'rec-salmon',
        title: 'Sheet Pan Honey Mustard Salmon',
        emoji: '🐟',
        subtitle: 'Crispy roasted baby potatoes & tender green beans',
        ingredients: [
          '4 salmon fillets (6 oz each)',
          '1.5 lbs baby gold potatoes, halved',
          '1 lb fresh green beans, trimmed',
          '3 tbsp Dijon mustard',
          '2 tbsp honey',
          '2 tbsp olive oil',
          '3 cloves garlic, minced',
          '1 tsp smoked paprika',
          'Salt & black pepper',
        ],
        steps:
          'Preheat oven to 400°F (200°C).\nToss halved potatoes with olive oil, salt, and pepper. Roast on sheet pan for 15 minutes.\nWhisk Dijon mustard, honey, garlic, paprika, and olive oil for the glaze.\nPULL|Set aside 1 plain salmon fillet for Lilah with gentle olive oil and salt only.\nPlace salmon and green beans around potatoes. Brush honey mustard glaze over salmon.\nRoast for 12–15 minutes until salmon flakes easily and beans are tender.\nTIP|Broil the last 2 minutes for extra caramelized glaze edges!',
        prep_minutes: 15,
        cook_minutes: 25,
        servings_label: '4 servings',
        timing_label: '40 min total',
        protein_note: '~38g protein',
        footer: 'Made with love by Chef Pip 🧡',
      },
      {
        id: 'rec-roast',
        title: 'Slow Cooker Pot Roast & Carrots',
        emoji: '🍲',
        subtitle: 'Melt-in-your-mouth chuck roast with savory broth gravy',
        ingredients: [
          '3 lbs beef chuck roast',
          '1 lb whole rainbow carrots, scrubbed',
          '1 lb baby red potatoes',
          '1 yellow onion, quartered',
          '2 cups beef bone broth',
          '2 tbsp Worcestershire sauce',
          '1 tbsp fresh rosemary, chopped',
          '3 sprigs fresh thyme',
          'Salt and black pepper',
        ],
        steps:
          'Season roast generously with salt and pepper. Sear in hot skillet 4 min per side.\nLayer onion, carrots, and potatoes in slow cooker bottom; place roast on top.\nPour broth and Worcestershire sauce around roast; tuck herbs into sides.\nCover and cook on LOW for 8 hours (or HIGH for 5 hours) until fork tender.\nTIP|Skim broth and reduce in a saucepan for 5 minutes for a rich gravy!',
        prep_minutes: 20,
        cook_minutes: 480,
        servings_label: '6 servings',
        timing_label: 'Low 8 hrs',
        protein_note: '~42g protein',
        footer: 'Made with love by Chef Pip 🧡',
      },
      {
        id: 'rec-chicken',
        title: 'Crispy Lemon Herb Chicken Thighs',
        emoji: '🍗',
        subtitle: 'Golden crispy skin with lemon garlic pan sauce',
        ingredients: [
          '6 bone-in, skin-on chicken thighs',
          '2 lemons, sliced into rounds',
          '4 cloves garlic, smashed',
          '2 tbsp olive oil',
          '1 tbsp fresh oregano',
          'Salt & black pepper',
        ],
        steps:
          'Pat chicken dry and season generously with salt and pepper.\nSear skin-side down in cast iron skillet 10 minutes until deeply golden.\nFlip chicken, tuck lemon slices and garlic around thighs.\nTransfer skillet to 375°F oven for 20 minutes until cooked through.',
        prep_minutes: 10,
        cook_minutes: 30,
        servings_label: '4 servings',
        timing_label: '40 min',
        protein_note: '~35g protein',
        footer: 'Made with love by Chef Pip 🧡',
      },
    ],
  }
}

export function getDemoPipMessages(): DisplayPipMessage[] {
  return [
    {
      id: 'demo-msg-1',
      author_kind: 'person',
      author_label: 'Kitchen display',
      body: "What's for dinner tonight?",
      created_at: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    },
    {
      id: 'demo-msg-2',
      author_kind: 'assistant',
      author_label: 'Pip',
      body: 'Tonight is Sheet Pan Honey Mustard Salmon at 6:00 PM! Gage is cooking. 🐟',
      created_at: new Date(Date.now() - 1000 * 60 * 11).toISOString(),
    },
  ]
}

export function getCannedPipReply(text: string): string {
  const lower = text.toLowerCase()
  if (lower.includes('dinner') || lower.includes('food') || lower.includes('eat')) {
    return "Tonight's dinner is Sheet Pan Honey Mustard Salmon at 6:00 PM (cooked by Gage)! Tomorrow is Pot Roast."
  }
  if (lower.includes('grocer') || lower.includes('list') || lower.includes('add to')) {
    const item = text.replace(/^add to groceries:\s*/i, '').trim()
    return item ? `Added "${item}" to your grocery list! 🛒` : 'Added to the grocery list! 🛒'
  }
  if (lower.includes('chore')) {
    return 'There are 3 chores left today: unload dishwasher (Gage), wipe kitchen counters (Alexa), and take out compost (Gage).'
  }
  if (lower.includes('today') || lower.includes('schedule') || lower.includes("what's on")) {
    return "Today you have Piano lesson at 3:30 PM (Lilah) and Soccer practice at 5:00 PM (Gage)."
  }
  if (lower.includes('reminder')) {
    return 'No urgent reminders right now! Everything is on schedule for today.'
  }
  return "Got it! I've noted that for the family. Anything else I can help with? 🧡"
}

