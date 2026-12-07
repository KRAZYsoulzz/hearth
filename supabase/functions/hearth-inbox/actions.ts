import type { SupabaseClient } from '@supabase/supabase-js';
import type { InboxAction } from './schema.ts';

export interface PersonRow {
  id: string;
  name: string;
}

export interface ActionExecutionResult {
  executed: string[];
  failed: string[];
}

const MAX_ACTIONS = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;
const MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);

function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

function clip(v: string, max: number): string {
  return v.trim().slice(0, max);
}

function toTitleCase(input: string): string {
  const words = input.trim().split(/\s+/).filter(Boolean);
  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && MINOR_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function sanitizeDays(days: unknown): number[] | null {
  if (!Array.isArray(days)) return null;
  const clean = Array.from(
    new Set(days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);
  return clean.length > 0 ? clean : null;
}

function validPersonId(id: unknown, people: PersonRow[]): string | null {
  if (!isUuid(id)) return null;
  return people.some((p) => p.id === id) ? id : null;
}

function validChoreAssigneeId(id: unknown, people: PersonRow[]): string | null {
  const pid = validPersonId(id, people);
  if (!pid) return null;
  const person = people.find((p) => p.id === pid);
  // Hilltop rule: never assign chores to Lilah
  if (person && person.name.trim().toLowerCase() === 'lilah') return null;
  return pid;
}

export async function executeActions(
  supabase: SupabaseClient,
  householdId: string,
  assistantName: string,
  people: PersonRow[],
  rawActions: InboxAction[]
): Promise<ActionExecutionResult> {
  const executed: string[] = [];
  const failed: string[] = [];
  const actions = rawActions.slice(0, MAX_ACTIONS);

  for (const action of actions) {
    try {
      switch (action.type) {
        case 'add_grocery_items': {
          const items = (action.items ?? [])
            .map((s) => (typeof s === 'string' ? clip(s, 80) : ''))
            .filter(Boolean);
          if (items.length === 0) break;
          const rows = items.map((name) => ({ household_id: householdId, name, done: false }));
          const { error } = await supabase.from('grocery_items').insert(rows);
          if (error) throw new Error(error.message);
          executed.push(`add_grocery_items(${items.length})`);
          break;
        }

        case 'remove_grocery_items': {
          const ids = (action.ids ?? []).filter(isUuid);
          if (ids.length === 0) break;
          const { error } = await supabase
            .from('grocery_items')
            .delete()
            .eq('household_id', householdId)
            .in('id', ids);
          if (error) throw new Error(error.message);
          executed.push(`remove_grocery_items(${ids.length})`);
          break;
        }

        case 'add_chore': {
          const rawName = typeof action.name === 'string' ? action.name.trim() : '';
          if (!rawName) throw new Error('missing chore name');
          const name = clip(toTitleCase(rawName), 80);
          const times = Math.min(14, Math.max(1, Math.round(action.times_per_week ?? 1)));
          const duration = Math.min(480, Math.max(1, Math.round(action.duration_minutes ?? 15)));
          const days = sanitizeDays(action.days_of_week);
          const { error } = await supabase.from('chores').insert({
            household_id: householdId,
            name,
            times_per_week: times,
            duration_minutes: duration,
            days_of_week: days,
          });
          if (error) throw new Error(error.message);
          executed.push(`add_chore(${name})`);
          break;
        }

        case 'update_chore': {
          if (!isUuid(action.id)) throw new Error('invalid chore id');
          const patch: Record<string, unknown> = {};
          if (typeof action.name === 'string' && action.name.trim()) {
            patch.name = clip(toTitleCase(action.name), 80);
          }
          if (typeof action.times_per_week === 'number') {
            patch.times_per_week = Math.min(14, Math.max(1, Math.round(action.times_per_week)));
          }
          if (typeof action.duration_minutes === 'number') {
            patch.duration_minutes = Math.min(480, Math.max(1, Math.round(action.duration_minutes)));
          }
          if (action.days_of_week !== undefined) {
            patch.days_of_week = sanitizeDays(action.days_of_week);
          }
          if (Object.keys(patch).length === 0) break;
          const { error } = await supabase
            .from('chores')
            .update(patch)
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`update_chore(${action.id})`);
          break;
        }

        case 'delete_chore': {
          if (!isUuid(action.id)) throw new Error('invalid chore id');
          const { error } = await supabase
            .from('chores')
            .delete()
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`delete_chore(${action.id})`);
          break;
        }

        case 'upsert_chore_instance': {
          if (!isUuid(action.chore_id)) throw new Error('invalid chore_id');
          if (!action.scheduled_date || !DATE_RE.test(action.scheduled_date)) {
            throw new Error('invalid scheduled_date');
          }
          const status = action.status ?? 'todo';
          const assigneeId = validChoreAssigneeId(action.assignee_id, people);
          const { data: existing, error: selErr } = await supabase
            .from('chore_instances')
            .select('id')
            .eq('household_id', householdId)
            .eq('chore_id', action.chore_id)
            .eq('scheduled_date', action.scheduled_date)
            .limit(1);
          if (selErr) throw new Error(selErr.message);

          if (existing && existing.length > 0) {
            const { error } = await supabase
              .from('chore_instances')
              .update({ status, assignee_id: assigneeId })
              .eq('id', existing[0].id)
              .eq('household_id', householdId);
            if (error) throw new Error(error.message);
          } else {
            const { error } = await supabase.from('chore_instances').insert({
              household_id: householdId,
              chore_id: action.chore_id,
              scheduled_date: action.scheduled_date,
              status,
              assignee_id: assigneeId,
            });
            if (error) throw new Error(error.message);
          }
          executed.push(`upsert_chore_instance(${action.scheduled_date})`);
          break;
        }

        case 'update_chore_instance': {
          if (!isUuid(action.id)) throw new Error('invalid chore_instance id');
          const patch: Record<string, unknown> = {};
          if (action.scheduled_date && DATE_RE.test(action.scheduled_date)) {
            patch.scheduled_date = action.scheduled_date;
          }
          if (action.status) patch.status = action.status;
          if (action.assignee_id !== undefined) {
            patch.assignee_id = validChoreAssigneeId(action.assignee_id, people);
          }
          if (Object.keys(patch).length === 0) break;
          const { error } = await supabase
            .from('chore_instances')
            .update(patch)
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`update_chore_instance(${action.id})`);
          break;
        }

        case 'add_event': {
          const title = typeof action.title === 'string' ? clip(action.title, 80) : '';
          if (!title) throw new Error('missing event title');
          const allDay = Boolean(action.all_day);
          const days = sanitizeDays(action.days_of_week);
          const row: Record<string, unknown> = {
            household_id: householdId,
            title,
            all_day: allDay,
            source: 'manual',
            share_scope: 'household',
            person_id: validPersonId(action.person_id, people),
            notes: typeof action.notes === 'string' ? action.notes.trim() : '',
          };
          if (action.event_date && DATE_RE.test(action.event_date)) row.event_date = action.event_date;
          if (action.end_date && DATE_RE.test(action.end_date)) row.end_date = action.end_date;
          if (days) row.days_of_week = days;
          if (!allDay) {
            if (action.start_time && TIME_RE.test(action.start_time)) row.start_time = action.start_time;
            if (action.end_time && TIME_RE.test(action.end_time)) row.end_time = action.end_time;
            if (action.leave_time && TIME_RE.test(action.leave_time)) row.leave_time = action.leave_time;
          }
          const { error } = await supabase.from('events').insert(row);
          if (error) throw new Error(error.message);
          executed.push(`add_event(${title})`);
          break;
        }

        case 'update_event': {
          if (!isUuid(action.id)) throw new Error('invalid event id');
          const patch: Record<string, unknown> = {};
          if (typeof action.title === 'string' && action.title.trim()) patch.title = clip(action.title, 80);
          if (action.event_date !== undefined) {
            patch.event_date = action.event_date && DATE_RE.test(action.event_date) ? action.event_date : null;
          }
          if (action.end_date !== undefined) {
            patch.end_date = action.end_date && DATE_RE.test(action.end_date) ? action.end_date : null;
          }
          if (action.days_of_week !== undefined) patch.days_of_week = sanitizeDays(action.days_of_week) ?? [];
          if (typeof action.all_day === 'boolean') patch.all_day = action.all_day;
          if (action.start_time !== undefined) {
            patch.start_time = action.start_time && TIME_RE.test(action.start_time) ? action.start_time : null;
          }
          if (action.end_time !== undefined) {
            patch.end_time = action.end_time && TIME_RE.test(action.end_time) ? action.end_time : null;
          }
          if (action.leave_time !== undefined) {
            patch.leave_time = action.leave_time && TIME_RE.test(action.leave_time) ? action.leave_time : null;
          }
          if (action.person_id !== undefined) patch.person_id = validPersonId(action.person_id, people);
          if (typeof action.notes === 'string') patch.notes = action.notes.trim();
          if (Array.isArray(action.exception_dates)) {
            patch.exception_dates = action.exception_dates.filter((d) => typeof d === 'string' && DATE_RE.test(d));
          }
          if (Object.keys(patch).length === 0) break;
          const { error } = await supabase
            .from('events')
            .update(patch)
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`update_event(${action.id})`);
          break;
        }

        case 'delete_event': {
          if (!isUuid(action.id)) throw new Error('invalid event id');
          if (action.ignore_sync) {
            const { data: ev } = await supabase
              .from('events')
              .select('title, external_id')
              .eq('id', action.id)
              .eq('household_id', householdId)
              .maybeSingle();
            if (ev && (ev.external_id || ev.title)) {
              await supabase.from('event_sync_ignores').insert({
                household_id: householdId,
                external_id: ev.external_id || null,
                title: ev.title || null,
              });
            }
          }
          const { error } = await supabase
            .from('events')
            .delete()
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`delete_event(${action.id})`);
          break;
        }

        case 'add_reminder': {
          const body = typeof action.body === 'string' ? clip(action.body, 500) : '';
          if (!body) throw new Error('missing reminder body');
          const { error } = await supabase.from('reminders').insert({
            household_id: householdId,
            body,
            due_at: action.due_at || null,
            repeat: action.repeat ?? 'none',
            person_id: validPersonId(action.person_id, people),
            done: false,
          });
          if (error) throw new Error(error.message);
          executed.push(`add_reminder(${body.slice(0, 30)})`);
          break;
        }

        case 'update_reminder': {
          if (!isUuid(action.id)) throw new Error('invalid reminder id');
          const patch: Record<string, unknown> = {};
          if (typeof action.body === 'string' && action.body.trim()) patch.body = clip(action.body, 500);
          if (action.due_at !== undefined) patch.due_at = action.due_at;
          if (action.repeat) patch.repeat = action.repeat;
          if (typeof action.done === 'boolean') patch.done = action.done;
          if (action.person_id !== undefined) patch.person_id = validPersonId(action.person_id, people);
          if (Object.keys(patch).length === 0) break;
          const { error } = await supabase
            .from('reminders')
            .update(patch)
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`update_reminder(${action.id})`);
          break;
        }

        case 'delete_reminder': {
          if (!isUuid(action.id)) throw new Error('invalid reminder id');
          const { error } = await supabase
            .from('reminders')
            .delete()
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`delete_reminder(${action.id})`);
          break;
        }

        case 'upsert_meal': {
          if (!action.meal_date || !DATE_RE.test(action.meal_date)) throw new Error('invalid meal_date');
          const title = typeof action.title === 'string' ? clip(action.title, 80) : '';
          if (!title) throw new Error('missing meal title');
          const dinnerTime = action.dinner_time && TIME_RE.test(action.dinner_time) ? action.dinner_time : null;
          const notes = typeof action.notes === 'string' ? action.notes.trim() : '';
          const recipeId = isUuid(action.recipe_id) ? action.recipe_id : null;

          const { data: existing, error: selErr } = await supabase
            .from('meals')
            .select('id')
            .eq('household_id', householdId)
            .eq('meal_date', action.meal_date)
            .limit(1);
          if (selErr) throw new Error(selErr.message);

          if (existing && existing.length > 0) {
            const { error } = await supabase
              .from('meals')
              .update({ title, dinner_time: dinnerTime, notes, recipe_id: recipeId })
              .eq('id', existing[0].id)
              .eq('household_id', householdId);
            if (error) throw new Error(error.message);
          } else {
            const { error } = await supabase.from('meals').insert({
              household_id: householdId,
              meal_date: action.meal_date,
              title,
              dinner_time: dinnerTime,
              notes,
              recipe_id: recipeId,
            });
            if (error) throw new Error(error.message);
          }
          executed.push(`upsert_meal(${action.meal_date}: ${title})`);
          break;
        }

        case 'delete_meal': {
          if (!isUuid(action.id)) throw new Error('invalid meal id');
          const { error } = await supabase
            .from('meals')
            .delete()
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`delete_meal(${action.id})`);
          break;
        }

        case 'add_honey_do_item': {
          const title = typeof action.title === 'string' ? clip(action.title, 200) : '';
          if (!title) throw new Error('missing honey-do title');
          const { error } = await supabase.from('honey_do_items').insert({
            household_id: householdId,
            title,
            notes: typeof action.notes === 'string' ? action.notes.trim() : '',
            done: false,
          });
          if (error) throw new Error(error.message);
          executed.push(`add_honey_do_item(${title.slice(0, 30)})`);
          break;
        }

        case 'update_honey_do_item': {
          if (!isUuid(action.id)) throw new Error('invalid honey_do_item id');
          const patch: Record<string, unknown> = {};
          if (typeof action.title === 'string' && action.title.trim()) patch.title = clip(action.title, 200);
          if (typeof action.notes === 'string') patch.notes = action.notes.trim();
          if (typeof action.done === 'boolean') {
            patch.done = action.done;
            patch.done_at = action.done ? new Date().toISOString() : null;
          }
          if (Object.keys(patch).length === 0) break;
          const { error } = await supabase
            .from('honey_do_items')
            .update(patch)
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`update_honey_do_item(${action.id})`);
          break;
        }

        case 'add_honey_do_detail': {
          if (!isUuid(action.item_id)) throw new Error('invalid honey_do item_id');
          const kind = action.kind ?? 'note';
          const row: Record<string, unknown> = {
            household_id: householdId,
            item_id: action.item_id,
            kind,
            added_by_type: 'assistant',
            added_by_name: assistantName,
          };
          if (kind === 'note') row.body = action.body?.trim() || '';
          if (kind === 'part') {
            row.part_name = action.part_name?.trim() || '';
            row.part_number = action.part_number?.trim() || null;
            row.where_to_buy = action.where_to_buy?.trim() || null;
          }
          if (kind === 'link') {
            row.link_title = action.link_title?.trim() || null;
            row.url = action.url?.trim() || '';
          }
          const { error } = await supabase.from('honey_do_details').insert(row);
          if (error) throw new Error(error.message);
          executed.push(`add_honey_do_detail(${kind})`);
          break;
        }

        case 'update_recipe': {
          if (!isUuid(action.id)) throw new Error('invalid recipe id');
          const patch: Record<string, unknown> = {};
          if (typeof action.title === 'string' && action.title.trim()) patch.title = clip(action.title, 120);
          if (typeof action.subtitle === 'string') patch.subtitle = clip(action.subtitle, 80);
          if (Array.isArray(action.ingredients)) patch.ingredients = action.ingredients.slice(0, 80);
          if (typeof action.steps === 'string') patch.steps = action.steps.slice(0, 8000);
          if (typeof action.prep_minutes === 'number') patch.prep_minutes = Math.min(1440, Math.max(0, action.prep_minutes));
          if (typeof action.cook_minutes === 'number') patch.cook_minutes = Math.min(1440, Math.max(0, action.cook_minutes));
          if (typeof action.servings === 'number') patch.servings = Math.min(99, Math.max(1, action.servings));
          if (typeof action.is_shared === 'boolean') patch.is_shared = action.is_shared;
          if (Object.keys(patch).length === 0) break;
          const { error } = await supabase
            .from('recipes')
            .update(patch)
            .eq('id', action.id)
            .eq('household_id', householdId);
          if (error) throw new Error(error.message);
          executed.push(`update_recipe(${action.id})`);
          break;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failed.push(`${action.type}: ${msg}`);
      console.error(`[hearth-inbox] action failed (${action.type}):`, msg);
    }
  }

  return { executed, failed };
}
