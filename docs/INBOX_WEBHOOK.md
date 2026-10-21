# Inbox webhook (wake the bot on new messages)

Migrations `010_inbox_webhook.sql` and `014_inbox_addressee.sql` add an AFTER INSERT trigger on `public.messages`.
When a **person** (never `assistant`, so no loops) posts, Hearth sends an async
`pg_net` POST to the webhook matching that household and addressee target (`house_pip` or `pip`). Failures never block the message.

Body:
```json
{"event":"hearth.inbox.message","household_id":"…","message_id":"…","author":"Mom","addressee":"house_pip","preview":"first 200 chars","created_at":"…"}
```
Header: `Authorization: Bearer <key>` by default (configurable).

## Enable for a household (SQL editor, run once)
Replace placeholders. Never commit real values or API keys.

### 1. Household Assistant (House Pip)
```sql
select vault.create_secret('<BOT_WEBHOOK_URL>', 'inbox_webhook_url_<HOUSEHOLD_ID>');
select vault.create_secret('<BOT_WEBHOOK_KEY>', 'inbox_webhook_key_<HOUSEHOLD_ID>');

insert into public.inbox_webhooks (household_id, target, url_secret_name, key_secret_name)
values ('<HOUSEHOLD_ID>', 'house_pip', 'inbox_webhook_url_<HOUSEHOLD_ID>', 'inbox_webhook_key_<HOUSEHOLD_ID>')
on conflict (household_id, target) do update set
  url_secret_name = excluded.url_secret_name,
  key_secret_name = excluded.key_secret_name;
```

### 2. Pip Agent (Pip)
```sql
select vault.create_secret('<PIP_WEBHOOK_URL>', 'inbox_webhook_url_pip_<HOUSEHOLD_ID>');
select vault.create_secret('<PIP_WEBHOOK_KEY>', 'inbox_webhook_key_pip_<HOUSEHOLD_ID>');

insert into public.inbox_webhooks (household_id, target, url_secret_name, key_secret_name)
values ('<HOUSEHOLD_ID>', 'pip', 'inbox_webhook_url_pip_<HOUSEHOLD_ID>', 'inbox_webhook_key_pip_<HOUSEHOLD_ID>')
on conflict (household_id, target) do update set
  url_secret_name = excluded.url_secret_name,
  key_secret_name = excluded.key_secret_name;
```

## Routing & Replies
- **House Pip**: Reads messages for the household and ignores `addressee=pip` messages (only handles `addressee=house_pip`).
- **Pip**: Reads messages with `addressee=eq.pip` filtered by `household_id=eq.<id>`, replies via the existing bot posting path (`POST /rest/v1/messages`, `author_kind: 'assistant'`, `author_label: 'Pip'`, `addressee: 'pip'`, always `household_id`).

Disable: `update public.inbox_webhooks set enabled = false where household_id = '<HOUSEHOLD_ID>' and target = 'house_pip';`
Rotate key: `select vault.update_secret((select id from vault.secrets where name = 'inbox_webhook_key_<HOUSEHOLD_ID>'), '<NEW_KEY>');`
Check deliveries: `select * from net._http_response order by created desc limit 10;`
