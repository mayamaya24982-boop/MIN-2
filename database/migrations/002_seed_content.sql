-- Starter roleplay content. Admins can edit or disable all of it from the dashboard.
INSERT INTO jobs (id, name, description, salary, max_slots, requires_approval) VALUES
  ('police', 'Police Officer', 'Keep the city safe. Applications are reviewed by staff.', 450, 8, 1),
  ('medic', 'Paramedic', 'Revive and heal citizens. Applications are reviewed by staff.', 420, 6, 1),
  ('miner', 'Miner', 'Supply ore to the industrial district.', 280, 30, 0),
  ('farmer', 'Farmer', 'Grow food for the market stalls.', 260, 30, 0),
  ('chef', 'Chef', 'Cook for the harbor restaurants.', 300, 12, 0),
  ('builder', 'Builder', 'Construct and repair city buildings.', 340, 15, 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO properties (id, name, description, location, price) VALUES
  ('harbor-loft', 'Harbor Loft', 'A bright loft above the fish market.', 'Harbor District', 3500),
  ('hill-cottage', 'Hillside Cottage', 'Quiet cottage with a garden.', 'North Hills', 5200),
  ('market-stall-3', 'Market Stall #3', 'A prime stall in the central market.', 'Central Market', 1800),
  ('castle-manor', 'Castle Quarter Manor', 'The finest address in the city.', 'Castle Quarter', 24000),
  ('forest-cabin', 'Forest Cabin', 'A secluded cabin for two.', 'Eastern Woods', 2900)
ON CONFLICT (id) DO NOTHING;

INSERT INTO shop_items (id, name, description, price, material, quantity) VALUES
  ('bread', 'Fresh Bread', 'Six loaves from the bakery.', 24, 'BREAD', 6),
  ('steak', 'Grilled Steak', 'Four servings, very filling.', 48, 'COOKED_BEEF', 4),
  ('water', 'Water Bottle', 'Restores thirst.', 6, 'WATER_BOTTLE', 1),
  ('torch', 'Torches', 'A bundle of sixteen.', 20, 'TORCH', 16),
  ('pickaxe', 'Iron Pickaxe', 'Required equipment for miners.', 140, 'IRON_PICKAXE', 1),
  ('seeds', 'Wheat Seeds', 'A starter pack for farmers.', 16, 'WHEAT_SEEDS', 16)
ON CONFLICT (id) DO NOTHING;

INSERT INTO missions (id, title, description, objective, target, reward_cash, reward_xp) VALUES
  ('hello-world', 'Say Hello', 'Send your first ThamChat message.', 'message_sent', 1, 100, 50),
  ('first-transfer', 'Pay It Forward', 'Send money to another citizen.', 'transfer_made', 1, 150, 75),
  ('get-a-job', 'Gainfully Employed', 'Join a job.', 'job_joined', 1, 250, 100),
  ('local-voice', 'Local Voice', 'Publish a post on Buzz.', 'post_created', 1, 100, 50),
  ('shopper', 'Market Day', 'Buy something from the shop.', 'item_purchased', 1, 50, 25),
  ('resident', 'Resident', 'Spend 60 minutes in the city.', 'playtime_minute', 60, 500, 300)
ON CONFLICT (id) DO NOTHING;
