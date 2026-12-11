-- Apply the same retention change where 20261211050447 is already registered.
-- The existing focus-reference-retention and focus-detail-retention cron jobs
-- call these functions daily. Photo expiry leaves the approved recipe intact.
create or replace function focus_reference.purge() returns void language sql set search_path='' as $$
    delete from focus_reference.submissions where (status='pending' and created_at<=now()-interval '30 days')
        or (status='approved' and decided_at<=now()-interval '365 days')
        or (status in ('rejected','withdrawn') and decided_at<=now()-interval '30 days');

    update focus_reference.submissions set photo=null
        where status='approved' and decided_at<=now()-interval '90 days' and photo is not null;
$$;

create or replace function focus_detail.purge() returns void language sql set search_path='' as $$
    delete from focus_detail.submissions where (status='pending' and created_at<=now()-interval '30 days')
        or (status='approved' and decided_at<=now()-interval '365 days')
        or (status in ('rejected','withdrawn') and decided_at<=now()-interval '30 days');

    update focus_detail.submissions set photo=null,before_photo=null
        where status='approved' and decided_at<=now()-interval '90 days'
            and (photo is not null or before_photo is not null);
$$;
