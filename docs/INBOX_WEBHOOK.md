# Inbox webhook (wake the bot on new messages)

Migration `010_inbox_webhook.sql` adds an AFTER INSERT trigger on `public.messages`.
When a **person** (never `assistant`, so no loops) posts, Hearth sends an async
`pg_net` POST to that household's bot webhook. Failures never block the message.

Body:
```json
{"event":"hearth.inbox.message","household_id":"…","message_id":"…","author":"Mom","preview":"first 200 chars","created_at":"…"}
```
Header: `Authorization: Bearer <key>` by default (configurable).

## Enable for a household (SQL editor, run once)
Replace placeholders. Never commit real values.

```sql
select vault.create_secret('<BOT_WEBHOOK_URL>', 'inbox_webhook_url_<HOUSEHOLD_ID>');
select vault.create_secret('<BOT_WEBHOOK_KEY>', 'inbox_webhook_key_<HOUSEHOLD_ID>');

insert into public.inbox_webhooks (household_id, url_secret_name, key_secret_name)
values ('<HOUSEHOLD_ID>', 'inbox_webhook_url_<HOUSEHOLD_ID>', 'inbox_webhook_key_<HOUSEHOLD_ID>');
-- Custom header instead of Bearer:
-- update public.inbox_webhooks set header_name = 'X-Webhook-Key', bearer_prefix = false where household_id = '<HOUSEHOLD_ID>';
```

Disable: `update public.inbox_webhooks set enabled = false where household_id = '<HOUSEHOLD_ID>';`
Rotate key: `select vault.update_secret((select id from vault.secrets where name = 'inbox_webhook_key_<HOUSEHOLD_ID>'), '<NEW_KEY>');`
Check deliveries: `select * from net._http_response order by created desc limit 10;`
