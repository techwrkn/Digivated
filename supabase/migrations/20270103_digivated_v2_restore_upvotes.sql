-- Upvotes from before The Floor, read from the old store on 2026-12-22. Each one is a
-- permanent earned point dated to its launch, so Today is unaffected. Safe to run again.
SELECT public.digivated_v2_points(l.id, 'upvote', old.votes, 0, 'upvote-legacy:' || l.id, NULL, l.created_at)
FROM (VALUES
  ('0964eafb-d233-4a85-8b7f-cdfbf4999d24', 9), -- MacZentra
  ('9b10cabe-af29-474a-afca-edb5eff5b46b', 5), -- Riff
  ('141a4936-ebfa-4051-bdc8-31f0ad8dc74f', 4), -- KinetixSEO
  ('941fbe04-e9b2-4404-be5c-3a410045e283', 2), -- IndiePvP
  ('63e15b36-93e0-4deb-9980-f61999d47792', 2), -- TLDW
  ('8252ab36-cf35-457d-9046-7fe4e4366071', 1), -- Slowth
  ('6999857a-b57a-4a6d-bd43-346103c0c0be', 1), -- BuildMyShopAI
  ('14333124-c7e2-4731-85df-3f62be4d4ffb', 1), -- Superlurk
  ('3dd56205-ccd3-46df-a73c-7db6c46ece7e', 1), -- Fourworld.js
  ('6eeea8c5-ac13-4a03-bc3e-524444c53291', 1), -- Maher Ledger
  ('6e8bd57b-cc0f-435f-bbdb-7416eb5fe287', 1), -- NORO
  ('d10b5a96-5163-4515-8b3f-72bbc2af36fb', 1), -- StartupsMap
  ('bf749de4-a374-4036-97d2-822571da5df0', 1), -- DuoDoodle
  ('9992ff29-46ed-41e0-a5b8-a73dd20db5e7', 1), -- What Did You Make?
  ('3ba2bf3b-2826-4ce4-8fd0-e75605dcc4f3', 1)  -- ShipPress
) AS old(legacy_ref, votes)
JOIN public.listings l ON l.legacy_ref::text = old.legacy_ref;
