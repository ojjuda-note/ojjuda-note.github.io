// The public site sends an administrative area and an optional coarse weather cell.
import {createHandler} from './forecast.mjs';

const keys = Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}'))
  .filter((key): key is string => typeof key === 'string' && key.startsWith('sb_publishable_'));
Deno.serve(createHandler({keys}));
