/**
 * Idempotent PostgreSQL DDL matching db/schema.ts.
 * Used by PGlite test harnesses and optional local bootstrap scripts.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx ON users (email);

CREATE TABLE IF NOT EXISTS profiles (
  user_id uuid PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  address_line1 text NOT NULL,
  city text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  diet text DEFAULT 'veg' NOT NULL,
  allergens text[] DEFAULT '{}'::text[] NOT NULL,
  default_budget integer DEFAULT 500 NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT profiles_diet_check CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  CONSTRAINT profiles_budget_check CHECK (default_budget > 0)
);
CREATE INDEX IF NOT EXISTS profiles_city_idx ON profiles (city);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_unique_idx ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  prefix text NOT NULL,
  last_four text NOT NULL,
  scopes text[] DEFAULT '{}'::text[] NOT NULL,
  is_eval boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS tokens_token_hash_unique_idx ON tokens (token_hash);
CREATE INDEX IF NOT EXISTS tokens_user_id_idx ON tokens (user_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY NOT NULL,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating double precision NOT NULL,
  open_hours text NOT NULL,
  is_open boolean DEFAULT true NOT NULL,
  price_band integer NOT NULL,
  CONSTRAINT restaurants_price_band_check CHECK (price_band BETWEEN 1 AND 4)
);
CREATE INDEX IF NOT EXISTS restaurants_city_idx ON restaurants (city);
CREATE INDEX IF NOT EXISTS restaurants_city_cuisine_idx ON restaurants (city, cuisine);
CREATE INDEX IF NOT EXISTS restaurants_is_open_idx ON restaurants (is_open);

CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY NOT NULL,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  veg_type text NOT NULL,
  jain_friendly boolean DEFAULT false NOT NULL,
  spice_level integer NOT NULL,
  allergens text[] DEFAULT '{}'::text[] NOT NULL,
  price integer NOT NULL,
  prep_minutes integer NOT NULL,
  rating double precision NOT NULL,
  CONSTRAINT dishes_veg_type_check CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  CONSTRAINT dishes_spice_level_check CHECK (spice_level BETWEEN 0 AND 5),
  CONSTRAINT dishes_price_check CHECK (price >= 0),
  CONSTRAINT dishes_prep_minutes_check CHECK (prep_minutes >= 0)
);
CREATE INDEX IF NOT EXISTS dishes_restaurant_id_idx ON dishes (restaurant_id);
CREATE INDEX IF NOT EXISTS dishes_veg_type_price_idx ON dishes (veg_type, price);
CREATE INDEX IF NOT EXISTS dishes_jain_friendly_idx ON dishes (jain_friendly);

CREATE TABLE IF NOT EXISTS carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS carts_user_id_unique_idx ON carts (user_id);

CREATE TABLE IF NOT EXISTS cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  quantity integer NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT cart_items_quantity_check CHECK (quantity > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS cart_items_cart_dish_unique_idx ON cart_items (cart_id, dish_id);
CREATE INDEX IF NOT EXISTS cart_items_cart_id_idx ON cart_items (cart_id);

CREATE TABLE IF NOT EXISTS confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  cart_hash text NOT NULL,
  items_snapshot jsonb NOT NULL,
  bill_snapshot jsonb NOT NULL,
  total integer NOT NULL,
  address_line1 text NOT NULL,
  city text NOT NULL,
  eta_minutes integer NOT NULL,
  requires_extra_confirmation boolean DEFAULT false NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  cancelled_at timestamptz,
  CONSTRAINT confirmations_total_check CHECK (total >= 0)
);
CREATE INDEX IF NOT EXISTS confirmations_user_id_expires_idx ON confirmations (user_id, expires_at);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  confirmation_id uuid REFERENCES confirmations(id) ON DELETE SET NULL,
  status text DEFAULT 'PLACED' NOT NULL,
  item_total integer NOT NULL,
  gst integer NOT NULL,
  delivery_fee integer NOT NULL,
  platform_fee integer NOT NULL,
  total integer NOT NULL,
  free_delivery boolean DEFAULT false NOT NULL,
  address_line1 text NOT NULL,
  city text NOT NULL,
  eta_minutes integer NOT NULL,
  large_order_confirmed boolean DEFAULT false NOT NULL,
  note text,
  placed_at timestamptz DEFAULT now() NOT NULL,
  cancelled_at timestamptz,
  CONSTRAINT orders_status_check CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_confirmation_id_unique_idx ON orders (confirmation_id);
CREATE INDEX IF NOT EXISTS orders_user_id_placed_at_idx ON orders (user_id, placed_at);

CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id) ON DELETE RESTRICT,
  dish_name text NOT NULL,
  veg_type text NOT NULL,
  jain_friendly boolean NOT NULL,
  spice_level integer NOT NULL,
  allergens text[] DEFAULT '{}'::text[] NOT NULL,
  unit_price integer NOT NULL,
  quantity integer NOT NULL,
  line_total integer NOT NULL,
  CONSTRAINT order_items_quantity_check CHECK (quantity > 0)
);
CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON order_items (order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  note text,
  occurred_at timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT order_events_status_check CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'))
);
CREATE INDEX IF NOT EXISTS order_events_order_id_occurred_idx ON order_events (order_id, occurred_at);
`
