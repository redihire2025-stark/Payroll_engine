-- Whether Redihire's alert email for a request went out, and if not, why.
alter table access_requests add column alert_sent_at timestamptz, add column alert_error text;
