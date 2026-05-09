-- Dev seed — password for all accounts is: password123
INSERT INTO users(id,username,email,password_hash) VALUES
  ('11111111-1111-1111-1111-111111111111','player1','p1@test.com','$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/lewAm2tGJXVm5rHa6'),
  ('22222222-2222-2222-2222-222222222222','gangster','g1@test.com','$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/lewAm2tGJXVm5rHa6')
ON CONFLICT DO NOTHING;

INSERT INTO player_stats(user_id,cash,kills,deaths,playtime_seconds) VALUES
  ('11111111-1111-1111-1111-111111111111',12500,47,12,7200),
  ('22222222-2222-2222-2222-222222222222',99999,150,4,86400)
ON CONFLICT DO NOTHING;
