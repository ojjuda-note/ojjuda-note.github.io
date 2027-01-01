-- Retire purchases from both the public RPC and its implementation.
-- Keep existing receipts and the paid-round exclusion in record_practice_game_result.
revoke execute on function public.buy_janggi_round_hints(uuid, uuid),
  ojjuda_game_internal.buy_janggi_round_hints(uuid, uuid)
from public, anon, authenticated;
