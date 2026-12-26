create table public.owner_listing_history (
 id bigint generated always as identity primary key,
 listing_id uuid not null, happened_at timestamptz not null default now(),
 command text not null, previous_status public.listing_status not null, previous_date date
);
alter table public.owner_listing_history enable row level security;
revoke all on public.owner_listing_history from public, anon, authenticated;
create function public.owner_listing_roster() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'user_id',l.user_id,'name',l.name,'slug',l.slug,'status',l.status,'tagline',l.tagline,'url',l.url,'category_slug',l.category_slug,'logo_url',l.logo_url,'extra_project',l.extra_project,'is_paid',l.is_paid,'badge_active',l.badge_active,'total_points',l.total_points,'today_points',l.today_points,'queue_release_date',l.queue_release_date,'created_at',l.created_at,'launched_at',l.launched_at,'email',u.email,'verified',u.email_confirmed_at is not null,'joined',u.created_at,'last_seen',u.last_sign_in_at,'maker',left(coalesce(u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name'),80),'wallet',m.wallet_points,'founder',m.is_founding_maker,'has_copy',length(trim(coalesce(l.description,'')))>0) order by l.created_at,l.id),'[]'::jsonb)
 from public.listings l left join auth.users u on u.id=l.user_id left join public.digivated_v2_users m on m.id=l.user_id
$$;
create function public.owner_listing_change(target uuid, expected jsonb, command_name text, desired date default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 l public.listings;
 h public.owner_listing_history;
 next_state public.listing_status;
 next_day date;
 today date:=(now() at time zone 'UTC')::date;
begin
 perform pg_advisory_xact_lock(27181216);
 select * into l from public.listings where id=target for update;
 if not found or expected is null or not (to_jsonb(l) @> expected) then raise exception 'Listing changed. Refresh and try again.'; end if;
 if exists(select from public.digivated_v2_checkout c where c.listing_id=target and c.expires_at>now() and not exists(select from public.digivated_v2_payments p where p.checkout_id=c.id)) then raise exception 'An open checkout must finish or expire first.'; end if;
 if command_name='remove' and l.status<>'deleted' then next_state:='deleted';
 elsif command_name='pause' and l.status in ('active','queued') then next_state:='paused';
 elsif command_name='schedule' and l.status='queued' then
   if desired is null or desired<=today or desired>today+365 or (select count(*) from public.listings where status='queued' and queue_release_date=desired and id<>target)>=5 then raise exception 'Choose a future UTC day with an open spot.'; end if;
   next_state:='queued'; next_day:=desired;
 elsif command_name='restore' then
   select * into h from public.owner_listing_history where listing_id=target order by id desc limit 1;
   if not found or not ((l.status='deleted' and h.command='remove') or (l.status='paused' and h.command='pause')) then raise exception 'Only owner removals and pauses can be restored.'; end if;
   next_state:=h.previous_status;
   if next_state in ('active','queued') and not l.is_paid then
     if l.extra_project or (select count(*) from public.listings where user_id=l.user_id and status in ('queued','active'))>=3 then raise exception 'The maker has no free spots available.'; end if;
     if l.free_expires_at<=now() then raise exception 'The free listing has expired.'; end if;
   end if;
   if next_state='queued' then select release_date into next_day from public.digivated_v2_free_queue(); end if;
 else raise exception 'Action unavailable for this listing.'; end if;
 insert into public.owner_listing_history(listing_id,command,previous_status,previous_date) values(target,command_name,l.status,l.queue_release_date);
 if next_state='paused' and command_name='restore' then
   insert into public.owner_listing_history(listing_id,command,previous_status,previous_date)
   select listing_id,command,previous_status,previous_date from public.owner_listing_history where listing_id=target and id<h.id and command='pause' order by id desc limit 1;
 end if;
 update public.listings set status=next_state,queue_release_date=next_day where id=target;
 return jsonb_build_object('status',next_state,'date',next_day);
end $$;
revoke all on function public.owner_listing_roster(),public.owner_listing_change(uuid,jsonb,text,date) from public,anon,authenticated;
grant execute on function public.owner_listing_roster(),public.owner_listing_change(uuid,jsonb,text,date) to service_role;