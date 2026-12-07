export type ActionType =
  | 'add_grocery_items'
  | 'remove_grocery_items'
  | 'add_chore'
  | 'update_chore'
  | 'delete_chore'
  | 'upsert_chore_instance'
  | 'update_chore_instance'
  | 'add_event'
  | 'update_event'
  | 'delete_event'
  | 'add_reminder'
  | 'update_reminder'
  | 'delete_reminder'
  | 'upsert_meal'
  | 'delete_meal'
  | 'add_honey_do_item'
  | 'update_honey_do_item'
  | 'add_honey_do_detail'
  | 'update_recipe';

export interface InboxAction {
  type: ActionType;
  id?: string | null;
  // Groceries
  items?: string[] | null;
  ids?: string[] | null;
  // Chores / Chore Instances
  name?: string | null;
  times_per_week?: number | null;
  duration_minutes?: number | null;
  days_of_week?: number[] | null;
  chore_id?: string | null;
  scheduled_date?: string | null;
  status?: 'todo' | 'in_progress' | 'done' | 'skipped' | null;
  assignee_id?: string | null;
  // Events
  title?: string | null;
  event_date?: string | null;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  leave_time?: string | null;
  all_day?: boolean | null;
  person_id?: string | null;
  notes?: string | null;
  exception_dates?: string[] | null;
  ignore_sync?: boolean | null;
  // Reminders
  body?: string | null;
  due_at?: string | null;
  repeat?: 'none' | 'daily' | 'weekly' | null;
  done?: boolean | null;
  // Meals
  meal_date?: string | null;
  dinner_time?: string | null;
  recipe_id?: string | null;
  // Honey-Do details
  item_id?: string | null;
  kind?: 'note' | 'part' | 'link' | null;
  part_name?: string | null;
  part_number?: string | null;
  where_to_buy?: string | null;
  link_title?: string | null;
  url?: string | null;
  // Recipes
  subtitle?: string | null;
  ingredients?: string[] | null;
  steps?: string | null;
  prep_minutes?: number | null;
  cook_minutes?: number | null;
  servings?: number | null;
  is_shared?: boolean | null;
}

export interface InboxPlan {
  is_ack_only: boolean;
  actions: InboxAction[];
  reply: string;
}

export const INBOX_PLAN_JSON_SCHEMA = {
  type: 'object',
  required: ['is_ack_only', 'actions', 'reply'],
  properties: {
    is_ack_only: {
      type: 'boolean',
      description:
        'True ONLY when the message is a simple thank-you or acknowledgement needing no DB action and no reply.',
    },
    actions: {
      type: 'array',
      description: 'Ordered list of Hearth database actions to execute. Empty if conversational or ack-only.',
      items: {
        type: 'object',
        required: ['type'],
        properties: {
          type: {
            type: 'string',
            enum: [
              'add_grocery_items',
              'remove_grocery_items',
              'add_chore',
              'update_chore',
              'delete_chore',
              'upsert_chore_instance',
              'update_chore_instance',
              'add_event',
              'update_event',
              'delete_event',
              'add_reminder',
              'update_reminder',
              'delete_reminder',
              'upsert_meal',
              'delete_meal',
              'add_honey_do_item',
              'update_honey_do_item',
              'add_honey_do_detail',
              'update_recipe',
            ],
          },
          id: { type: 'string' },
          items: { type: 'array', items: { type: 'string' } },
          ids: { type: 'array', items: { type: 'string' } },
          name: { type: 'string' },
          times_per_week: { type: 'integer' },
          duration_minutes: { type: 'integer' },
          days_of_week: { type: 'array', items: { type: 'integer' } },
          chore_id: { type: 'string' },
          scheduled_date: { type: 'string' },
          status: { type: 'string', enum: ['todo', 'in_progress', 'done', 'skipped'] },
          assignee_id: { type: 'string' },
          title: { type: 'string' },
          event_date: { type: 'string' },
          end_date: { type: 'string' },
          start_time: { type: 'string' },
          end_time: { type: 'string' },
          leave_time: { type: 'string' },
          all_day: { type: 'boolean' },
          person_id: { type: 'string' },
          notes: { type: 'string' },
          exception_dates: { type: 'array', items: { type: 'string' } },
          ignore_sync: { type: 'boolean' },
          body: { type: 'string' },
          due_at: { type: 'string' },
          repeat: { type: 'string', enum: ['none', 'daily', 'weekly'] },
          done: { type: 'boolean' },
          meal_date: { type: 'string' },
          dinner_time: { type: 'string' },
          recipe_id: { type: 'string' },
          item_id: { type: 'string' },
          kind: { type: 'string', enum: ['note', 'part', 'link'] },
          part_name: { type: 'string' },
          part_number: { type: 'string' },
          where_to_buy: { type: 'string' },
          link_title: { type: 'string' },
          url: { type: 'string' },
          subtitle: { type: 'string' },
          ingredients: { type: 'array', items: { type: 'string' } },
          steps: { type: 'string' },
          prep_minutes: { type: 'integer' },
          cook_minutes: { type: 'integer' },
          servings: { type: 'integer' },
          is_shared: { type: 'boolean' },
        },
      },
    },
    reply: {
      type: 'string',
      description:
        'Warm, concise reply (1-4 sentences, max 1800 chars) to post in Hearth inbox. Empty string when is_ack_only is true.',
    },
  },
};
