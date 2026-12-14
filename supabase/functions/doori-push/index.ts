// The pair feature has been retired. Old clients cannot enqueue any notification.
Deno.serve(() => new Response(null, { status: 410, headers: { 'Cache-Control': 'no-store' } }));
