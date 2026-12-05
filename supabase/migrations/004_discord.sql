-- Контакт: Telegram або Discord, обидва необов'язкові (можна писати в грі).
-- Роль визначає білд (усі учасники — кандидати в менеджери), ставку — командування біржі.
alter table public.applicants add column discord text check (char_length(discord) <= 64);
alter table public.claims     add column discord text check (char_length(discord) <= 64);
alter table public.applicants alter column role set default 'manager';
alter table public.claims     alter column role set default 'manager';
