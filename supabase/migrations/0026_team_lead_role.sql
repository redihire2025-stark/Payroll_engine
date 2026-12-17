-- Separate file on purpose: a new enum value cannot be used in the same
-- transaction that adds it.
alter type company_role add value if not exists 'team_lead';
